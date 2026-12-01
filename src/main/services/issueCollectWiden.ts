import type {
  IssueCandidateImage,
  IssueCollectPayload,
  IssueHarnessOptions,
  IssueHarnessResult,
  IssueHarnessScope,
  IssueHarnessStats,
  IssueQueryPlan,
} from '../../crawler/issueHarness/types.js';
import type { PhashRegistry } from '../../crawler/issueHarness/funnel.js';
import { COLLECT_PHOTOS_SOURCES, isCollectablePhoto } from './collectPhotosEngine.js';

/**
 * The image tab's "AI 자동 수집" has one way of working (2026-12-01 사장님 "체크박스로 나눠서 넓게 좁게 하지 말고 통일"):
 * look in the trusted places first (the caller's narrow scope), then search ONLY the headings that are still empty with
 * every source. A filled heading is never searched again, and the second run does not re-judge what the first one saw.
 */
export interface IssueWidenInfo {
  /** Headings left empty by the first run. */
  readonly emptyCount: number;
  /** Of those, how many the widened run filled. */
  readonly filledCount: number;
  /** Lines for the page log (the progress window already got them live). */
  readonly lines: readonly string[];
}

export type IssueCollectResult = IssueHarnessResult & { widen?: IssueWidenInfo };

export interface IssueWidenDeps {
  collect(payload: IssueCollectPayload, options: IssueHarnessOptions): Promise<IssueHarnessResult>;
  plan(payload: IssueCollectPayload, options: IssueHarnessOptions, emit: (percent: number, message: string) => void): Promise<IssueQueryPlan>;
  newRegistry(): PhashRegistry;
}

/** The widened run's share of the progress bar: it starts where the first run ended (95) and stays under 100. */
const WIDEN_BAND_LOW = 95;
const WIDEN_BAND_HIGH = 99;

export const widenNoticeLine = (count: number): string => `🔎 빈 소제목 ${count}개 — 블로그 · 커뮤니티 · 해외까지 넓혀 찾습니다`;
export const widenResultLine = (filled: number, empty: number): string => `🔎 넓혀 찾기 결과: 빈 소제목 ${empty}개 중 ${filled}개를 채웠습니다`;
export const widenStoppedLine = (reason: string): string => `⚠️ 넓혀 찾기를 멈췄습니다 — ${reason} (앞서 찾은 사진은 그대로 둡니다)`;

export function mapProgressBand(percent: number, low: number, high: number): number {
  const clamped = Math.min(100, Math.max(0, percent));
  return Math.round(low + (clamped / 100) * (high - low));
}

/** Headings with no placed photo (missing entry or empty list), in their original order. */
export function pickEmptyHeadings<T extends { title: string }>(headings: readonly T[], images: Readonly<Record<string, readonly string[]>>): T[] {
  return headings.filter((heading) => (images[heading.title]?.length ?? 0) === 0);
}

function knownUrls(result: IssueHarnessResult): Set<string> {
  const urls = new Set<string>(Object.values(result.images).flat());
  Object.values(result.candidates).flat().forEach((candidate) => urls.add(candidate.url));
  return urls;
}

/**
 * Every source runs, but only what the narrow run did not already judge gets through: a photo from a source outside the
 * narrow list, or from a blog / cafe / community / SNS / shop page the narrow run refused, and never an address already found.
 */
export function buildWidenScope(known: ReadonlySet<string>): IssueHarnessScope {
  const unseen = (candidate: IssueCandidateImage): boolean => !COLLECT_PHOTOS_SOURCES.includes(candidate.sourceName) || !isCollectablePhoto(candidate);
  return { candidateFilter: (candidate) => !known.has(candidate.url) && unseen(candidate) };
}

const sum = (a?: number, b?: number): number | undefined => (a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0));

function mergeCounts(a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>): Record<string, number> {
  return [...Object.entries(a), ...Object.entries(b)].reduce<Record<string, number>>((acc, [key, count]) => ({ ...acc, [key]: (acc[key] ?? 0) + count }), {});
}

