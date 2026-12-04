import { enrichKey } from './keywordEnrich.mjs';

const DAY = 86_400_000;
const commercial = /최저가|가격|가성비|추천|비교|할인|구매처|구입처|구매|장단점|고르는법|후기|리뷰/g;
const afterPurchase = /세척법|세척방법|청소방법|고장수리|수리방법|버리는법|사용설명서|사용법|초기화|분해방법|설치방법|세척$/;
const seasonal = [
  { words: /크리스마스|성탄절/, start: 1101, end: 1225, label: '크리스마스 준비 시기' },
  { words: /겨울|방한|핫팩|전기장판|탄소매트|온수매트|온풍기|기모내의|패딩/, start: 1001, end: 228, label: '방한·난방용품 시즌' },
  { words: /여름|폭염|휴대용선풍기|넥쿨러|쿨토시|물놀이/, start: 501, end: 831, label: '여름용품 시즌' },
  { words: /신학기|새학기|입학선물/, start: 101, end: 310, label: '새 학기 준비 시기' },
];
const trendLabels = { new: '새 검색 수요', rising: '검색 수요 상승', 'season-soon': '작년 추이상 시즌 임박', steady: '꾸준한 검색 수요', cooling: '검색 수요 하락', 'past-peak': '검색 정점 지남' };

function seasonAt(query, now) {
  const rules = seasonal.filter(rule => rule.words.test(query));
  if (rules.length !== 1) return null;
  const { start, end, label } = rules[0];
  const date = new Date(now + 9 * 3_600_000);
  const day = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  return { active: start <= end ? start <= day && day <= end : day >= start || day <= end, label };
}

function fresh(at, now, duration) {
  const ms = typeof at === 'number' ? at : Date.parse(at);
  return Number.isFinite(ms) && now >= ms && now - ms <= duration;
}

export function purchasePriority(candidate, item, context, evidence, recommendation) {
  const { now, collectedAt, failed, enrich } = context;
  const key = enrichKey(candidate.query);
  const name = enrichKey(item.name || item.keyword);
  const words = candidate.query.toLowerCase().replace(commercial, ' ').match(/[가-힣a-z0-9]+/g) || [];
  const modelTokens = candidate.query.toLowerCase().match(/[a-z0-9]+/g) || [];
  const productTokens = String(item.name || item.keyword || '').toLowerCase().match(/[a-z0-9]+/g) || [];
  const matches = words.length > 0 && words.every(word => name.includes(word))
    && modelTokens.every(token => productTokens.includes(token));
  const buying = candidate.query.match(commercial);
  const intent = buying ? '구매 전 ' + buying[0] : '상품명 검색';
  const top = evidence?.serpTop;
  const crowded = evidence?.source === 'naver-searchad+blog-search' && enrichKey(evidence.serpQuery) === key
    && Number.isInteger(top?.sampled) && Number.isInteger(top?.exact) && top.exact >= 6 && top.exact <= top.sampled;
  const priority = (tier, label) => ({ tier, label, intent, buying: Boolean(buying), crowded });
  if (afterPurchase.test(key)) return { tier: 3, label: '구매 후 정보 탐색', intent: '사용·관리 검색', buying: false };
  const crowdOnly = crowded && recommendation?.reasons?.length === 1 && recommendation.reasons[0] === 'competition-saturated';
  if (!matches || (recommendation?.status === 'excluded' && enrichKey(recommendation.query) === key && !crowdOnly))
    return priority(3, '상품 일치 또는 검색 경쟁 재확인');
  if (evidence && evidence.source !== 'naver-searchad+blog-search') return priority(3, '검색 근거 재확인');
  if (failed || !fresh(collectedAt, now, 2 * DAY)) return priority(2, '최근 상품 목록 확인 필요');
  const measuredAt = evidence ? evidence.measuredAt : context.measuredAt;
  if (!fresh(measuredAt, now, 2 * DAY)) return priority(2, '검색량·문서수 갱신 필요');
  const demand = enrich?.get(key)?.demand;
  // DataLab dates identify the Monday of a completed week, in Korean time.
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(demand?.asOf || '') && fresh(demand.asOf + 'T00:00:00+09:00', now, 14 * DAY);
  const verdict = dated ? demand.verdict : null;
  if (verdict === 'cooling' || verdict === 'past-peak') return priority(3, trendLabels[verdict]);
  if (['rising', 'new', 'season-soon'].includes(verdict)) return priority(0, trendLabels[verdict]);
  const season = seasonAt(key, now);
  if (season) return priority(season.active ? 0 : 3, season.active ? season.label + ' · 달력 기준' : '현재 비시즌 · 달력 기준');
  if (verdict === 'steady') return priority(1, trendLabels.steady);
  return priority(2, '최근 검색 추이 미확인');
}
