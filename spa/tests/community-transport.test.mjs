// A community read that gets no answer (2026-12-23, "서버 응답이 늦어요"): a second request is sent, a guest reads the
// edge copy first, a login token never goes to the edge, and a write is never sent twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAKE_EDGE_URL, FAKE_GAS_URL, createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';
import { VIEW, feedReply, raw, withFeed } from './helpers/feed-fixtures.mjs';

const JPEG = '/9j/4AAQ';
const reply = (body, ok = true) => ({ ok, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
/** Never answers, but stops when the page gives up on it. */
const silent = (init, stopped) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => { stopped.push(true); reject(Object.assign(new Error('stopped'), { name: 'AbortError' })); });
});

async function withServer(answer, body) {
    fakeBrowser();
    const sent = [];
    const stopped = [];
    globalThis.fetch = (url, init) => { sent.push(String(url)); return answer(sent.length, init, stopped); };
    try {
        return await body({ sent, stopped, transport: createLoader()('../../src/lib/communityTransport.ts'), load: createLoader() });
    } finally { restoreBrowser(); }
}
const ROUTES = [{ url: 'https://one.invalid' }, { url: 'https://two.invalid' }];

test('a silent first request: the second is sent after the wait, wins, and the first is dropped', async () => {
    await withServer(async (n, init, stopped) => (n === 1 ? silent(init, stopped) : reply({ ok: true, from: 2 })), async ({ sent, stopped, transport }) => {
        const answer = await transport.askRoutes(ROUTES, 20);
        assert.equal(answer.payload.from, 2);
        assert.deepEqual(sent, ['https://one.invalid', 'https://two.invalid']);
        assert.equal(stopped.length, 1);
    });
});

test('an answer in time sends no second request', async () => {
    await withServer(async () => reply({ ok: true, from: 1 }), async ({ sent, transport }) => {
        await transport.askRoutes(ROUTES, 20);
        await new Promise((resolve) => { setTimeout(resolve, 40); });
        assert.equal(sent.length, 1);
    });
});

test('a failed first request is followed by the second at once; a refusal with a code is an answer', async () => {
    await withServer(async (n) => (n === 1 ? reply({ ok: false, error: '지원하지 않는 요청' }, false) : reply({ ok: true, from: 2 })), async ({ transport }) => {
        const started = Date.now();
        assert.equal((await transport.askRoutes(ROUTES, 5000)).payload.from, 2);
        assert.ok(Date.now() - started < 1000);
    });
    await withServer(async () => reply({ ok: false, code: 'LOGIN_REQUIRED' }), async ({ sent, transport }) => {
        assert.equal((await transport.askRoutes(ROUTES, 5000)).payload.code, 'LOGIN_REQUIRED');
        assert.equal(sent.length, 1);
    });
});

test('both fail: one failure comes back, after both were tried', async () => {
    await withServer(async (n) => { if (n === 1) throw new Error('offline'); return reply('<html>busy</html>'); }, async ({ sent, transport }) => {
        assert.deepEqual(await transport.askRoutes(ROUTES, 5000), { payload: null, problem: 'busy' });
        assert.equal(sent.length, 2);
    });
});

test('a guest reads the edge copy; an edge that does not know the action yet (403) leads to the server', async () => {
    await withFeed({ 'community-feed': feedReply({ profile: null }) }, async ({ browser, feed }) => {
        assert.equal((await feed.loadCommunityFeed(VIEW)).ok, true);
        assert.deepEqual(browser.urls, [FAKE_EDGE_URL]);
    }, null);
    await withFeed({}, async ({ feed }) => {
        const urls = [];
        globalThis.fetch = async (url) => { urls.push(url); return url === FAKE_EDGE_URL ? reply({ ok: false, error: 'x' }, false) : reply(feedReply({ profile: null })); };
        assert.equal((await feed.loadCommunityFeed(VIEW)).ok, true);
        assert.deepEqual(urls, [FAKE_EDGE_URL, FAKE_GAS_URL]);
    }, null);
});

test('a login token never goes to the edge, and a write or a login goes to the server exactly once', async () => {
    const post = { ok: true, post: raw('p1', 'news'), comments: [] };
    await withFeed({ 'community-feed': feedReply(), 'community-post': post }, async ({ browser, feed, api }) => {
        await feed.loadCommunityFeed(VIEW);
        await api.boardApi.post('p1');
        assert.deepEqual([...new Set(browser.urls)], [FAKE_GAS_URL]);
        assert.ok(browser.calls.every((call) => call.communityToken === 'ct_member_secret'));
    });
    await withFeed({}, async ({ api }) => {
        const urls = [];
        globalThis.fetch = async (url) => { urls.push(url); throw new Error('offline'); };
        assert.equal((await api.boardApi.writeComment('p1', '안녕하세요')).code, 'NETWORK');
        await api.callCommunity('community-login', { userId: 'a', password: 'b' });
        assert.deepEqual(urls, [FAKE_GAS_URL, FAKE_GAS_URL]);
    });
});

test('a picture comes from the edge first and from the server when the edge cannot help', async () => {
    await withServer(async (n) => (n === 1 ? reply({ ok: false }, false) : reply({ ok: true, mime: 'image/jpeg', data: JPEG })), async ({ sent, load }) => {
        const { fetchThumb } = load('../../src/lib/communityThumbFetch.ts');
        assert.equal((await fetchThumb('p_1', 'a1')).ok, true);
        assert.deepEqual(sent, [`${FAKE_EDGE_URL}/?action=community-post-image&postId=p_1&imageId=a1`, `${FAKE_GAS_URL}?action=community-post-image&postId=p_1&imageId=a1`]);
    });
});
