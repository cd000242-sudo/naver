// Log in with Kakao / Naver / Google (2026-12-23): the addresses, the return trip and what each screen shows first.
// If this breaks: a login started somewhere else is accepted, the one-time code reaches the visit counter, or buttons of
// a company that is not switched on lead people to an error page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';
import { asksForReview, SOCIAL_PENDING_MS, SOCIAL_PROVIDERS, SOCIAL_REDIRECT, judgeReturn, readReturn, socialAddress, socialChoices, socialList } from '../src/lib/socialLogin.mjs';
import { leftPath } from '../src/lib/siteAuthModel.mjs';

const require = createRequire(import.meta.url);
const IDS = { kakao: 'k1', naver: 'n1', google: 'g1' };
const NOW = 1_800_000_000_000;
const pending = (extra = {}) => ({ state: 'kakao.abc', provider: 'kakao', intent: 'login', next: '/leword', at: NOW - 5000, ...extra });
const back = (extra = {}) => ({ state: 'kakao.abc', code: 'c1', error: '', ...extra });

test('only the companies with an id get a button, and Google is left out inside another app', () => {
    assert.deepEqual(socialChoices('Chrome', { kakao: '', naver: '', google: '' }), []);
    assert.deepEqual(socialChoices('Chrome', { kakao: 'k', naver: '', google: '' }).map((p) => p.id), ['kakao']);
    assert.deepEqual(socialChoices('Mozilla/5.0 Chrome/130', IDS).map((p) => p.id), ['kakao', 'naver', 'google']);
    for (const agent of ['Mobile KAKAOTALK 10.9', 'NAVER(inapp; search; 1000)', 'Instagram 300', 'Android; wv) Chrome']) {
        assert.deepEqual(socialChoices(agent, IDS).map((p) => p.id), ['kakao', 'naver'], agent);
    }
});

test('a company still in review shows its button only in a browser that opened /login?review=', () => {
    assert.deepEqual(socialChoices('Chrome', IDS, ['naver']).map((p) => p.id), ['kakao', 'google']);
    assert.equal(asksForReview('?review=naver'), true);
    for (const search of ['', '?review=', '?review=kakao', '?next=naver', undefined]) assert.equal(asksForReview(search), false, String(search));
    const browser = fakeBrowser();
    try {
        const trip = createLoader()('../../src/lib/socialTrip.ts');
        const visit = (search) => {
            Object.defineProperty(window, 'location', { configurable: true, value: { pathname: '/login', search } });
            trip.catchSocialReturn();
            return trip.offeredSocial().map((p) => p.id);
        };
        assert.deepEqual(visit(''), ['kakao']);
        assert.deepEqual(visit('?review=naver'), ['kakao', 'naver']);
        assert.deepEqual(visit(''), ['kakao', 'naver'], 'kept for the way back from the company');
        assert.equal(browser.store.get('leaderspro.social.review.v1'), '1');
    } finally {
        restoreBrowser();
    }
});

test('the address carries the fixed return page, the state and the least information', () => {
    for (const { id } of SOCIAL_PROVIDERS) {
        const url = new URL(socialAddress(id, 's1', IDS));
        assert.equal(url.protocol, 'https:');
        assert.equal(url.searchParams.get('redirect_uri'), SOCIAL_REDIRECT);
        assert.equal(url.searchParams.get('response_type'), 'code');
        assert.equal(url.searchParams.get('state'), 's1');
        assert.equal(url.searchParams.get('client_id'), IDS[id]);
    }
    assert.equal(new URL(socialAddress('google', 's', IDS)).searchParams.get('scope'), 'openid email', 'no name, no picture');
    assert.equal(socialAddress('kakao', '', IDS), '');
    assert.equal(socialAddress('kakao', 's', { kakao: '', naver: '', google: '' }), '');
});

test('a return is read on the login page only', () => {
    assert.deepEqual(readReturn('/login', '?code=c1&state=kakao.abc'), back());
    assert.deepEqual(readReturn('/login/', '?error=access_denied&state=kakao.abc'), back({ code: '', error: 'access_denied' }));
    assert.equal(readReturn('/login', '?next=%2Fleword'), null);
    assert.equal(readReturn('/login', '?code=c1'), null, 'no state');
    assert.equal(readReturn('/', '?code=c1&state=s'), null);
});

test('only a trip this browser started a moment ago is accepted', () => {
    assert.deepEqual(judgeReturn(back(), pending(), NOW), { ok: true, provider: 'kakao', intent: 'login', next: '/leword', code: 'c1', state: 'kakao.abc' });
    for (const [why, saved] of [['nothing kept', null], ['another state', pending({ state: 'kakao.zzz' })], ['empty state', pending({ state: '' })],
        ['too old', pending({ at: NOW - SOCIAL_PENDING_MS - 1 })], ['from the future', pending({ at: NOW + 60_000 })], ['no time', pending({ at: undefined })], ['unknown company', pending({ provider: 'evil' })]]) {
        const verdict = judgeReturn(back(), saved, NOW);
        assert.equal(verdict.ok, false, why);
        assert.equal(verdict.code, undefined, why);
    }
    assert.match(judgeReturn(back({ code: '', error: 'access_denied' }), pending(), NOW).message, /취소/);
});

