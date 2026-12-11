import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const key = 'leaderspro.community.session.v1';
const session = token => ({ userId: token, nickname: '봄날', communityToken: token, sessionExpiresAt: '2099-01-01T00:00:00Z', role: 'community' });
function setup(replies, raw) {
  const browser = fakeBrowser(replies, raw);
  return { ...browser, api: createLoader()('../../src/lib/museApi.ts').museApi };
}

test('guest can read the board but cannot send writes', async () => {
  const b = setup({ 'muse-codes-list': { ok: true, items: [], ownCode: null, usedCodes: [] } });
  try {
    assert.equal((await b.api.list()).ok, true);
    assert.equal((await b.api.save('ABC123', 'active')).code, 'LOGIN_REQUIRED');
    assert.equal((await b.api.remove('id')).code, 'LOGIN_REQUIRED');
    assert.equal((await b.api.markUsed('id', true)).code, 'LOGIN_REQUIRED');
    assert.deepEqual(b.actions(), ['muse-codes-list']);
    assert.ok(!('communityToken' in b.calls[0]));
  } finally { restoreBrowser(); }
});

test('member sends only code/status or id/used plus their captured token', async () => {
  const b = setup({ 'muse-code-save': { ok: true }, 'muse-code-use': { ok: true }, 'muse-code-delete': { ok: true } });
  b.store.set(key, JSON.stringify(session('first')));
  try {
    assert.equal((await b.api.save(' ab12cd ', 'paused')).ok, true);
    assert.equal((await b.api.markUsed('id', false)).ok, true);
    assert.equal((await b.api.remove('owned-id')).ok, true);
    assert.deepEqual(b.calls[0], { action: 'muse-code-save', code: 'AB12CD', status: 'paused', communityToken: 'first' });
    assert.deepEqual(b.calls[1], { action: 'muse-code-use', id: 'id', used: false, communityToken: 'first' });
    assert.deepEqual(b.calls[2], { action: 'muse-code-delete', id: 'owned-id', communityToken: 'first' });
    assert.equal((await b.api.save('invalid-code', 'active')).code, 'INVALID_CODE');
    assert.equal(b.calls.length, 3);
  } finally { restoreBrowser(); }
});

test('expired response from an old account never clears the newly signed-in account', async () => {
  const b = setup({ 'muse-codes-list': () => { b.store.set(key, JSON.stringify(session('second'))); return { ok: false, code: 'SESSION_INVALID', message: '만료' }; } });
  b.store.set(key, JSON.stringify(session('first')));
  try {
    assert.equal((await b.api.list()).code, 'SESSION_INVALID');
    assert.equal(JSON.parse(b.store.get(key)).communityToken, 'second');
  } finally { restoreBrowser(); }
});

test('current expired session is cleared, busy/non-json and transport failures become friendly errors', async () => {
  const b = setup({ 'muse-codes-list': { ok: false, code: 'SESSION_INVALID' } });
  b.store.set(key, JSON.stringify(session('first')));
  try {
    assert.equal((await b.api.list()).code, 'SESSION_INVALID');
    assert.equal(b.store.has(key), false);
    globalThis.fetch = async () => ({ text: async () => '<html>busy</html>' });
    assert.equal((await b.api.list()).code, 'BUSY');
    globalThis.fetch = async () => { throw Error('offline'); };
    assert.equal((await b.api.list()).code, 'NETWORK');
  } finally { restoreBrowser(); }
});
