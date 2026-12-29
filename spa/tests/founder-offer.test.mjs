// 올인원 100명 한정 (2026-12-29 사장님): 첫 결제 25만 원 → 30일마다 2만 원, 부가세 포함.
// The Apps Script server (FounderOffer.js) keeps the same figures and consent words; a change here alone is refused there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {React, createLoader} from './helpers/load-ts.mjs';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const load = createLoader();
const {FOUNDER} = load('../../src/lib/founderOffer.ts');
const {applyStoreOverrides, sellableProducts} = load('../../src/lib/productCatalog.ts');
const at = (loader, path) => loader(path).default;
const render = (comp, props = {}) => renderToStaticMarkup(React.createElement(StaticRouter, {location: '/pricing'}, React.createElement(comp, props)));
/** The same screens with a server answer already in: React's first state is replaced for the seat hook only. */
function withSeats(seats) {
    const hooks = {...React, useState: initial => React.useState(initial && typeof initial === 'object' && 'open' in initial && 'left' in initial ? seats : initial)};
    return createLoader(hooks);
}

test('the figures and the consent words are the agreed ones', () => {
    assert.deepEqual({...FOUNDER}, {productId: 'all100-monthly', rowId: 'store:all100-monthly@ALL', name: '올인원 100명 한정', first: 250000, monthly: 20000,
        seats: 100, days: 30, consent: 'founder-250000-20000-v1', backConsent: 'founder-back-20000-v1'});
    assert.ok(!sellableProducts().some(product => product.id.startsWith('all100')), 'never on the ordinary shelf: bank transfer and one-time payment must not reach it');
});

test('the offer says what is paid today, what is paid monthly and what is inside', () => {
    const html = render(at(load, '../../src/components/store/FounderOffer.tsx'));
    for (const text of ['100명 한정', '250,000', '20,000', '첫 달 이용료 포함', '30일마다', '부가세 포함', 'Better Life Naver', 'Leadernam Orbit', 'LEWORD', 'LDB 워커', '유료 전자책 2권']) assert.ok(html.includes(text), text);
    assert.doesNotMatch(html, /강의|시크릿|남은 자리/, 'classes are not included, and an unknown seat count is not shown');
});

test('seats: a small number left is shown, a full offer cannot be started', () => {
    const few = render(at(withSeats({open: true, left: 7}), '../../src/components/store/FounderOffer.tsx'));
    assert.match(few, /남은 자리 7/);
    const full = render(at(withSeats({open: false, left: 0}), '../../src/components/store/FounderOffer.tsx'));
    assert.match(full, /마감/);
    assert.match(full, /<button[^>]*disabled=""[^>]*>100명이 모두 찼습니다/);
    assert.doesNotMatch(full, /남은 자리/);
    const card = render(at(withSeats({open: false, left: 0}), '../../src/components/products/LdbStoreCard.tsx'));
    assert.doesNotMatch(card, /100명 한정|250,000/);
});

test('LDB 워커 on /pricing: real screen, three ways in, catalogue prices, nothing sold on its own', () => {
    const Card = at(load, '../../src/components/products/LdbStoreCard.tsx');
    const html = render(Card);
    for (const text of ['/images/ldb-worker/studio.jpg', '100명 한정', '250,000', '올인원 1년', '500,000', '올인원 영구제', '2,000,000', '부가세 별도', '따로 팔지는 않습니다', 'href="/ldb-worker"']) assert.ok(html.includes(text), text);
    assert.match(render(Card, {catalog: applyStoreOverrides({all: {prices: {yearly: 490000}}})}), /490,000/);
    assert.doesNotMatch(render(Card, {catalog: applyStoreOverrides({all: {status: 'off'}})}), /500,000|2,000,000/);
});

