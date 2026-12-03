import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock('../naver/index.js', () => ({ callNaverSearch: api.search, resolveAllNaverCredentials: () => [{ id: 'test' }] }));
import { normalizeSourcePublishedAt, prefersRecentSources } from '../crawler/issueHarness/sourceRecency.js';
import { extractArticlePublishedAt, fetchArticleOgImage, newsOgImageSource } from '../crawler/issueHarness/sources/newsOgImageSource.js';
import { rankCleanCandidates } from '../crawler/issueHarness/funnel.js';
import { naverApiDateSource } from '../crawler/issueHarness/sources/naverApiSource.js';
import type { FetchedCandidate } from '../crawler/issueHarness/candidateFetcher.js';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const now = Date.parse('2026-12-03T00:00:00Z');
beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(now); });
const photo = (url: string, date?: string, score = 90): FetchedCandidate => ({ candidate: { url, sourceName: 'news-og', query: '', ...(date ? { sourcePublishedAt: date, publicationDateSource: 'news-api' as const } : {}) }, width: 800, height: 600, buffer: Buffer.alloc(0), dhash: 0n, relevanceScore: score, qualityScore: 80 });

describe('evidence-based source publication dates', () => {
  it('uses one article fetch to retain OG and the second body photo with its own caption and credit', async () => {
    api.search.mockResolvedValue({ ok: true, data: { items: [{ originallink: 'https://original.example/article' }] } });
    const fetcher = vi.fn(async () => new Response('<meta property="og:image" content="https://img.example/portrait.jpg"><meta property="og:title" content="가인 활동 재개"><meta property="article:published_time" content="2026-12-01T00:00:00Z"><article><figure><img src="https://img.example/portrait.jpg"></figure><figure><img src="/letter.jpg" alt="자필 편지 원문"><figcaption>팬들에게 전한 마음. 출처: 공식 SNS</figcaption></figure></article>'));
    vi.stubGlobal('fetch', fetcher);
    const result = await newsOgImageSource.search('가인 편지', 8);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(2);
    expect(result[1]).toMatchObject({ url: 'https://original.example/letter.jpg', pageUrl: 'https://original.example/article', credit: '출처: 공식 SNS', sourcePublishedAt: '2026-12-01T00:00:00.000Z', publicationDateSource: 'article-meta' });
    expect(result[1].caption).toContain('가인 활동 재개');
    expect(result[1].caption).toContain('자필 편지 원문');
  });
  it('keeps single-image fetch compatibility and returns at most eight unique photos within caller cap', async () => {
    api.search.mockResolvedValue({ ok: true, data: { items: [{ originallink: 'https://original.example/article' }] } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(`<meta property="og:image" content="https://img.example/cover.jpg"><meta property="og:title" content="기사 제목"><article>${Array.from({ length: 12 }, (_, n) => `<img src="https://img.example/photo${n}.jpg" alt="본문 사진 ${n}">`).join('')}</article>`)));
    const found = await fetchArticleOgImage('https://original.example/article');
    expect(found).toMatchObject({ image: 'https://img.example/cover.jpg', title: '기사 제목' });
    expect(found?.extraPhotos).toHaveLength(7);
    expect(await newsOgImageSource.search('가인', 3)).toHaveLength(3);
  });
  it('accepts actual timestamp fields but never a URL, year, invalid or future date', () => {
    expect(normalizeSourcePublishedAt('Wed, 02 Dec 2026 12:00:00 +0900', now)).toBe('2026-12-02T03:00:00.000Z');
    expect(normalizeSourcePublishedAt(Date.parse('2026-12-01T00:00:00Z'), now)).toBe('2026-12-01T00:00:00.000Z');
    for (const bad of ['https://site/2026/12/03/photo.jpg', '2026', 'invalid', '2099-01-01T00:00:00Z', NaN, null]) expect(normalizeSourcePublishedAt(bad, now)).toBeUndefined();
  });
  it('reads explicit published metadata, not modification time or dates in page content', () => {
    expect(extractArticlePublishedAt('<meta content="2026-12-01T12:00:00+09:00" property="article:published_time">')).toBe('2026-12-01T03:00:00.000Z');
    expect(extractArticlePublishedAt('<meta property="article:modified_time" content="2026-12-02T00:00:00Z"><p>2026-12-03</p>')).toBeUndefined();
  });
  it('uses recent source dates only as a tie-break and preserves historical paragraph ranking', () => {
    const old = photo('old', '2020-01-01T00:00:00Z'); const recent = photo('recent', '2026-12-01T00:00:00Z');
    const unknown = photo('https://site/2099/12/photo.jpg'); const direct = photo('direct', '2020-01-01T00:00:00Z', 99);
    expect(rankCleanCandidates([old, unknown, recent, direct]).map(x => x.candidate.url)).toEqual(['direct', 'recent', 'old', unknown.candidate.url]);
    expect(rankCleanCandidates([old, recent], false)).toEqual([old, recent]);
    expect(prefersRecentSources('과거 무대 자료사진으로 활동을 회고한다')).toBe(false);
    expect(prefersRecentSources('오늘 공개한 자필편지의 원문')).toBe(true);
  });
  it('preserves the date-sorted image route without inventing a publication date', async () => {
    api.search.mockResolvedValue({ ok: true, data: { items: [{ link: 'https://img.example/a.jpg', title: '가인' }] } });
    const result = await naverApiDateSource.search('가인', 1);
    expect(api.search).toHaveBeenCalledWith('image', expect.objectContaining({ sort: 'date' }), expect.anything());
    expect(result[0].sourceName).toBe('naver-date'); expect(result[0].sourcePublishedAt).toBeUndefined();
  });
  it('carries news API pubDate and original article URL through the real news adapter', async () => {
    api.search.mockResolvedValue({ ok: true, data: { items: [{ originallink: 'https://original.example/article', link: 'https://news.naver.com/article', pubDate: 'Wed, 02 Dec 2026 12:00:00 +0900' }] } });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<meta property="og:image" content="https://img.example/photo.jpg"><meta property="og:title" content="가인 편지 원문">')));
    const result = await newsOgImageSource.search('가인 편지 원문', 1);
    expect(api.search).toHaveBeenCalledWith('news', expect.objectContaining({ sort: 'date' }), expect.anything());
    expect(result[0]).toMatchObject({ pageUrl: 'https://original.example/article', sourcePublishedAt: '2026-12-02T03:00:00.000Z', publicationDateSource: 'news-api' });
  });
  it('does not collapse distinct original articles whose IDs live in query parameters', async () => {
    api.search.mockResolvedValue({ ok: true, data: { items: [1, 2].map(id => ({ originallink: `https://original.example/view.php?id=${id}` })) } });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(`<meta property="og:image" content="https://img.example/${url.endsWith('1') ? 'one' : 'two'}.jpg">`)));
    const result = await newsOgImageSource.search('가인 편지', 2);
    expect(result.map(item => item.pageUrl)).toEqual(['https://original.example/view.php?id=1', 'https://original.example/view.php?id=2']);
  });
});
