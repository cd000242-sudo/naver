/**
 * [2026-12-02 live measurement] DuckDuckGo's image endpoint answered 25 pictures per call when calls were 4+ seconds
 * apart, but a second call 0.3s later got HTTP 403, and after a burst of about a dozen calls it answered HTTP 202 with a
 * {"challenge":{"cc":"botnet"...}} body (the adapter read that as "no results" and kept asking). The adapter now keeps a
 * human pace and, once DuckDuckGo says "too many / automated", stops asking for a while. Network-free.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDdgBlockSignal, nextDdgSlot } from '../crawler/issueHarness/sources/duckduckgoSource.js';

describe('nextDdgSlot', () => {
  it('lets the first call go at once and spaces later calls by the minimum gap', () => {
    expect(nextDdgSlot(1000, 0, 4000)).toBe(1000);
    expect(nextDdgSlot(1000, 1000, 4000)).toBe(5000);
    expect(nextDdgSlot(2500, 1000, 4000)).toBe(5000);
  });

  it('does not delay a call that comes after the gap has passed', () => {
    expect(nextDdgSlot(9000, 1000, 4000)).toBe(9000);
  });
});

describe('isDdgBlockSignal', () => {
  it('treats 403 / 429 and the challenge body as a block', () => {
    expect(isDdgBlockSignal(403, undefined)).toBe(true);
    expect(isDdgBlockSignal(429, undefined)).toBe(true);
    expect(isDdgBlockSignal(202, { challenge: { cc: 'botnet', ct: 'x' } })).toBe(true);
  });

  it('does not treat a normal answer, an empty result list or a server error as a block', () => {
    expect(isDdgBlockSignal(200, { results: [] })).toBe(false);
    expect(isDdgBlockSignal(200, { results: [{ image: 'https://a/b.jpg' }] })).toBe(false);
    expect(isDdgBlockSignal(500, undefined)).toBe(false);
    expect(isDdgBlockSignal(200, null)).toBe(false);
  });
});

describe('duckduckgoSource.search pacing and cooldown', () => {
  const html = '<a href="/?vqd=4-123456789&x=1">';
  const okJson = { results: [{ image: 'https://img.example.com/a.jpg', thumbnail: 'https://t/a.jpg', width: 800, height: 600, title: '제목' }] };
  const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, text: async () => html, json: async () => body }) as unknown as Response;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const load = async () => (await import('../crawler/issueHarness/sources/duckduckgoSource.js')).duckduckgoSource;

  it('holds a second call back until the minimum gap has passed', async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes('i.js') ? reply(200, okJson) : reply(200, null)));
    const source = await load();
    expect(await source.search('김도영', 5)).toHaveLength(1);
    const callsAfterFirst = fetchMock.mock.calls.length;

    const second = source.search('김도영 트로피', 5);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst);
    await vi.advanceTimersByTimeAsync(4000);
    expect(await second).toHaveLength(1);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirst);
  });

  it('after a 403 stops asking altogether for the cooldown, then asks again', async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes('i.js') ? reply(403, null) : reply(200, null)));
    const source = await load();
    expect(await source.search('김도영', 5)).toEqual([]);
    const callsAfterBlock = fetchMock.mock.calls.length;

    // Inside the cooldown no request goes out at all, however long the caller waits for the gap.
    const during = source.search('김도영 트로피', 5);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await during).toEqual([]);
    expect(fetchMock.mock.calls.length).toBe(callsAfterBlock);

    // Past the cooldown it asks again.
    fetchMock.mockImplementation(async (url: string) => (String(url).includes('i.js') ? reply(200, okJson) : reply(200, null)));
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    const after = source.search('김도영 시즌', 5);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await after).toHaveLength(1);
  });

  it('reads the challenge body (HTTP 202) as a block, not as "no results"', async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes('i.js') ? reply(202, { challenge: { cc: 'botnet' } }) : reply(200, null)));
    const source = await load();
    expect(await source.search('김도영', 5)).toEqual([]);
    const callsAfterBlock = fetchMock.mock.calls.length;
    const during = source.search('김도영 트로피', 5);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await during).toEqual([]);
    expect(fetchMock.mock.calls.length).toBe(callsAfterBlock);
  });
});
