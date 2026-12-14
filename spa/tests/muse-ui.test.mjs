import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const require = createRequire(import.meta.url);
const code = (id, extra = {}) => ({ id, code: 'ABC123', nickname: '봄날', status: 'active', createdAt: '', updatedAt: '', usedAt: '', isMine: false, ...extra });
function show(extra = {}) {
  fakeBrowser();
  try {
    const View = createLoader()('../../src/components/muse/MuseBoardView.tsx').default;
    const props = { member: false, nickname: '', board: { items: [], ownCode: null, usedCodes: [] }, loading: false, ready: true, error: '', notice: '', busy: '', onReload() {}, onShuffle() {}, onSave() {}, onDelete() {}, onUse() {}, onCopy() {}, ...extra };
    return renderToStaticMarkup(createElement(require('react-router-dom').MemoryRouter, null, createElement(View, props)));
  } finally { restoreBrowser(); }
}

test('guest board offers login return, official link, and does not promise verified rewards', () => {
  const html = show({ board: { items: [code('a')], ownCode: null, usedCodes: [] } });
  assert.match(html, /뮤즈AI 토큰/);
  assert.match(html, /href="\/login\?next=%2Fmuse-tokens"/);
  assert.match(html, /https:\/\/muse.ai\/join/);
  assert.match(html, /AB/);
  assert.doesNotMatch(html, /ABC123|C123/);
  assert.match(html, /실제 혜택/);
  assert.doesNotMatch(html, /지급 완료/);
  assert.doesNotMatch(html, /내 추천코드 등록<\/button>/);
});

test('member has separate copy and use actions; personal used records have undo but no reuse', () => {
  const html = show({ member: true, nickname: '회원님', board: { items: [code('a')], ownCode: null, usedCodes: [code('b', { code: 'XYZ987', usedAt: '2026-12-11T00:00:00Z', status: 'deleted' })] } });
  assert.match(html, /내 추천코드 등록/);
  assert.match(html, /코드 복사/);
  assert.match(html, /사용 완료 표시/);
  assert.match(html, /내가 사용한 코드/);
  assert.match(html, /표시 취소/);
  assert.match(html, /공유 종료/);
  assert.ok(html.indexOf('내가 사용한 코드') > html.indexOf('회원 추천코드'));
});

test('own code is masked with pause/delete controls and no copy, input, or use action', () => {
  const html = show({ member: true, board: { items: [], ownCode: code('me', { isMine: true, status: 'paused' }), usedCodes: [] } });
  assert.match(html, /다시 공유/);
  assert.match(html, /삭제/);
  assert.doesNotMatch(html, /사용 완료 표시<\/button>/);
  assert.doesNotMatch(html, /<input|>코드 복사<\/button>|ABC123|C123/);
  assert.match(html, /AB/);
});

test('untrusted card fields are rendered as text, error retry and empty states remain available', () => {
  const html = show({ error: '연결 실패', board: { items: [code('a', { nickname: '<script>alert(1)</script>' })], ownCode: null, usedCodes: [] } });
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /다시 불러오기/);
  assert.match(show(), /아직 공유된 코드가 없어요/);
  assert.match(show({ loading: true, ready: false }), /불러오는 중/);
});

test('existing paused code has no registration form; registration submit still works', () => {
  const hooks = { useState: initial => [initial, () => {}], useEffect() {} };
  const OwnCode = createLoader(hooks)('../../src/components/muse/MuseOwnCode.tsx').default;
  const forms = node => !node || typeof node !== 'object' ? [] : node.type === 'form' ? [node] : (Array.isArray(node) ? node : [node.props?.children]).flatMap(forms);
  let saves = 0;
  const props = { member: true, nickname: '봄날', busy: '', ready: true, onSave() { saves += 1; }, onDelete() {} };
  const own = OwnCode({ ...props, ownCode: code('mine', { isMine: true, status: 'paused' }) });
  assert.equal(forms(own).length, 0);
  assert.equal(saves, 0);
  const fresh = OwnCode({ ...props, ownCode: null });
  forms(fresh)[0].props.onSubmit({ preventDefault() {} });
  assert.equal(saves, 1);
});

