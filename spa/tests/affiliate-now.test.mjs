import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { boughtText, categoriesOf, isRising, measuredLabel, parseAffiliateNow, perSale, proofLine, reasonTags, rowLine, spokenAge, withinDays } from '../src/lib/affiliateNow.mjs';
import { createLoader, fakeBrowser, React, restoreBrowser } from './helpers/load-ts.mjs';
import * as affiliate from '../src/lib/affiliateNow.mjs';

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
  assert.deepEqual(reasonTags(row({ up: 1.4, season: '겨울' })), ['최근 7일 검색 지수 +40%', '월 검색량이 문서 수보다 많음', '겨울 철']);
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
  assert.deepEqual(reasonTags(row({ sold: 1069 })), ['첫 화면 상품 구매 합계 1,069건', '월 검색량이 문서 수보다 많음']);
  assert.equal(boughtText({ sold: 608, reviews: 357 }), ' · 구매 608건 · 후기 357개');
  assert.equal(boughtText({ sold: 0, reviews: 5197 }), ' · 후기 5,197개');
  assert.equal(boughtText({ reviews: 0 }), '', 'a file without the number says nothing');
  assert.deepEqual([null, 1.1, 1.2].map((up) => isRising(row({ up }))), [false, false, true]);
  assert.match(rowLine(row({ up: 3.1 })), /^최근 7일 검색 지수 \+210% · 첫 화면/);
  assert.equal(rowLine(row()), proofLine(row()));
});

test('one sale is plain arithmetic', () => {
  assert.equal(perSale(199_000), '5,970원');
});

test('the first screen prioritizes rising searches above document count with a stable order', () => {
  const a = row({ keyword:'첫 추천', volume: 1001, docs: 1000, up: 1.2 });
  const b = row({ keyword:'다음 추천', up: 1.8 });
  const crowded = row({ keyword:'경쟁', docs: 34150, up: 4 });
  const ordinary = row({ keyword:'유지', up: 1.199 });
  const raw = Object.freeze([crowded, a, ordinary, b]);
  assert.deepEqual(affiliate.prioritizeAffiliateRows(raw), [a,b,crowded,ordinary]);
  assert.deepEqual(raw.filter(affiliate.isRisingGolden), [a,b]);
  for (const bad of [{up: Infinity}, {volume: '1010'}, {docs: 0}, {up: '1.2'}, {up:null}]) {
    assert.equal(affiliate.isRisingGolden({...a,...bad}), false);
  }
  assert.equal(affiliate.ratioText(a), '1배 초과');
  assert.equal(affiliate.ratioText(b), '5.06배');
});

test('a second visit sees new affiliate data and failed refreshes can recover', async () => {
  const fetchSaved=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async () => {
    const n=++calls;
    if(n===2)throw Error('offline');
    return {ok:true,json:async()=>({schemaVersion:1,rows:[row({keyword:'항목'+n})]})};
  };
  try {
    const [a,b]=await Promise.all([affiliate.loadAffiliateNow(),affiliate.loadAffiliateNow()]);
    assert.equal(calls,1);
    assert.equal(a,b);
    assert.equal(await affiliate.loadAffiliateNow(),null);
    assert.equal((await affiliate.loadAffiliateNow()).rows[0].keyword,'항목3');
  } finally {globalThis.fetch=fetchSaved;}
});

test('affiliate list shows the exact intersection, and the hero requires a blog seat', () => {
  const data = parseAffiliateNow({schemaVersion:1,builtAt:new Date().toISOString(),rows:[
    row({keyword:'기존 항목',small:{age:1,visitors:50},seats:[{kind:'cafe',age:1}]}),
    row({keyword:'상승 항목',up:1.2,small:{age:1,visitors:79}}),
  ]});
  const render=(name,props={})=>{
    let first=true;
    const hooks={...React,useState(initial){if(!first)return React.useState(initial);first=false;return [data,()=>{}];}};
    const Component=createLoader(hooks)('../../src/components/leword/now/'+name+'.tsx').default;
    return renderToStaticMarkup(createElement(Component,props));
  };
  fakeBrowser();
  try {
    const html=render('AffiliateNow');
    assert.match(html,/상승 황금\s*<b>1<\/b>/);
    assert.match(html,/<h2>상승 항목<\/h2>/);
    assert.match(html,/5.06배/);
    const hero=render('LewordHero',{masked:true,action:()=>null});
    assert.match(hero,/79명/);
    assert.doesNotMatch(hero,/상승 항목/);
    data.builtAt=new Date(Date.now()-37*3600000).toISOString();
    assert.doesNotMatch(render('AffiliateNow'),/상승 황금/);
    assert.equal(render('LewordHero',{masked:true,action:()=>null}),'');
  } finally {restoreBrowser();}
});

test('refresh ignores hidden pages, keeps the previous result on network errors and stops on unmount',async()=>{
  const states=[];
  let start, tick, visible, timerCleared=false;
  const hooks={...React,useState(initial){
    const i=states.push(initial)-1;
    return [initial,value=>{states[i]=typeof value==='function'?value(states[i]):value;}];
  },useEffect(fn){start=fn;}};
  const previous={window:globalThis.window,document:globalThis.document,fetch:globalThis.fetch};
  try {
    globalThis.window={setInterval(fn,delay){tick=fn;assert.equal(delay,300000);return 1;},clearInterval(id){timerCleared=id===1;}};
    globalThis.document={hidden:true,addEventListener(_,fn){visible=fn;},removeEventListener(_,fn){if(fn===visible)visible=null;}};
    let calls=0;
    globalThis.fetch=async()=>{const n=++calls;return {ok:n!==2,json:async()=>({schemaVersion:1,rows:[row({keyword:'자료'+n})]})};};
    createLoader(hooks)('../../src/components/leword/now/useAffiliateNow.ts').useAffiliateNow();
    const stop=start();
    await tick();
    assert.equal(calls,0);
    document.hidden=false;
    await visible();
    assert.equal(states[0].rows[0].keyword,'자료1');
    await tick();
    assert.equal(states[1],true);
    assert.equal(states[0].rows[0].keyword,'자료1');
    await tick();
    assert.equal(states[0].rows[0].keyword,'자료3');
    assert.equal(states[1],false);
    const pending=tick();
    stop();
    await pending;
    assert.equal(states[0].rows[0].keyword,'자료3');
    assert.equal(visible,null);
    assert.ok(timerCleared);
  } finally { Object.assign(globalThis,previous); }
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
