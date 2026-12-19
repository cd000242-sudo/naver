import axios from 'axios';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeywordAnalyzer } from '../analytics/keywordAnalyzer';

const search = vi.hoisted(() => vi.fn());
vi.mock('../naver/index.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../naver/index.js')>(),
  callNaverSearch: search,
}));

const query = '나솔 35기 직업';
const config = { apiKey: 'sample-key', secretKey: 'sample-secret', customerId: '123' };
const match = { relKeyword: '나솔35기직업', monthlyPcQcCnt: '1,000', monthlyMobileQcCnt: 245, compIdx: '높음' };
const mockFetch = vi.fn();

function analyzerWithMocks() {
  const analyzer = new KeywordAnalyzer();
  vi.spyOn(analyzer as any, 'fetchBlogSearchResults').mockResolvedValue({ totalCount: 12, topAuthority: 'low', recentPostCount: 1 });
  vi.spyOn(analyzer as any, 'fetchNewsSearchResults').mockResolvedValue({ totalCount: 4, recentNewsCount: 1, isTrending: false });
  vi.spyOn(analyzer as any, 'fetchRelatedKeywords').mockResolvedValue([]);
  analyzer.setNaverAdConfig(config);
  return analyzer;
}

describe('keyword analysis SearchAd', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    vi.spyOn(axios, 'get').mockRejectedValue(new Error('unexpected request'));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    search.mockReset();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    mockFetch.mockReset();
  });

  it('normalizes spaced queries and preserves the exact keyword statistics', async () => {
    mockFetch.mockResolvedValueOnce(Response.json({ keywordList: [{ ...match, relKeyword: '나솔', monthlyPcQcCnt: 4000 }, match] }));
    const result = await analyzerWithMocks().analyzeKeyword(query);
    expect(result.naverAdData).toMatchObject({ monthlyPcQcCnt: 1000, monthlyMobileQcCnt: 245, compIdx: '높음' });
    expect(new URL(mockFetch.mock.calls[0][0]).searchParams.get('hintKeywords')).toBe('나솔35기직업');
    expect(axios.get).not.toHaveBeenCalled();
  });

  it('does not borrow another phrase’s counts or cache an unavailable result for 30 minutes', async () => {
    const analyzer = analyzerWithMocks();
    mockFetch.mockResolvedValueOnce(Response.json({ keywordList: [{ ...match, relKeyword: '나솔' }] }))
      .mockResolvedValueOnce(Response.json({ keywordList: [match] }));
    expect((await analyzer.analyzeKeyword(query)).naverAdData).toBeUndefined();
    expect((await analyzer.analyzeKeyword(query)).naverAdData?.monthlyPcQcCnt).toBe(1000);
  });

  it('invalidates measured data when credentials change, but reuses the same account cache', async () => {
    const analyzer = analyzerWithMocks();
    mockFetch.mockResolvedValueOnce(Response.json({ keywordList: [match] }));
    await analyzer.analyzeKeyword(query);
    analyzer.setNaverAdConfig({ ...config });
    expect((await analyzer.analyzeKeyword(query)).naverAdData?.monthlyMobileQcCnt).toBe(245);
    analyzer.setNaverAdConfig({ ...config, secretKey: '' });
    expect((await analyzer.analyzeKeyword(query)).naverAdData).toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('passes an empty Ad config to the shared IPC analyzer if the user removed the keys', () => {
    const source = readFileSync(new URL('../main/ipc/keywordHandlers.ts', import.meta.url), 'utf8');
    expect(source).not.toContain('if (config.naverAdApiKey &&');
    expect(source).toContain("apiKey: config.naverAdApiKey ?? ''");
    expect(source).not.toContain('if (config.naverDatalabClientId &&');
    expect(source).toContain("clientId: config.naverDatalabClientId ?? ''");
  });

  it('refreshes document counts after removal and keeps HUB without replaying the stale DataLab env copy', async () => {
    vi.stubEnv('NAVER_DATALAB_CLIENT_ID', 'removed-client');
    vi.stubEnv('NAVER_DATALAB_CLIENT_SECRET', 'removed-secret');
    vi.stubEnv('NAVER_HUB_CLIENT_ID', 'sample-hub');
    vi.stubEnv('NAVER_HUB_CLIENT_SECRET', 'sample-hub-secret');
    const analyzer = new KeywordAnalyzer();
    vi.spyOn(analyzer as any, 'fetchNewsSearchResults').mockResolvedValue({ totalCount: 1, isTrending: false });
    vi.spyOn(analyzer as any, 'fetchRelatedKeywords').mockResolvedValue([]);
    search.mockResolvedValueOnce({ ok: true, data: { total: 10, items: [] } })
      .mockResolvedValueOnce({ ok: true, data: { total: 20, items: [] } });
    const current = { clientId: 'removed-client', clientSecret: 'removed-secret' };
    analyzer.setNaverSearchConfig(current);
    expect((await analyzer.analyzeKeyword(query)).blogCount).toBe(10);
    analyzer.setNaverSearchConfig({ ...current });
    expect((await analyzer.analyzeKeyword(query)).blogCount).toBe(10);
    analyzer.setNaverSearchConfig({ clientId: '', clientSecret: '' });
    expect((await analyzer.analyzeKeyword(query)).blogCount).toBe(20);
    const creds = search.mock.calls[1][2].credentials;
    expect(creds.some((c: { id: string }) => c.id === 'sample-hub')).toBe(true);
    expect(creds.some((c: { id: string }) => c.id === 'removed-client')).toBe(false);
  });

  it('prevents old in-flight searches from repopulating the new account cache', async () => {
    const analyzer = analyzerWithMocks();
    analyzer.setNaverAdConfig({ ...config, secretKey: '' });
    analyzer.setNaverSearchConfig({ clientId: 'first', clientSecret: 'sample-secret' });
    const first = analyzer.analyzeKeyword(query);
    analyzer.setNaverSearchConfig({ clientId: 'second', clientSecret: 'sample-secret' });
    await first;
    await analyzer.analyzeKeyword(query);
    expect((analyzer as any).fetchBlogSearchResults).toHaveBeenCalledTimes(2);
  });
});
