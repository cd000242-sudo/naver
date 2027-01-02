import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const settle = () => new Promise(resolve => setImmediate(resolve));

test('periodic session checks leave the selected board alone and clear the view when login expires locally', async () => {
    const originalNow = Date.now;
    let now = originalNow();
    const session = { userId: 'trial-test', role: 'community', communityToken: 'test-only', sessionExpiresAt: new Date(now + 600000).toISOString() };
    const trial = { state: 'active', now, ends: now + 86400000, tracked: [], blog: { id: 'trial-test' } };
    const browser = fakeBrowser({
        'community-leword-trial': ({ board }) => ({ ok: true, trial: { ...trial, now }, board, items: [] }),
    });
    const state = [], effects = [];
    let timer, cleanup;
    const hooks = {
        useState(initial) {
            const i = state.push(initial) - 1;
            return [initial, value => { state[i] = value; }];
        },
        useCallback: fn => fn, useRef: current => ({ current }), useEffect: fn => effects.push(fn),
    };
    try {
        Date.now = () => now;
        globalThis.document = new EventTarget();
        window.setInterval = fn => { timer = fn; return 0; };
        const load = createLoader(hooks);
        const sessions = load('../../src/lib/communitySession.ts');
        browser.store.set(sessions.COMMUNITY_SESSION_KEY, JSON.stringify(session));
        browser.listen(sessions.COMMUNITY_SESSION_EVENT);
        const Panel = load('../../src/components/trial/TrialPanel.tsx').default;
        Panel({});
        cleanup = effects[0]();
        await settle();
        assert.deepEqual(browser.calls.map(c => c.op), ['status', 'feed']);
        assert.ok(state.some(s => s?.blog?.id === 'trial-test'));
        now += 310000;
        timer();
        await settle();
        assert.deepEqual(browser.calls.map(c => c.op), ['status', 'feed', 'status']);
        now += 310000;
        timer();
        await settle();
        assert.ok(browser.events.includes(sessions.COMMUNITY_SESSION_EVENT));
        assert.ok(!state.some(s => s?.blog || s?.trial));
    } finally {
        cleanup?.();
        Date.now = originalNow;
        delete globalThis.document;
        restoreBrowser();
    }
});