test('shared, used and own cards expose only prefix and a constant mosaic; copy receives the full other code', () => {
  const load = createLoader();
  const Card = load('../../src/components/muse/MuseCodeCard.tsx').default;
  const renderCard = props => renderToStaticMarkup(createElement(require('react-router-dom').MemoryRouter, null, createElement(Card, props)));
  const base = { item: code('a'), member: true, busy: '', onCopy() {}, onUse() {} };
  for (const extra of [{}, { used: true }, { item: code('me', { isMine: true }) }]) {
    const html = renderCard({ ...base, ...extra });
    assert.match(html, /AB/);
    assert.doesNotMatch(html, /ABC123|C123/);
    assert.match(html, /나머지 4자리 숨김/);
  }
  const buttons = node => !node || typeof node !== 'object' ? [] : node.type === 'button' ? [node] : (Array.isArray(node) ? node : [node.props?.children]).flatMap(buttons);
  let copied = '';
  const tree = Card({ ...base, onCopy(value) { copied = value; } });
  buttons(tree).find(button => button.props.children === '코드 복사').props.onClick();
  assert.equal(copied, 'ABC123');
  assert.ok(!buttons(Card({ ...base, item: code('me', { isMine: true }) })).some(button => button.props.children === '코드 복사'));
});

test('failed registration preserves draft, confirmed registration clears it, and deletion returns to an empty form', async () => {
  let draft;
  let dependencies;
  const pending = [];
  const hooks = {
    useState(initial) { if (draft === undefined) draft = initial; return [draft, next => { draft = next; }]; },
    useEffect(effect, deps) { if (!dependencies || deps.some((value, index) => value !== dependencies[index])) { dependencies = deps; pending.push(effect); } },
  };
  const OwnCode = createLoader(hooks)('../../src/components/muse/MuseOwnCode.tsx').default;
  const nodes = (node, type) => !node || typeof node !== 'object' ? [] : node.type === type ? [node] : (Array.isArray(node) ? node : [node.props?.children]).flatMap(child => nodes(child, type));
  let saveSuccess = false;
  const props = { member: true, nickname: '봄날', busy: '', ready: true, ownCode: null, onSave: async () => saveSuccess, onDelete() {} };
  const render = extra => { const result = OwnCode({ ...props, ...extra }); pending.splice(0).forEach(effect => effect()); return result; };
  let tree = render({});
  nodes(tree, 'input')[0].props.onChange({ target: { value: 'xyz987' } });
  tree = render({});
  await nodes(tree, 'form')[0].props.onSubmit({ preventDefault() {} });
  tree = render({});
  assert.equal(nodes(tree, 'input')[0].props.value, 'XYZ987', 'failure/no saved code keeps the entry');
  saveSuccess = true;
  await nodes(tree, 'form')[0].props.onSubmit({ preventDefault() {} });
  tree = render({});
  assert.equal(nodes(tree, 'input')[0].props.value, '', 'successful save clears even when list refresh has not supplied ownCode');
  nodes(tree, 'input')[0].props.onChange({ target: { value: 'xyz987' } });
  tree = render({ ownCode: code('mine', { code: 'XYZ987', isMine: true }) });
  assert.equal(nodes(tree, 'input').length, 0);
  assert.equal(draft, '', 'registration clears component state, not just hides the input');
  tree = render({ ownCode: null });
  tree = render({ ownCode: null });
  assert.equal(nodes(tree, 'input')[0].props.value, '');
});

