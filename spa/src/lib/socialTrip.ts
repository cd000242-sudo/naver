/**
 * Leaving for Kakao / Naver / Google and coming back. Small on purpose: main.tsx loads it on every page.
 * The one-time code is taken out of the address before anything else runs, so it reaches no visit counter, no history
 * entry and no link.
 */
import {
    judgeReturn, readReturn, socialAddress, socialChoices, socialName, type SocialId, type SocialIntent, type SocialPending, type SocialTrip,
} from './socialLogin.mjs';
import { loginPath } from './siteAuthModel.mjs';

/** localStorage, not sessionStorage: a phone may come back in a new tab after the company's app was opened. */
const PENDING_KEY = 'leaderspro.social.pending.v1';
let trip: SocialTrip | null = null;

function takePending(): SocialPending | null {
    try {
        const raw = localStorage.getItem(PENDING_KEY);
        localStorage.removeItem(PENDING_KEY);
        return raw ? JSON.parse(raw) as SocialPending : null;
    } catch {
        return null;
    }
}

/** Goes to the company's page. False when the browser cannot remember the trip (then the return could not be checked). */
export function startSocial(provider: SocialId, intent: SocialIntent, next = ''): boolean {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const state = `${provider}.${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    const address = socialAddress(provider, state);
    if (!address) return false;
    try {
        localStorage.setItem(PENDING_KEY, JSON.stringify({ state, provider, intent, next, at: Date.now() } satisfies SocialPending));
    } catch {
        return false;
    }
    window.location.assign(address);
    return true;
}

/** From 내 정보: connect, take off or leave. '' when the company's page is opening, else what to tell the person. */
export function goFromMe(provider: SocialId, intent: Exclude<SocialIntent, 'login'>): string {
    if (!socialChoices(navigator.userAgent).some((choice) => choice.id === provider)) {
        return `지금은 ${socialName(provider)} 화면을 열 수 없어요. 크롬이나 사파리에서 leaderspro.kr 을 열고 다시 해 주세요.`;
    }
    return startSocial(provider, intent, '/me') ? '' : '이 브라우저에서는 할 수 없어요. 크롬이나 사파리에서 다시 해 주세요.';
}

/** Runs once before the first render: keeps the return and cleans the address. */
export function catchSocialReturn(): void {
    const back = readReturn(window.location.pathname, window.location.search);
    if (!back) return;
    trip = judgeReturn(back, takePending(), Date.now());
    // The login screen reads where to go next from its address, as after an ordinary login.
    window.history.replaceState(null, '', loginPath(trip.next));
}

export const currentTrip = (): SocialTrip | null => trip;
export const endTrip = (): void => { trip = null; };
