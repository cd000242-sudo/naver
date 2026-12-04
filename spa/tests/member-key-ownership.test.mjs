import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('제휴 키는 저장한 회원에게만 보이고 이전 앱·클라우드 키는 계정에 귀속되지 않는다', async (t) => {
    const vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)),
        server: { middlewareMode: true, hmr: false }, appType: 'custom' });
    t.after(() => vite.close());
    const store = new Map();
    const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
    Object.defineProperty(globalThis, 'window', { value: { setTimeout, clearTimeout }, configurable: true });
    const session = id => id ? storage.setItem('leaderspro.leword.session.v2', JSON.stringify({ userId: id })) : storage.removeItem('leaderspro.leword.session.v2');
    const keys = await vite.ssrLoadModule('/src/lib/userKeys.ts');
    const sync = await vite.ssrLoadModule('/src/lib/keySync.ts');
    const legacyKey = 'leaderspro.keyword.userKeys.v1';
    const affiliate = { coupangAccessKey: 'access-A', coupangSecretKey: 'secret-A', coupangSubId: 'sub-A', brandconnectSpaceId: 'space-A' };
    storage.setItem(legacyKey, JSON.stringify({ youtubeKey: 'shared', ...affiliate }));
    session('member-A');
    assert.deepEqual(keys.loadUserKeys(), { youtubeKey: 'shared' });
    keys.saveUserKeys({ youtubeKey: 'shared', ...affiliate });
    assert.deepEqual(JSON.parse(storage.getItem(legacyKey)), { youtubeKey: 'shared' });
    assert.deepEqual(keys.loadUserKeys(), { youtubeKey: 'shared', ...affiliate });
    session('member-B');
    keys.saveUserKeys({ ...affiliate, youtubeKey: 'stale' }, { owner: 'member-A' });
    assert.deepEqual(keys.loadUserKeys(), { youtubeKey: 'shared' });
    keys.saveUserKeys({ ...affiliate, youtubeKey: 'shared' }, { source: 'app' });
    assert.deepEqual(keys.loadUserKeys(), { youtubeKey: 'shared' });
    keys.clearUserKeys();
    session(null);
    keys.saveUserKeys(affiliate);
    assert.deepEqual(keys.loadUserKeys(), {});
    session('member-A');
    assert.deepEqual(keys.loadUserKeys(), affiliate);

    const record = { userId: 'member-A', key: Buffer.alloc(32, 11).toString('base64'), slot: 'a'.repeat(64) };
    storage.setItem('leaderspro.keysync.v1', JSON.stringify(record));
    let blob;
    let delayed = false;
    let started, release;
    const inFlight = new Promise(resolve => { started = resolve; });
    const hold = new Promise(resolve => { release = resolve; });
    t.mock.method(globalThis, 'fetch', async (_url, options) => {
        const body = JSON.parse(options.body);
        if (body.action === 'user-keys-put') blob = body.blob;
        if (delayed) { started(); await hold; }
        return Response.json({ ok: true, blob });
    });
    assert.equal(await sync.pushUserKeys(), true);
    keys.clearUserKeys();
    assert.equal((await sync.pullUserKeys({ waitMs: 0 })).status, 'merged');
    assert.deepEqual(keys.loadUserKeys(), affiliate);
    keys.clearUserKeys();
    delayed = true;
    const pending = sync.pullUserKeys({ waitMs: 0 });
    await inFlight;
    session('member-B');
    release();
    await pending;
    assert.deepEqual(keys.loadUserKeys(), {});
    assert.equal(sync.keySyncEnabled(), false);
    session('member-A');
    delayed = false;
    blob = (await sync.sealWithKeySync({ ...affiliate, youtubeKey: 'legacy-cloud' })).blob;
    await sync.pullUserKeys({ waitMs: 0 });
    assert.deepEqual(keys.loadUserKeys(), { youtubeKey: 'legacy-cloud' });
    const app = await vite.ssrLoadModule('/src/lib/appKeySync.ts');
    keys.saveUserKeys({ ...affiliate, youtubeKey: 'site-youtube' });
    let sentKeys;
    globalThis.fetch = async (url, options) => {
        if (url.endsWith('/api-keys-save')) {
            sentKeys = JSON.parse(options.body).keys;
            return Response.json({ ok: true, result: { ok: true } });
        }
        return Response.json({ ok: true, result: { ok: true, keys: { ...affiliate, openApiId: 'app-id' } } });
    };
    assert.equal((await app.syncKeysWithApp()).status, 'synced');
    assert.deepEqual(sentKeys, { youtubeKey: 'site-youtube' });
    assert.deepEqual(keys.loadUserKeys(), { ...affiliate, openApiId: 'app-id', youtubeKey: 'site-youtube' });
    session('member-B');
    assert.deepEqual(keys.loadUserKeys(), { openApiId: 'app-id', youtubeKey: 'site-youtube' });
    const auth = await vite.ssrLoadModule('/src/lib/lewordAuth.ts');
    globalThis.fetch = async () => {
        session('member-C');
        return Response.json({ ok: true, valid: true, expiresAt: null });
    };
    const verified = await auth.login('member-B', 'fixture-password', auth.loadSession());
    assert.equal(verified.code, 'SESSION_CHANGED');
    assert.equal(auth.loadSession().userId, 'member-C');

    const api = await vite.ssrLoadModule('/src/lib/keywordApi.ts');
    const naverKeys = { searchAdCustomer: 'customer-C', openApiId: 'naver-C', apihubKeyId: 'hub-C' };
    const coupangKeys = { coupangAccessKey: 'access-C', coupangSecretKey: 'secret-C', coupangSubId: 'sub-C' };
    keys.saveUserKeys({ ...naverKeys, ...coupangKeys, brandconnectSpaceId: 'private-space-C', youtubeKey: 'youtube-C' });
    const requests = {};
    globalThis.fetch = async (_url, options) => {
        const { action, keys: sent } = JSON.parse(options.body);
        requests[action] = sent;
        return Response.json({ ok: true, data: {} });
    };
    await api.analyzeKeyword('keyword');
    await api.createCoupangDeeplink('https://www.coupang.com/vp/products/123');
    await api.fetchCoupangProducts('상품');
    assert.deepEqual(requests['keyword-analyze'], { ...naverKeys, youtubeKey: 'youtube-C' });
    assert.deepEqual(requests['keyword-coupang-deeplink'], coupangKeys);
    assert.deepEqual(requests['keyword-coupang'], coupangKeys);
    session('member-B');
    await api.createCoupangDeeplink('https://www.coupang.com/vp/products/123');
    assert.deepEqual(requests['keyword-coupang-deeplink'], {});

    let captured;
    const collectedAt = '2026-12-01T09:00:00Z';
    const products = [{ name: '수납 선반', keyword: '수납 선반', url: 'https://www.coupang.com/vp/products/123' }];
    globalThis.fetch = async (url, options) => {
        captured = { url, options };
        return Response.json({ collectedAt, products });
    };
    const get = t.mock.method(storage, 'getItem');
    const board = await api.fetchAffiliateBoard();
    assert.deepEqual(board.data, { collectedAt, products });
    assert.equal(get.mock.callCount(), 0, '목록 조회에는 회원 키와 라이선스 조회가 필요 없다');
    assert.equal(captured.url, '/data/coupang-affiliate-board.json');
    assert.equal(captured.options.method || 'GET', 'GET');
    assert.equal(captured.options.credentials, 'omit');
    assert.equal(captured.options.body, undefined);
    globalThis.fetch = async () => Response.json({ products: [] });
    assert.equal((await api.fetchAffiliateBoard()).ok, false);
    globalThis.fetch = async () => new Response(null, { status: 404 });
    assert.equal((await api.fetchAffiliateBoard()).ok, false);
});
