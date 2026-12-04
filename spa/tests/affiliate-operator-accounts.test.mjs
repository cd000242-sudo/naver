import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('쿠팡 저장 키 동기화는 동일 운영자와 지원 앱에서 실제 값이 바뀐 경우만 필요하다', async () => {
  const vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { planOperatorKeySync, operatorAccountLabel } = await vite.ssrLoadModule('/src/lib/affiliateOperator.ts');
    const keys = { coupangAccessKey: ' alpha ', coupangSecretKey: ' beta ' };
    const fingerprint = createHash('sha256').update(JSON.stringify(['alpha', 'beta'])).digest('hex');
    const base = { operator: true, operatorUserId: 'alice', coupangConfigured: false };
    assert.equal((await planOperatorKeySync('alice', base, keys)).state, 'legacy');
    assert.equal((await planOperatorKeySync('bob', { ...base, coupangKeyFingerprint: null }, keys)).state, 'unavailable');
    assert.equal((await planOperatorKeySync('alice', { ...base, coupangKeyFingerprint: null }, {})).state, 'missing');
    assert.equal((await planOperatorKeySync('alice', { ...base, coupangKeyFingerprint: 'invalid' }, keys)).state, 'unavailable');
    assert.deepEqual(await planOperatorKeySync('alice', { ...base, coupangKeyFingerprint: null }, keys), { state: 'update', fingerprint });
    assert.equal((await planOperatorKeySync('alice', { ...base, coupangConfigured: true, coupangKeyFingerprint: fingerprint }, keys)).state, 'matched');
    assert.equal((await planOperatorKeySync('alice', { ...base, coupangKeyFingerprint: fingerprint }, { ...keys, coupangSecretKey: 'new' })).state, 'update');
    assert.equal(operatorAccountLabel(undefined), '미확인');
    assert.equal(operatorAccountLabel({ state: 'unknown', checkedAt: null }), '미확인');
    assert.equal(operatorAccountLabel({ state: 'connected', checkedAt: null }), '미확인');
    assert.equal(operatorAccountLabel({ state: 'connected', checkedAt: '2026-11-17T01:00:00Z' }), '마지막 확인 시 로그인됨');
    assert.equal(operatorAccountLabel({ state: 'login-required', checkedAt: '2026-11-17T01:00:00Z' }), '재로그인 필요');
  } finally { await vite.close(); }
});
