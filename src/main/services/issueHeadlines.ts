// src/main/services/issueHeadlines.ts
// Last resort, step 3: the headline screen of a news article about an empty heading. An article is used only when its
// title names the subject as a whole word, says something about that heading too, and is not old.

import type { IssueCandidateImage, IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import type { CaptureTarget } from '../../crawler/pageCapture/capturePages.js';
import { clipTerms } from '../../crawler/pageCapture/clipPlan.js';
import type { LastResortDeps, NewsHit } from './issueLastResort.js';

const NEWS_PARALLEL = 3;
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
/** After the deadline a capture still gets this long to hand back the screens it already took. */
const CAPTURE_GRACE_MS = 2_000;
const PARTICLES = '으로|에서|에게|은|는|이|가|을|를|의|와|과|도|에|로|측|씨|표';
const WORD = '가-힣A-Za-z0-9';

/** "수지가" and "수지," name the subject; "수지구" does not. */
function namesSubject(title: string, subject: string): boolean {
  const chars = [...subject.replace(/\s+/g, '')].map(char => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!chars.length) return false;
  return new RegExp(`(?<![${WORD}])${chars.join('\\s*')}(?=$|[^${WORD}]|(?:${PARTICLES})(?:$|[^${WORD}]))`, 'i').test(title);
}

const isRecent = (pubDate: string | undefined, now = Date.now()): boolean => {
  const at = Date.parse(pubDate ?? '');
  return Number.isNaN(at) || now - at <= MAX_AGE_MS;
};

interface Wanted { readonly heading: string; readonly subject: string; readonly queries: readonly string[]; readonly words: readonly string[] }

function wantedFor(heading: string, plan: IssueQueryPlan): Wanted {
  const set = plan.querySets.find(item => item.heading.trim() === heading.trim());
  const subject = set?.sectionSubject || plan.mainSubject;
  const queries = [...new Set([set?.focusedQuery, set?.koreanQuery, subject].filter((query): query is string => Boolean(query?.trim())))];
  const squashed = subject.toLowerCase().replace(/\s+/g, '');
  const words = clipTerms([heading, set?.focusedQuery, set?.koreanQuery].join(' ')).filter(word => !squashed.includes(word));
  return { heading, subject, queries, words };
}

const fits = (hit: NewsHit, wanted: Wanted): boolean => namesSubject(hit.title, wanted.subject) && isRecent(hit.pubDate)
  && wanted.words.some(word => hit.title.toLowerCase().includes(word));

/** Resolves with `fallback` as soon as the signal aborts, so a call that cannot be interrupted is left behind. */
export function untilAborted<T>(work: Promise<T>, signal: AbortSignal | undefined, fallback: T, graceMs = 0): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const giveUp = (): void => {
      if (graceMs) timer = setTimeout(() => resolve(fallback), graceMs);
      else resolve(fallback);
    };
    const done = (): void => { clearTimeout(timer); signal.removeEventListener('abort', giveUp); };
    if (signal.aborted) giveUp(); else signal.addEventListener('abort', giveUp, { once: true });
    // Both handlers are attached, so a failure that arrives after the abort is not left unhandled.
    work.then(value => { done(); resolve(value); }, error => { done(); reject(error); });
  });
}

/** One different article per heading. Each round asks the next query of every heading still without one, three at a time. */
async function headlineTargets(wanted: readonly Wanted[], news: LastResortDeps['news'], signal?: AbortSignal): Promise<CaptureTarget[]> {
  const asked = new Map<string, NewsHit[]>();
  let targets: CaptureTarget[] = [];
  const rounds = Math.max(0, ...wanted.map(item => item.queries.length));
  for (let round = 0; round < rounds && !signal?.aborted; round += 1) {
    const open = wanted.filter(item => !targets.some(target => target.headings?.[0] === item.heading) && item.queries[round]);
    const queue = [...new Set(open.map(item => item.queries[round]))].filter(query => !asked.has(query));
    const work = async (): Promise<void> => {
      for (let query = queue.shift(); query && !signal?.aborted; query = queue.shift()) {
        asked.set(query, await untilAborted(news(query).catch(() => [] as NewsHit[]), signal, []));
      }
    };
    await Promise.all(Array.from({ length: NEWS_PARALLEL }, work));
    for (const item of open) {
      const hit = (asked.get(item.queries[round]) ?? []).find(found => fits(found, item) && !targets.some(target => target.url === found.url));
      if (hit) targets = [...targets, { url: hit.url, headings: [item.heading], mode: 'headline', title: hit.title }];
    }
  }
  return targets;
}

export async function headlineScreens(empty: readonly string[], plan: IssueQueryPlan, deps: LastResortDeps, signal?: AbortSignal,
  cancelled?: AbortSignal): Promise<Array<{ heading: string; candidate: IssueCandidateImage }>> {
  // A private person's name alone would bring a namesake's article.
  if (plan.subjectType === 'private') return [];
  const targets = await headlineTargets(empty.map(heading => wantedFor(heading, plan)), deps.news, signal);
  if (!targets.length || cancelled?.aborted) return [];
  const capture = deps.capture(targets, empty.map(heading => ({ heading })), { signal }).catch(() => [] as IssueCandidateImage[]);
  const shots = await untilAborted(capture, signal, [], CAPTURE_GRACE_MS);
  return shots.map(candidate => ({ heading: candidate.query, candidate }));
}
