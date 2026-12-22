/**
 * The instagram source session: skips quietly without a usable session (one progress line, state recorded, no browser
 * when the record already says so), uses only the verified account, one post per heading, a per-person post cap,
 * the time budget and cancel. The browser and disk are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { createInstagramSource, createInstagramSourceSession, INSTAGRAM_SKIP_LINE, type InstagramSourceDeps } from '../crawler/issueHarness/sources/instagramSource';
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
  it('only permits background reads of an authenticated feed with remaining posts', async () => {
    const f = fake();
    const abort = new AbortController();
    const src = createInstagramSource({ persons: ['곽시양'], deps: f.deps, signal: abort.signal });
    expect(src.canPrepareNext?.()).toBe(false);
    await src.search('곽시양', 1);
    expect(src.canPrepareNext?.()).toBe(true);
    abort.abort();
    expect(src.canPrepareNext?.()).toBe(false);
  });
  it('shares the same post allowance and used posts across repair rounds without retaining a browser', async () => {
    const f = fake();
    const session = createInstagramSourceSession();
    const options = { persons: ['곽시양'], deps: f.deps };
    const first = session.get(options);
    await first.search('결혼식', 1);
    const repaired = session.get(options);
    expect(repaired).toBe(first);
    await repaired.search('운동', 1);
    await repaired.search('티켓', 1);
    await repaired.search('다른 사진', 1);
    expect(f.fetched).toHaveLength(3);
    expect(new Set(f.fetched).size).toBe(3);
    expect(f.opened()).toBe(f.closed());
  });
  it('keeps remaining post attempts for later sections when the first hero download fails', async () => {
    const f = fake();
    vi.mocked(f.browser.fetchPostPhoto).mockResolvedValueOnce(null);
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps });
    expect(await source.search('결혼식', 1)).toEqual([]);
    expect(f.browser.fetchPostPhoto).toHaveBeenCalledTimes(1);
    expect(await source.search('운동', 1)).toHaveLength(1);
    expect(f.browser.fetchPostPhoto).toHaveBeenCalledTimes(2);
  });
  it('does not charge other source work or login waits between headings to its collection budget', async () => {
    const f = fake();
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps, maxMs: 15_000 });
    expect(await source.search('결혼식', 1)).toHaveLength(1);
    f.clock.t += 600_000;
    expect(await source.search('운동', 1)).toHaveLength(1);
    expect(await source.search('티켓', 1)).toEqual([]);
    expect(f.browser.fetchPostPhoto).toHaveBeenCalledTimes(2);
  });
  it('checks an existing profile before prompting for a stale stored login-required verdict', async () => {
    const f = fake('connected', { readRecord: async () => ({ state: 'login-required', checkedAt: 1 }) });
    const login = vi.fn(async () => true);
    expect(await createInstagramSource({ persons: ['곽시양'], deps: f.deps, onInstagramLoginRequired: login }).search('운동', 1)).toHaveLength(1);
    expect(login).not.toHaveBeenCalled();
  });
  it('preserves a known original post date without inventing a date for undated photos', async () => {
    const f = fake();
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps });
    const [undated] = await source.search('결혼식', 1);
    expect(undated).not.toHaveProperty('sourcePublishedAt');
    const [dated] = await source.search('운동', 1);
    expect(dated).toMatchObject({ sourcePublishedAt: '2026-11-23T00:00:00.000Z', publicationDateSource: 'instagram-post' });
  });
  it('asks once for a missing profile and resumes this search after login', async () => {
    const f = fake('connected', { profileExists: () => false });
    const login = vi.fn(async () => true);
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps, onInstagramLoginRequired: login });
    expect(await source.search('결혼식', 1)).toHaveLength(1);
    await source.search('운동', 1);
    expect(login).toHaveBeenCalledTimes(1);
  });
  it('closes the expired collection session before login and excludes login waiting from its budget', async () => {
    const f = fake('login-required');
    const login = vi.fn(async () => {
      expect(f.closed()).toBe(1);
      f.clock.t += 600_000;
      vi.mocked(f.browser.checkSession).mockResolvedValue('connected');
      return true;
    });
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps, onInstagramLoginRequired: login });
    expect(await source.search('결혼식', 1)).toHaveLength(1);
    expect(f.opened()).toBe(2);
    expect(f.closed()).toBe(2);
  });
  it.each([false, 'throw', 'still-expired'])('never repeats a login prompt after %s', async (outcome) => {
    const f = fake('challenge');
    const login = vi.fn(async () => {
      if (outcome === 'throw') throw new Error('private-session-details');
      return outcome === 'still-expired';
    });
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps, onInstagramLoginRequired: login });
    expect(await source.search('결혼식', 1)).toEqual([]);
    expect(await source.search('운동', 1)).toEqual([]);
    expect(login).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(f.deps.log!).mock.calls)).not.toContain('private-session-details');
  });
  it('does not open login if collection browser cleanup fails or collection is cancelled', async () => {
    const f = fake('login-required');
    vi.mocked(f.browser.close).mockRejectedValue(new Error('close failed'));
    const login = vi.fn(async () => true);
    expect(await createInstagramSource({ persons: ['곽시양'], deps: f.deps, onInstagramLoginRequired: login }).search('x', 1)).toEqual([]);
    expect(login).not.toHaveBeenCalled();
    const controller = new AbortController();
    const cancelled = fake('login-required');
    vi.mocked(cancelled.browser.close).mockImplementation(async () => { controller.abort(); });
    expect(await createInstagramSource({ persons: ['곽시양'], deps: cancelled.deps, signal: controller.signal, onInstagramLoginRequired: login }).search('x', 1)).toEqual([]);
    expect(login).not.toHaveBeenCalled();
  });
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

it('does not save a post returned after cancellation',async()=>{
  const f=fake();
  const abort=new AbortController();
  vi.mocked(f.browser.fetchPostPhoto).mockImplementationOnce(async()=>{
    abort.abort();
    return {buffer:Buffer.from('bytes'),width:800,height:800};
  });
  const source=createInstagramSource({persons:['곽시양'],deps:f.deps,signal:abort.signal});
  expect(await source.search('곽시양',1)).toEqual([]);
  expect(f.deps.save).not.toHaveBeenCalled();
  expect(f.closed()).toBe(1);
});

describe('Instagram teardown during photo collection', () => {
  it('reserves the profile before checking the session or starting a browser', async () => {
    const f = fake();
    const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps });
    const [first, second] = await Promise.all([source.search('결혼식', 1), source.search('운동복', 1)]);
    expect(f.opened()).toBe(1);
    expect(first).toHaveLength(1);
    expect(second).toEqual([]);
  });

  it('stops the session on a late close failure without losing the saved photo', async () => {
    vi.useFakeTimers();
    const f = fake();
    let fail!: () => void;
    const closing = new Promise<void>((_, reject) => { fail = () => reject(new Error('close failed')); });
    vi.mocked(f.browser.close).mockReturnValueOnce(closing);
    try {
      const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps });
      const result = source.search('곽시양 결혼식', 1);
      await vi.advanceTimersByTimeAsync(1200);
      expect(await result).toHaveLength(1);
      fail();
      await vi.advanceTimersByTimeAsync(0);
      expect(source.canPrepareNext?.()).toBe(false);
      expect(await source.search('운동복', 1)).toEqual([]);
      expect(f.opened()).toBe(1);
    } finally {
      fail();
      vi.useRealTimers();
    }
  });

  it('returns a saved photo promptly but cannot reuse the profile until close finishes', async () => {
    vi.useFakeTimers();
    const f = fake();
    let finish!: () => void;
    const closing = new Promise<void>(resolve => { finish = resolve; });
    vi.mocked(f.browser.close).mockReturnValueOnce(closing);
    try {
      const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps });
      const arrived = vi.fn();
      const result = source.search('곽시양 결혼식', 1).then(photos => { arrived(); return photos; });
      await vi.advanceTimersByTimeAsync(1200);
      expect(arrived).toHaveBeenCalledOnce();
      expect(await result).toHaveLength(1);
      expect(source.canPrepareNext?.()).toBe(false);
      expect(await source.search('운동복', 1)).toEqual([]);
      expect(f.opened()).toBe(1);
      finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(source.canPrepareNext?.()).toBe(true);
      expect(await source.search('운동복', 1)).toHaveLength(1);
    } finally {
      finish();
      vi.useRealTimers();
    }
  });

  it('waits for profile close before interactive sign-in, even after the fast return deadline', async () => {
    vi.useFakeTimers();
    const f = fake('login-required');
    let finish!: () => void;
    const closing = new Promise<void>(resolve => { finish = resolve; });
    vi.mocked(f.browser.close).mockReturnValueOnce(closing);
    const login = vi.fn(async () => false);
    try {
      const source = createInstagramSource({ persons: ['곽시양'], deps: f.deps, onInstagramLoginRequired: login });
      const result = source.search('곽시양 결혼식', 1);
      await vi.advanceTimersByTimeAsync(1200);
      expect(login).not.toHaveBeenCalled();
      finish();
      expect(await result).toEqual([]);
      expect(login).toHaveBeenCalledOnce();
    } finally {
      finish();
      vi.useRealTimers();
    }
  });
});

it('honors the real session clock and recovers safely from an unavailable record store', async () => {
  const f = fake();
  const { now: _clock, ...deps } = f.deps;
  const source = createInstagramSource({
    persons: ['곽시양'],
    deps: {
      ...deps,
      readRecord: async () => { throw new Error('unavailable'); },
      writeRecord: async () => { throw new Error('read-only'); },
    },
  });
  expect(await source.search('결혼식', 1)).toHaveLength(1);
  expect(f.closed()).toBe(1);
});

it('closes a failed photo read, then allows another heading to use the remaining feed', async () => {
  const f = fake();
  vi.mocked(f.browser.fetchPostPhoto).mockRejectedValueOnce(new Error('download failed'));
  const source = createInstagramSource({ persons: ['곽시양'], deps:f.deps });
  expect(await source.search('결혼식', 1)).toHaveLength(0);
  expect(f.closed()).toBe(1);
  expect(await source.search('운동복', 1)).toHaveLength(1);
  expect(f.closed()).toBe(2);
});
