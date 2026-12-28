import type { HeadingQuerySet, IssueCandidateImage } from './types.js';
import { collectResearchPhotos } from './researchPhotos.js';
import { requestedCohort, cohortCaptionRank } from './programCohort.js';
import { normalizeIssueUrl } from './urlPolicy.js';
import { defaultCoverReferenceDeps, parseBlogPosts } from './coverReference.js';
import { outfitCaptionScore, outfitSearch } from './outfitEvidence.js';

type Deps = {
  search: (query: string, signal: AbortSignal) => Promise<unknown>;
  read: (blogId: string, logNo: string) => Promise<{ images?: string[]; imageContexts?: Record<string, string> }>;
  ownBlogId?: string;
};
const sceneTerms = (text: string) => [...new Set((text.toLowerCase().match(/[가-힣a-z0-9]{2,}/g) || [])
  .map(word => word.replace(/(?<=.{2})(?:에게서|에게|에서|으로|이랑|하는|하며|라는|하고|와|과|을|를|가|이|는|은|의|에|도)$/, ''))
  .filter(word => !/^(?:장면|사진|모습|위한|있는|하는|하고|해당|남긴|밝힌|전하는|말하는|나누는|방송|통해|함께|그대로|실제|알아보고|싶다고|전한|대해|가진|담긴|했던)$/.test(word)))];

/** Posts about the event that make a shorter search unnecessary. */
const STORY_POSTS_ENOUGH = 3;

type Section = HeadingQuerySet & { headingBody?: string };
export function sceneLookup(topic: string, set: Section, round: number): string {
  if (round >= 3 && set.koreanQuery.trim()) return set.koreanQuery.trim();
  const episode = requestedCohort(topic);
  const main = episode ? topic.replace(/나솔|나는\s*solo/i, '나는솔로') : topic;
  const scene = set.sceneNeed || set.heading;
  const actionText = episode ? scene.replace(/(?:나는\s*(?:solo|솔로)|나솔)(?:에서|의)?/gi,' ') : scene;
  const clues = sceneTerms(actionText).map(w => w.replace(/(?<=.{2})(?:이나|나)$/, '')).filter(w => !main.toLowerCase().includes(w));
  const specific = clues.filter(w => w.length >= 3);
  const base = main.slice(0, 52).trim();
  const outfit = !episode && outfitSearch(base, [scene, set.heading, set.headingBody?.slice(0,400)].join(' '), round);
  if (outfit) return outfit;
  if (!round) return [base, ...(specific.length ? specific : clues).slice(0, 2)].join(' ');
  const details = [...new Set((set.headingBody || '').match(/꽃다발|손도장|티셔츠|유니폼|[가-힣]+패션|패션|차림|말투|차량|숙소|의상|말다툼|대기실|기자회견|인터뷰|연습실|공연장|녹음실|경기장|세리머니|골장면|[가-힣]+편지/g) || [])];
  if (round === 1) return [base, ...clues.slice(0, 2), ...(details.length ? details.slice(0,1) : sceneTerms(set.eventQuery).slice(-1))].join(' ');
  if (episode && set.headingBody) {
    const cast = [...new Set(Array.from(set.headingBody.slice(0, 400).matchAll(
      /(?:^|[^가-힣])(영수|영호|영식|영철|광수|상철|영숙|정숙|순자|영자|옥순|현숙)(?=[은는이가와과의을를에님도]|[^가-힣]|$)/g
    ), match => match[1]))];
    const action = details.find(term => term !== '인터뷰' && term !== '티셔츠') || details[0];
    if (cast.length >= 2 && action) return ['나는솔로', episode + '기', ...cast.slice(0,2), action].join(' ');
    const quote = set.headingBody.slice(0,400).match(/["“‘]([가-힣]{2,10}\s+[가-힣]{2,10})(?=[\s.,!?"”’])/);
    if (cast.length >= 2 && quote) return ['나는솔로', episode + '기', ...cast.slice(0,2), quote[1]].join(' ');
  }
  return [base, ...sceneTerms(set.heading).filter(w => !base.includes(w)).slice(0, 2), episode ? '방송' : '사진'].join(' ');
}

/** More than all caption words together, less than the programme's own scene. */
const SAME_EVENT = 100;

