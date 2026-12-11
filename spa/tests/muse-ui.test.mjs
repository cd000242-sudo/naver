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
  assert.match(html, /ABC123/);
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

test('own code is read-only with pause/delete controls and no use action', () => {
  const html = show({ member: true, board: { items: [], ownCode: code('me', { isMine: true, status: 'paused' }), usedCodes: [] } });
  assert.match(html, /다시 공유/);
  assert.match(html, /삭제/);
  assert.doesNotMatch(html, /사용 완료 표시<\/button>/);
  assert.match(html, /readOnly|readonly/);
});

test('untrusted card fields are rendered as text, error retry and empty states remain available', () => {
  const html = show({ error: '연결 실패', board: { items: [code('a', { nickname: '<script>alert(1)</script>' })], ownCode: null, usedCodes: [] } });
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /다시 불러오기/);
  assert.match(show(), /아직 공유된 코드가 없어요/);
  assert.match(show({ loading: true, ready: false }), /불러오는 중/);
});

test('Enter on an existing paused code never resumes sharing; registration submit still works', () => {
  const hooks = { useState: initial => [initial, () => {}], useEffect() {} };
  const OwnCode = createLoader(hooks)('../../src/components/muse/MuseOwnCode.tsx').default;
  const forms = node => !node || typeof node !== 'object' ? [] : node.type === 'form' ? [node] : (Array.isArray(node) ? node : [node.props?.children]).flatMap(forms);
  let saves = 0;
  const props = { member: true, nickname: '봄날', busy: '', ready: true, onSave() { saves += 1; }, onDelete() {} };
  const own = OwnCode({ ...props, ownCode: code('mine', { isMine: true, status: 'paused' }) });
  forms(own)[0].props.onSubmit({ preventDefault() {} });
  assert.equal(saves, 0);
  const fresh = OwnCode({ ...props, ownCode: null });
  forms(fresh)[0].props.onSubmit({ preventDefault() {} });
  assert.equal(saves, 1);
});
