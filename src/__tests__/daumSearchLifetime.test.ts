import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const deps = vi.hoisted(() => ({
  launchAdaptedBrowser: vi.fn(),
  createOptimizedAdaptedPage: vi.fn(),
  fetchArticleOgImage: vi.fn(),
}));
vi.mock('../automation/browserAdapter.js', () => deps);
vi.mock('../crawler/issueHarness/sources/newsOgImageSource.js', () => deps);
import { daumImageSource } from '../crawler/issueHarness/sources/daumImageSource.js';

function deferred<T>() {
  let resolve!: (data: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

const article = 'https://example.org/news/1';
const original = 'https://example.org/full.jpg';
const raw = [{ thumb: 'https://search2.kakaocdn.net/argon/320x0_85_wr/1', href: article, caption: '앨범 공개' }];
const search = () => daumImageSource.search('아이유 앨범', 15);
const page = { goto: vi.fn(), evaluate: vi.fn() };
const close = vi.fn();

async function completedWithin(ms: number) {
  const completed = vi.fn();
  const pending = search().then(result => { completed(result); return result; });
  await vi.advanceTimersByTimeAsync(ms);
  expect(completed).toHaveBeenCalledOnce();
  return pending;
}

describe('Daum browser lifetime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetAllMocks();
    close.mockResolvedValue(undefined);
    deps.launchAdaptedBrowser.mockResolvedValue({ close });
    deps.createOptimizedAdaptedPage.mockResolvedValue(page);
    page.goto.mockResolvedValue(undefined);
    page.evaluate.mockResolvedValueOnce(undefined).mockResolvedValueOnce(raw);
    deps.fetchArticleOgImage.mockResolvedValue({ image: original, title: '앨범' });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the original article picture first even when browser teardown stalls', async () => {
    const closing = deferred<void>();
    close.mockReturnValue(closing.promise);
    const results = await completedWithin(1_500);
    expect(results.map(r => r.url)).toEqual([original, 'https://search2.kakaocdn.net/argon/656x0_80_wr/1']);
    expect(results[0]).toMatchObject({ caption: '앨범 공개', pageUrl: article });
    expect(close).toHaveBeenCalledOnce();
    closing.reject(new Error('late close failure'));
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns control to the next source when both navigation and cleanup fail', async () => {
    page.goto.mockRejectedValue(new Error('navigation timed out'));
    close.mockReturnValue(deferred<void>().promise);
    expect(await completedWithin(1_500)).toEqual([]);
    expect(close).toHaveBeenCalledOnce();
    expect(page.evaluate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes a browser delivered after the deadline without opening a page', async () => {
    const launching = deferred<{ close: typeof close }>();
    deps.launchAdaptedBrowser.mockReturnValue(launching.promise);
    expect(await completedWithin(16_000)).toEqual([]);
    launching.resolve({ close });
    await vi.advanceTimersByTimeAsync(0);
    expect(close).toHaveBeenCalledOnce();
    expect(deps.createOptimizedAdaptedPage).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['new page', 'navigate', 'scroll', 'extract'])('bounds a slow %s without continuing the abandoned query', async step => {
    const stalled = deferred<unknown>();
    if (step === 'new page') deps.createOptimizedAdaptedPage.mockReturnValue(stalled.promise);
    if (step === 'navigate') page.goto.mockReturnValue(stalled.promise);
    if (step === 'scroll') page.evaluate.mockReset().mockReturnValueOnce(stalled.promise);
    if (step === 'extract') page.evaluate.mockReset().mockResolvedValueOnce(undefined).mockReturnValueOnce(stalled.promise);
    expect(await completedWithin(16_000)).toEqual([]);
    if (step === 'new page') stalled.resolve(page);
    else if (step === 'scroll') stalled.resolve(undefined);
    else stalled.reject(new Error('late page failure'));
    await vi.advanceTimersByTimeAsync(0);
    expect(page.goto).toHaveBeenCalledTimes(step === 'new page' ? 0 : 1);
    expect(page.evaluate).toHaveBeenCalledTimes(step === 'scroll' ? 1 : step === 'extract' ? 2 : 0);
    expect(close).toHaveBeenCalledOnce();
    expect(deps.fetchArticleOgImage).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps responsive results, handles a thrown close error and leaves no timer', async () => {
    close.mockImplementation(() => { throw new Error('already disconnected'); });
    expect((await completedWithin(0))[0]?.url).toBe(original);
    expect(close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
