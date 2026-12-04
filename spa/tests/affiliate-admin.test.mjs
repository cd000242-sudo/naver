import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

test('제휴 관리자 세션은 기존 계정과 서버 인증을 모두 확인한다', async () => {
    const vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)),
        server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
    function storage() {
        const memory = new Map();
        return { getItem: k => memory.get(k) ?? null, setItem: (k,v) => memory.set(k,v), removeItem: k => memory.delete(k) };
    }
    const descriptors = new Map();
    function replace(key, value) {
        descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
        Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    replace('window', new EventTarget());
    replace('localStorage', storage());
    replace('sessionStorage', storage());
    replace('fetch', async () => ({ json: async () => ({ ok: true, session: { token: 'test-only' } }) }));
    try {
        const api = await vite.ssrLoadModule('/src/lib/affiliateAdminSession.ts');
        const { default: Admin, AffiliateConsoleLinks } = await vite.ssrLoadModule('/src/components/leword/AffiliateAdmin.tsx');
        const beforeLogin = renderToStaticMarkup(createElement(Admin));
        assert.match(beforeLogin, /관리자 로그인/);
        assert.doesNotMatch(beforeLogin, /partners\.coupang\.com/);
        const links = renderToStaticMarkup(createElement(AffiliateConsoleLinks));
        for (const url of ['partners.coupang.com', 'brandconnect.naver.com', 'sharelink.toss.im', 'tab=keys']) assert.ok(links.includes(url));
        const auth = await vite.ssrLoadModule('/src/lib/lewordAuth.ts');
        const admin = await vite.ssrLoadModule('/src/lib/adminApi.ts');
        localStorage.setItem(auth.LEWORD_SESSION_KEY, JSON.stringify({ userId: 'one', savedAt: 'start' }));
        const owner = admin.affiliateAccount();
        const signIn = stillCurrent => admin.loginWithAdminPassword('fixture','fixture', {account: owner, stillCurrent});
        let checks = 0;
        const valid = async () => { checks++; };
        assert.equal(await api.restoreAffiliateOwner(owner, valid), false);
        await signIn(() => true);
        assert.equal(await api.restoreAffiliateOwner(owner, valid), true);
        assert.equal(checks, 1);
        await assert.rejects(api.restoreAffiliateOwner(owner, async () => { throw Error('Unauthorized'); }));
        assert.equal(await api.restoreAffiliateOwner('account-two', valid), false);
        assert.equal(checks, 1);
        sessionStorage.setItem('leaderspro.admin.session.v1', JSON.stringify({ token: 'fixture', expiresAt: Date.now() - 1, affiliateAccount: owner }));
        assert.equal(await api.restoreAffiliateOwner(owner, valid), false);
        assert.equal(checks, 1);
        await signIn(() => true);
        auth.clearSession(); // Other SPA route: no AffiliateAdmin mounted.
        assert.equal(admin.verifyAdminSession(), false);
        localStorage.setItem(auth.LEWORD_SESSION_KEY, JSON.stringify({ userId: 'one', savedAt: 'start' }));
        await signIn(() => true);
        localStorage.setItem(auth.LEWORD_SESSION_KEY, JSON.stringify({ userId: 'two', savedAt: 'later' }));
        assert.equal(admin.verifyAdminSession(), false); // Other tab account switch, before storage event.
        assert.equal(sessionStorage.getItem('leaderspro.admin.session.v1'), null);
        localStorage.setItem(auth.LEWORD_SESSION_KEY, JSON.stringify({ userId: 'one', savedAt: 'start' }));
        await assert.rejects(signIn(() => false)); // Component left during the server login response.
        assert.equal(admin.verifyAdminSession(), false);
        await admin.loginWithAdminPassword('fixture', 'fixture'); // Independent /admin login stays independent.
        auth.clearSession();
        assert.equal(admin.verifyAdminSession(), true);
    } finally {
        for (const [key, descriptor] of descriptors) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete globalThis[key];
        }
        await vite.close();
    }
});
