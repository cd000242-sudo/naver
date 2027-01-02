// src/main/services/issueCollectComplete.ts
// [2026-12-25 사장님 "10분 동안 실컷 찾으면서 결과는 하나도 없어"] The whole "AI 자동 수집" as one bounded job:
//   1) one plan, 2) a post about a service / scheme / place takes its public pages' own screens first,
//   3) photo search only for the headings that are still empty, 4) whatever is still empty takes the closest material seen,
//   5) a cover that is only a portrait takes the story's scene when a heading found it (issueStoryCover).
//   [2027-01-02] Between 3 and 4 a paragraph that names a product and its price gets that product's own picture (issueProductPass).
// Every step has a time limit, so the owner gets a filled post in minutes. The photo search itself (issueCollectWiden)
// keeps its rules; nothing here loosens which photo counts as a good one.

import { createCreditedFallbackSink } from '../../crawler/issueHarness/creditedFallback.js';
import { isEntitySubject } from '../../crawler/issueHarness/entitySubject.js';
import { seasonTopic } from '../../crawler/issueHarness/storyQuery.js';
import type { FetchedCandidate } from '../../crawler/issueHarness/candidateFetcher.js';
import type { PhashRegistry } from '../../crawler/issueHarness/funnel.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueHarnessResult, IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import { isVisionEngineUnavailableError } from '../../crawler/issueHarness/visionEngineError.js';
import { TIME_UP, type IssueCollectResult, type IssueWidenDeps } from './issueCollectWiden.js';
import { fillLastResort } from './issueLastResort.js';
import { collectOfficialScreens, emptyStats, type OfficialPassDeps } from './issueOfficialPass.js';
import { addProductPhotos, type ProductPassDeps } from './issueProductPass.js';
import { storyCover } from './issueStoryCover.js';

/** Photo search time: no new repair round after `soft`; the search is stopped at `hard`. Counted from the first photo search. */
export const COLLECT_TIME = {
  person: { softMs: 210_000, hardMs: 330_000 },
  entity: { softMs: 90_000, hardMs: 180_000 },
} as const;
/** A picture check that is already running cannot be interrupted; after this wait the photos placed so far are used. */
const GRACE_MS = 15_000;

export interface CompleteDeps {
  plan: IssueWidenDeps['plan'];
  newRegistry(): PhashRegistry;
  /** The photo search for the headings that are still empty. */
  search(payload: IssueCollectPayload, options: IssueHarnessOptions, plan: IssueQueryPlan): Promise<IssueCollectResult>;
  official?: OfficialPassDeps;
  products?: ProductPassDeps;
  time?: typeof COLLECT_TIME;
  graceMs?: number;
}

const add = (a?: number, b?: number): number => (a ?? 0) + (b ?? 0);

function mergeOfficial(official: IssueHarnessResult | undefined, found: IssueCollectResult): IssueCollectResult {
  if (!official) return found;
  return {
    ...found,
    images: { ...found.images, ...official.images },
    candidates: { ...found.candidates, ...official.candidates },
    stats: {
      ...found.stats,
      totalCandidates: add(found.stats.totalCandidates, official.stats.totalCandidates),
      afterFilter: add(found.stats.afterFilter, official.stats.afterFilter),
      perSource: { ...found.stats.perSource, ...official.stats.perSource },
      visionInspected: add(found.stats.visionInspected, official.stats.visionInspected),
      cleanTotal: add(found.stats.cleanTotal, official.stats.cleanTotal),
    },
  };
}

