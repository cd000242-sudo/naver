/**
 * The instagram source session: skips quietly without a usable session (one progress line, state recorded, no browser
 * when the record already says so), uses only the verified account, one post per heading, a per-person post cap,
 * the time budget and cancel. The browser and disk are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { createInstagramSource, INSTAGRAM_SKIP_LINE, type InstagramSourceDeps } from '../crawler/issueHarness/sources/instagramSource';
import type { InstagramPhotoBrowser } from '../social/instagram/instagramPageReader';
import type { InstagramConnectionState } from '../social/instagram/instagramSignals';

const RESULTS = [
  { href: '/siyang87_0/', text: 'siyang87_0 | 곽시양', verified: false },
  { href: '/siyang87k/', text: 'siyang87k | 곽시양 • 팔로워 47.9만명', verified: true },
];
const GRID = [
  { href: '/siyang87k/reel/R1/', alt: '릴스' },
  { href: '/siyang87k/p/Pwedding1/', alt: '어제 결혼식을 무사히 마쳤습니다' },
  { href: '/etihad/p/Pother1234/', alt: '협업 게시물' },
  { href: '/siyang87k/p/Ptraining/', alt: 'Photo by 곽시양 on November 23, 2026. 운동복' },
  { href: '/siyang87k/p/Pticket12/', alt: 'Photo by 곽시양 on September 03, 2026. 티켓' },
  { href: '/siyang87k/p/Pmarch123/', alt: 'Photo by 곽시양 on March 10, 2026.' },
];

function fake(state: InstagramConnectionState = 'connected', over: Partial<InstagramSourceDeps> = {}) {
  const clock = { t: Date.UTC(2026, 11, 1) };
  const fetched: string[] = [];
  const written: unknown[] = [];
  let opened = 0;
  let closed = 0;
  const browser: InstagramPhotoBrowser = {
    checkSession: vi.fn(async () => state),
    cookieLife: vi.fn(async () => ({ saved: true, expiresAt: 42 })),
    searchAccounts: vi.fn(async () => RESULTS),
    listPosts: vi.fn(async () => GRID),
    fetchPostPhoto: vi.fn(async (_handle: string, code: string) => { fetched.push(code); clock.t += 10_000; return { buffer: Buffer.from(code), width: 1440, height: 960 }; }),
    close: vi.fn(async () => { closed += 1; }),
  };
  const deps: Partial<InstagramSourceDeps> = {
    readRecord: async () => null,
    writeRecord: vi.fn(async (record) => { written.push(record); }),
    profileExists: () => true,
    openBrowser: vi.fn(async () => { opened += 1; return browser; }),
    save: vi.fn(async (_b: Buffer, code: string) => `file:///C:/tmp/bln-instagram-photos/ig-${code}-1.jpg`),
    log: vi.fn(),
    now: () => clock.t,
    ...over,
  };
  return { deps, browser, fetched, written, clock, opened: () => opened, closed: () => closed };
}

describe('createInstagramSource', () => {
  it('returns the matching own post with its address and the source line, and records the session', async () => {
    const f = fake();
    const notify = vi.fn();
    const source = createInstagramSource({ persons: ['곽시양'], notify, deps: f.deps });
    const [candidate] = await source.search('곽시양 결혼식 현장', 1);
    expect(candidate).toMatchObject({
      sourceName: 'instagram', pageUrl: 'https://www.instagram.com/siyang87k/p/Pwedding1/', credit: '사진 : 곽시양 인스타그램',
    });
    expect(candidate.caption).toContain('곽시양 인스타그램');
    expect(f.written[0]).toMatchObject({ state: 'connected', expiresAt: 42 });
    expect(f.closed()).toBe(1);
  });
  it('searches the account and reads the profile once for the whole post, never the same post twice', async () => {
    const f = fake();
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps });
    await source.search('결혼식', 1);
    await source.search('운동', 1);
    expect(f.browser.searchAccounts).toHaveBeenCalledTimes(1);
    expect(f.browser.listPosts).toHaveBeenCalledTimes(1);
    expect(f.fetched).toEqual(['Pwedding1', 'Ptraining']);
  });
  it('stops at three posts per person', async () => {
    const f = fake();
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps });
    for (const q of ['a', 'b', 'c', 'd']) await source.search(q, 1);
    expect(f.fetched).toHaveLength(3);
  });
  it('skips quietly on a login page: one line, state recorded, nothing returned', async () => {
    const f = fake('login-required');
    const notify = vi.fn();
    const source = createInstagramSource({ persons: ['곽시양'], notify, deps: f.deps });
    expect(await source.search('결혼식', 1)).toEqual([]);
    expect(await source.search('운동', 1)).toEqual([]);
    expect(notify).toHaveBeenCalledWith(INSTAGRAM_SKIP_LINE);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(f.written).toEqual([expect.objectContaining({ state: 'login-required' })]);
    expect(f.opened()).toBe(1);
  });
  it('does not even start Chrome when the record already says a login is needed or no profile exists', async () => {
    for (const over of [{ readRecord: async () => ({ state: 'login-required' as const, checkedAt: 1 }) }, { profileExists: () => false }]) {
      const f = fake('connected', over);
      const notify = vi.fn();
      expect(await createInstagramSource({ persons: ['곽시양'], notify, deps: f.deps }).search('x', 1)).toEqual([]);
      expect(f.opened()).toBe(0);
      expect(notify).toHaveBeenCalledWith(INSTAGRAM_SKIP_LINE);
    }
  });
  it('never uses an account without the badge', async () => {
    const f = fake();
    (f.browser.searchAccounts as ReturnType<typeof vi.fn>).mockResolvedValue([RESULTS[0]]);
    expect(await createInstagramSource({ persons: ['곽시양'], deps: f.deps }).search('결혼식', 1)).toEqual([]);
    expect(f.browser.listPosts).not.toHaveBeenCalled();
  });
  it('respects the time budget, cancel and a busy profile', async () => {
    const slow = fake();
    const source = createInstagramSource({ persons: ['곽시양'], maxMs: 15_000, deps: slow.deps });
    await source.search('a', 1);
    await source.search('b', 1);
    await source.search('c', 1);
    expect(slow.fetched).toHaveLength(2);
    const controller = new AbortController();
    const cancelled = fake();
    controller.abort();
    expect(await createInstagramSource({ persons: ['곽시양'], signal: controller.signal, deps: cancelled.deps }).search('a', 1)).toEqual([]);
    expect(cancelled.opened()).toBe(0);
    const busy = fake('connected', { openBrowser: vi.fn(async () => { throw new Error('INSTAGRAM_PROFILE_IN_USE'); }) });
    expect(await createInstagramSource({ persons: ['곽시양'], deps: busy.deps }).search('a', 1)).toEqual([]);
    expect(busy.written).toEqual([]);
  });
  it('does nothing without a person', async () => {
    const f = fake();
    expect(await createInstagramSource({ persons: [], deps: f.deps }).search('a', 1)).toEqual([]);
    expect(f.opened()).toBe(0);
  });
});
