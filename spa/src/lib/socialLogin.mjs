/**
 * Log in with Kakao / Naver / Google: the pure half (addresses, the return trip, wording). The browser memory and the
 * server calls are in socialAuth.ts; the server rules are in CommunitySocial.js (Apps Script).
 *
 * The person leaves for the company's page and comes back to /login?code=…&state=…. `state` is a random value this
 * browser kept, so a return that this browser did not start is thrown away.
 */

/** The one address registered at all three companies. */
export const SOCIAL_REDIRECT = 'https://leaderspro.kr/login';
/** A return later than this has to start again. */
export const SOCIAL_PENDING_MS = 10 * 60 * 1000;

/** Public by design: they are part of the address of the consent page. Empty = that button is not shown. */
export const SOCIAL_CLIENT_IDS = Object.freeze({ kakao: '3da2e2d686c079879f887c0f85e300af', naver: 'LByfJm1In8ugCFZohmYQ', google: '' });

/** Registered, but the company has not reviewed it yet: only its own test ids get in, so members do not see the button. */
export const SOCIAL_IN_REVIEW = Object.freeze(['naver']);

export const SOCIAL_PROVIDERS = Object.freeze([
    Object.freeze({ id: 'kakao', name: '카카오', label: '카카오 로그인', authorize: 'https://kauth.kakao.com/oauth/authorize', extra: Object.freeze({}) }),
    Object.freeze({ id: 'naver', name: '네이버', label: '네이버 로그인', authorize: 'https://nid.naver.com/oauth2.0/authorize', extra: Object.freeze({}) }),
    Object.freeze({ id: 'google', name: '구글', label: 'Google 로그인', authorize: 'https://accounts.google.com/o/oauth2/v2/auth', extra: Object.freeze({ scope: 'openid email', prompt: 'select_account' }) }),
]);

export const socialProvider = (id) => SOCIAL_PROVIDERS.find((provider) => provider.id === id) ?? null;
export const socialName = (id) => socialProvider(id)?.name ?? '간편로그인';

/** Why the person leaves for the company: log in, connect, take off, or leave the site for good. */
const SOCIAL_INTENTS = ['login', 'link', 'unlink', 'leave'];

/** Google refuses to open inside another app's own browser window, so its button would only lead to an error there. */
const IN_APP_BROWSER = /KAKAOTALK|NAVER\(inapp|DaumApps|Instagram|FBAN|FBAV|FB_IAB|\bLine\/|; wv\)/i;

export function socialChoices(userAgent = '', ids = SOCIAL_CLIENT_IDS, hidden = []) {
    const inApp = IN_APP_BROWSER.test(String(userAgent));
    return SOCIAL_PROVIDERS.filter((provider) => Boolean(ids[provider.id]) && !hidden.includes(provider.id) && !(inApp && provider.id === 'google'));
}

export function socialAddress(id, state, ids = SOCIAL_CLIENT_IDS) {
    const provider = socialProvider(id);
    if (!provider || !ids[id] || !state) return '';
    const query = new URLSearchParams({ response_type: 'code', client_id: ids[id], redirect_uri: SOCIAL_REDIRECT, state, ...provider.extra });
    return `${provider.authorize}?${query}`;
}

/** /login?review=naver: this browser tries the buttons that are still in review. */
export const asksForReview = (search) => SOCIAL_IN_REVIEW.includes(new URLSearchParams(String(search ?? '')).get('review'));

/** What /login was opened with when a company sent the person back; null for an ordinary visit. */
export function readReturn(pathname, search) {
    if (!/^\/login(\.html|\/)?$/.test(String(pathname))) return null;
    const query = new URLSearchParams(String(search));
    const state = query.get('state') ?? '';
    const code = query.get('code') ?? '';
    const error = query.get('error') ?? '';
    return state && (code || error) ? { state, code, error } : null;
}

/** The return checked against what this browser remembered when it left. */
export function judgeReturn(back, pending, nowMs) {
    const known = pending && socialProvider(pending.provider) && typeof pending.state === 'string' && pending.state !== '' && pending.state === back.state;
    const age = nowMs - Number(pending?.at);
    if (!known || !(age >= 0 && age <= SOCIAL_PENDING_MS)) {
        return { ok: false, message: '시간이 지났거나 다른 창에서 시작한 로그인이에요. 단추를 다시 눌러 주세요.' };
    }
    const trip = { provider: pending.provider, intent: SOCIAL_INTENTS.includes(pending.intent) ? pending.intent : 'login', next: typeof pending.next === 'string' ? pending.next : '' };
    if (!back.code) {
        const cancelled = /denied|cancel/i.test(back.error);
        return { ok: false, ...trip, message: cancelled ? `${socialName(pending.provider)} 로그인을 취소했어요.` : `${socialName(pending.provider)}에서 로그인하지 못했어요. 다시 눌러 주세요.` };
    }
    return { ok: true, ...trip, code: back.code, state: back.state };
}

/** Which logins an account has, cleaned for drawing. */
export function socialList(value) {
    return Array.isArray(value) ? SOCIAL_PROVIDERS.map((provider) => provider.id).filter((id) => value.includes(id)) : [];
}
