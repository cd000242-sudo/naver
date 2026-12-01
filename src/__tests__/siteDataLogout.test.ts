/**
 * Logout of one site in a dedicated profile: clears in the engine's open browser when there is one, otherwise in a
 * short headless browser; never when another Chrome owns the profile; the folder is never removed.
 */
import { describe, expect, it, vi } from 'vitest';
import { clearSiteDataInContext, logoutProfileSite, siteLogoutMessage, SITE_TARGETS } from '../image/siteDataLogout';

function fakeContext() {
  const cdp = { send: vi.fn(async () => ({})), detach: vi.fn(async () => undefined) };
  const page = { close: vi.fn(async () => undefined) };
  return {
    clearCookies: vi.fn(async () => undefined),
    newPage: vi.fn(async () => page),
    newCDPSession: vi.fn(async () => cdp),
    close: vi.fn(async () => undefined),
    cdp, page,
  };
}

describe('clearSiteDataInContext', () => {
  it('removes the cookies by domain and the storage of each origin, then closes its tab', async () => {
    const context = fakeContext();
    await clearSiteDataInContext(context as never, SITE_TARGETS.genspark);
    expect(context.clearCookies).toHaveBeenCalledWith({ domain: SITE_TARGETS.genspark.cookieDomain });
    expect(context.cdp.send).toHaveBeenCalledTimes(SITE_TARGETS.genspark.origins.length);
    expect(context.cdp.send.mock.calls[0][0]).toBe('Storage.clearDataForOrigin');
    expect(context.page.close).toHaveBeenCalled();
  });
  it('matches only its own site', () => {
    expect(SITE_TARGETS.dropshot.cookieDomain.test('.dropshot.io')).toBe(true);
    expect(SITE_TARGETS.dropshot.cookieDomain.test('.instagram.com')).toBe(false);
    expect(SITE_TARGETS.flow.cookieDomain.test('labs.google')).toBe(true);
    expect(SITE_TARGETS.flow.cookieDomain.test('.google.com')).toBe(true);
    expect(SITE_TARGETS.flow.cookieDomain.test('.genspark.ai')).toBe(false);
  });
});

describe('logoutProfileSite', () => {
  const base = () => ({ profileExists: () => true, profileBusy: vi.fn(async () => false), launchHeadless: vi.fn(async () => fakeContext() as never), clear: vi.fn(async () => undefined) });

  it('uses the engine\'s open browser and does not start another one', async () => {
    const open = fakeContext();
    const deps = { ...base(), openContext: () => open as never };
    await expect(logoutProfileSite(SITE_TARGETS.dropshot, deps)).resolves.toBe('cleared');
    expect(deps.clear).toHaveBeenCalledWith(open, SITE_TARGETS.dropshot);
    expect(deps.launchHeadless).not.toHaveBeenCalled();
    expect(open.close).not.toHaveBeenCalled();
  });
  it('opens and closes a headless browser when nothing is open', async () => {
    const launched = fakeContext();
    const deps = { ...base(), openContext: () => null, launchHeadless: vi.fn(async () => launched as never) };
    await expect(logoutProfileSite(SITE_TARGETS.flow, deps)).resolves.toBe('cleared');
    expect(launched.close).toHaveBeenCalled();
  });
  it('says busy or nothing saved without starting Chrome', async () => {
    const busy = { ...base(), openContext: () => null, profileBusy: vi.fn(async () => true) };
    await expect(logoutProfileSite(SITE_TARGETS.genspark, busy)).resolves.toBe('busy');
    const none = { ...base(), openContext: () => null, profileExists: () => false };
    await expect(logoutProfileSite(SITE_TARGETS.genspark, none)).resolves.toBe('nothing-saved');
    expect(busy.launchHeadless).not.toHaveBeenCalled();
    expect(none.launchHeadless).not.toHaveBeenCalled();
  });
  it('has a short line for each result', () => {
    expect(siteLogoutMessage('젠스파크', 'cleared')).toBe('이 PC에 저장된 젠스파크 로그인을 지웠습니다.');
    expect(siteLogoutMessage('젠스파크', 'busy')).toContain('창을 닫은 뒤');
  });
});