// A known name alone should not outrank a photo described by the action and location.
export function orderSectionPhotos(pool: IssueCandidateImage[], scene: string, inspected: ReadonlySet<string>, body = '', topic = '',
  sameEvent: (photo: IssueCandidateImage) => boolean = () => false): IssueCandidateImage[] {
  const terms = sceneTerms(scene);
  const schedule = /공연 일정표|투어 포스터/.test(scene);
  const outfit = outfitCaptionScore(topic,scene);
  const compact = (s: string) => s.toLowerCase().replace(/[^가-힣a-z0-9]/g,'');
  const subject = compact(topic);
  const phrases = new Set<string>();
  const source = compact(body.slice(0,800));
  for (let i = 0; i <= source.length-4; i++) phrases.add(source.slice(i,i+4));
  const specific = terms.filter(w=>w.length>=3 && !topic.toLowerCase().includes(w));
  const score = (c: IssueCandidateImage) => {
    if (!outfit && !inspected.has(normalizeIssueUrl(c.url)) && (c.sourceName === 'youtube-scene' || c.sourceName === 'instagram')) return 1000;
    const near = (c.photoCaption || '').toLowerCase();
    // A search result can lack image alt text. Use an article title only as
    // a weak tie-breaker, never as approval or evidence of the scene itself.
    const title = !near && !outfit ? compact(c.caption || '') : '';
    const sceneTitle = title && specific.some(w=>title.includes(w));
    // Prefer both subject and scene when concerts or release dates share a name.
    const hint = sceneTitle ? (subject.length >= 2 && title.includes(subject) ? 2 : 1) : 0;
    const matches = terms.reduce((n, word) => n + (near.includes(word) ? word.length > 2 ? 4 : 1 : 0), 0);
    const noise = /관계도|출연자\s*(?:정리|목록)|명단|인물관계|총정리/.test(near) || (!schedule && near.includes('포스터')) ? 7 : 0;
    const text = compact(near);
    const overlap = new Set<string>();
    for (let i = 0; i <= text.length-4; i++) {
      const part = text.slice(i,i+4);
      if (phrases.has(part)) overlap.add(part);
    }
    return (sameEvent(c) ? SAME_EVENT : 0) + (outfit?.(c.caption || '',near) ?? 0) + hint + matches + Math.min(20,overlap.size*2) - noise - (inspected.has(normalizeIssueUrl(c.url)) ? 3 : 0);
  };
  return pool.map(c => ({ c, value: score(c) })).sort((a,b) => b.value - a.value).map(x => x.c);
}

async function bounded<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  if (signal.aborted) return;
  let stop: () => void = () => {};
  try {
    const cancelled = new Promise<undefined>(resolve => {
      stop = () => resolve(undefined);
      signal.addEventListener('abort', stop, {once:true});
    });
    return await Promise.race([work(), cancelled]);
  } catch { return undefined; }
  finally { signal.removeEventListener('abort', stop); }
}

/** Per article. Share actual body photos only within this run; each still needs visual verification. */
export function createSceneResearch(deps: Deps) {
  const pages = new Set<string>();
  const searched = new Set<string>();
  const photos = new Map<string, IssueCandidateImage>();
  /** `stories`: the event's own words, searched once by themselves before any scene words narrow the result (storyQuery.ts).
   * The next, shorter one is asked only while few posts were found. */
  return async (topic: string, sets: Section[], round: number, signal?: AbortSignal, stories: readonly string[] = []) => {
    if (!topic.trim() || signal?.aborted) return [];
    const episode = requestedCohort(topic);
    const timeout = AbortSignal.timeout(24_000);
    const active = signal ? AbortSignal.any([timeout,signal]) : timeout;
    for (const q of [...stories, ...sets.map(set => sceneLookup(topic,set,round))]) {
      if (active.aborted || pages.size >= 36 || searched.size >= 16) break;
      const story = stories.includes(q);
      if (searched.has(q) || (story && q !== stories[0] && pages.size >= STORY_POSTS_ENOUGH)) continue;
      searched.add(q);
      const items = await bounded(() => deps.search(q,active),active);
      const posts = parseBlogPosts(items,deps.ownBlogId)
        .filter(p => !pages.has(p.postUrl) && (!episode || cohortCaptionRank(episode,p.title,'') === 1))
        .slice(0,Math.min(story ? 6 : round === 0 ? 4 : 2,36-pages.size));
      const incoming = await Promise.all(posts.map(async p => {
        pages.add(p.postUrl);
        const body = await bounded(() => deps.read(p.blogId,p.logNo),active);
        if (!body || active.aborted) return [];
        return collectResearchPhotos({ title:p.title,link:p.postUrl,images:body.images,imageContexts:body.imageContexts });
      }));
      for (const c of incoming.flat()) photos.set(normalizeIssueUrl(c.url),{...c,query:q});
    }
    return signal?.aborted ? [] : [...photos.values()];
  };
}

export function publicSceneResearch(ownBlogId?: string) {
  const { search } = defaultCoverReferenceDeps(ownBlogId);
  return createSceneResearch({ ownBlogId, search, read: async (id,no) => {
    const { fetchNaverBlogMobileApi } = await import('../../naverBlogCrawler.js');
    return fetchNaverBlogMobileApi(id,no,() => {},5000);
  }});
}
