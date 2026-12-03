import type { IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import { shortenIssueQuery } from '../../crawler/issueHarness/queryLength.js';

export const REPAIR_PHASE_LIMITS = [25, 20, 15] as const;
export const REPAIR_STRATEGIES = ['원자료 집중', '공식 출처·원문', 'SNS·영상 맥락'] as const;
export function initialQueryHistory(plan: IssueQueryPlan): Map<string, Set<string>> {
  return new Map(plan.querySets.map(set => [set.heading, new Set([set.koreanQuery, set.fandomQuery, set.eventQuery, set.broaderQuery].filter(Boolean))]));
}

/** New search terms are discovery hints, never claims that a source is official or a photo is recent. */
export function buildRepairPlan(plan: IssueQueryPlan, titles: ReadonlySet<string>, round: number, history: Map<string, Set<string>>): IssueQueryPlan {
  const querySets = plan.querySets.filter(set => titles.has(set.heading)).flatMap(set => {
    const seen = history.get(set.heading) || new Set<string>();
    const subject = plan.mainSubject;
    const subjectWords = subject.split(/\s+/).filter(Boolean);
    const semantic = set.focusedQuery || (set.requiredRoles?.includes('group') ? '완전체 단체' : set.heading);
    const core = semantic.split(/\s+/).filter(word => word && !subjectWords.includes(word));
    const room = Math.max(1, 5 - subjectWords.length - 1);
    // Reserve a source-marker word without losing the actual letter/song/scene clue.
    const variant = (marker: string) => shortenIssueQuery(`${subject} ${core.slice(0, room).join(' ')} ${marker}`, subject, Math.max(5, subjectWords.length + 2));
    const bases = round === 0
      ? [shortenIssueQuery(set.focusedQuery || set.koreanQuery, subject), variant('자료')]
      : round === 1 ? [variant('공식'), variant('발표')]
        : [variant('인스타그램'), variant('영상')];
    const fresh = [...new Set(bases)].filter(query => query && !seen.has(query));
    if (!fresh.length) return [];
    history.set(set.heading, new Set([...seen, ...fresh]));
    return [{ ...set, koreanQuery: fresh[0], fandomQuery: plan.subjectType === 'private' ? '' : fresh[1] || '',
      eventQuery: '', englishQuery: '', broaderQuery: '' }];
  });
  return { ...plan, querySets };
}

export function attemptedCount(attempts: ReadonlyMap<string, ReadonlySet<string>>): number {
  return [...attempts.values()].reduce((count, urls) => count + urls.size, 0);
}
