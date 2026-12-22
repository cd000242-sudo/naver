import type { IssueHarnessResult, IssueQueryPlan } from '../../crawler/issueHarness/types.js';
import { shortenIssueQuery } from '../../crawler/issueHarness/queryLength.js';
import { isEntitySubject } from '../../crawler/issueHarness/entitySubject.js';

export const REPAIR_PHASE_LIMITS = [25, 20, 15] as const;
export const REPAIR_STRATEGIES = ['원자료 집중', '공식 출처·원문', 'SNS·영상 맥락'] as const;
export function initialQueryHistory(plan: IssueQueryPlan): Map<string, Set<string>> {
  return new Map(plan.querySets.map(set => [set.heading, new Set([set.koreanQuery, set.fandomQuery, set.eventQuery, set.broaderQuery].filter(Boolean))]));
}

/** A postponement notice is not concert footage. Never copy health details
 * or free-form notes into the follow-up search. */
export function albumScheduleQueries(heading: string, subject: string): string[] {
  if (!/(앨범|음반|신보|발매)/.test(heading) || !/(조정|연기|변경|미룬|미뤄|취소|늦춘)/.test(heading)
    || !/(발매|일정|출시)/.test(heading)) return [];
  return ['앨범 발매 연기 공지','신보 일정 조정','발매 일정 소속사 공지','앨범 발매 공식입장',
    '앨범 일정 공지문','음반 발매 변경 안내','앨범 일정 안내문','신보 발매 연기 입장문',
    '발매일 변경 공지','음반 일정 소속사 발표','신보 일정 공식입장','앨범 발매 일정 안내',
    '앨범 공지 원문','발매 일정 자료사진'].map(text=>shortenIssueQuery(text,subject));
}

/** New search terms are discovery hints, never claims that a source is official or a photo is recent. */
export function buildRepairPlan(plan: IssueQueryPlan, titles: ReadonlySet<string>, round: number, history: Map<string, Set<string>>): IssueQueryPlan {
  const querySets = plan.querySets.filter(set => titles.has(set.heading)).flatMap(set => {
    const seen = history.get(set.heading) || new Set<string>();
    const subject = set.sectionSubject || plan.mainSubject; // [2026-12-17] a heading about another subject is pursued by that name
    const subjectWords = subject.split(/\s+/).filter(Boolean);
    const cover = /^(?:🖼️?\s*)?(?:썸네일|대표\s*이미지)$/u.test(set.heading.trim());
    const outfit = /공항|패션|착장|재킷|스커트|부츠/.test(set.koreanQuery);
    const clue = (cover || outfit) ? set.koreanQuery : set.heading;
    const semantic = set.focusedQuery || (set.requiredRoles?.includes('group') ? '완전체 단체' : clue);
    const core = semantic.split(/\s+/).filter(word => word && !subjectWords.includes(word));
    const room = Math.max(1, 5 - subjectWords.length - 1);
    // Reserve a source-marker word without losing the actual letter/song/scene clue.
    const variant = (marker: string) => shortenIssueQuery(`${subject} ${core.slice(0, room).join(' ')} ${marker}`, subject, Math.max(5, subjectWords.length + 2));
    const material = plan.subjectType === 'celebrity' ? albumScheduleQueries(set.heading,subject).filter(q=>!seen.has(q)) : [];
    const bases = material.length ? material.slice(0,2) : round === 0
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

export const repairGiveUpLine = (heading: string): string => `⏭️ "${heading}" — 첫 추적에서 통과한 사진이 없어 남은 추적은 건너뜁니다`;

/**
 * [2026-12-17] Headings searched in the first repair round that got no verified photo at all; the caller skips their
 * remaining rounds. Only for a subject that is not a person (plan subjectType "entity"): measured on a subsidy post, a
 * heading about another county stayed empty through all three rounds and they took over two minutes.
 * Always [] for every other subject type and after the first round, so those run every round as before.
 */
export function headingsToGiveUp(plan: IssueQueryPlan, round: number, searched: ReadonlySet<string>, found: Pick<IssueHarnessResult, 'images' | 'candidates'>): string[] {
  if (round !== 0 || !isEntitySubject(plan.subjectType)) return [];
  return [...searched].filter(title => !found.images[title]?.length && !found.candidates[title]?.length);
}

export function attemptedCount(attempts: ReadonlyMap<string, ReadonlySet<string>>): number {
  return [...attempts.values()].reduce((count, urls) => count + urls.size, 0);
}
