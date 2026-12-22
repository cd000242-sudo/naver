import type { HeadingQuerySet, IssueQueryPlan } from './types.js';
import { shortenIssueQuery } from './queryLength.js';

// Only public touring destinations from the heading may enter a new query.
// Do not extract arbitrary locations, names or contact info from the draft.
const CITIES = /(?:^|[^가-힣])(서울|부산|인천|대구|대전|광주|제주|고양|도쿄|오사카|교토|후쿠오카|나고야|요코하마|방콕|싱가포르|홍콩|타이베이|마닐라|자카르타|쿠알라룸푸르|하노이|호찌민|상하이|베이징|마카오|뉴욕|시카고|로스앤젤레스|런던|파리|베를린|시드니|멜버른)(?=콘서트|공연|무대|(?:에서|으로|의|에|서)(?:\s|$)|[^가-힣]|$)/u;
const SHOW = /콘서트|공연|월드\s*투어|무대/u;
const SCHEDULE = /일정|예정|기다리|기다려|앞두|개최|투어|예매|티켓|발표|포스터/u;

function concertSearch(set: HeadingQuerySet, subject: string): HeadingQuerySet {
  const city = set.heading.match(CITIES)?.[1];
  if (!city || !SHOW.test(set.heading) || !subject.trim()) return set;
  if (/취소|연기|무산|불참|논란|미정|무관|루머|공연히|방콕\s*(?:생활|중|만|하|했)/.test(set.heading)) return set;
  if (!SCHEDULE.test(set.heading) || (set.koreanQuery.includes(city) && SHOW.test(set.koreanQuery))) return set;
  if (/패션|의상|사고|열창|댄스|안무|의혹|발언|불투명|변경|아니|없다|없어|인터뷰/.test(set.heading)) return set;
  const query = (term: string) => shortenIssueQuery(city + ' ' + term, subject);
  return {
    ...set,
    koreanQuery: query('콘서트'),
    focusedQuery: query('콘서트'),
    eventQuery: query('투어 일정'),
    fandomQuery: query('공연 포스터'),
    sceneNeed: city + ' 공연 일정표·투어 포스터 또는 관련 무대',
  };
}

export function focusConcertSearch(plan: IssueQueryPlan): IssueQueryPlan {
  if (plan.subjectType !== 'celebrity') return plan;
  return {...plan, querySets: plan.querySets.map(set => concertSearch(set, set.sectionSubject || plan.mainSubject))};
}