function mergeStats(a: IssueHarnessStats, b: IssueHarnessStats): IssueHarnessStats {
  return {
    ...a,
    totalCandidates: a.totalCandidates + b.totalCandidates,
    afterFilter: a.afterFilter + b.afterFilter,
    perSource: mergeCounts(a.perSource, b.perSource),
    visionUsed: a.visionUsed || b.visionUsed,
    visionInspected: sum(a.visionInspected, b.visionInspected),
    cleanTotal: sum(a.cleanTotal, b.cleanTotal),
    perceptualDuplicates: sum(a.perceptualDuplicates, b.perceptualDuplicates),
    watermarkRejected: sum(a.watermarkRejected, b.watermarkRejected),
  };
}

/** Only the empty headings take the widened run's photos; a photo the first run placed is never added again. */
export function mergeWidenedResult(first: IssueHarnessResult, second: IssueHarnessResult, emptyTitles: readonly string[]): IssueHarnessResult {
  const known = knownUrls(first);
  const patch = emptyTitles.map((title) => ({
    title,
    images: (second.images[title] ?? []).filter((url) => !known.has(url)),
    candidates: [...(first.candidates[title] ?? []), ...(second.candidates[title] ?? []).filter((candidate) => !known.has(candidate.url))],
  }));
  return {
    images: { ...first.images, ...Object.fromEntries(patch.map((p) => [p.title, p.images])) },
    candidates: { ...first.candidates, ...Object.fromEntries(patch.map((p) => [p.title, p.candidates])) },
    stats: mergeStats(first.stats, second.stats),
  };
}

function planForHeadings(plan: IssueQueryPlan, titles: ReadonlySet<string>): IssueQueryPlan {
  return { ...plan, querySets: plan.querySets.filter((set) => titles.has(set.heading)) };
}

export async function collectWithAutoWiden<P extends IssueCollectPayload>(payload: P, options: IssueHarnessOptions, deps: IssueWidenDeps): Promise<IssueCollectResult> {
  const emit = (percent: number, message: string): void => {
    try { options.onProgress?.({ percent: Math.min(100, Math.round(percent)), message }); } catch { /* the progress window is display only */ }
  };
  // One plan and one placed-photo list for both runs: the model is asked once and no photo is placed twice.
  const plan = await deps.plan(payload, options, emit);
  const registry = deps.newRegistry();
  const first = await deps.collect(payload, { ...options, plan, phashRegistry: registry });

  const empty = pickEmptyHeadings(payload.headings, first.images);
  if (empty.length === 0) return first;

  const notice = widenNoticeLine(empty.length);
  emit(WIDEN_BAND_LOW, notice);
  const titles = new Set(empty.map((heading) => heading.title));
  let second: IssueHarnessResult;
  try {
    second = await deps.collect({ ...payload, headings: empty }, {
      ...options,
      scope: buildWidenScope(knownUrls(first)),
      plan: planForHeadings(plan, titles),
      phashRegistry: registry,
      // Broadcast scenes and Instagram were already tried in the first run; capturing again would only repeat the wait.
      youtubeSceneCapture: false,
      instagramPhotoCapture: false,
      onProgress: (info) => emit(mapProgressBand(info.percent, WIDEN_BAND_LOW, WIDEN_BAND_HIGH), info.message),
    });
  } catch (error) {
    // The widened run is an extra step: failing it must not throw away what the first run found.
    const reason = error instanceof Error && error.message ? error.message : String(error);
    console.warn(`[IssueCollect] 넓혀 찾기 중단: ${reason}`);
    const stopped = widenStoppedLine(reason);
    emit(WIDEN_BAND_HIGH, stopped);
    return { ...first, widen: { emptyCount: empty.length, filledCount: 0, lines: [notice, stopped] } };
  }

  const merged = mergeWidenedResult(first, second, [...titles]);
  const filled = empty.filter((heading) => (merged.images[heading.title]?.length ?? 0) > 0).length;
  const resultLine = widenResultLine(filled, empty.length);
  emit(WIDEN_BAND_HIGH, resultLine);
  return { ...merged, widen: { emptyCount: empty.length, filledCount: filled, lines: [notice, resultLine] } };
}