test('/pricing order: offer above the shelf, then LDB 워커, e-books and the questions as the very last thing', () => {
    const page = read('../src/pages/PricingPage.tsx');
    const order = ['lead={<FounderOffer />}', '<LdbStoreCard ', '<EbookOffer ', '<StoreQuestions />'].map(part => page.indexOf(part));
    assert.ok(order.every((place, index) => place > (index ? order[index - 1] : 0)), order.join());
    assert.doesNotMatch(page.slice(order[3] + 20, page.indexOf('</section>', order[3])), /<[A-Z]/, 'no component after the questions');
    assert.doesNotMatch(page, /notes=\{|자주 묻는 질문/, 'the questions are not in the shelf any more');
    const shelf = read('../src/components/store/ProductStore.tsx');
    const places = ['className="st-head"', '{lead}', 'className="st-terms"', 'className={`st-grid'].map(part => shelf.indexOf(part));
    assert.ok(places.every((place, index) => place > (index ? places[index - 1] : 0)), 'the term buttons stay next to the shelf they change: ' + places.join());
    const html = render(at(load, '../../src/components/store/StoreQuestions.tsx'));
    for (const text of ['결제 전 자주 묻는 질문', '100명 한정', 'LEWORD 월 구독', '19,900원', '환불이 정말 가능한가요', 'href="/refund"', 'href="/terms"', 'href="/privacy"']) assert.ok(html.includes(text), text);
});

test('the payment window states both amounts and asks the server with the founder consent', () => {
    const source = read('../src/components/store/FounderPayDialog.tsx');
    assert.match(source, /productId:FOUNDER\.productId,amount:FOUNDER\.first,version:FOUNDER\.consent/);
    assert.match(source, /disabled=\{!agreed\|\|busy\}/);
    assert.match(source, /바로 \{won\(FOUNDER\.first\)\}원을 결제하고, 30일 뒤부터 해지 전까지 30일마다 \{won\(FOUNDER\.monthly\)\}원을 자동결제/);
});

const script = read('../../payment-page/success.html').match(/<script>([\s\S]*?)<\/script>/)[1];
async function success(params, result) {
    const nodes = new Map(), cache = new Map(), calls = [];
    const node = id => {
        if (!nodes.has(id)) { const names = new Set(['hidden']); nodes.set(id, {id, textContent: '', style: {}, classList: {add: n => names.add(n), remove: n => names.delete(n), contains: n => names.has(n)}, remove() {}}); }
        return nodes.get(id);
    };
    const context = vm.createContext({URLSearchParams, encodeURIComponent, console, setTimeout, clearTimeout,
        window: {location: {search: '?' + new URLSearchParams({customerKey: 'c', authKey: 'a', intent: 'ab'.repeat(32), email: 'mock@example.test', ...params})}},
        sessionStorage: {getItem: key => cache.get(key), setItem: (key, value) => cache.set(key, value)},
        document: {title: '', getElementById: node, querySelector: node, createElement: () => ({remove() {}}), addEventListener() {}, head: {appendChild(tag) {
            const url = new URL(tag.src); calls.push(url.searchParams);
            queueMicrotask(() => context.window[url.searchParams.get('callback')](result));
        }}}});
    vm.runInContext(script, context);
    context.autoSendEmail = () => {};
    await context.main();
    return {calls, node, cache};
}

test('the finished page tells today\'s 250,000 from the monthly 20,000, and a returning member is charged the month only', async () => {
    const base = {ok: true, code: 'TEST-ONLY', amount: 20000, product: '올인원 100명 한정 정기구독', nextPaymentDate: '2027-01-28'};
    const first = await success({productId: 'all100-monthly', consent: 'founder-250000-20000-v1', amount: '250000'}, {...base, paidToday: 250000});
    assert.equal(first.calls.length, 1);
    assert.equal(first.calls[0].get('action'), 'register-billing');
    assert.equal(first.calls[0].get('product'), 'all100-monthly');
    assert.match(first.node('subscription-notice').textContent, /오늘 결제 금액 250,000원.*30일마다 20,000원.*2027-01-28/);
    assert.ok(first.cache.has('lp_founder_' + 'ab'.repeat(32)));
    const back = await success({productId: 'all100-monthly', consent: 'founder-back-20000-v1', amount: '20000'}, {...base, paidToday: 20000});
    assert.match(back.node('subscription-notice').textContent, /^결제 금액 20,000원/);
    assert.match(back.node('license-usage').textContent, /전에 쓰던 코드는 더 이상/);
    for (const consent of ['trial-7d-30d-v1', 'paid-30d-v1', 'resume-30d-v1', '']) {
        const refused = await success({productId: 'all100-monthly', consent, amount: '250000'}, base);
        assert.equal(refused.calls.length, 0, consent + ' never reaches the server');
    }
});
