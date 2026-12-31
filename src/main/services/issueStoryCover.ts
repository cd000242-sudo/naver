// src/main/services/issueStoryCover.ts
// [2026-12-28] The cover is searched first, when nobody knows yet where the story's own pictures are. In a live run a camping photo stood
// in for "the couple betting on the number of shows", and 30 seconds later the first heading found that very scene. So a cover that ended
// as a plain portrait gets one more look, at the photos the headings found, by the cover's own yardstick. Nothing is searched again.
import type { FetchedCandidate } from '../../crawler/issueHarness/candidateFetcher.js';
import { compareSceneEvidence } from '../../crawler/issueHarness/sceneNeed.js';
import { articleAmounts } from '../../crawler/issueHarness/coverFigures.js';
import { isCoverSlot } from '../../crawler/issueHarness/sectionPhotoQuality.js';
import { reviewedPhoto } from '../../crawler/issueHarness/sectionReviewWindow.js';
import { participantEvent } from '../../crawler/issueHarness/storyQuery.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions, IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import { runVisionGate } from '../../crawler/issueHarness/visionGate.js';
import type { IssueCollectResult } from './issueCollectWiden.js';

/** One batch of the picture check. */
const LOOKED_AT = 8;

const showsScene = (photo: { evidenceLevel?: string }): boolean => photo.evidenceLevel === 'direct' || photo.evidenceLevel === 'context';
const score = (photo: { relevanceScore?: number }): number => photo.relevanceScore ?? 0;

/** The cover takes `best`; the heading that had it keeps its other photos, else its own next one, else the photo the cover had. */
function swap(result: IssueCollectResult, cover: string, old: IssueCandidateImage, best: IssueCandidateImage, from: string): IssueCollectResult {
  const others = result.images[from].filter((url) => url !== best.url);
  const used = new Set(Object.values(result.images).flat());
  const pool = (result.candidates[from] ?? []).filter((photo) => photo.url !== best.url);
  const next = others.length > 0 ? undefined : pool.find((photo) => !used.has(photo.url)) ?? old;
  return {
    ...result,
    images: { ...result.images, [cover]: [best.url], [from]: next ? [next.url] : others },
    candidates: {
      ...result.candidates,
      [cover]: [best, ...(result.candidates[cover] ?? []).filter((photo) => photo.url !== best.url && photo.url !== next?.url)],
      [from]: next ? [next, ...pool.filter((photo) => photo.url !== next.url)] : pool,
    },
  };
}

/** `seen`: every placed photo with its bytes, by address. Any failure keeps the result as it is. */
export async function storyCover(
  result: IssueCollectResult, seen: ReadonlyMap<string, FetchedCandidate>, payload: IssueCollectPayload, plan: IssueQueryPlan,
  options: IssueHarnessOptions, judge: typeof runVisionGate = runVisionGate,
): Promise<IssueCollectResult> {
  const { visionRoute: route, visionBudget: budget, signal } = options;
  const set = plan.querySets.find((one) => isCoverSlot(one.heading));
  if (!set?.sceneNeed || !route || !budget || signal?.aborted) return result;
  const cover = set.heading;
  const old = result.candidates[cover]?.find((photo) => photo.url === result.images[cover]?.[0]);
  if (old?.evidenceLevel !== 'portrait') return result;
  const found = Object.entries(result.images)
    .flatMap(([heading, urls]) => heading === cover ? [] : urls.map((url) => ({ heading, item: seen.get(url) })))
    .filter((one): one is { heading: string; item: FetchedCandidate } => one.item !== undefined && showsScene(one.item))
    .sort((a, b) => score(b.item) - score(a.item)).slice(0, LOOKED_AT);
  if (found.length === 0) return result;
  const before = budget.inspected;
  try {
    const judged = await judge(found.map(({ item }) => item), route, budget, {
      originalTopic: payload.mainKeyword || payload.title, mainSubject: plan.mainSubject, ...participantEvent(plan, payload),
      heading: cover, headingBody: payload.headings.find((heading) => heading.title.trim() === cover.trim())?.body, sceneNeed: set.sceneNeed,
      compareShortlist: true, contextSummary: plan.contextSummary, programName: plan.programName, subjectType: plan.subjectType,
      preferredRoles: set.preferredRoles, requiredRoles: set.requiredRoles, articleAmounts: articleAmounts(payload),
    }, undefined, before + LOOKED_AT, undefined, undefined, signal);
    const [best] = judged.filter((item) => showsScene(item) && score(item) > score(old)).sort((a, b) => compareSceneEvidence(a, b) || score(b) - score(a));
    const from = best && found.find(({ item }) => item.candidate.url === best.candidate.url)?.heading;
    const counted = { ...result, stats: { ...result.stats, visionInspected: (result.stats.visionInspected ?? 0) + budget.inspected - before } };
    if (!best || !from || signal?.aborted) return counted;
    options.log?.(`🖼️ 대표 사진을 글이 다룬 장면으로 바꿨습니다 — "${from}"에서 찾은 사진 (적합도 ${score(best)}점)`);
    try { options.onPhotosPlaced?.(cover, [best]); } catch { /* display only */ }
    return swap(counted, cover, old, reviewedPhoto(best), from);
  } catch {
    options.log?.('대표 사진을 한 번 더 고르지 못해 처음 고른 사진을 그대로 씁니다.');
    return result;
  }
}
