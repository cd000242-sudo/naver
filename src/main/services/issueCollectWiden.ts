import { redistribute } from './issueRedistribute.js';
import type { FetchedCandidate } from '../../crawler/issueHarness/candidateFetcher.js';
import { improvePortraits } from './issuePortraitReview.js';
import { focusConcertSearch } from '../../crawler/issueHarness/concertSearch.js';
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
import { isVisionEngineUnavailableError } from '../../crawler/issueHarness/visionEngineError.js';
import { sparePhotoSources, followupPlan, FOLLOWUP_STEPS, FOLLOWUP_LIMITS, scoredSections } from './issueSectionPursuit.js';
import { attemptedCount, buildRepairPlan, headingsToGiveUp, initialQueryHistory, repairGiveUpLine, REPAIR_PHASE_LIMITS, REPAIR_STRATEGIES } from './issueRepairQueries.js';
import { createYoutubeSceneSourceSession } from '../../crawler/issueHarness/sources/youtubeSceneSource.js';
import { createInstagramSourceSession } from '../../crawler/issueHarness/sources/instagramSource.js';
import { coverageWarning, mergeRequiredRepairs, requiredCoverage, type IssueRequiredCoverage } from './issueRequiredCoverage.js';
import { applyCreditedFallback, createCreditedFallbackSink } from '../../crawler/issueHarness/creditedFallback.js';

/**
 * The image tab's "AI 자동 수집" has one way of working (2026-12-01 사장님 "체크박스로 나눠서 넓게 좁게 하지 말고 통일"):
 * Look in trusted places first, then pursue empty headings or missing required material with focused searches and fresh article clues.
 * Every phase shares one inspection ceiling and attempt ledger; legacy plans repair empty headings only.
 */
export interface IssueWidenInfo {
  /** Headings left empty by the first run. */
  readonly emptyCount: number;
  /** Of those, how many the widened run filled. */
  readonly filledCount: number;
  /** Lines for the page log (the progress window already got them live). */
  readonly lines: readonly string[];
}

export type IssueCollectResult = IssueHarnessResult & { widen?: IssueWidenInfo; coverage?: IssueRequiredCoverage };

export interface IssueWidenDeps {
  collect(payload: IssueCollectPayload, options: IssueHarnessOptions): Promise<IssueHarnessResult>;
  plan(payload: IssueCollectPayload, options: IssueHarnessOptions, emit: (percent: number, message: string) => void): Promise<IssueQueryPlan>;
  newRegistry(): PhashRegistry;
}

/** Reserve visible progress for all discovery phases; downloading/saving starts after 95. */
const WIDEN_BAND_LOW = 65;
const WIDEN_BAND_HIGH = 94;

export const widenNoticeLine = (count: number): string => `🔎 빈 소제목 ${count}개 — 블로그 · 커뮤니티 · 해외까지 넓혀 찾습니다`;
export const widenResultLine = (filled: number, empty: number): string => `🔎 넓혀 찾기 결과: 빈 소제목 ${empty}개 중 ${filled}개를 채웠습니다`;
export const widenStoppedLine = (reason: string): string => `⚠️ 넓혀 찾기를 멈췄습니다 — ${reason} (앞서 찾은 사진은 그대로 둡니다)`;
/** `signal.reason` of a run stopped by its own time limit, not by the owner. */
export const TIME_UP = 'issue-collect-time-up';
export const TIME_UP_LINE = '⏱️ 정한 시간이 되어 찾기를 마치고, 남은 칸은 가까운 자료로 채웁니다';
export const creditedFallbackLine = (count: number): string => `🏷️ 깨끗한 사진이 없는 ${count}칸은 워터마크가 있는 사진을 출처와 함께 넣었습니다`;

export function mapProgressBand(percent: number, low: number, high: number): number {
  const clamped = Math.min(100, Math.max(0, percent));
  return Math.round(low + (clamped / 100) * (high - low));
}

/** Headings with no placed photo (missing entry or empty list), in their original order. */
export function pickEmptyHeadings<T extends { title: string }>(headings: readonly T[], images: Readonly<Record<string, readonly string[]>>): T[] {
  return headings.filter((heading) => (images[heading.title]?.length ?? 0) === 0);
}

function knownUrls(result: IssueHarnessResult, placedOnly = false): Set<string> {
  const urls = new Set<string>(Object.values(result.images).flat());
  if (!placedOnly) Object.values(result.candidates).flat().forEach((candidate) => urls.add(candidate.url));
  return urls;
}

