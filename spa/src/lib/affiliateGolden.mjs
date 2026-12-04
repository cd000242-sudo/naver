/*
 * 제휴 황금키워드 줄 세우기 · 카테고리 분류(2026-10-29).
 *
 * 사장님 "제휴황금키워드 또 반대로했네 문서수가 낮고 검색량이 높은 순이라니까" —
 * 그동안 수요(검색량)가 먼저였고 검색량÷문서수는 '참고값'으로 표시만 했다. 그래서 검색량은 크지만
 * 문서가 훨씬 많은 자리(드리미 로봇청소기 24,700 / 44,383)가 위에 섰다.
 * 이제 문서수 ÷ 검색량이 순서와 등급을 정한다(아래 황금 판정). 검색량 하한 미만은 문서가 적어도 황금이 아니다 —
 * 문서 1개짜리 상품명이 1등이 되는 옛 사고(2026-09-16)를 되풀이하지 않는다.
 *
 * "카테고리별로 분류해서 황금키워드를 찾아줘야지" — 분류는 실측 출처가 먼저다
 * (브랜드커넥트 쇼핑 분류 번호 · 쿠팡 베스트셀러 분류). 둘 다 없으면 상품명 낱말로 가르고,
 * 어느 규칙에도 안 맞으면 지어내지 않고 '기타'로 둔다.
 */

import { purchasePriority } from './affiliatePurchasePriority.mjs';
import { enrichKey } from './keywordEnrich.mjs';

/** 기존 제휴 판의 수요 하한(compareSeat 의 월 100)과 같다 — 등급 A 하한과도 같다. */
export const AFFILIATE_GOLDEN_MIN_VOLUME = 100;

/*
 * 황금 판정(2026-10-29 2차, 사장님 "여전히 검색비율이 낮네요 문서비율이 높구요 반대가 되어야 한다니까요" + keywordmaster.org 명세서).
 * 1차는 줄만 바꿨고 문서가 검색보다 많은 상품도 다 보여 줬다 — 실측 280개 중 황금(문서 < 검색)은 7개뿐이라 목록 대부분이 그 반대였다.
 * 이제 문서수 ÷ 검색량(낮을수록 좋음, keywordmaster 와 같은 방향)으로 등급을 매기고, 1.0 미만만 황금이다.
 * keywordmaster 는 A · B 에 검색량 하한이 없어 월 10회짜리도 추천이 된다 — LEWORD 는 검색량 100 하한을 지킨다.
 */
const GRADES = [['S', 0.3, 500], ['A', 0.7, AFFILIATE_GOLDEN_MIN_VOLUME], ['B', 1.0, AFFILIATE_GOLDEN_MIN_VOLUME]];

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

function pair(query, volume, docs) {
  const v = num(volume);
  const d = num(docs);
  // 문서수 0 은 안 잰 값으로 본다 — 수집 실패가 0으로 찍혀 비율 무한대로 1등이 되는 함정(선점 판정의 문서수 0 차단과 같다).
  const measured = v !== null && v > 0 && Boolean(d);
  const docRatio = measured ? d / v : null;
  const grade = docRatio === null ? null : (GRADES.find(([, max, minVolume]) => docRatio < max && v >= minVolume) || [null])[0];
  return { query: String(query || ''), volume: v, docs: d, ratio: measured ? v / d : null, docRatio, grade, golden: grade !== null };
}

/**
 * 이 상품의 황금 검색어. 잰 후보(추천 판정이 고른 말 · 니즈 · 상품명 · 근거 · 자리 잰 확장어) 중
 * 황금인 것이 있으면 문서÷검색이 가장 낮은 말. 없으면 추천 판정이 고른 말 → 니즈 → 상품명의 숫자를 그대로 보여 준다.
 */
