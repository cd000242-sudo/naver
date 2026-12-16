// src/main/services/issueCoverStage.ts
// [2026-12-16 사장님] Step 3 of the image tab's "AI 자동 수집": right after the search plan is made, look at the covers
// of other blogs on the same topic once, and give the cover slot the scene to find.
// It wraps the plan stage (IssueWidenDeps.plan), so it runs once per collection — the widened rounds reuse the plan.
// Only the picture-check engine the owner chose is asked, exactly once; when it cannot answer, the plan stays as it
// was (no other engine, no retry). Nothing here can fail the collection.

import {
  applyCoverBrief, buildCoverBriefPrompt, coverBriefLines, coverSearchLine, coverSkipLine, parseCoverBrief,
} from '../../crawler/issueHarness/coverBrief.js';
import {
  coverSearchQuery, defaultCoverReferenceDeps, fetchCoverReferences, isCoverHeading, type CoverReference, type CoverReferenceShot,
} from '../../crawler/issueHarness/coverReference.js';
import type { IssueHarnessOptions, IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import type { VisionJudgeImage } from '../../crawler/issueHarness/visionJudges.js';
import type { IssueVisionRoute } from '../../crawler/issueHarness/visionRoute.js';
import type { IssueWidenDeps } from './issueCollectWiden.js';

const LOG = '[IssueCoverStage]';
export const COVER_REFERENCE_MAX = 6;
/** Fewer covers than this say nothing about what gets clicked. */
export const COVER_REFERENCE_MIN = 3;
/** Shown inside the plan stage's band when the caller gave no log. */
const PROGRESS_PERCENT = 9;

type PlanStage = IssueWidenDeps['plan'];

export interface CoverStageDeps {
  fetchReferences(query: string, options: { max: number; signal?: AbortSignal }): Promise<CoverReferenceShot[]>;
  toJpegBase64(buffer: Buffer): Promise<string>;
  judge(images: readonly VisionJudgeImage[], prompt: string, route: IssueVisionRoute): Promise<string>;
}

export interface CoverBriefPlanConfig {
  /** Each cover that was looked at, for the progress window (display only). */
  onReference?: (ref: CoverReference, buffer: Buffer) => void;
  /** The owner's blog id, so their own posts are not used as a reference. */
  ownBlogId?: string;
  deps?: Partial<CoverStageDeps>;
}

function defaultCoverStageDeps(ownBlogId?: string): CoverStageDeps {
  return {
    fetchReferences: (query, options) => fetchCoverReferences(query, defaultCoverReferenceDeps(ownBlogId), options),
    async toJpegBase64(buffer) {
      const { toVisionJpegBase64 } = await import('../../crawler/issueHarness/candidateFetcher.js');
      return toVisionJpegBase64(buffer);
    },
    async judge(images, prompt, route) {
      const { judgeImagesWithRoute } = await import('../../crawler/issueHarness/visionJudges.js');
      return judgeImagesWithRoute(images, prompt, route);
    },
  };
}

type CoverOutcome = { plan: IssueQueryPlan } | { skip: string };

async function decideCoverScene(
  plan: IssueQueryPlan, title: string, options: IssueHarnessOptions, say: (line: string) => void,
  deps: CoverStageDeps, onReference: CoverBriefPlanConfig['onReference'],
): Promise<CoverOutcome> {
  // Decided before any search: a cancelled run, a heading-text plan or no picture-check engine has nothing to ask.
  if (options.signal?.aborted) return { skip: '수집이 취소됨' };
  if (!plan.aiGenerated) return { skip: '본문 분석이 없음' };
  const route = options.visionRoute;
  if (!route) return { skip: '사진 검사 AI가 꺼져 있음' };
  const query = coverSearchQuery(plan);
  if (!query) return { skip: '검색어를 만들지 못함' };

  say(coverSearchLine(query));
  const shots = await deps.fetchReferences(query, { max: COVER_REFERENCE_MAX, signal: options.signal });
  if (options.signal?.aborted) return { skip: '수집이 취소됨' };
  const encoded = await Promise.all(shots.map(async (shot) => {
    try { return { shot, base64: await deps.toJpegBase64(shot.buffer) }; } catch { return null; }
  }));
  const usable = encoded.filter((item): item is { shot: CoverReferenceShot; base64: string } => Boolean(item?.base64));
  for (const { shot } of usable) {
    try { onReference?.(shot.ref, shot.buffer); } catch { /* the progress window is display only */ }
  }
  if (usable.length < COVER_REFERENCE_MIN) return { skip: `참고할 표지가 ${usable.length}장뿐` };

  const prompt = buildCoverBriefPrompt({ title, plan, references: usable.map(item => item.shot.ref) });
  // The owner's engine, one call. A failure ends in the catch below: never another engine.
  const raw = await deps.judge(usable.map(item => ({ base64: item.base64 })), prompt, route);
  const brief = parseCoverBrief(raw, plan.mainSubject);
  if (!brief) return { skip: '표지 장면을 정하지 못함' };
  coverBriefLines(brief).forEach(say);
  return { plan: applyCoverBrief(plan, brief) };
}

/**
 * Wraps a plan stage: the base plan is made first (same calls as before), then — only when the post has a cover
 * slot — the cover step may add the cover's sceneNeed. The returned function has the shape of IssueWidenDeps.plan.
 */
export function createCoverBriefPlan(basePlan: PlanStage, config: CoverBriefPlanConfig = {}): PlanStage {
  return async (payload, options, emit) => {
    const plan = await basePlan(payload, options, emit);
    if (!plan.querySets.some(set => isCoverHeading(set.heading))) return plan;
    const say = (line: string): void => {
      console.log(`${LOG} ${line}`);
      // One channel per line: the caller's log when there is one (the progress window), else the plan stage's own.
      try { if (options.log) options.log(line); else emit(PROGRESS_PERCENT, line); } catch { /* display only */ }
    };
    try {
      const deps: CoverStageDeps = { ...defaultCoverStageDeps(config.ownBlogId), ...config.deps };
      const outcome = await decideCoverScene(plan, payload.title, options, say, deps, config.onReference);
      if ('plan' in outcome) return outcome.plan;
      say(coverSkipLine(outcome.skip));
      return plan;
    } catch (error) {
      console.warn(`${LOG} 표지 조사 실패: ${error instanceof Error ? error.message : String(error)}`);
      say(coverSkipLine('표지 분석을 마치지 못함'));
      return plan;
    }
  };
}
