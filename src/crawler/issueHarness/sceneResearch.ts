import type { HeadingQuerySet, IssueCandidateImage } from './types.js';
import { collectResearchPhotos } from './researchPhotos.js';
import { requestedCohort, cohortCaptionRank } from './programCohort.js';
import { normalizeIssueUrl } from './urlPolicy.js';
import { defaultCoverReferenceDeps, parseBlogPosts } from './coverReference.js';

type Deps = {
  search: (query: string, signal: AbortSignal) => Promise<unknown>;
  read: (blogId: string, logNo: string) => Promise<{ images?: string[]; imageContexts?: Record<string, string> }>;
  ownBlogId?: string;
};
const sceneTerms = (text: string) => [...new Set((text.toLowerCase().match(/[가-힣a-z0-9]{2,}/g) || [])
  .map(word => word.replace(/(?<=.{2})(?:에게서|에게|에서|으로|이랑|하는|하며|라는|하고|와|과|을|를|가|이|는|은|의|에|도)$/, ''))
  .filter(word => !/^(?:장면|사진|모습|위한|있는|하는|하고|해당|남긴|밝힌|전하는|말하는|나누는|하는|방송|통해|함께|그대로|실제)$/.test(word)))];

export function sceneLookup(topic: string, set: HeadingQuerySet, round: number): string {
  const episode = requestedCohort(topic);
  const main = episode ? topic.replace(/나솔|나는\s*solo/i, '나는솔로') : topic;
  const clues = sceneTerms(set.sceneNeed || set.heading).filter(w => !main.toLowerCase().includes(w));
  const specific = clues.filter(w => w.length >= 3);
  const base = main.slice(0, 52).trim();
  if (!round) return [base, ...(specific.length ? specific : clues).slice(0, 2)].join(' ');
  if (round === 1) return [base, ...clues.slice(0, 2), ...sceneTerms(set.eventQuery).slice(-1)].join(' ');
  return [base, ...sceneTerms(set.heading).filter(w => !base.includes(w)).slice(0, 2), episode ? '방송' : '사진'].join(' ');
}

// A known name alone should not outrank a photo described by the action and location.
export function orderSectionPhotos(pool: IssueCandidateImage[], scene: string, inspected: ReadonlySet<string>): IssueCandidateImage[] {
  const terms = sceneTerms(scene);
  const score = (c: IssueCandidateImage) => {
    if (c.sourceName === 'youtube-scene' || c.sourceName === 'instagram') return 1000;
    const near = (c.photoCaption || '').toLowerCase();
    const matches = terms.reduce((n, word) => n + (near.includes(word) ? word.length > 2 ? 4 : 1 : 0), 0);
    const noise = /관계도|출연자\s*(?:정리|목록)|명단|인물관계|총정리|포스터/.test(near) ? 7 : 0;
    return matches - noise - (inspected.has(normalizeIssueUrl(c.url)) ? 20 : 0);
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
  return async (topic: string, sets: HeadingQuerySet[], round: number, signal?: AbortSignal) => {
    if (!topic.trim() || signal?.aborted) return [];
    const episode = requestedCohort(topic);
    const timeout = AbortSignal.timeout(24_000);
    const active = signal ? AbortSignal.any([timeout,signal]) : timeout;
    for (const set of sets) {
      const q = sceneLookup(topic,set,round);
      if (active.aborted || pages.size >= 36 || searched.size >= 16) break;
      if (searched.has(q)) continue;
      searched.add(q);
      const items = await bounded(() => deps.search(q,active),active);
      const posts = parseBlogPosts(items,deps.ownBlogId)
        .filter(p => !pages.has(p.postUrl) && (!episode || cohortCaptionRank(episode,p.title,'') === 1))
        .slice(0,Math.min(round === 0 ? 4 : 2,36-pages.size));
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