export function goldenOf(item = {}, recommendation = null, context = null) {
  const fromRec = recommendation ? pair(recommendation.query, recommendation.demand?.monthlySearches, recommendation.competition?.documentCount) : null;
  const need = pair(item.needKeyword, item.needVolume, item.needDocs);
  const product = pair(item.keyword || item.name, item.searchVolume, item.documentCount);
  const records = Array.isArray(item.keywordEvidence) ? item.keywordEvidence : [];
  const evidence = records.map((e) => pair(e?.query, e?.monthlySearches, e?.documentCount));
  const slotRows = Array.isArray(item.slots) ? item.slots : [];
  const slots = slotRows.map((s) => pair(s?.keyword, s?.volume, s?.documentCount));
  const candidates = [fromRec, item.needKeyword ? need : null, product, ...evidence, ...slots].filter((c) => c && c.query);
  const observations = new Map();
  const datedSlots = slotRows.filter(s => s?.measuredAt).map(s => ({
    query: s.keyword, monthlySearches: s.volume, documentCount: s.documentCount,
    source: 'naver-searchad+blog-search', measuredAt: s.measuredAt,
  }));
  for (const entry of [...records, ...datedSlots]) {
    if (!entry?.query) continue;
    const key = enrichKey(entry.query);
    const prev = observations.get(key);
    const previousTime = Date.parse(prev?.measuredAt);
    if (!prev || (Number.isFinite(Date.parse(entry.measuredAt)) && (!Number.isFinite(previousTime) || Date.parse(entry.measuredAt) > previousTime))) {
      observations.set(key, entry);
    }
  }
  const ranked = context ? candidates.map(candidate => {
    const record = observations.get(enrichKey(candidate.query));
    const measured = record ? pair(record.query, record.monthlySearches, record.documentCount) : candidate;
    return { ...measured, priority: purchasePriority(measured, item, context, record, recommendation) };
  }) : candidates;
  const best = ranked.filter((c) => c.golden).sort(compareGolden)[0];
  if (best) return best;
  const shown = ranked.find((c) => c.docRatio !== null);
  if (shown) return shown;
  return ranked[0] || product;
}

const tier = (g) => (g.golden ? 0 : g.docRatio === null ? 3 : (g.volume ?? 0) >= AFFILIATE_GOLDEN_MIN_VOLUME ? 1 : 2);

/** 황금 먼저 → 문서÷검색 낮은 순(검색량은 많고 문서는 적은 순) → 같으면 검색량 큰 순. 수치 없는 것은 맨 뒤. */
export function compareGolden(a, b) {
  return tier(a) - tier(b)
    || (a.priority?.tier ?? 2) - (b.priority?.tier ?? 2)
    || Number(Boolean(a.priority?.crowded)) - Number(Boolean(b.priority?.crowded))
    || Number(Boolean(b.priority?.buying)) - Number(Boolean(a.priority?.buying))
    || (a.golden && b.golden && a.priority && b.priority ? opportunity(b) - opportunity(a) : 0)
    || (a.docRatio ?? Infinity) - (b.docRatio ?? Infinity)
    || (b.volume ?? -1) - (a.volume ?? -1);
}

// 같은 시기·의도에서는 수요와 검색÷문서가 모두 커질 때 우선순위가 올라간다.
function opportunity(golden) {
  return Math.log2(1 + golden.volume / AFFILIATE_GOLDEN_MIN_VOLUME) * Math.log2(1 + golden.ratio);
}

/** 네이버 쇼핑 대분류 번호(브랜드커넥트 shoppingCategory) → 통일 분류. */
const NAVER_SHOPPING = {
  50000000: '패션', 50000001: '패션', 50000002: '뷰티', 50000003: '가전디지털', 50000004: '가구/인테리어',
  50000005: '출산/육아', 50000006: '식품', 50000007: '스포츠/레저', 50000008: '생활용품', 50000009: '기타',
};

