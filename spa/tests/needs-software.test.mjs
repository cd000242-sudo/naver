import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoader } from './helpers/load-ts.mjs';

const load = createLoader();
const { softwareTrades } = load('../../src/lib/softwareNeeds.ts');
const minimum = { software: 8, blogtool: 8, development: 5, automation: 5 };
const all = softwareTrades.flatMap(({ cards }) => cards);

test('four online trades have distinct informational and buying decisions', () => {
  assert.deepEqual(softwareTrades.map(({ id }) => id), Object.keys(minimum));
  for (const { id, cards } of softwareTrades) {
    assert.ok(cards.length >= minimum[id], id);
    assert.deepEqual(new Set(cards.map(({ kind }) => kind)), new Set(['help', 'hire']));
  }
  for (const key of ['title', 'keyword', 'askShop', 'photo']) {
    assert.equal(new Set(all.map((entry) => entry[key])).size, all.length, key);
  }
});

test('the catalog covers software subscriptions and the steps in a blog and video project', () => {
  const titles = (id) => softwareTrades.find((trade) => trade.id === id).cards.map((card) => card.title).join(' ');
  for (const term of ['라이선스', '무료 체험', '요금', '해지', '이전', '설치']) assert.ok(titles('software').includes(term), term);
  for (const term of ['키워드', '초안', '쇼츠', '문의']) assert.ok(titles('blogtool').includes(term), term);
});

test('editorial ideas provide practical instructions without presenting sample queries as evidence', () => {
  for (const card of all) {
    assert.deepEqual(card.quotes, []);
    assert.equal(card.keyword, card.typed[0]);
    assert.ok(new Set(card.typed).size >= 3, card.title);
    assert.ok(new Set(card.tips).size >= 3, card.title);
    assert.ok(card.askShop.endsWith('?'), card.title);
    for (const part of [card.title, card.who, card.trouble, card.fear, card.shop, card.photo, ...card.tips]) {
      assert.ok(part.trim() && card.request.includes(part), card.title);
    }
    assert.ok(card.request.length < 1000, card.title);
    assert.doesNotMatch(card.request, /지식인|자동완성|지역명|동네 업체|노출 보장|undefined/);
  }
});