test('own code is the first grid card, counted with others, and never offers copy or use', () => {
  const ownCode = code('own', { code: 'OW1234', isMine: true });
  const html = show({ member: true, board: { items: [code('b'), code('a')], ownCode, usedCodes: [] } });
  const grid = html.slice(html.indexOf('data-muse-grid="shared"'));
  assert.deepEqual([...grid.matchAll(/data-muse-code="([^"]+)"/g)].map(match => match[1]), ['own', 'b', 'a']);
  const ownCard = grid.slice(grid.indexOf('<article'), grid.indexOf('</article>'));
  assert.match(ownCard, /내 코드 · 고정/);
  assert.doesNotMatch(ownCard, /<button|코드 복사|사용 완료 표시/);
  assert.match(html, /회원 추천코드 <span[^>]*>3<\/span>/);
  assert.match(html, /내 코드는 첫 칸 고정/);
  assert.match(html, /다른 코드는 1분마다 자동으로 섞/);
});

test('a paused own code remains first even with no other cards and accurately says sharing is paused', () => {
  const html = show({ member: true, board: { items: [], ownCode: code('own', { isMine: true, status: 'paused' }), usedCodes: [] } });
  const grid = html.slice(html.indexOf('data-muse-grid="shared"'));
  assert.match(grid, /data-muse-code="own"/);
  assert.match(grid, /공유 일시중지/);
  assert.doesNotMatch(grid.slice(0, grid.indexOf('</article>')), /다른 회원에게 공유 중/);
  assert.match(html, /회원 추천코드 <span[^>]*>1<\/span>/);
  assert.match(html, /다른 회원의 코드가 등록되면 내 코드 옆에/);
});

const mockCards = n => Array.from({length:n}, (_,i) => code('other-' + i));
const cardIds = html => [...html.matchAll(/data-muse-code="([^"]+)"/g)].map(match => match[1]);

test('first nine shared slots include own card, while personal history stays separate', () => {
  const items = mockCards(10);
  const usedCodes = [code('used', { usedAt:'2026-12-14T00:00:00Z' })];
  const ownCode = code('own', { isMine:true, status:'paused' });
  const html = show({ member:true, board:{ items, ownCode, usedCodes } });
  assert.deepEqual(cardIds(html), ['own', ...items.slice(0,8).map(item => item.id), 'used']);
  assert.match(html, /회원 추천코드 <span[^>]*>11<\/span>/);
  assert.match(html, /2개 더 보기/);
  assert.match(html, /aria-controls="muse-shared-grid"/);
  const guest = show({board:{ items, ownCode:null, usedCodes:[] }});
  assert.deepEqual(cardIds(guest), items.slice(0,9).map(item => item.id));
  assert.match(guest, /1개 더 보기/);
  const exact = show({member:true, board:{items:items.slice(0,8), ownCode, usedCodes}});
  assert.doesNotMatch(exact, /개 더 보기|aria-controls="muse-shared-grid"/);
});

test('expand nine at a time, keep the limit during shuffling and collapse to the current first nine', () => {
  let limit;
  const View = createLoader({ useState(initial) {
    limit ??= initial;
    return [limit, value => { limit = typeof value === 'function' ? value(limit) : value; }];
  } })('../../src/components/muse/MuseBoardView.tsx').default;
  const items = mockCards(19);
  const render = list => {
    const tree = View({ member:true, ready:true, board:{items:list, ownCode:code('own',{isMine:true}), usedCodes:[]} });
    const find = node => Array.isArray(node) ? node.flatMap(find) : node?.props ? [node, ...find(node.props.children)] : [];
    const nodes = find(tree);
    const buttons = nodes.filter(n => n.type === 'button' && n.props['aria-controls'] === 'muse-shared-grid');
    const cards = nodes.filter(n => n.props.item).map(n => n.props.item.id);
    return {cards, buttons};
  };
  const first = render(items);
  assert.equal(first.cards.length,9);
  first.buttons[0].props.onClick();
  assert.equal(render(items).cards.length,18);
  const shuffled = [...items].reverse();
  const second = render(shuffled);
  assert.deepEqual(second.cards, ['own', ...shuffled.slice(0,17).map(item=>item.id)]);
  second.buttons[0].props.onClick();
  const last = render(shuffled);
  assert.equal(last.cards.length,20);
  assert.equal(last.buttons.length,1);
  last.buttons[0].props.onClick();
  assert.deepEqual(render(shuffled).cards,['own', ...shuffled.slice(0,8).map(item=>item.id)]);
});