/** 쿠팡 베스트셀러 분류 → 통일 분류. '골드박스 특가'는 판매 구획이라 여기 없다(상품명으로 다시 가른다). */
const COUPANG = {
  여성패션: '패션', 남성패션: '패션', 뷰티: '뷰티', '출산/유아동': '출산/육아', 식품: '식품', 주방용품: '주방용품',
  생활용품: '생활용품', 홈인테리어: '가구/인테리어', 가전디지털: '가전디지털', '스포츠/레저': '스포츠/레저',
  자동차용품: '자동차용품', 반려동물용품: '반려동물', '헬스/건강식품': '건강식품',
};

/*
 * 상품명 낱말 규칙. 순서가 판정이다 — 위에서 먼저 맞은 것이 이긴다.
 * 실데이터(토스 241 · 브랜드커넥트 40)로 순서를 정했다: '아기 가습기' · '펫 청소기'는 가전(육아 · 반려동물보다 위),
 * '효소 클렌저' · '콜라겐 크림'은 뷰티(건강식품보다 위), '신발클리너'는 생활용품(패션보다 위),
 * '이불 정리함'은 인테리어(생활용품보다 위).
 * 낱말 하나가 여러 뜻이면 먼저 가르는 예외(PRE_RULES)로 뺀다 — 캡슐세제 · 쿠션 양말 · 아이스크림 · 마시는 샐러드.
 * 한 글자 낱말(배 · 김 · 감 · 장)은 '배수구' · '배색' 같은 오탐을 내서 넣지 않는다.
 */
const PRE_RULES = [
  ['생활용품', /세제/],
  ['패션', /양말/],
  ['식품', /아이스크림|샐러드/],
];