/** Runs the photo search inside its time limit. When a call cannot be interrupted, the photos placed so far are the result. */
async function timedSearch(payload: IssueCollectPayload, options: IssueHarnessOptions, plan: IssueQueryPlan, deps: CompleteDeps): Promise<IssueCollectResult> {
  const { softMs, hardMs } = (deps.time ?? COLLECT_TIME)[isEntitySubject(plan.subjectType) ? 'entity' : 'person'];
  const stop = new AbortController();
  const placed = new Map<string, IssueCandidateImage>();
  const soFar = (): IssueCollectResult => ({
    images: Object.fromEntries([...placed].map(([heading, candidate]) => [heading, [candidate.url]])),
    candidates: Object.fromEntries([...placed].map(([heading, candidate]) => [heading, [candidate]])),
    stats: { ...emptyStats(plan), visionInspected: options.visionBudget?.inspected ?? 0, cleanTotal: placed.size },
  });
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  let answered = false;
  const timeUp = new Promise<IssueCollectResult>(resolve => {
    timers.push(setTimeout(() => {
      stop.abort(TIME_UP);
      timers.push(setTimeout(() => resolve(soFar()), deps.graceMs ?? GRACE_MS));
    }, hardMs));
  });
  const running = deps.search(payload, {
    ...options, softStopAt: Date.now() + softMs, signal: options.signal ? AbortSignal.any([options.signal, stop.signal]) : stop.signal,
    // A step left behind by the time limit keeps running; its progress lines must not mix with what follows.
    onProgress: progress => { if (!answered && !stop.signal.aborted) options.onProgress?.(progress); },
    onPhotosPlaced: (heading, photos) => {
      if (photos[0]) placed.set(heading, photos[0].candidate);
      if (!stop.signal.aborted) options.onPhotosPlaced?.(heading, photos);
    },
  }, plan);
  // Left behind by the time limit, a late failure must not surface as an unhandled rejection.
  running.catch(() => undefined);
  try {
    return await Promise.race([running, timeUp]);
  } finally {
    answered = true;
    timers.forEach(clearTimeout);
  }
}

export async function collectComplete(article: IssueCollectPayload, given: IssueHarnessOptions, deps: CompleteDeps): Promise<IssueCollectResult> {
  const payload = seasonTopic(article);
  const seen = new Map<string, FetchedCandidate>();
  const options: IssueHarnessOptions = {
    ...given, phashRegistry: given.phashRegistry ?? deps.newRegistry(), creditedFallbackSink: given.creditedFallbackSink ?? createCreditedFallbackSink(),
    visionBudget: given.visionBudget ?? { maxImages: 120, inspected: 0 },
    onPhotosPlaced: (heading, photos) => {
      photos.forEach(photo => seen.set(photo.candidate.url, photo));
      given.onPhotosPlaced?.(heading, photos);
    },
  };
  const registry = options.phashRegistry as PhashRegistry;
  const sink = options.creditedFallbackSink ?? createCreditedFallbackSink();
  const plan = await deps.plan(payload, options, (percent, message) => options.onProgress?.({ percent: Math.round(percent / 20), message }));
  const official = await collectOfficialScreens(payload, plan, options, registry, deps.official);
  const open = payload.headings.filter(heading => !official?.images[heading.title]?.length);
  const openTitles = new Set(open.map(heading => heading.title.trim()));
  const openPlan = { ...plan, querySets: plan.querySets.filter(set => openTitles.has(set.heading.trim())) };
  const found = await (async (): Promise<IssueCollectResult> => {
    const nothing: IssueCollectResult = { images: {}, candidates: {}, stats: emptyStats(plan) };
    if (!open.length || options.signal?.aborted) return nothing;
    try {
      return await timedSearch({ ...payload, headings: open }, options, openPlan, deps);
    } catch (error) {
      // Screens already placed are kept; with nothing in hand the caller offers another way to check pictures, as before.
      if (!official || !isVisionEngineUnavailableError(error)) throw error;
      options.log?.(`⚠️ 사진 찾기를 멈췄습니다 — ${error.message}`);
      return nothing;
    }
  })();
  const merged = mergeOfficial(official, found);
  if (given.signal?.aborted) return merged;
  const dressed = await addProductPhotos(payload, merged, registry, options, deps.products);
  return storyCover(await fillLastResort(payload, plan, dressed, sink, registry, options), seen, payload, plan, options);
}
