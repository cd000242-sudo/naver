import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { boughtText, categoriesOf, isRising, measuredLabel, parseAffiliateNow, perSale, proofLine, reasonTags, rowLine, spokenAge, withinDays } from '../src/lib/affiliateNow.mjs';
import { createLoader, fakeBrowser, React, restoreBrowser } from './helpers/load-ts.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const row = (more = {}) => ({
  keyword: '저압냄비', volume: 34_150, docs: 6749, category: '50000008', season: null, seat: 'open', week: 6, up: null, price: 199_000, sold: 0,
  small: null, seats: [{ kind: 'blog', age: 1 }], product: null, ...more,
});

test('an age is said the way people say it', () => {
  assert.deepEqual([0.1, 1, 3.5, 14, 160, 900, null].map(spokenAge), ['오늘', '어제', '3일 전', '2주 전', '5개월 전', '2년 전', '날짜 없음']);
});

test('the sentence only says what was measured', () => {
  assert.equal(proofLine(row({ small: { age: 1, visitors: 90 } })), '하루 90명 오는 블로그가 글을 쓴 지 하루 만에 첫 화면에 올렸습니다.');
  assert.deepEqual([0.4, 1, 6].map(withinDays), ['쓴 그날', '쓴 지 하루 만에', '쓴 지 6일 안에']);
  assert.equal(proofLine(row()), '첫 화면 블로그 글 6개가 이번 주에 쓴 글입니다.');
  assert.match(proofLine(row({ seat: 'narrow', week: 1 })), /자리는 좁습니다/);
  assert.deepEqual(reasonTags(row({ up: 1.4, season: '겨울' })), ['이번 주 검색 40% 늘어남', '찾는 사람이 글보다 많음', '겨울 철']);
  assert.deepEqual(reasonTags(row({ docs: 90_000, up: 0.7 })), [], 'an unmeasured or falling trend is not dressed up');
});

test('상품 후기는 있지만 구매 건수가 비공개인 경우 판매를 단정하지 않는다', () => {
  const data = parseAffiliateNow({ schemaVersion: 1, builtAt: new Date().toISOString(), rows: [
    row({ product: { name: '해창과메기', price: 41000, reviews: 4408, sold: 0 }, keyword: '해창과메기' }),
    row({ keyword: '귤10KG', category: '50000006' }),
  ] });
  let first = true;
  const hooks = { ...React, useState(initial) {
    if (!first) return React.useState(initial);
    first = false;
    return [data, () => {}];
  } };
  fakeBrowser();
  try {
    const Board = createLoader(hooks)('../../src/components/leword/now/AffiliateNow.tsx').default;
    const html = renderToStaticMarkup(createElement(Board, {}));
    assert.match(html, /후기 4,408개/);
    assert.match(html, /구매 건수는 공개된 경우에만/);
    assert.doesNotMatch(html, /실제로 팔리는 상품|구매 0건/);
  } finally { restoreBrowser(); }
});

test('purchases are said only when Naver shows them', () => {
  assert.deepEqual(reasonTags(row({ sold: 1069 })), ['첫 화면 상품 구매 1,069건', '찾는 사람이 글보다 많음']);
  assert.equal(boughtText({ sold: 608, reviews: 357 }), ' · 구매 608건 · 후기 357개');
  assert.equal(boughtText({ sold: 0, reviews: 5197 }), ' · 후기 5,197개');
  assert.equal(boughtText({ reviews: 0 }), '', 'a file without the number says nothing');
  assert.deepEqual([null, 1.1, 1.2].map((up) => isRising(row({ up }))), [false, false, true]);
  assert.match(rowLine(row({ up: 3.1 })), /^이번 주 검색 210% 늘어남 · 첫 화면/);
  assert.equal(rowLine(row()), proofLine(row()));
});

test('one sale is plain arithmetic', () => {
  assert.equal(perSale(199_000), '5,970원');
});

test('the time of measuring is said, and an old list says so', () => {
  const now = Date.parse('2026-12-25T10:00:00+09:00');
  assert.match(measuredLabel('2026-12-25T06:30:00+09:00', now).text, /^오늘 .*6:30에 확인$/);
  assert.equal(measuredLabel('2026-12-25T06:30:00+09:00', now).old, false);
  assert.deepEqual(measuredLabel('2026-12-22T06:30:00+09:00', now), { text: '3일 전에 확인', old: true });
  assert.equal(measuredLabel('', now).old, true);
});

test('a broken file is not an empty list, and the category comes from the products', () => {
  assert.equal(parseAffiliateNow(null), null);
  assert.equal(parseAffiliateNow({ schemaVersion: 1, rows: [] }), null);
  const data = parseAffiliateNow({ schemaVersion: 1, builtAt: 'x', rows: [row(), row({ keyword: '귤10KG', category: '50000006' }), row({ keyword: '감귤', category: '50000006' }), { keyword: '' }] });
  assert.equal(data.rows.length, 3);
  assert.deepEqual(categoriesOf(data.rows), [{ name: '식품', count: 2 }, { name: '생활용품', count: 1 }]);
});

test('the list of today is the first thing on the tab; platform goods are folded and load when opened', () => {
  const tab = read('../src/components/leword/AffiliateTab.tsx');
  assert.ok(tab.indexOf('<AffiliateNow') < tab.indexOf('<details className="nw-old"'));
  assert.match(tab, /goodsOpen && <PlatformGoods/);
});

test('before login the first screen shows the seats but not the search word', () => {
  const hero = read('../src/components/leword/now/LewordHero.tsx');
  assert.match(hero, /mask=\{masked \? hide\(row\.keyword\) : ''\}/);
  assert.match(read('../src/components/auth/LewordGate.tsx'), /<LewordHero masked action/);
  assert.match(hero, /measuredLabel\(data\.builtAt, now\)\.old\) return null/);
  assert.match(read('../src/pages/LewordPage.tsx'), /if \(session\) selectTab\('affiliate'\); else setAuthOpen\(true\)/);
});

test('while the file is on its way the first screen already has its place, so nothing below it jumps', () => {
  fakeBrowser();
  try {
    const load = createLoader();
    const Hero = load('../../src/components/leword/now/LewordHero.tsx').default;
    const html = renderToStaticMarkup(createElement(Hero, { masked: true, action: (count) => createElement('a', { href: '/login' }, `오늘 글감 ${count}개`) }));
    assert.match(html, /^<section class="nw nw-hero is-wait" aria-hidden="true"/, 'the place is held, and a screen reader is not told about it');
    assert.equal((html.match(/<li/g) ?? []).length, 9, 'as many seats as the real phone');
    assert.match(html, /nw-facts[\s\S]*nw-actions/, 'the same parts as the real card');
  } finally { restoreBrowser(); }
  const css = read('../src/components/leword/now/now.css');
  assert.match(css, /\.nw-hero\.is-wait [^{]*\.nw-card-copy[^{]*\{ visibility: hidden; \}/, 'its words and its button can be neither read nor pressed');
});