/**
 * Legacy scope builder retained for callers without a heading-attempt ledger. Only what the narrow run did not judge
 * gets through: a photo from a source outside the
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

// A portrait from a different event says little about the outfit. Use an
// existing repair pass, with the cover last so empty sections retain priority.
function fashionPortrait(payload:IssueCollectPayload, current:IssueHarnessResult) {
  if (!/패션|착장|공항룩|출국룩|출근룩/.test([payload.title,payload.mainKeyword].join(' '))) return;
  const key = payload.headings.find(h=>/^(?:🖼️?\s*)?(?:썸네일|대표\s*이미지)$/u.test(h.title.trim()))?.title;
  if (!key || current.images[key]?.length!==1) return;
  if (current.candidates[key]?.some(c=>c.url===current.images[key][0] && c.evidenceLevel==='portrait')) return key;
}

function replacePortraitCover(merged:IssueHarnessResult, next:IssueHarnessResult, cover?:string) {
  if (!cover) return merged;
  const used = new Set(Object.values(merged.images).flat());
  const direct = next.candidates[cover]?.find(c=>c.evidenceLevel==='direct' &&
    next.images[cover]?.includes(c.url) && !used.has(c.url));
  if (!direct) return merged;
  return {...merged,images:{...merged.images,[cover]:[direct.url]},
    candidates:{...merged.candidates,[cover]:[direct,...(merged.candidates[cover] || [])]}};
}

/** Only the empty headings take the widened run's photos; a photo the first run placed is never added again. */
export function mergeWidenedResult(first: IssueHarnessResult, second: IssueHarnessResult, emptyTitles: readonly string[], recheckReserves = false): IssueHarnessResult {
  const known = knownUrls(first, recheckReserves);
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

export async function collectWithAutoWiden<P extends IssueCollectPayload>(payload: P, options: IssueHarnessOptions, deps: IssueWidenDeps): Promise<IssueCollectResult> {
  const session = options.youtubeSceneSession ?? createYoutubeSceneSourceSession();
  try {
    const collected = await collectWithSession(payload, { ...options, youtubeSceneSession: session }, deps);
    if (collected.stats.visionInspected != null) console.log('[IssueCollect] 총 사진 검토 ' + collected.stats.visionInspected + '장');
    return collected;
  } finally {
    if (!options.youtubeSceneSession) await session.dispose().catch(error => console.warn('[IssueCollect] 장면 수집 브라우저 정리 실패:', error instanceof Error ? error.message : String(error)));
  }
}

async function collectWithSession<P extends IssueCollectPayload>(payload: P, options: IssueHarnessOptions, deps: IssueWidenDeps): Promise<IssueCollectResult> {
  const emit = (percent: number, message: string): void => {
    try { options.onProgress?.({ percent: Math.min(100, Math.round(percent)), message }); } catch { /* the progress window is display only */ }
  };
  // One plan, placed-photo list, inspection ceiling and heading-attempt ledger for the complete user action.
  const initialPlan = await deps.plan(payload, options, (percent, message) => emit(mapProgressBand(percent, 0, 5), message));
  const registry = options.phashRegistry ?? deps.newRegistry();
  const shared = { phashRegistry: registry, visionBudget: options.visionBudget ?? { maxImages: 120, inspected: 0 },
    inspectedSceneUrls: options.inspectedSceneUrls ?? new Set<string>(),
    instagramSourceSession: options.instagramSourceSession ?? createInstagramSourceSession(),
    attemptedUrlsByHeading: options.attemptedUrlsByHeading ?? new Map<string, Set<string>>(),
    // Overlay-only photos of every run land here; they are used once, in finish(), for headings that are still empty.
    creditedFallbackSink: options.creditedFallbackSink ?? createCreditedFallbackSink() };
  const pursue = Boolean(options.visionRoute && options.pursueSectionPhotos && initialPlan.subjectType !== 'private');
  const plan = pursue ? focusConcertSearch(initialPlan) : initialPlan;
  const limits = pursue ? FOLLOWUP_LIMITS : REPAIR_PHASE_LIMITS;
  const strategies = [...REPAIR_STRATEGIES, ...FOLLOWUP_STEPS];
  const verified = (value: IssueHarnessResult) => pursue ? scoredSections(value) : value;
  const spare = new Map<string, readonly FetchedCandidate[]>();
  const initial = verified(await deps.collect(payload, { ...options, ...shared, plan, quickSourcePass: pursue, visionInspectionLimit: 60,
    onPhotosPlaced: (heading, photos) => {
      if (pursue && photos.length > 1) spare.set(heading, photos.slice(1));
      options.onPhotosPlaced?.(heading, photos);
    },
    onProgress: info => emit(mapProgressBand(info.percent, 5, WIDEN_BAND_LOW), info.message) }));

  const atRecheck = shared.visionBudget.inspected;
  let stoppedReason: string | undefined;
  const first = await redistribute(initial, spare, payload, plan, { ...options, ...shared }).catch((error: unknown) => {
    if (!isVisionEngineUnavailableError(error)) throw error;
    stoppedReason = widenStoppedLine(error.message);
    const spent = shared.visionBudget.inspected - atRecheck;
    return { ...initial, stats: { ...initial.stats, visionInspected: (initial.stats.visionInspected ?? 0) + spent } };
  });
  spare.clear();
  const empty = pickEmptyHeadings(payload.headings, first.images);
  const coverage = requiredCoverage(plan, first);
  const gaps = coverage?.missing || [];
  const gapTitles = new Set(gaps.map(gap => gap.heading));
  const titles = new Set([...empty.map(heading => heading.title), ...gapTitles]);
  const upgrade = (value:IssueCollectResult) => improvePortraits(payload,{...options,...shared},plan,value,deps.collect);
  if (titles.size === 0) return upgrade({ ...first, ...(coverage ? { coverage } : {}) });

  const notice = gaps.length ? `🔎 빈 소제목 ${empty.length}개 · 필수 자료 부족 ${gaps.length}칸 — 검색 전략을 바꿔 추적합니다` : widenNoticeLine(empty.length);
  emit(WIDEN_BAND_LOW, notice);
  const finish = (value: IssueHarnessResult, filledCount: number, lines: string[]): IssueCollectResult => {
    // Last step, after every repair round: a heading no search could fill gets one credited (watermarked) photo, not a blank.
    const credited = applyCreditedFallback(value, shared.creditedFallbackSink, payload.headings.map(heading => heading.title), registry.hashes, registry.frames, registry.panels);
    const creditedNote = credited.count ? creditedFallbackLine(credited.count) : undefined;
    if (creditedNote) emit(95, creditedNote);
    const finalCoverage = requiredCoverage(plan, value);
    const warning = coverageWarning(finalCoverage);
    if (warning) emit(95, warning);
    return { ...verified(credited.result), ...(finalCoverage ? { coverage: finalCoverage } : {}), widen: {
      emptyCount: empty.length, filledCount, lines: [...lines, ...(creditedNote ? [creditedNote] : []), ...(warning ? [warning] : [])],
    } };
  };
  if (stoppedReason) {
    emit(WIDEN_BAND_HIGH, stoppedReason);
    return finish(first, 0, [stoppedReason]);
  }
  const history = initialQueryHistory(plan);
  const seenCandidates = knownUrls(first);
  let current = first;
  const lines = [notice];
  let stagnant = 0;
  let stoppedEarly = false;
  // [2026-12-17] Entity subject only: headings whose first repair round verified no photo (headingsToGiveUp); always empty otherwise.
  const givenUp = new Set<string>();
  for (let round = 0; round < limits.length; round++) {
    // [2026-12-25] At least one repair round always runs; the ones after it stop at the caller's time limit.
    if (round > 0 && options.softStopAt !== undefined && Date.now() >= options.softStopAt) { lines.push(TIME_UP_LINE); stoppedEarly = true; break; }
    const currentEmpty = pickEmptyHeadings(payload.headings, current.images);
    const currentGaps = requiredCoverage(plan, current)?.missing || [];
    const pending = new Set([...currentEmpty.map(heading => heading.title), ...currentGaps.map(gap => gap.heading)].filter(title => !givenUp.has(title)));
    if (!pending.size) break;
    if (options.signal?.aborted || (options.visionRoute && shared.visionBudget.inspected >= shared.visionBudget.maxImages)) {
      const stopped = widenStoppedLine(options.signal?.aborted ? (options.signal.reason === TIME_UP ? '정한 시간이 되었습니다' : '사용자가 취소했습니다') : '이번 수집의 이미지 검사 한도를 모두 사용했습니다');
      emit(WIDEN_BAND_HIGH, stopped); lines.push(stopped); stoppedEarly = true; break;
    }
    // Preview the final deduplication and credit checks without placing anything.
    // Spend limited visual inspections on real blanks before looking for cleaner
    // alternatives. A mandatory role must still be repaired even with a fallback.
    const reserved = options.sceneResearch && options.visionRoute && payload.mainKeyword
      ? applyCreditedFallback(current, shared.creditedFallbackSink, payload.headings.map(h => h.title), registry.hashes, registry.frames, registry.panels).headings
      : [];
    const uncovered = new Set([...pending].filter(title => !reserved.includes(title) || currentGaps.some(g => g.heading === title)));
    const targets = uncovered.size ? uncovered : pending;
    const portrait = round===0 ? fashionPortrait(payload,current) : undefined;
    const cover = portrait && !targets.has(portrait) ? portrait : undefined;
    const orderedPlan = cover ? {...plan,querySets:[...plan.querySets].sort((a,b)=>Number(a.heading===cover)-Number(b.heading===cover))} : plan;
    const repairPlan = round < REPAIR_PHASE_LIMITS.length
      ? buildRepairPlan(orderedPlan, cover ? new Set([...targets,cover]) : targets, round, history)
      : followupPlan(orderedPlan, payload, targets, history);
    if (!repairPlan.querySets.length) continue;
    const selected = new Set(repairPlan.querySets.map(set => set.heading));
    const phaseLow = WIDEN_BAND_LOW + round * (WIDEN_BAND_HIGH - WIDEN_BAND_LOW) / limits.length;
    const phaseHigh = WIDEN_BAND_LOW + (round + 1) * (WIDEN_BAND_HIGH - WIDEN_BAND_LOW) / limits.length;
    const step = `🔎 자료 추적 ${round + 1}/${limits.length}: ${strategies[round]} · ${selected.size}칸`;
    lines.push(step); emit(phaseLow, step);
    const inspectedBeforeRepair = shared.visionBudget.inspected;
    const attemptsBefore = attemptedCount(shared.attemptedUrlsByHeading);
    try {
      const known = knownUrls(current,pursue);
      const researchPhotos = options.visionRoute && options.sceneResearch && payload.mainKeyword
        ? await options.sceneResearch(payload.mainKeyword,(round < REPAIR_PHASE_LIMITS.length ? plan : repairPlan).querySets.filter(q => selected.has(q.heading))
          .map(q => ({...q,headingBody:payload.headings.find(h=>h.title.trim() === q.heading.trim())?.body})),round,options.signal)
        : [];
      const scenePhotos = pursue ? [...researchPhotos,...sparePhotoSources(current,known)] : researchPhotos;
      if (researchPhotos.length) emit(phaseLow, '🔎 소제목별 검색으로 찾은 본문 사진 ' + researchPhotos.length + '장을 장면별로 비교합니다.');
      if (options.signal?.aborted) break;
      const limit = pursue && round === limits.length-1
        ? Math.max(0, shared.visionBudget.maxImages - shared.visionBudget.inspected)
        : limits[round];
      const second = verified(await deps.collect({ ...payload, headings: payload.headings.filter(heading => selected.has(heading.title)) }, {
        ...options, ...shared, scenePhotos, quickSourcePass: pursue && round === 0, visionInspectionLimit: limit,
        scope: { candidateFilter: candidate => !known.has(candidate.url) }, plan: repairPlan,
        // Same source session keeps the capture/timeout/storyboard/hash limits across new queries.
        youtubeSceneCapture: options.youtubeSceneCapture, instagramPhotoCapture: options.instagramPhotoCapture,
        onProgress: info => emit(mapProgressBand(info.percent, phaseLow, phaseHigh), info.message),
      }));
      const returned = knownUrls(second);
      const fresh = [...returned].some(url => !seenCandidates.has(url)) || attemptedCount(shared.attemptedUrlsByHeading) > attemptsBefore;
      returned.forEach(url => seenCandidates.add(url));
      current = mergeRequiredRepairs(current, second, mergeWidenedResult(current, second, currentEmpty.map(heading => heading.title), pursue), plan, currentGaps);
      current = replacePortraitCover(current,second,cover);
      for (const title of pursue ? [] : headingsToGiveUp(plan, round, selected, second)) {
        const line = repairGiveUpLine(title);
        givenUp.add(title); lines.push(line); emit(phaseHigh, line);
      }
      stagnant = fresh ? 0 : stagnant + 1;
      if (!pursue && stagnant >= 2) break;
    } catch (error) {
      const spent = Math.max(0, shared.visionBudget.inspected - inspectedBeforeRepair);
      if (spent) current = { ...current, stats: { ...current.stats, visionInspected: (current.stats.visionInspected || 0) + spent } };
      const terminal = isVisionEngineUnavailableError(error) || options.signal?.aborted;
      const reason = error instanceof Error ? error.message : String(error);
      const line = terminal ? widenStoppedLine(reason) : `🔎 ${strategies[round]} 검색 일시 실패 — 다음 전략으로 계속합니다 (${reason})`;
      lines.push(line); emit(terminal ? WIDEN_BAND_HIGH : phaseHigh, line);
      if (terminal) { stoppedEarly = true; break; }
    }
  }
  const filled = empty.filter((heading) => (current.images[heading.title]?.length ?? 0) > 0).length;
  const remaining = requiredCoverage(plan, current)?.missing.length || 0;
  const resultLine = gaps.length ? `🔎 보강 결과: 빈 소제목 ${filled}/${empty.length}개 · 필수 자료 ${gaps.length - remaining}/${gaps.length}칸 확보` : widenResultLine(filled, empty.length);
  if (!stoppedEarly) emit(95, resultLine);
  const final = finish(current, filled, stoppedEarly ? lines : [...lines, resultLine]);
  return stoppedEarly ? final : upgrade(final);
}
