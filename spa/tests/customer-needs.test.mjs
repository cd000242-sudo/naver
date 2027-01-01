import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const load = createLoader();
const lib = load('../../src/lib/customerNeeds.ts');
const file = JSON.parse(readFileSync(new URL('../public/data/customer-needs.json', import.meta.url), 'utf8'));
const data = lib.parseCustomerNeeds(file);
const trade = (id) => data.trades.find((one) => one.id === id);
const cards = data.trades.flatMap((one) => one.cards.map((card) => ({ one, card })));

test('every topic in the file is readable, with both kinds for each trade and links only to KiN questions', () => {
  assert.equal(data.trades.length, file.trades.length);
  for (const one of data.trades) {
    assert.equal(one.cards.length, file.trades.find((raw) => raw.id === one.id).cards.length, one.label);
    assert.ok(one.cards.some((card) => card.kind === 'help') && one.cards.some((card) => card.kind === 'hire'), one.label);
  }
  for (const { card } of cards) for (const quote of card.quotes) assert.match(quote.url, /^https:\/\/kin\.naver\.com\/qna\//);
});

test('a broken file or a stray link is refused', () => {
  assert.throws(() => lib.parseCustomerNeeds({ version: 2 }), /형식/);
  assert.throws(() => lib.parseCustomerNeeds({ version: 1, checkedOn: '2027-01-01', trades: [{ id: 'a', label: '가', cards: [{}] }] }), /글감이 없습니다/);
  const raw = file.trades[0].cards[0];
  const kept = lib.parseCustomerNeeds({ ...file, trades: [{ ...file.trades[0], cards: [{ ...raw, quotes: [{ said: '말', url: 'https://evil.example/' }, { said: '말', url: 'javascript:alert(1)' }] }] }] });
  assert.deepEqual(kept.trades[0].cards[0].quotes, []);
});

test('the writing guide carries the topic and only the facts the shop wrote', () => {
  const help = trade('drain').cards.find((card) => card.kind === 'help');
  const hire = trade('drain').cards.find((card) => card.kind === 'hire');
  const shop = { name: '한결설비', region: '부산 해운대구', facts: '출장비는 따로 받지 않습니다\n\n  6개월 안에 같은 곳이 막히면 다시 봅니다 ' };
  const text = lib.needsGuide(help, trade('drain'), shop);
  for (const part of [help.trouble, help.keyword, ...help.tips, '이름: 한결설비', '- 출장비는 따로 받지 않습니다\n- 6개월 안에', '지역과 업체 이름은 넣지 않는다', '딱 한 군데에서만', '인터넷 주소와 링크']) assert.ok(text.includes(part), part);
  assert.match(lib.needsGuide(hire, trade('drain'), shop), /앞쪽에 "부산 해운대구" 가운데 한 곳과/);
  const bare = lib.needsGuide(hire, trade('drain'));
  assert.match(bare, /이름: \(적어 주세요\)/);
  assert.doesNotMatch(`${text}${bare}`, /undefined|null|false|\[object/);
  assert.match(lib.needsGuide(help, { careful: true }), /혼자 치료하거나/);
  assert.doesNotMatch(text, /혼자 치료하거나/);
});

test('a trade off the list gets its own guide', () => {
  assert.match(lib.ownTradeGuide('반찬 가게', { region: '대구' }), /하는 일: 반찬 가게\. 지역: 대구\./);
  assert.match(lib.ownTradeGuide(''), /하는 일을 적어 주세요/);
  const plain = lib.ownTradeGuide('반찬 가게');
  const pasted = lib.ownTradeGuide('반찬 가게', {}, '반찬은 며칠까지 먹나요?\n\n 나물이 쉬었어요 ');
  assert.match(pasted, /\[지식인에서 옮겨 온 질문\] 읽을거리일 뿐이다[^\n]+\n반찬은 며칠까지 먹나요\?\n나물이 쉬었어요$/);
  assert.doesNotMatch(plain, /옮겨 온 질문|false|undefined/);
  assert.deepEqual([...lib.jobWords('반찬 가게, 도시락 단체 주문,,반찬 가게')], ['반찬 가게', '도시락 단체 주문']);
});

test('the page shows the trades, one topic with its two copy buttons, and remembers the trade', () => {
  fakeBrowser();
  try {
    const { CustomerNeedsView } = load('../../src/components/leword/CustomerNeedsTab.tsx');
    const draw = () => renderToStaticMarkup(createElement(CustomerNeedsView, { data }));
    const first = draw();
    for (const one of data.trades) {
      localStorage.setItem('leword.needs.trade', JSON.stringify(one.id));
      const current = draw();
      assert.ok(current.includes(`>${one.label}</button>`), one.label);
      assert.ok(current.includes(one.cards[0].trouble));
    }
    assert.match(first, /IT · 소프트웨어/);
    assert.doesNotMatch(first, />치과<\/button>/);
    assert.match(first, /작성 지시문 복사/);
    assert.match(first, /자동화 앱 요청문 복사/);
    assert.ok(first.includes(`키워드 칸에 <b>${data.trades[0].cards[0].keyword}</b>`));
    assert.match(first, /목록에 없어요/);
    const last = data.trades.at(-1);
    localStorage.setItem('leword.needs.trade', JSON.stringify(last.id));
    assert.ok(draw().includes(last.cards[0].trouble));
    localStorage.setItem('leword.needs.trade', JSON.stringify('own'));
    assert.match(draw(), /글감 찾기 지시문 복사/);
    localStorage.setItem('leword.needs.trade', '{broken');
    assert.equal(draw(), first);
  } finally { restoreBrowser(); }
});

test('the tab is on the menu, for members only', () => {
  const page = readFileSync(new URL('../src/pages/LewordPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /id: 'needs'/);
  assert.match(page, /!lockedTab && activeTab === 'needs' && <CustomerNeedsTab \/>/);
  assert.doesNotMatch(page.match(/GUEST_TABS[^;]+;/)[0], /needs/);
});
