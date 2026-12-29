import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { callNaverDatalab, callNaverSearch, resetNaverModeMemo } from '../naver/apiClient';
import { buildNaverSearchUrl, type NaverCredential } from '../naver/apiEndpoints';
import { isTotalCapped, withinSearchLimits } from '../naver/searchLimits';

const hub: NaverCredential = { id: 'h', secret: 's', mode: 'hub', label: 'hub' };
const legacy: NaverCredential = { id: 'l', secret: 's', mode: 'legacy', label: 'legacy' };
const BEFORE = new Date('2027-01-24T23:59:00+09:00');
const AFTER = new Date('2027-01-25T00:00:01+09:00');

const answer = (items: unknown[], urls: string[]) => async (url: string) => {
  urls.push(url);
  return { ok: true, status: 200, json: async () => ({ total: 200, items }) };
};
const ask = async (credentials: NaverCredential[], params: Record<string, string | number>, items: unknown[] = []) => {
  const urls: string[] = [];
  const result = await callNaverSearch<{ items: Array<Record<string, string>> }>('blog', { query: '제습기', ...params }, { credentials, fetchImpl: answer(items, urls) });
  return { result, query: new URL(urls[0]).searchParams };
};

describe('NAVER search limits from 2027-01-25', () => {
  beforeEach(() => { vi.useFakeTimers(); resetNaverModeMemo(); });
  afterEach(() => vi.useRealTimers());

  it('asks for what is allowed once the limits are in force', async () => {
    vi.setSystemTime(AFTER);
    const { query } = await ask([hub], { display: 100, start: 901, sort: 'date' });
    expect([query.get('display'), query.get('start'), query.get('sort'), query.get('query')]).toEqual(['20', '181', 'sim', '제습기']);
  });

  it('keeps the old request until the day before', async () => {
    vi.setSystemTime(BEFORE);
    const { query } = await ask([hub], { display: 100, sort: 'date' });
    expect([query.get('display'), query.get('sort')]).toEqual(['100', 'date']);
  });

  // [2026-12-29] The developer-center mail to the owner names the same limits and the same day, so the old key follows them too.
  it('holds the developer-center key to the same limits', async () => {
    vi.setSystemTime(AFTER);
    const { query } = await ask([legacy], { display: 100, start: 901, sort: 'date' });
    expect([query.get('display'), query.get('start'), query.get('sort')]).toEqual(['20', '181', 'sim']);
  });

  it('cannot be passed by: a caller that builds the address itself gets the limits as well (image search)', () => {
    vi.setSystemTime(AFTER);
    const image = new URL(buildNaverSearchUrl('image', { query: 'q', display: 100, sort: 'date' }, legacy)).searchParams;
    expect([image.get('display'), image.get('sort')]).toEqual(['20', 'sim']);
    vi.setSystemTime(BEFORE);
    expect(new URL(buildNaverSearchUrl('image', { query: 'q', display: 100, sort: 'date' }, hub)).searchParams.get('display')).toBe('100');
  });

  it('does not go around a used-up quota with a second key of the same kind', async () => {
    const second: NaverCredential = { ...hub, id: 'h2', label: 'hub2' };
    const run = async () => {
      const ids: string[] = [];
      const fetchImpl = async (_url: string, init: { headers: Record<string, string> }) => { ids.push(init.headers['X-NCP-APIGW-API-KEY-ID']); return { ok: false, status: 429 }; };
      await callNaverSearch('blog', { query: 'q' }, { credentials: [hub, second], fetchImpl, maxAttempts: 2, rotateOnQuota: true });
      return ids;
    };
    vi.setSystemTime(AFTER);
    expect(await run()).toEqual(['h']);
    vi.setSystemTime(BEFORE);
    expect(await run()).toEqual(['h', 'h2']);
  });

  it('does not go to the key of the other kind for searches either; the trend service keeps doing so', async () => {
    const run = async (call: typeof callNaverSearch | typeof callNaverDatalab, first: unknown) => {
      let asked = 0;
      const fetchImpl = async () => { asked += 1; return { ok: false, status: 429 }; };
      await (call as (a: unknown, b: unknown, c?: unknown) => Promise<unknown>)(...(first === 'blog'
        ? ['blog', { query: 'q' }, { credentials: [hub, legacy], fetchImpl }] as const
        : [{}, { credentials: [hub, legacy], fetchImpl }] as const));
      return asked;
    };
    vi.setSystemTime(AFTER);
    expect(await run(callNaverSearch, 'blog')).toBe(1);
    expect(await run(callNaverDatalab, null)).toBe(2);
    vi.setSystemTime(BEFORE);
    expect(await run(callNaverSearch, 'blog')).toBe(2);
  });

  it('puts the newest first for a caller that asked for it', async () => {
    vi.setSystemTime(AFTER);
    const items = [{ title: 'old', postdate: '20270101' }, { title: 'new', postdate: '20270124' }, { title: 'mid', postdate: '20270110' }];
    expect((await ask([hub], { sort: 'date' }, items)).result.data?.items.map((i) => i.title)).toEqual(['new', 'mid', 'old']);
    expect((await ask([hub], { sort: 'sim' }, items)).result.data?.items.map((i) => i.title)).toEqual(['old', 'new', 'mid']);
  });

  it('does not touch values that already fit, or local search', () => {
    expect(withinSearchLimits('news', { query: 'q', display: 5 }, AFTER.getTime())).toMatchObject({ display: 5 });
    expect(withinSearchLimits('local', { query: 'q', display: 5, sort: 'comment' }, AFTER.getTime())).toEqual({ query: 'q', display: 5, sort: 'comment' });
  });

  it('knows that 200 no longer counts the posts', () => {
    expect(isTotalCapped(200, AFTER.getTime())).toBe(true);
    expect(isTotalCapped(199, AFTER.getTime())).toBe(false);
    expect(isTotalCapped(200, BEFORE.getTime())).toBe(false);
  });
});
