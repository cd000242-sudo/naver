// src/main/services/issueLastResort.ts
// [2026-12-25 사장님 "사람이 두 번 손 안 가게 하는 게 핵심"] A heading is not left empty while something usable was seen.
// Order, best first: 1) the closest photo already judged for this heading, 2) a photo of the same subject judged for
// another heading, 3) the headline screen of a news article about this heading. Every one keeps its source page, and
// the owner's log says which headings were filled this way. Nothing here asks a model again.

import { creditableEntry, type CreditedFallbackSink, type OverlayOnlyEntry } from '../../crawler/issueHarness/creditedFallback.js';
import { hammingDistance } from '../../crawler/issueHarness/candidateFetcher.js';
import { isRiskyPressUrl } from '../../crawler/issueHarness/creditedFallback.js';
import type { PhashRegistry } from '../../crawler/issueHarness/funnel.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueHarnessResult, IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import type { CaptureTarget } from '../../crawler/pageCapture/capturePages.js';
import { fetchNaverSearch } from '../../crawler/shared/naverApiCredentials.js';
import { headlineScreens } from './issueHeadlines.js';

const SAME_PHOTO_DISTANCE = 8;
/** The article step's own limit: what was filled by then is the result. */
const LAST_RESORT_MS = 45_000;

export interface NewsHit { readonly title: string; readonly url: string; readonly pubDate?: string }
export interface LastResortDeps {
  news(query: string): Promise<NewsHit[]>;
  capture(targets: readonly CaptureTarget[], sections: ReadonlyArray<{ heading: string }>, options: { signal?: AbortSignal }): Promise<IssueCandidateImage[]>;
}

const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim();

export const defaultLastResortDeps: LastResortDeps = {
  async news(query) {
    const data = await fetchNaverSearch<{ items?: Array<{ title?: string; link?: string; originallink?: string; pubDate?: string }> }>('news', { query, display: 10, sort: 'sim' });
    // The portal copy opens without pop-ups; the publisher's own address is used when there is none.
    return (data?.items ?? []).flatMap(({ title, link, originallink, pubDate }) => {
      const url = /^https:\/\/(?:n\.|m\.)?news\.naver\.com\//.test(link ?? '') ? link : originallink || link;
      return title && url && !isRiskyPressUrl(url) && !isRiskyPressUrl(originallink) ? [{ title: plain(title), url, ...(pubDate ? { pubDate } : {}) }] : [];
    });
  },
  async capture(targets, sections, options) {
    return (await import('../../crawler/pageCapture/capturePages.js')).capturePages(targets, sections, { ...options, timeLimitMs: 30_000 });
  },
};

const total = (entry: OverlayOnlyEntry): number => (entry.relevanceScore ?? 0) * 2 + (entry.qualityScore ?? 0) + (entry.evidenceLevel === 'portrait' ? 0 : 20);

interface Filling { readonly heading: string; readonly candidate: IssueCandidateImage; readonly dhash?: bigint }

/** Steps 1 and 2. A photo (or a re-post of it) is used once; a private person's name never brings a stranger's photo. */
export function fillFromSeen(empty: readonly string[], sink: CreditedFallbackSink, usedUrls: ReadonlySet<string>, usedHashes: readonly bigint[], allowOtherHeadings: boolean,
  ownSubject: ReadonlySet<string> = new Set()): Filling[] {
  const pick = (entries: readonly OverlayOnlyEntry[], done: readonly Filling[]): OverlayOnlyEntry | undefined => {
    const urls = new Set([...usedUrls, ...done.map(item => item.candidate.url)]);
    const hashes = [...usedHashes, ...done.flatMap(item => item.dhash === undefined ? [] : [item.dhash])];
    return [...entries].sort((a, b) => total(b) - total(a)).find(entry => creditableEntry(entry) && !urls.has(entry.candidate.url)
      && !(entry.dhash !== undefined && hashes.some(hash => hammingDistance(hash, entry.dhash as bigint) <= SAME_PHOTO_DISTANCE)));
  };
  const add = (done: Filling[], heading: string, entry: OverlayOnlyEntry | undefined): Filling[] => entry
    ? [...done, { heading, candidate: { ...entry.candidate, evidenceLevel: entry.evidenceLevel, relevanceScore: entry.relevanceScore, qualityScore: entry.qualityScore, creditedFallback: true }, dhash: entry.dhash }] : done;
  const own = empty.reduce<Filling[]>((done, heading) => add(done, heading, pick(sink.get(heading.trim()) ?? [], done)), []);
  if (!allowOtherHeadings) return own;
  // A heading about its own person or product neither borrows nor lends: the picture would show someone else.
  const shared = [...sink].flatMap(([heading, entries]) => ownSubject.has(heading) ? [] : entries);
  return empty.filter(heading => !ownSubject.has(heading.trim()) && !own.some(item => item.heading === heading))
    .reduce<Filling[]>((done, heading) => add(done, heading, pick(shared, done)), own);
}

export async function fillLastResort<T extends IssueHarnessResult>(payload: IssueCollectPayload, plan: IssueQueryPlan, value: T, sink: CreditedFallbackSink,
  registry: PhashRegistry, options: Pick<IssueHarnessOptions, 'signal' | 'log'> & { readonly timeLimitMs?: number }, deps: LastResortDeps = defaultLastResortDeps): Promise<T> {
  const emptyOf = (images: IssueHarnessResult['images']): string[] => payload.headings.map(heading => heading.title).filter(title => !images[title]?.length);
  const empty = emptyOf(value.images);
  if (!empty.length || options.signal?.aborted) return value;
  const used = new Set(Object.values(value.images).flat());
  const ownSubject = new Set(plan.querySets.filter(set => set.sectionSubject).map(set => set.heading.trim()));
  const seen = fillFromSeen(empty, sink, used, registry.hashes, plan.subjectType !== 'private', ownSubject);
  const left = empty.filter(heading => !seen.some(item => item.heading === heading));
  const limit = AbortSignal.timeout(options.timeLimitMs ?? LAST_RESORT_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, limit]) : limit;
  const headlines = left.length ? await headlineScreens(left, plan, deps, signal, options.signal) : [];
  const filled = [...seen, ...headlines];
  if (!filled.length) return value;
  options.log?.(`🧩 딱 맞는 사진이 없던 ${filled.length}칸은 가장 가까운 자료로 채웠습니다 — ${filled.map(item => item.heading).join(', ')}`);
  return {
    ...value,
    images: { ...value.images, ...Object.fromEntries(filled.map(item => [item.heading, [item.candidate.url]])) },
    candidates: { ...value.candidates, ...Object.fromEntries(filled.map(item => [item.heading, [item.candidate, ...(value.candidates[item.heading] ?? [])]])) },
    stats: { ...value.stats, creditedFallbacks: (value.stats.creditedFallbacks ?? 0) + filled.length },
  };
}
