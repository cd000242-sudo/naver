import test from 'node:test';
import assert from 'node:assert/strict';
import { compareGolden, goldenOf } from '../src/lib/affiliateGolden.mjs';
import { enrichKey } from '../src/lib/keywordEnrich.mjs';

const today = '2026-12-04';
const now = Date.parse(today + 'T09:00:00+09:00');
const collectedAt = new Date(now - 3_600_000).toISOString();
const options = (entries = [], overrides = {}) => ({
  now, collectedAt, measuredAt: collectedAt, ...overrides,
  enrich: new Map(entries.map(([query, verdict, asOf = today]) =>
    [enrichKey(query), { query, demand: { verdict, asOf } }])),
});
const product = (keyword, searchVolume = 3000, documentCount = 300) =>
  ({ keyword, name: keyword, searchVolume, documentCount });
const rank = (item, entries, overrides) => goldenOf(item, null, options(entries, overrides));

test('이번 주 같은 검색어의 신규·상승·시즌 임박 신호가 있는 황금 상품을 먼저 보여 준다', () => {
  const item = product('무선 청소기');
  for (const hot of ['new', 'rising', 'season-soon']) {
    const rising = rank(item, [[item.keyword, hot]]);
    const steady = rank(item, [[item.keyword, 'steady']]);
    const unknown = rank(item, []);
    const cooling = rank(item, [[item.keyword, 'cooling']]);
    const actual = [cooling, steady, unknown, rising].sort(compareGolden);
    assert.deepEqual(actual.map(row => row.priority.tier), [0, 1, 2, 3]);
    assert.equal(actual[0], rising);
  }
});

test('상승 신호가 있어도 문서가 검색보다 많거나 같거나 미측정이면 황금 상품을 앞설 수 없다', () => {
  const item = product('블루투스 스피커');
  const good = rank(item, []);
  for (const docs of [3000, 18000, 0, null]) {
    const crowded = rank({ ...item, documentCount: docs }, [[item.keyword, 'rising']]);
    assert.equal(crowded.golden, false);
    assert.equal([crowded, good].sort(compareGolden)[0], good);
  }
});

test('동일 시의성과 구매 의도에서는 검색량이 더 높고 문서수가 더 낮은 상품이 앞선다', () => {
  const item = product('블루투스 스피커');
  const weaker = rank(item, [[item.keyword, 'rising']]);
  const stronger = rank({ ...item, searchVolume: 9000, documentCount: 150 }, [[item.keyword, 'rising']]);
  assert.equal(stronger.ratio, 60);
  assert.equal([weaker, stronger].sort(compareGolden)[0], stronger);
});

test('같은 상품에서 세척법의 비율이 더 좋아도 구매 비교 검색어의 상승이 확인되면 그 검색어를 고른다', () => {
  const item = {
    ...product('무선 청소기 비교'), name: '무선 청소기',
    slots: [{ keyword: '무선 청소기 세척 방법', volume: 10000, documentCount: 10 }],
  };
  const entries = [[item.keyword, 'rising'], [item.slots[0].keyword, 'rising']];
  assert.equal(rank(item, entries).query, item.keyword);
  assert.equal(rank(product(item.slots[0].keyword), entries).priority.tier, 3);
});

test('다른 검색어의 추이·오래된 추이·실패한 수집은 오늘의 상승 근거가 될 수 없다', () => {
  const item = product('블루투스 스피커');
  for (const entry of [
    rank(item, [['무선 청소기', 'rising']]),
    rank(item, [[item.keyword, 'rising', '2026-09-01']]),
    rank(item, [[item.keyword, 'rising', '']]),
    rank(item, [[item.keyword, 'rising', '2027-01-01']]),
    rank(item, [[item.keyword, 'rising']], { collectedAt: '2026-09-01T00:00:00Z' }),
    rank(item, [[item.keyword, 'rising']], { failed: true }),
  ]) assert.notEqual(entry.priority.tier, 0);
});

