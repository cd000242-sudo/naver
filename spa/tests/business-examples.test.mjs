import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';

const load = createLoader();
const { businessExamples } = load('../../src/lib/businessExamples.ts');
const { parseCustomerNeeds } = load('../../src/lib/customerNeeds.ts');
const ids = 'restaurant cafe catering hair beauty pet stay photo flower online marketing factory estate repair class laundry'.split(' ');

test('editorial examples cover the requested trades and survive the same validation as downloaded topics', () => {
  assert.deepEqual(businessExamples.map(trade => trade.id).sort(), [...ids].sort());
  const data = parseCustomerNeeds({ version: 1, checkedOn: '2027-01-01', trades: businessExamples });
  assert.deepEqual(data.trades, businessExamples);
  assert.ok(businessExamples.find(trade => trade.id === 'estate').careful);
});

test('each trade helps both the undecided reader and a customer ready to contact a shop', () => {
  for (const trade of businessExamples) {
    assert.ok(trade.cards.length >= 3, trade.label);
    assert.deepEqual(new Set(trade.cards.map(card => card.kind)), new Set(['hire', 'help']), trade.label);
    assert.equal(new Set(trade.cards.map(card => card.keyword)).size, trade.cards.length, trade.label);
  }
});

test('no simulated quotes or promises, distinct evidence and business-specific instructions on every card', () => {
  const cards = businessExamples.flatMap(trade => trade.cards);
  for (const field of ['title', 'askShop', 'photo']) {
    assert.equal(new Set(cards.map(card => card[field])).size, cards.length, field);
  }
  for (const card of cards) {
    assert.deepEqual(card.quotes, []);
    assert.equal(card.typed[0], card.keyword);
    assert.ok(new Set(card.typed).size >= 2, card.title);
    assert.ok(new Set(card.tips).size >= 3, card.title);
    for (const part of [card.trouble, card.title, card.who, card.fear, card.askShop, card.photo, ...card.tips]) {
      assert.ok(part.trim() && card.request.includes(part), part);
    }
    assert.match(card.askShop, /[?]$/);
    assert.ok(card.shop.trim());
    assert.doesNotMatch(card.request, /undefined|\[object|무조건|100%|상위 노출 보장/);
  }
});
