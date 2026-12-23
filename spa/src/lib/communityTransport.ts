/**
 * Sends one community read so that a single silent request cannot stop the page.
 *
 * Apps Script needs 2-3 s for any request and now and then one request simply never answers (measured 2026-12-23:
 * 1 of 86 was silent for over 40 s while the next ones answered in 3 s). So a read may be given two routes: the second
 * is used at once when the first fails, and after `hedgeMs` when the first is still silent. The first usable answer
 * wins and the other request is dropped. Only for reads: a write must never be sent twice from here.
 */
import { EDGE_URL, GAS_URL } from './siteOps';

export type Route = { url: string; init?: RequestInit };
/** `payload` = a JSON object from the server (its `ok` may be false); otherwise why there is none. */
export type Answer = { payload: Record<string, unknown> } | { payload: null; problem: 'busy' | 'slow' | 'offline' };

export const TIMEOUT_MS = 20000;
/** How long the first route may stay silent. A slow but healthy Apps Script answer takes up to about 7 s. */
export const HEDGE_MS = 8000;

const isTimeout = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError';

async function askRoute(route: Route, controller: AbortController): Promise<Answer> {
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const response = await fetch(route.url, { ...route.init, cache: 'no-store', signal: controller.signal });
        const raw = await response.text();
        // GAS always answers 200, so another status is the edge saying "ask the server itself" (403, 429, 504).
        if (response.ok === false) return { payload: null, problem: 'busy' };
        try {
            const payload = JSON.parse(raw) as unknown;
            if (payload && typeof payload === 'object') return { payload: payload as Record<string, unknown> };
        } catch {
            // GAS answers a busy or over-quota moment with 200 + HTML.
        }
        return { payload: null, problem: 'busy' };
    } catch (error) {
        return { payload: null, problem: isTimeout(error) ? 'slow' : 'offline' };
    } finally {
        window.clearTimeout(timer);
    }
}

/** Never throws. One route = one plain request. */
export function askRoutes(routes: readonly Route[], hedgeMs: number = HEDGE_MS): Promise<Answer> {
    const controllers = routes.map(() => new AbortController());
    if (routes.length < 2) return askRoute(routes[0], controllers[0]);
    return new Promise((resolve) => {
        let done = false;
        let secondSent = false;
        let open = 1;
        const settle = (index: number, answer: Answer) => {
            open -= 1;
            if (done) return;
            if (!answer.payload && !secondSent) { sendSecond(); return; }
            if (!answer.payload && open > 0) return;
            done = true;
            window.clearTimeout(hedge);
            controllers.forEach((controller, other) => { if (other !== index) controller.abort(); });
            resolve(answer);
        };
        const sendSecond = () => {
            if (done || secondSent) return;
            secondSent = true;
            open += 1;
            void askRoute(routes[1], controllers[1]).then((answer) => settle(1, answer));
        };
        const hedge = window.setTimeout(sendSecond, hedgeMs);
        void askRoute(routes[0], controllers[0]).then((answer) => settle(0, answer));
    });
}

const post = (url: string, body: Record<string, unknown>): Route => ({
    url, init: { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) },
});

/** The edge copy only: for a number the page can live without, so it never costs Apps Script a second call. */
export const edgeRoute = (body: Record<string, unknown>): Route => post(EDGE_URL, body);
/** Every call that is not a read: Apps Script, once. */
export const directRoutes = (body: Record<string, unknown>): Route[] => [post(GAS_URL, body)];
/** A member's read: the token goes to Apps Script only, never to the edge. */
export const memberReadRoutes = (body: Record<string, unknown>): Route[] => [post(GAS_URL, body), post(GAS_URL, body)];
/** A read without a login: the edge copy, and Apps Script itself when the edge cannot help. */
export const guestReadRoutes = (body: Record<string, unknown>): Route[] => [post(EDGE_URL, body), post(GAS_URL, body)];

/** One picture of a post (base64 JPEG in JSON). Needs no login, so everybody reads the edge copy first. */
export function askPicture(action: string, postId: string, imageId: string): Promise<Answer> {
    const query = `?action=${action}&postId=${encodeURIComponent(postId)}&imageId=${encodeURIComponent(imageId)}`;
    return askRoutes([{ url: `${EDGE_URL}/${query}` }, { url: `${GAS_URL}${query}` }]);
}
