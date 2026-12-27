import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { callNaverSearch, resetNaverModeMemo } from '../naver/apiClient';
import type { NaverCredential } from '../naver/apiEndpoints';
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

describe('NAVER API HUB search limits from 2027-01-25', () => {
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

  it('leaves the developer-center key alone', async () => {
    vi.setSystemTime(AFTER);
    const { query } = await ask([legacy], { display: 100, sort: 'date' });
    expect([query.get('display'), query.get('sort')]).toEqual(['100', 'date']);
  });

  it('puts the newest first for a caller that asked for it', async () => {
    vi.setSystemTime(AFTER);
    const items = [{ title: 'old', postdate: '20270101' }, { title: 'new', postdate: '20270124' }, { title: 'mid', postdate: '20270110' }];
    expect((await ask([hub], { sort: 'date' }, items)).result.data?.items.map((i) => i.title)).toEqual(['new', 'mid', 'old']);
    expect((await ask([hub], { sort: 'sim' }, items)).result.data?.items.map((i) => i.title)).toEqual(['old', 'new', 'mid']);
  });

  it('does not touch values that already fit, or local search', () => {
    expect(withinSearchLimits('news', { query: 'q', display: 5 }, 'hub', AFTER.getTime())).toMatchObject({ display: 5 });
    expect(withinSearchLimits('local', { query: 'q', display: 5, sort: 'comment' }, 'hub', AFTER.getTime())).toEqual({ query: 'q', display: 5, sort: 'comment' });
  });

  it('knows that 200 no longer counts the posts', () => {
    expect(isTotalCapped(200, 'hub', AFTER.getTime())).toBe(true);
    expect(isTotalCapped(199, 'hub', AFTER.getTime())).toBe(false);
    expect(isTotalCapped(812345, 'legacy', AFTER.getTime())).toBe(false);
    expect(isTotalCapped(200, 'hub', BEFORE.getTime())).toBe(false);
  });
});