const NAME_RULES = [
  ['가전디지털', /청소기|이어폰|헤드폰|헤드셋|에어팟|블루투스|충전기|어댑터|보조배터리|노트북|모니터|TV|티비|에어프라이어|전동|마사지기|안마기|가습기|선풍기|써큘레이터|서큘레이터|드라이기|드라이어|고데기|USB|공기청정|제습기|스피커|키보드|마우스|태블릿|스마트워치|밥솥|믹서기|블렌더|커피머신|히터|온풍기|전기|카메라|프린터|케이블|처리기|음처리기|정수기|세정기|디바이스/i],
  ['출산/육아', /유아|아기|베이비|기저귀|분유|젖병|키즈|신생아|임산부|어린이/],
  ['반려동물', /강아지|고양이|애견|애묘|반려|펫|캣|(?<!핫)도그|배변패드/],
  ['뷰티', /(?<!아이스)크림|샴푸|린스|컨디셔너|토닉|바디워시|트리트먼트|세럼|에센스|앰플|선크림|선스틱|로션|토너|클렌징|클렌저|마스크팩|수딩 ?마스크|시카|립밤|립스틱|틴트|마스카라|라이너|펜슬|아이섀도|향수|헤어|쿠션|팩트|파운데이션|비누|핸드크림|데오드란트|네일/],
  ['건강식품', /유산균|프로바이오틱스|비타민|루테인|지아잔틴|오메가|홍삼|콜라겐|영양제|밀크씨슬|칼슘|마그네슘|철분|헛개|글루코사민|프로폴리스|효소|쏘팔메토|캡슐|추출물|알파CD|종근당건강|건강기능/],
  ['주방용품', /냄비|프라이팬|궁중팬|도마|나이프|식도|과도|수세미|밀폐용기|텀블러|그릇|접시|머그|주방|수저|젓가락|국자|뒤집개|보온병|도시락통|채반|다지기|찜기|다이닝/],
  ['가구/인테리어', /스툴|의자|테이블|책상|선반|수납장|정리함|수납함|매트리스|커튼|블라인드|조명|러그|발매트|이불|베개|침구|소파|행거|거울|액자|카페트/],
  ['자동차용품', /차량용|자동차|블랙박스|와이퍼|타이어/],
  ['스포츠/레저', /요가|필라테스|등산|캠핑|골프|자전거|덤벨|아령|운동(?!화)|런닝|수영|낚시|텐트|보호대/],
  ['생활용품', /물티슈|티슈|휴지|화장지|섬유유연제|클리너|배수구|브러쉬|브러시|청소솔|스크래퍼|위생|전선|클립|건전지|방향제|탈취|제습제|습기제거|살충|모기|칫솔|치약|가글|면도|생리대|패치|찜질|우산|쓰레기|봉투|지퍼백|행주|옷걸이|바지걸이|옷커버|압축|침대패드|넥쿨러/],
  ['패션', /티셔츠|셔츠|팬티|드로즈|브라(?![우이])|속옷|스니커즈|운동화|구두|슬리퍼|샌들|부츠|신발|자켓|재킷|패딩|점퍼|코트|바지|팬츠|청바지|원피스|스커트|블라우스|(^|[\s,])니트|가디건|후드|맨투맨|가방|백팩|지갑|모자|벨트|레깅스|깔창|장갑|목도리|머플러|스카프|선글라스|잠옷|내복/],
  ['식품', /과자|캔디|사탕|초콜릿|초코|젤리|쿠키|빵|베이글|도넛|떡|약밥|라면|누들|우동|국수|냉면|파스타|브리또|쌀|현미|잡곡|곡물|옥수수|미숫가루|두유|우유|치즈|요거트|요구르트|버터|계란|달걀|구운란|메추리알|고기|삼겹살|목살|한우|소고기|돼지|닭|오리고기|훈제오리|불고기|갈비|족발|미니족|곱창|순대|햄|소시지|비엔나|만두|교자|돈까스|돈가스|치킨|생선|고등어|갈치|연어|민어|아구|새우|꽃게|게장|오징어|문어|낙지|멍게|명란|젓갈|김자반|조미김|구운김|멸치|진미채|건어물|어묵|김치|겉절이|반찬|장조림|국밥|감자탕|추어탕|찌개|전골|곰탕|설렁탕|삼계탕|주먹밥|소스|비빔장|된장|고추장|쌈장|간장|고춧가루|참기름|올리브오일|식용유|설탕|소금|꿀|잼|견과|넛츠|너트|아몬드|호두|피스타치오|과일|사과|신고배|원황배|감귤|오렌지|포도|샤인머스켓|딸기|베리|바나나|두리안|망고|키위|복숭아|수박|참외|고구마|감자|호박|양파|마늘|채소|커피|아메리카노|녹차|레몬차|생강차|주스|즙|음료|워터|생수|탄산|사이다|소다|과채|말랭이|스낵|시리얼|그래놀라|프로틴|단백질|쉐이크|핫도그/],
];

export const AFFILIATE_CATEGORIES = ['식품', '건강식품', '뷰티', '패션', '생활용품', '주방용품', '가전디지털', '가구/인테리어', '출산/육아', '반려동물', '스포츠/레저', '자동차용품', '기타'];

export function affiliateCategory(item = {}) {
  const fromNaver = NAVER_SHOPPING[Number(item.shoppingCategory)];
  if (fromNaver) return fromNaver;
  const fromCoupang = COUPANG[String(item.source || '').trim()];
  if (fromCoupang) return fromCoupang;
  const name = String(item.name || '');
  for (const [category, pattern] of [...PRE_RULES, ...NAME_RULES]) if (pattern.test(name)) return category;
  return '기타';
}

/** 카테고리별 개수와 그 안의 1위(compareGolden 기준) — 개수 많은 순, '기타'는 맨 뒤. */
export function summarizeCategories(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const list = groups.get(entry.category) || [];
    groups.set(entry.category, [...list, entry.golden]);
  }
  return [...groups.entries()]
    .map(([category, goldens]) => ({ category, count: goldens.length, top: [...goldens].sort(compareGolden)[0] || null }))
    .sort((a, b) => Number(a.category === '기타') - Number(b.category === '기타') || b.count - a.count);
}
