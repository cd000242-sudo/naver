import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeywordAnalyzer } from '../analytics/keywordAnalyzer';
import { resetDocumentLedger } from '../naver/documentLedger';

const search = vi.hoisted(() => vi.fn());
vi.mock('../naver/index.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../naver/index.js')>(),
  callNaverSearch: search,
}));

const BEFORE = new Date('2027-01-24T12:00:00+09:00');
const AFTER = new Date('2027-01-26T12:00:00+09:00');
const LEDGER = { schemaVersion: 1, words: { 제습기청소: [4200, 20270122], 오래된말: [900, 20260601] } };
const ledger = vi.fn();
const VOLUME = { monthlyPcQcCnt: 3000, monthlyMobileQcCnt: 6000, compIdx: '중간', plAvgDepth: 3 };

/** NAVER answers `total`; the page scrape, the news and the related words stay out of the way. */
function analyzerFor(total: number, related: string[] = []) {
  search.mockResolvedValue({ ok: true, status: 200, data: { total, items: [] } });
  const analyzer = new KeywordAnalyzer();
  analyzer.setNaverSearchConfig({ clientId: 'id', clientSecret: 'secret' });
  vi.spyOn(analyzer as any, 'fetchNewsSearchResults').mockResolvedValue({ totalCount: 0, recentNewsCount: 0, isTrending: false });
  vi.spyOn(analyzer as any, 'fetchRelatedKeywords').mockResolvedValue(related);
  return analyzer;
}

describe('a blog count that NAVER no longer tells (from 2027-01-25)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    resetDocumentLedger();
    ledger.mockResolvedValue(Response.json(LEDGER));
    vi.stubGlobal('fetch', ledger);
    vi.spyOn(axios, 'get').mockRejectedValue(new Error('unexpected request'));
    for (const level of ['log', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    search.mockReset();
    ledger.mockReset();
  });

  it('takes the count made before that day, and leaves a word that is not in the ledger unknown', async () => {
    vi.setSystemTime(AFTER);
    const analyzer = analyzerFor(200);
    expect((await analyzer.analyzeKeyword('제습기 청소')).blogCount).toBe(4200);
    const unknown = await analyzer.analyzeKeyword('처음 보는 말');
    expect(unknown.blogCount).toBeNull();
    expect(unknown.reasons.join()).toContain('200개까지만 알려 줍니다');
    expect((await analyzer.analyzeKeyword('오래된 말')).blogCount).toBeNull();
    expect(ledger).toHaveBeenCalledTimes(1);
    expect(axios.get).not.toHaveBeenCalled();
  });

  it('believes a small count, and asks nobody else before that day', async () => {
    vi.setSystemTime(AFTER);
    expect((await analyzerFor(37).analyzeKeyword('작은 말')).blogCount).toBe(37);
    vi.setSystemTime(BEFORE);
    expect((await analyzerFor(200).analyzeKeyword('제습기 청소')).blogCount).toBe(200);
    expect(ledger).not.toHaveBeenCalled();
  });

  it('never recommends a word as "few posts" when the count is unknown or could not be read', async () => {
    vi.setSystemTime(AFTER);
    const pick = async (analyzer: KeywordAnalyzer) => {
      const analyze = analyzer.analyzeKeyword.bind(analyzer);
      vi.spyOn(analyzer, 'analyzeKeyword').mockImplementation(async (word) => ({ ...await analyze(word), naverAdData: VOLUME as any }));
      return (await analyzer.findBlueOceanKeywords('제습기', 5)).map(({ keyword }) => keyword);
    };
    expect(await pick(analyzerFor(200, ['처음 보는 말', '제습기 청소']))).toEqual(['제습기 청소']);
    const unread = analyzerFor(200, ['처음 보는 말']);
    search.mockResolvedValue({ ok: false, status: 429, data: null, error: '한도' });
    expect(await pick(unread)).toEqual([]);
    vi.mocked(axios.get).mockResolvedValue({ data: '<div class="view_wrap"></div>'.repeat(3) });
    expect((await analyzerFor(200).analyzeKeyword('한 번 더')).blogCount).toBeNull();
  });

  it('works without the ledger: the count is unknown, and the file is not asked for again and again', async () => {
    vi.setSystemTime(AFTER);
    ledger.mockRejectedValue(new Error('offline'));
    const analyzer = analyzerFor(200);
    expect((await analyzer.analyzeKeyword('제습기 청소')).blogCount).toBeNull();
    expect((await analyzer.analyzeKeyword('제습기 필터')).blogCount).toBeNull();
    expect(ledger).toHaveBeenCalledTimes(1);
  });
});
