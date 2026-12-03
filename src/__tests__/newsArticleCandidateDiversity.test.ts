import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock('../naver/index.js', () => ({ callNaverSearch: api.search, resolveAllNaverCredentials: () => [{ id: 'test' }] }));
import { fetchArticleOgImage, newsOgImageSource } from '../crawler/issueHarness/sources/newsOgImageSource.js';

const article = (id: number, count: number) => `<meta property="og:image" content="https://img.example/${id}-0.jpg"><meta property="og:title" content="가인 근황 ${id}"><meta property="article:published_time" content="2026-12-01T00:00:00Z"><article itemprop="articleBody">${Array.from({ length: count }, (_, n) => `<figure><img src="https://img.example/${id}-${n}.jpg" width="800" height="600" alt="${id === 2 && n === 1 ? '자필편지 원문' : `본문 사진 ${id}-${n}`}"><figcaption>사진 ${id}-${n}. 출처: 공식 SNS</figcaption></figure>`).join('')}</article>`;
const pages = (count: number) => api.search.mockResolvedValue({ ok: true, data: { items: Array.from({ length: count }, (_, n) => ({ originallink: `https://article.example/${n + 1}`, pubDate: 'Tue, 01 Dec 2026 12:00:00 +0900' })) } });
beforeEach(() => { api.search.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('news article candidate diversity', () => {
  it('reserves two candidates per article so a first page with eight photos cannot hide a later letter', async () => {
    pages(8);
    const fetcher = vi.fn(async (url: string) => new Response(article(Number(url.split('/').at(-1)), 8)));
    vi.stubGlobal('fetch', fetcher);
    const found = await newsOgImageSource.search('가인 자필편지', 8);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(found.map(item => item.url)).toEqual([1, 2, 3, 4].flatMap(id => [0, 1].map(n => `https://img.example/${id}-${n}.jpg`)));
    expect(found[3]).toMatchObject({ articlePhotoKind: 'body', photoCaption: expect.stringContaining('자필편지 원문'),
      credit: '출처: 공식 SNS', sourcePublishedAt: '2026-12-01T00:00:00.000Z', publicationDateSource: 'article-meta', pageUrl: 'https://article.example/2' });
    expect(found[3].photoCaption).not.toContain('가인 근황 2');
  });

  it('fills spare capacity from later rounds of already fetched article photos', async () => {
    pages(2);
    const fetcher = vi.fn(async (url: string) => new Response(article(Number(url.split('/').at(-1)), 8)));
    vi.stubGlobal('fetch', fetcher);
    const found = await newsOgImageSource.search('가인', 8);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(found.map(item => item.url)).toEqual([1, 2].flatMap(id => [0, 1].map(n => `https://img.example/${id}-${n}.jpg`)).concat([1, 2].flatMap(id => [2, 3].map(n => `https://img.example/${id}-${n}.jpg`))));
  });

  it('never labels a metadata-only OG image as article body evidence', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<meta property="og:image" content="https://img.example/cover.jpg"><meta property="og:title" content="가인 편지 원문">')));
    const found = await fetchArticleOgImage('https://article.example/1');
    expect(found).toMatchObject({ articlePhotoKind: 'og' });
    expect(found?.photoCaption).toBeUndefined();
  });

  it('deduplicates shared photos without losing the later article caption or spare capacity', async () => {
    pages(2);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(url.endsWith('/1') ? article(1, 3) : article(2, 2).replaceAll('2-0.jpg', '1-0.jpg'))));
    const found = await newsOgImageSource.search('가인 자필편지', 4);
    expect(found.map(item => item.url)).toEqual(['https://img.example/1-0.jpg', 'https://img.example/1-1.jpg', 'https://img.example/2-1.jpg', 'https://img.example/1-2.jpg']);
    expect(found[2].photoCaption).toContain('자필편지 원문');
    expect(found[2].pageUrl).toBe('https://article.example/2');
  });

  it('fills from a usable article after another page fails, and does not search for an invalid cap', async () => {
    pages(2);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/1') ? new Response('', { status: 500 }) : new Response(article(2, 8))));
    expect(await newsOgImageSource.search('가인', 8)).toHaveLength(8);
    api.search.mockClear();
    for (const cap of [0, -1, NaN, Infinity]) expect(await newsOgImageSource.search('가인', cap)).toEqual([]);
    expect(api.search).not.toHaveBeenCalled();
  });

  it('keeps the caller cap and reads at most eight article pages when pages are sparse', async () => {
    pages(12);
    const fetcher = vi.fn(async (url: string) => new Response(article(Number(url.split('/').at(-1)), 1)));
    vi.stubGlobal('fetch', fetcher);
    expect(await newsOgImageSource.search('가인', 8)).toHaveLength(8);
    expect(fetcher).toHaveBeenCalledTimes(8);
    fetcher.mockClear();
    expect(await newsOgImageSource.search('가인', 3)).toHaveLength(3);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
