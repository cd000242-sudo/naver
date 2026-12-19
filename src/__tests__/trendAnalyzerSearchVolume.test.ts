import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trendAnalyzer } from '../agents/trendAnalyzer';

const query = '나솔 35기 직업';
const mockFetch = vi.fn();
const run = () => trendAnalyzer.getSearchVolume(query, 'sample-key', 'sample-secret', '123');

describe('SearchAd keyword volume', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    mockFetch.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const apiConfig = {
    naverAdApiKey: 'sample-key', naverAdSecretKey: 'sample-secret', naverAdCustomerId: '123',
    naverDatalabClientId: 'sample-client', naverDatalabClientSecret: 'sample-client-secret',
  };

  it('skips unconfigured SearchAd while keeping document counts', async () => {
    const volume = vi.spyOn(trendAnalyzer, 'getSearchVolume').mockResolvedValue(-1);
    vi.spyOn(trendAnalyzer, 'getDocumentCount').mockResolvedValue(505);
    expect(await trendAnalyzer.getKeywordMetrics(query, { ...apiConfig, naverAdApiKey: '' }))
      .toStrictEqual({ documentCount: 505 });
    expect(volume).not.toHaveBeenCalled();
  });

  it.each([
    [-1, 0, undefined],
    [-1, 3, { documentCount: 3 }],
    [0, 0, { searchVolume: 0 }],
    [30, 4, { searchVolume: 30, documentCount: 4 }],
  ] as const)('keeps measured values only (%#)', async (search, docs, result) => {
    vi.spyOn(trendAnalyzer, 'getSearchVolume').mockResolvedValue(search);
    vi.spyOn(trendAnalyzer, 'getDocumentCount').mockResolvedValue(docs);
    expect(await trendAnalyzer.getKeywordMetrics(query, apiConfig)).toStrictEqual(result);
  });

  it('never infers opportunity from an unavailable volume or contaminates cached trends', async () => {
    const keywords = [{ keyword: query }];
    vi.spyOn(trendAnalyzer, 'getRealtimeTrends').mockResolvedValue({
      success: true, dataSource: ['sample'], keywords, timestamp: '2026-01-01',
    });
    vi.spyOn(trendAnalyzer, 'getSearchVolume').mockResolvedValueOnce(200).mockResolvedValue(-1);
    vi.spyOn(trendAnalyzer, 'getDocumentCount').mockResolvedValue(50);
    const analyze = () => trendAnalyzer.getSmartTrends(undefined, 'sample-client', 'sample-client-secret',
      'sample-key', 'sample-secret', '123');
    const first = await analyze();
    expect(first.keywords[0]).toMatchObject({ goldenRatio: 4, isBlueOcean: true });
    const second = await analyze();
    expect(second.keywords[0]).toStrictEqual({ keyword: query, documentCount: 50 });
    expect(second.dataSource).not.toContain('네이버 광고 API');
    expect(keywords).toStrictEqual([{ keyword: query }]);
  });

  it.each([
    ['', '', ''],
    ['sample-key', '', '123'],
    ['sample-key', '  \u200b ', '123'],
    ['sample-key', '••••', '123'],
    ['sample-key', 'enc:v1:unreadable', '123'],
    ['sample-key', 'sample-secret', '고객ID'],
    ['sample-key\r\nother', 'sample-secret', '123'],
  ])('never sends a request with missing or malformed settings (%#)', async (key, secret, customer) => {
    vi.stubEnv('NAVER_AD_SECRET_KEY', 'stale-secret');
    expect(await trendAnalyzer.getSearchVolume(query, key, secret, customer)).toBe(-1);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('normalizes paste artifacts before signing, preserving literal punctuation and selecting the exact phrase', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1700000000123);
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ keywordList: [
      { relKeyword: '나솔', monthlyPcQcCnt: 9000, monthlyMobileQcCnt: 3000 },
      { relKeyword: '나솔 35기직업', monthlyPcQcCnt: '1,000', monthlyMobileQcCnt: 234 },
    ] })));
    expect(await trendAnalyzer.getSearchVolume(query, ' sample-key ', ' xy--z\u200b==\n', ' 123 ')).toBe(1234);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(new URL(url).searchParams.get('hintKeywords')).toBe('나솔35기직업');
    expect(options.headers).toMatchObject({
      'X-API-KEY': 'sample-key', 'X-Customer': '123', 'X-Timestamp': '1700000000123',
      'X-Signature': createHmac('sha256', 'xy--z==').update('1700000000123.GET./keywordstool').digest('base64'),
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('does not log a rejected signature or a raw transport error', async () => {
    mockFetch.mockResolvedValueOnce(new Response('{"signature":"private-payload"}', { status: 403 }))
      .mockRejectedValueOnce(new Error('private-payload'));
    expect(await run()).toBe(-1);
    expect(await run()).toBe(-1);
    const warnings = vi.mocked(console.warn).mock.calls.flat().map(String).join(' ');
    expect(warnings).toContain('403');
    expect(warnings).not.toContain('private-payload');
  });

  it.each([{}, { keywordList: [] }, { keywordList: [{ relKeyword: '나솔', monthlyPcQcCnt: 400 }] },
    { keywordList: [{ relKeyword: '나솔35기직업', monthlyPcQcCnt: 0 }] },
    { keywordList: [{ relKeyword: '나솔35기직업', monthlyPcQcCnt: 'unknown', monthlyMobileQcCnt: 20 }] }])(
    'never reports a related term or missing response as a measurement (%#)', async data => {
      mockFetch.mockResolvedValue(new Response(JSON.stringify(data)));
      expect(await run()).toBe(-1);
    });

  it('distinguishes zero from an unavailable lookup', async () => {
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ keywordList: [
      { relKeyword: '나솔35기직업', monthlyPcQcCnt: 0, monthlyMobileQcCnt: '0' },
    ] })));
    expect(await run()).toBe(0);
  });
});
