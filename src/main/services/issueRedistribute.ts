import type { FetchedCandidate } from '../../crawler/issueHarness/candidateFetcher.js';
import type { IssueCollectPayload, IssueHarnessOptions, IssueQueryPlan, IssueHarnessResult } from '../../crawler/issueHarness/types.js';
import { reviewedPhoto } from '../../crawler/issueHarness/sectionReviewWindow.js';
import { isCoverSlot, meetsSectionMinimum } from '../../crawler/issueHarness/sectionPhotoQuality.js';
import { runVisionGate } from '../../crawler/issueHarness/visionGate.js';

type Extras = ReadonlyMap<string, readonly FetchedCandidate[]>;

function available(current: IssueHarnessResult, placed: Extras, plan: IssueQueryPlan) {
  return plan.querySets.flatMap(({ heading, requiredRoles }) => {
    const additional = current.images[heading]?.slice(1);
    if (!additional?.length || requiredRoles?.length || isCoverSlot(heading)) return [];
    return (placed.get(heading) ?? []).filter(p => additional.includes(p.candidate.url))
      .map(({ candidate, buffer, width, height, dhash }) => ({
        from: heading, item: { candidate, buffer, width, height, dhash },
      }));
  });
}

function relocate(result: IssueHarnessResult, from: string, to: string, item: FetchedCandidate) {
  const photo = reviewedPhoto(item);
  const remaining = Object.fromEntries(Object.entries(result.candidates)
    .map(([heading, candidates]) => [heading, candidates.filter(p => p.url !== photo.url)]));
  return {
    ...result,
    images: { ...result.images, [from]: result.images[from].filter(url => url !== photo.url), [to]: [photo.url] },
    candidates: { ...remaining, [to]: [photo, ...(remaining[to] ?? [])] },
  };
}

/** Re-examine only second or subsequent photos against an empty section before
 * another search. The photo stays registered as used, and no old verdict qualifies it. */
export async function redistribute(current: IssueHarnessResult, placed: Extras, payload: IssueCollectPayload,
  plan: IssueQueryPlan, options: IssueHarnessOptions): Promise<IssueHarnessResult> {
  const { visionBudget: budget, visionRoute: route, signal } = options;
  if (!placed.size || !budget || !options.pursueSectionPhotos || !route?.free || route.vendor !== 'agent-codex'
    || plan.subjectType === 'private' || current.stats.creditedFallbacks || signal?.aborted) return current;
  const start = budget.inspected;
  const ceiling = Math.min(start + 6, budget.maxImages);
  let result = current;
  for (const q of plan.querySets) {
    if (budget.inspected >= ceiling || signal?.aborted) break;
    if (isCoverSlot(q.heading) || result.images[q.heading]?.length) continue;
    const section = payload.headings.find(h => h.title.trim() === q.heading.trim());
    if (!section) continue;
    const pool = available(result, placed, plan).slice(0, 4);
    if (!pool.length) break;
    const reviewed = await runVisionGate(pool.map(p => p.item), route, budget, {
      mainSubject: plan.mainSubject, originalTopic: payload.mainKeyword || payload.title,
      heading: q.heading, headingBody: section.body, sceneNeed: q.sceneNeed, compareShortlist: true,
      contextSummary: plan.contextSummary, programName: plan.programName, subjectType: plan.subjectType,
      requiredRoles: q.requiredRoles, preferredRoles: q.preferredRoles,
    }, undefined, ceiling, undefined, options.inspectedSceneUrls, signal);
    if (signal?.aborted) break;
    const best = reviewed.filter(p => meetsSectionMinimum(p) && (p.evidenceLevel === 'context' || p.evidenceLevel === 'direct'))
      .sort((a, b) => b.relevanceScore! - a.relevanceScore!)[0];
    const from = best && pool.find(p => p.item.candidate.url === best.candidate.url)?.from;
    if (!from) continue;
    result = relocate(result, from, q.heading, best);
    options.log?.('📷 "' + q.heading + '" — 문단 적합도 ' + best.relevanceScore + '점 재검토 후 이동');
  }
  if (budget.inspected === start) return result;
  return { ...result, stats: { ...result.stats, visionInspected: (result.stats.visionInspected ?? 0) + budget.inspected - start } };
}
