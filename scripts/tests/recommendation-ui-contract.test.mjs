import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../../spa/src/' + path, import.meta.url), 'utf8');
test('writing plan cannot promise ranking from exact-title absence', () => {
  const source = read('components/leword/PreemptionPlan.tsx');
  assert.doesNotMatch(source, /제목만 맞추면|그래서 내 글이 올라간다|그 빈자리를 받습니다/);
});
test('only Coupang shows products, through the recommendation gate; the other platforms show no product fallback', () => {
  assert.match(read('components/leword/CoupangBoard.tsx'), /assessAffiliateRecommendation/);
  assert.match(read('components/leword/AffiliateTab.tsx'), /lane === 'coupang' &&/);
  assert.match(read('components/leword/AffiliateTab.tsx'), /lane !== 'coupang' && <LaneWords/);
  assert.doesNotMatch(read('components/leword/LaneWords.tsx'), /CoupangBoard|productNames/);
});
test('unverified generated titles cannot be displayed as measured recommendations', () => {
  assert.doesNotMatch(read('components/leword/CoupangBoard.tsx'), /forgeShoppingTitle/);
});

test('Coupang discovery stays a separate view and does not masquerade as search-qualified writing', () => {
  const source = read('components/leword/CoupangBoard.tsx');
  // 황금 상품이 있으면 검색 추천을, 0개일 때는 수집한 상품 사진을 처음부터 보여 준다.
  assert.match(source, /route === null && qualified\.length === 0/);
  assert.match(source, /entry\.golden\.golden && entry\.recommendation\.status !== 'excluded'/);
  assert.match(source, /onClick=\{\(\) => setRoute\('discovery'\)\}/);
  assert.match(source, /useState<'all' \| 'candidate'>\('all'\)/);
  assert.match(source, /!discoveryMode && <AffiliateTitles/);
  assert.match(source, /discoveryMode && <CoupangDiscoveryBrief/);
  assert.match(source, /<img src=\{row.image \|\|/);
  assert.equal((source.match(/fetchAffiliateBoard\(controller\.signal\)/g) || []).length, 1);
  assert.match(read('lib/keywordApi.ts'), /credentials: 'omit'/);
  assert.match(source, /discovery\.sourceLabel/);
  assert.doesNotMatch(source, /goldboxRank\}위|bestRank.*\}위/);
});
