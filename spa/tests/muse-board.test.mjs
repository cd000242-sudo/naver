import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const key = 'leaderspro.community.session.v1';
const session = token => ({ userId: token, nickname: '봄날', communityToken: token, sessionExpiresAt: '2099-01-01T00:00:00Z', role: 'community' });
const item = (id, code = 'ABC123') => ({ id, code, nickname: '봄날', status: 'active', createdAt: '', updatedAt: '', usedAt: '', isMine: false });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function mountHook(token, replies = {}) {
  const browser = fakeBrowser(replies);
  if (token) browser.store.set(key, JSON.stringify(session(token)));
  const state = [], refs = [], effects = [];
  let cursor = 0, refCursor = 0, mounted = false;
  const hooks = { ...React,
    useState(initial) { const index = cursor++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial; return [state[index], value => { state[index] = typeof value === 'function' ? value(state[index]) : value; }]; },
    useRef(initial) { const index = refCursor++; return refs[index] ?? (refs[index] = { current: initial }); },
    useCallback(callback) { return callback; },
    useEffect(effect) { if (!mounted) effects.push(effect); },
  };
  const { useMuseBoard } = createLoader(hooks)('../../src/lib/museBoard.ts');
  const render = () => { cursor = 0; refCursor = 0; return useMuseBoard(token); };
  render(); mounted = true;
  const cleanups = effects.map(effect => effect());
  return { ...browser, render, unmount: () => cleanups.forEach(cleanup => cleanup?.()) };
}

test('manual use/undo persists through API and refresh; copy alone never sends use', async () => {
  let payload = { ok: true, items: [item('a'), item('b', 'XYZ987')], ownCode: null, usedCodes: [] };
  const b = mountHook('first', {
    'muse-codes-list': () => payload,
    'muse-code-use': body => {
      payload = body.used ? { ...payload, items: payload.items.filter(card => card.id !== body.id), usedCodes: [{ ...item(body.id), usedAt: '2026-12-11T00:00:00Z' }] } : { ...payload, items: [item(body.id), ...payload.items], usedCodes: [] };
      return { ok: true };
    },
  });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let copied = '';
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async value => { copied = value; } } } });
  try {
    await tick(); assert.equal(b.render().ready, true);
    await b.render().copy('ABC123');
    assert.equal(copied, 'ABC123');
    assert.doesNotMatch(b.render().notice, /ABC123|C123/);
    assert.deepEqual(b.actions(), ['muse-codes-list']);
    await b.render().markUsed(item('a'), true);
    assert.deepEqual(b.render().board.usedCodes.map(card => card.id), ['a']);
    assert.deepEqual(b.render().board.items.map(card => card.id), ['b']);
    await b.render().markUsed(item('a'), false);
    assert.equal(b.render().board.usedCodes.length, 0);
    assert.equal(b.render().board.items.length, 2);
    b.render().shuffle(); assert.equal(b.render().board.items.length, 2);
  } finally { b.unmount(); if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor); else delete globalThis.navigator; restoreBrowser(); }
});

test('own code cannot reach clipboard, while another full code copies without appearing in notice', async () => {
  const ownCode = { ...item('mine', 'OWN123'), isMine: true };
  const b = mountHook('first', { 'muse-codes-list': { ok: true, items: [item('other', 'XYZ987')], ownCode, usedCodes: [] } });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const copied = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async value => { copied.push(value); } } } });
  try {
    await tick();
    await b.render().copy('OWN123');
    assert.deepEqual(copied, []);
    await b.render().copy('XYZ987');
    assert.deepEqual(copied, ['XYZ987']);
    assert.doesNotMatch(b.render().notice, /XYZ987|Z987/);
  } finally { b.unmount(); if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor); else delete globalThis.navigator; restoreBrowser(); }
});

test('save errors remain visible, successful pause/delete refreshes, and deletion needs confirmation', async () => {
  let ownCode = null;
  const b = mountHook('first', {
    'muse-codes-list': () => ({ ok: true, items: [], ownCode, usedCodes: [] }),
    'muse-code-save': body => { ownCode = { ...item('mine', body.code), status: body.status, isMine: true }; return { ok: true }; },
    'muse-code-delete': () => { ownCode = null; return { ok: true }; },
  });
  try {
    await tick();
    assert.equal(await b.render().save('!', 'active'), false);
    assert.match(b.render().error, /6자리/);
    assert.equal(await b.render().save('ABC123', 'paused'), true);
    assert.equal(b.render().board.ownCode.status, 'paused');
    window.confirm = () => false; b.render().remove();
    assert.ok(!b.actions().includes('muse-code-delete'));
    window.confirm = () => true; b.render().remove(); await tick();
    assert.equal(b.render().board.ownCode, null);
  } finally { b.unmount(); restoreBrowser(); }
});

test('save reports success to reset input even when the subsequent list refresh fails', async () => {
  let saved = false;
  const b = mountHook('first', {
    'muse-codes-list': () => saved ? { ok: false, code: 'BUSY', message: '잠시 뒤 다시 확인' } : { ok: true, items: [], ownCode: null, usedCodes: [] },
    'muse-code-save': () => { saved = true; return { ok: true }; },
  });
  try {
    await tick();
    assert.equal(await b.render().save('ABC123', 'active'), true);
    assert.equal(b.render().board.ownCode, null);
    assert.match(b.render().notice, /저장은 완료/);
    assert.equal(b.render().busy, '');
  } finally { b.unmount(); restoreBrowser(); }
});

test('late response after account switch does not install private records from previous account', async () => {
  const b = mountHook('first', { 'muse-codes-list': { ok: true, items: [], ownCode: null, usedCodes: [] } });
  try {
    await tick();
    let finish;
    globalThis.fetch = () => new Promise(resolve => { finish = resolve; });
    const pending = b.render().reload();
    b.store.set(key, JSON.stringify(session('second')));
    finish({ text: async () => JSON.stringify({ ok: true, items: [], usedCodes: [{ ...item('secret'), usedAt: '2026-12-11T00:00:00Z' }], ownCode: null }) });
    await pending;
    assert.equal(b.render().board.usedCodes.length, 0);
    const count = b.calls.length;
    await b.render().save('ABC123', 'active');
    assert.equal(b.calls.length, count);
  } finally { b.unmount(); restoreBrowser(); }
});

test('late older list cannot override newer list, and unmounted requests are ignored', async () => {
  const b = mountHook('', { 'muse-codes-list': { ok: true, items: [], ownCode: null, usedCodes: [] } });
  try {
    await tick();
    const pending = [];
    globalThis.fetch = () => new Promise(resolve => pending.push(resolve));
    const first = b.render().reload(); const second = b.render().reload();
    pending[1]({ text: async () => JSON.stringify({ ok: true, items: [item('new')], usedCodes: [] }) }); await second;
    pending[0]({ text: async () => JSON.stringify({ ok: true, items: [item('old')], usedCodes: [] }) }); await first;
    assert.equal(b.render().board.items[0].id, 'new');
    const third = b.render().reload(); b.unmount();
    pending[2]({ text: async () => JSON.stringify({ ok: true, items: [item('after')], usedCodes: [] }) }); await third;
    assert.equal(b.render().board.items[0].id, 'new');
  } finally { restoreBrowser(); }
});