test('12월에는 명확한 겨울 상품이 비수기 여름 상품보다 먼저다', () => {
  const winter = rank(product('겨울 방한장갑'), []);
  const summer = rank(product('여름 휴대용 선풍기', 12000, 30), []);
  assert.equal(winter.priority.tier, 0);
  assert.equal(summer.priority.tier, 3);
  assert.equal([summer, winter].sort(compareGolden)[0], winter);
});

test('이번 주 실측이 정점 통과를 보이면 겨울 상품도 지금 추천으로 승격하지 않는다', () => {
  const item = product('겨울 방한장갑');
  const pastPeak = rank(item, [[item.keyword, 'past-peak']]);
  assert.equal(pastPeak.priority.tier, 3);
});

test('상품 수집이 오늘이어도 검색량·문서수 실측 시각이 없거나 오래됐으면 재확인이 필요하다', () => {
  const item = product('블루투스 스피커');
  for (const measuredAt of [undefined, null, '2026-09-01T00:00:00Z']) {
    assert.equal(rank(item, [[item.keyword, 'rising']], { measuredAt }).priority.tier, 2);
  }
});

function observation(query, monthlySearches, documentCount, measuredAt) {
  return { source: 'naver-searchad+blog-search', query, serpQuery: query, monthlySearches, documentCount, measuredAt };
}

test('브랜드 검색 결과에 같은 브랜드가 많아도 적기와 황금비율을 충족하면 경쟁을 표시하고 덜 붐비는 상품 다음에 둔다', () => {
  const item = product('아누아 세럼', 26310, 16426);
  const evidence = { ...observation(item.keyword, 26310, 16426, collectedAt), serpTop: { sampled: 10, exact: 10 } };
  const opts = options([[item.keyword, 'season-soon']]);
  const excluded = { status: 'excluded', query: item.keyword, reasons: ['competition-saturated'] };
  const crowded = goldenOf({ ...item, keywordEvidence: [evidence] }, excluded, opts);
  const open = goldenOf({ ...item, keywordEvidence: [{ ...evidence, serpTop: { sampled: 10, exact: 2 } }] }, null, opts);
  assert.equal(crowded.priority.tier, 0);
  assert.equal(crowded.priority.crowded, true);
  assert.equal([crowded, open].sort(compareGolden)[0], open);
  assert.notEqual(goldenOf({ ...item, keywordEvidence: [evidence] }, { ...excluded, reasons: ['competition-saturated', 'product-intent-mismatch'] }, opts).priority.tier, 0);
});

test('최신 동일 검색어 실측값이 비면 과거 상품명 수치로 황금을 복구하지 않는다', () => {
  const item = product('블루투스 스피커');
  const old = observation(item.keyword, 3000, 300, '2026-12-02T00:00:00Z');
  const latest = observation(item.keyword, null, null, collectedAt);
  const result = rank({ ...item, keywordEvidence: [old, latest] }, [[item.keyword, 'rising']]);
  assert.equal(result.golden, false);
  assert.equal(result.ratio, null);
});

test('모델명 X55의 상승 수요로 별개 모델 X55V를 적기 상품으로 올리지 않는다', () => {
  const item = { ...product('스피커 X55'), name: '스피커 X55V' };
  assert.notEqual(rank(item, [[item.keyword, 'rising']]).priority.tier, 0);
});

test('동일 검색어에 날짜가 잘못된 관측과 최근 실측이 섞이면 입력 순서에 관계없이 최근 실측을 사용한다', () => {
  const item = product('블루투스 스피커');
  const undated = observation(item.keyword, 150, 3, '잘못된 날짜');
  const latest = observation(item.keyword, 4200, 700, collectedAt);
  for (const keywordEvidence of [[undated, latest], [latest, undated]]) {
    const result = rank({ ...item, keywordEvidence }, [[item.keyword, 'rising']]);
    assert.deepEqual([result.volume, result.docs, result.priority.tier], [4200, 700, 0]);
  }
});
