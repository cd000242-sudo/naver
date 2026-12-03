/**
 * Instagram session: read-only status, a hidden check that records the verdict (state · time · expiry only), the login
 * window that closes once logged in, and a logout that clears only instagram.com data. Chrome is replaced by fakes.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkInstagramSession, instagramSessionStatus, logoutInstagram, openInstagramLoginWindow, type InstagramSessionDeps,
} from '../social/instagram/instagramSession';
import { releaseInstagramProfile, tryClaimInstagramProfile } from '../social/instagram/instagramBrowser';
import { readInstagramSessionRecord, writeInstagramSessionRecord } from '../social/instagram/instagramSessionStore';
import type { InstagramPageSignals } from '../social/instagram/instagramSignals';

const NOW_MS = 1_800_000_000_000;
const HOME: InstagramPageSignals = { url: 'https://www.instagram.com/', loginForm: false, navHome: true };
const LOGIN: InstagramPageSignals = { url: 'https://www.instagram.com/accounts/login/', loginForm: true, navHome: false };

function fakeContext(signals: InstagramPageSignals[], cookies: unknown[] = []) {
  let read = 0;
  const closeHandlers: Array<() => void> = [];
  const page = {
    goto: vi.fn(async () => null),
    evaluate: vi.fn(async () => signals[Math.min(read++, signals.length - 1)]),
  };
  const context = {
    pages: vi.fn(() => [page]),
    newPage: vi.fn(async () => page),
    cookies: vi.fn(async () => cookies),
    on: vi.fn((event: string, handler: () => void) => { if (event === 'close') closeHandlers.push(handler); }),
    close: vi.fn(async () => undefined),
  };
  return { context, page, fireClose: () => closeHandlers.forEach((h) => h()) };
}

function deps(context: unknown, over: Partial<InstagramSessionDeps> = {}) {
  const written: unknown[] = [];
  const d: Partial<InstagramSessionDeps> = {
    launch: vi.fn(async () => context as never),
    profileExists: () => true,
    profileBusy: async () => false,
    readRecord: async () => null,
    writeRecord: vi.fn(async (record) => { written.push(record); }),
    clear: vi.fn(async () => undefined),
    sleep: async () => undefined,
    now: () => NOW_MS,
    ...over,
  };
  return { d, written };
}

afterEach(() => { releaseInstagramProfile('collect'); });

describe('instagramSessionStatus', () => {
  it('reads the stored verdict without starting a browser', async () => {
    const { d } = deps(null, { readRecord: async () => ({ state: 'connected', checkedAt: 5, expiresAt: 9 }) });
    await expect(instagramSessionStatus(d)).resolves.toEqual({ state: 'connected', checkedAt: 5, expiresAt: 9, busy: false });
    expect(d.launch).not.toHaveBeenCalled();
  });
  it('is "unchecked" with a profile and nothing stored, "login-required" without a profile', async () => {
    expect((await instagramSessionStatus(deps(null).d)).state).toBe('unchecked');
    expect((await instagramSessionStatus(deps(null, { profileExists: () => false }).d)).state).toBe('login-required');
  });
});

describe('checkInstagramSession', () => {
  it('records connected with the session expiry and closes the hidden browser', async () => {
    const { context } = fakeContext([HOME], [{ name: 'sessionid', value: 'v', expires: NOW_MS / 1000 + 10, domain: '.instagram.com' }]);
    const { d, written } = deps(context);
    const reply = await checkInstagramSession(d);
    expect(reply.state).toBe('connected');
    expect(d.launch).toHaveBeenCalledWith(false);
    expect(written).toEqual([{ state: 'connected', checkedAt: NOW_MS, expiresAt: NOW_MS + 10_000 }]);
    expect(JSON.stringify(written)).not.toContain('"v"');
    expect(context.close).toHaveBeenCalled();
  });
  it('records login-required on the login page, and without a profile never starts Chrome', async () => {
    const { context } = fakeContext([LOGIN]);
    const first = deps(context);
    expect((await checkInstagramSession(first.d)).state).toBe('login-required');
    const none = deps(context, { profileExists: () => false });
    expect((await checkInstagramSession(none.d)).state).toBe('login-required');
    expect(none.d.launch).not.toHaveBeenCalled();
  });
  it('answers busy without touching the profile while photo collection holds it', async () => {
    expect(tryClaimInstagramProfile('collect')).toBe(true);
    const { d, written } = deps(fakeContext([HOME]).context);
    expect((await checkInstagramSession(d)).code).toBe('BUSY');
    expect(d.launch).not.toHaveBeenCalled();
    expect(written).toEqual([]);
  });
});

describe('openInstagramLoginWindow', () => {
  it('does not launch after cancellation and releases the profile when cancelled while waiting', async () => {
    const controller = new AbortController(); controller.abort();
    const initial = deps(fakeContext([LOGIN]).context);
    expect((await openInstagramLoginWindow({ ...initial.d, signal: controller.signal })).code).toBe('LOGIN_CANCELLED');
    expect(initial.d.launch).not.toHaveBeenCalled();
    const waiting = new AbortController();
    const f = fakeContext([LOGIN]);
    const d = deps(f.context, { sleep: async () => { waiting.abort(); } });
    expect((await openInstagramLoginWindow({ ...d.d, signal: waiting.signal })).code).toBe('LOGIN_CANCELLED');
    expect(f.context.close).toHaveBeenCalled();
    expect(d.written).toEqual([]);
    expect(tryClaimInstagramProfile('collect')).toBe(true);
  });
  it('opens a visible window, waits for the login and closes it', async () => {
    const { context } = fakeContext([LOGIN, LOGIN, HOME]);
    const { d, written } = deps(context);
    const reply = await openInstagramLoginWindow({ ...d, maxWaitMs: 30_000 });
    expect(d.launch).toHaveBeenCalledWith(true);
    expect(reply.state).toBe('connected');
    expect(written).toHaveLength(1);
    expect(context.close).toHaveBeenCalled();
  });
  it('stops when the person closes the window or the time runs out', async () => {
    const closed = fakeContext([LOGIN]);
    const sleep = vi.fn(async () => { closed.fireClose(); });
    expect((await openInstagramLoginWindow({ ...deps(closed.context, { sleep }).d, maxWaitMs: 30_000 })).code).toBe('LOGIN_WINDOW_CLOSED');
    const waiting = fakeContext([LOGIN]);
    expect((await openInstagramLoginWindow({ ...deps(waiting.context).d, maxWaitMs: 6_000 })).code).toBe('LOGIN_TIMEOUT');
  });
});

describe('logoutInstagram', () => {
  it('clears instagram.com data in a hidden browser and records login-required', async () => {
    const { context } = fakeContext([HOME]);
    const { d, written } = deps(context);
    const reply = await logoutInstagram(d);
    expect(reply.success).toBe(true);
    const target = (d.clear as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(target.cookieDomain.test('.instagram.com')).toBe(true);
    expect(target.cookieDomain.test('.google.com')).toBe(false);
    expect(written).toEqual([{ state: 'login-required', checkedAt: NOW_MS }]);
  });
  it('does nothing while another Chrome holds the profile', async () => {
    const { d, written } = deps(fakeContext([HOME]).context, { profileBusy: async () => true });
    expect((await logoutInstagram(d)).success).toBe(false);
    expect(d.launch).not.toHaveBeenCalled();
    expect(written).toEqual([]);
  });
});

describe('instagram session store', () => {
  let dir = '';
  afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); dir = ''; });
  it('writes only state, time and expiry', async () => {
    dir = await mkdtemp(join(tmpdir(), 'ig-store-'));
    const file = join(dir, 'instagram-session.json');
    await writeInstagramSessionRecord({ state: 'connected', checkedAt: 1, expiresAt: 2, sessionid: 'x' } as never, file);
    expect(JSON.parse(await readFile(file, 'utf-8'))).toEqual({ state: 'connected', checkedAt: 1, expiresAt: 2 });
    await expect(readInstagramSessionRecord(file)).resolves.toEqual({ state: 'connected', checkedAt: 1, expiresAt: 2 });
    await expect(readInstagramSessionRecord(join(dir, 'missing.json'))).resolves.toBeNull();
  });
});