test('coming back: the code leaves the address, the kept trip is used up, the next page stays', () => {
    const browser = fakeBrowser();
    try {
        browser.store.set('leaderspro.social.pending.v1', JSON.stringify(pending({ at: Date.now() - 1000 })));
        const shown = [];
        const had = { location: window.location, history: window.history };
        Object.defineProperty(window, 'location', { configurable: true, value: { pathname: '/login', search: '?code=c1&state=kakao.abc' } });
        Object.defineProperty(window, 'history', { configurable: true, value: { replaceState: (_a, _b, url) => shown.push(url) } });
        const trip = createLoader()('../../src/lib/socialTrip.ts');
        trip.catchSocialReturn();
        assert.deepEqual(shown, ['/login?next=%2Fleword']);
        assert.equal(trip.currentTrip().ok, true);
        assert.equal(browser.store.has('leaderspro.social.pending.v1'), false);
        trip.catchSocialReturn();
        assert.equal(trip.currentTrip().ok, false, 'the same address a second time is refused');
        trip.endTrip();
        assert.equal(trip.currentTrip(), null);
        Object.defineProperty(window, 'location', { configurable: true, value: had.location });
        Object.defineProperty(window, 'history', { configurable: true, value: had.history });
    } finally {
        restoreBrowser();
    }
});

test('a trip keeps its purpose, and an unknown purpose is only a login', () => {
    for (const intent of ['login', 'link', 'unlink', 'leave']) assert.equal(judgeReturn(back(), pending({ intent }), NOW).intent, intent);
    assert.equal(judgeReturn(back(), pending({ intent: 'delete-all' }), NOW).intent, 'login');
});

test('the list of connected logins is cleaned', () => {
    assert.deepEqual(socialList(['google', 'kakao', 'evil', '<b>']), ['kakao', 'google']);
    assert.deepEqual(socialList(undefined), []);
});

const session = (extra = {}) => ({
    userId: 'kakao_123456', role: 'community', nickname: '새친구', score: 0, activity: {}, grade: {}, linked: false,
    communityToken: 'ct', sessionExpiresAt: '2099-01-01T00:00:00.000Z', savedAt: '2026-12-23T00:00:00Z', ...extra,
});
function show(file, props, { community, exportName = 'default', at = '/' } = {}) {
    const browser = fakeBrowser();
    if (community) browser.store.set('leaderspro.community.session.v1', JSON.stringify(community));
    try {
        const Component = createLoader()(file)[exportName];
        const { MemoryRouter } = require('react-router-dom');
        return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [at] }, createElement(Component, props)));
    } finally {
        restoreBrowser();
    }
}

test('the join screen asks for the phone and a nickname, never for a password', () => {
    const html = show('../../src/components/auth/SocialReturn.tsx', { provider: 'naver', ticket: 'st_x', onIn() {}, onRestart() {} }, { exportName: 'SocialJoin' });
    assert.match(html, /name="phone"/);
    assert.match(html, /name="authCode"/);
    assert.match(html, /name="nickname"/);
    assert.doesNotMatch(html, /type="password"/, 'Naver refuses a service that asks for its own password at sign-up');
    assert.match(html, /그 아이디로 이어져요/);
    assert.ok(!html.includes('st_x'), 'the ticket is not drawn');
});

test('a member without a password is led to making one before a code can be registered', () => {
    const without = show('../../src/components/auth/LicenseRegister.tsx', { onRegistered() {} }, { community: session({ hasPassword: false }) });
    assert.match(without, /비밀번호 만들기/);
    assert.match(without, /kakao_123456/);
    assert.doesNotMatch(without, /name="licenseCode"/);
    for (const extra of [{ hasPassword: true }, {}]) {
        assert.match(show('../../src/components/auth/LicenseRegister.tsx', { onRegistered() {} }, { community: session(extra) }), /name="licenseCode"/);
    }
});

test('내 정보: connected logins can be taken off, and only a company that is switched on is offered', () => {
    const html = show('../../src/components/account/SocialLinks.tsx', { linked: ['kakao'], hasPassword: true });
    assert.match(html, /카카오[^<]*<small>연결됨/);
    assert.match(html, /aria-label="카카오 해제"/);
    const none = show('../../src/components/account/SocialLinks.tsx', { linked: [], hasPassword: true });
    assert.match(none, /aria-label="카카오 연결"/);
    assert.doesNotMatch(none, /네이버|구글|연결됨/);
});

test('회원 탈퇴 is closed at first, and the login screen says goodbye only to somebody who is logged out', () => {
    const closed = show('../../src/components/account/AccountLeave.tsx', { linked: ['kakao'], licensed: false });
    assert.match(closed, /회원 탈퇴/);
    assert.doesNotMatch(closed, /<form/);
    assert.equal(leftPath(true), '/login?left=license');
    assert.equal(leftPath(false), '/login?left=done');
    const at = (path, options) => show('../../src/pages/LoginPage.tsx', {}, { ...options, at: path });
    assert.match(at('/login?left=done'), /탈퇴가 끝났어요/);
    assert.doesNotMatch(at('/login?left=done'), /이용권은 그대로/);
    assert.match(at('/login?left=license'), /이용권은 그대로/);
    assert.doesNotMatch(at('/login?left=done', { community: session() }), /탈퇴가 끝났어요/);
    assert.doesNotMatch(at('/login'), /탈퇴가 끝났어요/);
});
