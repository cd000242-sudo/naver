// LEWORD entry speed (2026-12-24): a recent yes of the server opens the page at once, and one silent request
// does not keep a member waiting. The server is a script; nothing is live.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const LEWORD_KEY = 'leaderspro.leword.session.v2';
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const stored = (extra = {}) => JSON.stringify({ userId: 'leader01', expiresAt: null, licenseType: 'pro', savedAt: ago(DAY), ...extra });
const member = (session, userId = 'leader01') => session.saveCommunitySession(session.toCommunitySession({
    ok: true, userId, role: 'licensed', nickname: '새싹이', communityToken: 'ct_abc', sessionExpiresAt: '2099-01-01T00:00:00.000Z',
}));

async function withBrowser(replies, body) {
    const browser = fakeBrowser(replies);
    const load = createLoader();
    try {
        return await body(browser, {
            session: load('../../src/lib/communitySession.ts'),
            auth: load('../../src/lib/communityAuth.ts'),
            leword: load('../../src/lib/lewordAuth.ts'),
            transport: load('../../src/lib/communityTransport.ts'),
        });
    } finally { restoreBrowser(); }
}

test('a yes from yesterday opens LEWORD without waiting for the server', async () => {
    await withBrowser({}, async (browser, { auth, session }) => {
        member(session);
        browser.store.set(LEWORD_KEY, stored());
        const access = auth.rememberedLewordAccess();
        assert.deepEqual([access.kind, access.session.userId], ['ok', 'leader01']);
        assert.deepEqual(browser.calls, [], 'nothing was asked');
    });
});

test('the server is asked first when there is no recent yes for this very person', async () => {
    const cases = {
        'nothing stored': null,
        'older than a week': stored({ savedAt: ago(7 * DAY + 60000) }),
        'a clock set ahead': stored({ savedAt: ago(-DAY) }),
        'no date': stored({ savedAt: '' }),
        'the license has ended': stored({ expiresAt: ago(60000) }),
        'somebody else': stored({ userId: 'other09' }),
    };
    for (const [name, value] of Object.entries(cases)) {
        await withBrowser({}, async (browser, { auth, session }) => {
            member(session);
            if (value) browser.store.set(LEWORD_KEY, value);
            assert.equal(auth.rememberedLewordAccess(), null, name);
        });
    }
});

test('a no of the server is remembered as a no: the next visit does not open by itself', async () => {
    const reply = { ok: false, valid: false, code: 'USER_BLOCKED', message: '차단된 계정입니다.' };
    await withBrowser({ 'verify-web-login': reply }, async (browser, { auth, session }) => {
        member(session);
        browser.store.set(LEWORD_KEY, stored());
        assert.equal(auth.rememberedLewordAccess().kind, 'ok');
        assert.equal((await auth.resolveLewordAccess()).kind, 'blocked');
        assert.equal(auth.rememberedLewordAccess(), null);
    });
});

test('a yes is dated again, so a member who keeps coming never waits', async () => {
    const reply = { ok: true, valid: true, userId: 'leader01', expiresAt: null, licenseType: 'pro' };
    await withBrowser({ 'verify-web-login': reply }, async (browser, { auth, session, leword }) => {
        member(session);
        browser.store.set(LEWORD_KEY, stored({ savedAt: ago(6 * DAY) }));
        await auth.resolveLewordAccess();
        assert.ok(Date.now() - new Date(leword.loadSession().savedAt).getTime() < 60000);
    });
});

test('the first request stays silent: a second one is sent and its answer opens LEWORD', async () => {
    await withBrowser({}, async (browser, { auth, session, transport }) => {
        member(session);
        const soon = window.setTimeout;
        // The waiting time before the second request is shortened; everything else is the real code.
        window.setTimeout = (run, ms) => soon(run, ms === transport.HEDGE_MS ? 20 : ms);
        const bodies = [];
        globalThis.fetch = (url, init) => {
            bodies.push(JSON.parse(init.body));
            if (bodies.length === 1) return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
            return Promise.resolve({ text: async () => JSON.stringify({ ok: true, valid: true, userId: 'leader01', expiresAt: null, licenseType: 'pro' }) });
        };
        assert.equal((await auth.resolveLewordAccess()).kind, 'ok');
        assert.equal(bodies.length, 2);
        assert.deepEqual(bodies[0], bodies[1]);
        assert.deepEqual([bodies[0].action, bodies[0].communityToken, Boolean(bodies[0].appId)], ['verify-web-login', 'ct_abc', true]);
    });
});
