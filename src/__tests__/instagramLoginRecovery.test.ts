import { describe, expect, it, vi } from 'vitest';
import { createInstagramLoginRecovery } from '../social/instagram/instagramLoginRecovery.js';

describe('Instagram collection login recovery', () => {
  it('shares one login result across concurrent searches and widened passes', async () => {
    const openLogin = vi.fn(async () => ({ state: 'connected' as const, message: 'ok' }));
    const recover = createInstagramLoginRecovery({ openLogin });
    expect(await Promise.all([recover(), recover()])).toEqual([true, true]);
    expect(await recover()).toBe(true);
    expect(openLogin).toHaveBeenCalledTimes(1);
  });
  it.each(['LOGIN_WINDOW_CLOSED', 'LOGIN_TIMEOUT', 'BUSY'] as const)('does not reopen after %s', async code => {
    const openLogin = vi.fn(async () => ({ state: 'login-required' as const, code, message: 'private' }));
    const notify = vi.fn();
    const recover = createInstagramLoginRecovery({ openLogin, notify });
    expect(await recover()).toBe(false);
    expect(await recover()).toBe(false);
    expect(openLogin).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(notify.mock.calls)).not.toContain('private');
  });
  it('handles errors without logging session details and never opens after cancellation', async () => {
    const openLogin = vi.fn(async () => { throw new Error('secret'); });
    const notify = vi.fn();
    expect(await createInstagramLoginRecovery({ openLogin, notify })()).toBe(false);
    expect(JSON.stringify(notify.mock.calls)).not.toContain('secret');
    const controller = new AbortController(); controller.abort();
    openLogin.mockClear();
    expect(await createInstagramLoginRecovery({ openLogin, signal: controller.signal })()).toBe(false);
    expect(openLogin).not.toHaveBeenCalled();
  });
  it('does not resume when cancelled during login and ignores a disconnected progress view', async () => {
    const controller = new AbortController();
    const recover = createInstagramLoginRecovery({ signal: controller.signal,
      notify: () => { throw new Error('window gone'); },
      openLogin: async () => { controller.abort(); return { state: 'connected', message: 'ok' }; },
    });
    expect(await recover()).toBe(false);
  });
});
