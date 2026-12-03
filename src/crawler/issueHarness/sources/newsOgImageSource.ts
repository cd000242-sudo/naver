// src/crawler/issueHarness/sources/newsOgImageSource.ts
// News og:image adapter — two stages:
//   1) Naver News Open API to find recent article URLs for the query
//   2) fetch each article's HTML and extract its og:image meta tag
// Stage 1 goes through the single Naver gateway (src/naver): HUB/legacy keys,
// failover and quota rotation are handled there, not here.

import { callNaverSearch, resolveAllNaverCredentials } from '../../../naver/index.js';
import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';
import { normalizeSourcePublishedAt } from '../sourceRecency.js';
import { normalizeIssueUrl } from '../urlPolicy.js';
import { extractArticlePhotoEvidence, resolveArticlePhotoUrl, type ArticlePhotoEvidence } from './articlePhotoEvidence.js';

const LOG = '[IssueSource:news-og]';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_ARTICLES = 8;
const MAX_BODY_BYTES = 1024 * 1024;
const ARTICLE_TIMEOUT_MS = 8000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomPause(minMs: number, maxMs: number): Promise<void> {
  return sleep(minMs + Math.random() * (maxMs - minMs));
}

/** Unescape the handful of HTML entities that show up in meta content attributes. */
function unescapeHtml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/**
 * Extract the og:image URL from an HTML document.
 * Accepts double-quote and single-quote attribute variants, and both
 * `property="og:image"` and `name="og:image"` forms. Pure function for tests.
 */
export function extractOgImage(html: string): string | null {
  if (!html) return null;
  const patterns = [
    /<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["'][^>]*>/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) {
      const url = unescapeHtml(m[1].trim());
      if (url) return url;
    }
  }
  return null;
}

function isLikelyLogo(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes('logo') || lower.includes('default');
}

interface NewsApiItem { originallink?: string; link?: string; pubDate?: string }
interface NewsArticle { url: string; sourcePublishedAt?: string }
interface ArticlePhotoRecord extends ArticlePhotoEvidence {
  articlePhotoKind: 'body' | 'og';
  photoCaption?: string;
}
interface ArticleImageResult extends ArticlePhotoRecord {
  title: string;
  sourcePublishedAt?: string;
  extraPhotos?: ArticlePhotoRecord[];
}

async function searchNewsArticles(query: string): Promise<NewsArticle[]> {
  const credentials = resolveAllNaverCredentials();
  const result = await callNaverSearch<{ items?: NewsApiItem[] }>(
    'news',
    { query, display: 10, sort: 'date' },
    { credentials, maxAttempts: Math.max(2, credentials.length), rotateOnQuota: true },
  );
  if (!result.ok) throw new Error(result.error ?? `HTTP ${result.status}`);
  const data = result.data ?? {};
  const seen = new Set<string>();
  const links: NewsArticle[] = [];
  for (const item of data.items || []) {
    const raw = item.originallink || item.link;
    if (!raw || !/^https?:\/\//i.test(raw)) continue;
    let key: string;
    try {
      const parsed = new URL(raw);
      parsed.hash = '';
      key = parsed.href; // Article IDs often live in ?idxno= / ?id=; only fragment removal is safe here.
    } catch {
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ url: raw, sourcePublishedAt: normalizeSourcePublishedAt(item.pubDate) });
  }
  return links;
}

/** Read at most `limitBytes` of a response body as text, then stop the stream. */
async function readLimitedText(res: Response, limitBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return res.text();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const bounded = value.subarray(0, limitBytes - total);
        chunks.push(bounded);
        total += bounded.byteLength;
      }
      if (total >= limitBytes) break;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/*
 * [2026-09-12] 기사 제목(og:title)을 같이 뽑는다. 우리는 이미 기사 페이지를 열고 있었다 —
 * 제목은 그 자리에 있었는데 버렸고, "이 사진이 이 글과 맞는가" 를 Vision API 로 되샀다.
 * og:image 를 실은 기사의 제목은 그 사진이 무엇인지 말해 주는 가장 강한 무료 근거다.
 */
function extractOgTitle(html: string): string {
  const patterns = [
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
    /<title[^>]*>([^<]{2,200})<[/]title>/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return m[1].replace(/&[a-z]+;/gi, ' ').trim();
  }
  return '';
}

/** Reads one article page for its og:image + title (shared with the Daum adapter, which follows result links). */
export function extractArticlePublishedAt(html: string): string | undefined {
  const patterns = [
    /<meta[^>]+(?:property|name)=["']article:published_time["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']article:published_time["']/i,
  ];
  for (const pattern of patterns) {
    const date = normalizeSourcePublishedAt(html.match(pattern)?.[1]);
    if (date) return date;
  }
  return undefined;
}

export async function fetchArticleOgImage(articleUrl: string): Promise<ArticleImageResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARTICLE_TIMEOUT_MS);
  try {
    const res = await fetch(articleUrl, {
      headers: { 'User-Agent': DESKTOP_UA },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const html = await readLimitedText(res, MAX_BODY_BYTES);
    const bodyPhotos = extractArticlePhotoEvidence(html, res.url || articleUrl);
    const rawOg = extractOgImage(html);
    const ogImage = rawOg && !isLikelyLogo(rawOg) ? resolveArticlePhotoUrl(rawOg, res.url || articleUrl) : undefined;
    const image = ogImage || bodyPhotos[0]?.image;
    if (!image) return null;
    const imageKey = normalizeIssueUrl(image);
    const primaryEvidence = bodyPhotos.find(photo => normalizeIssueUrl(photo.image) === imageKey);
    const extraPhotos: ArticlePhotoRecord[] = bodyPhotos.filter(photo => normalizeIssueUrl(photo.image) !== imageKey).slice(0, 7)
      .map(photo => ({ ...photo, articlePhotoKind: 'body', ...(photo.caption ? { photoCaption: photo.caption } : {}) }));
    const sourcePublishedAt = extractArticlePublishedAt(html);
    return { ...primaryEvidence, image, title: extractOgTitle(html), extraPhotos,
      articlePhotoKind: primaryEvidence ? 'body' : 'og',
      ...(primaryEvidence?.caption ? { photoCaption: primaryEvidence.caption } : {}),
      ...(sourcePublishedAt ? { sourcePublishedAt } : {}) };
  } finally {
    clearTimeout(timer);
  }
}

function articleCandidates(found: ArticleImageResult, article: NewsArticle, query: string): IssueCandidateImage[] {
  return [found, ...(found.extraPhotos || [])].map(photo => ({
    url: photo.image, thumbnailUrl: photo.image, sourceName: 'news-og', query,
    caption: [found.title, photo.caption].filter(Boolean).join(' · ') || undefined,
    articlePhotoKind: photo.articlePhotoKind,
    ...(photo.photoCaption ? { photoCaption: photo.photoCaption } : {}),
    ...(photo.credit ? { credit: photo.credit } : {}),
    pageUrl: article.url,
    ...(found.sourcePublishedAt ? { sourcePublishedAt: found.sourcePublishedAt, publicationDateSource: 'article-meta' as const }
      : article.sourcePublishedAt ? { sourcePublishedAt: article.sourcePublishedAt, publicationDateSource: 'news-api' as const } : {}),
  }));
}

export const newsOgImageSource: IssueSourceAdapter = {
  name: 'news-og',
  async search(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    const limit = Number.isFinite(maxImages) ? Math.max(0, Math.floor(maxImages)) : 0;
    if (!query || !query.trim() || limit === 0) return [];
    const trimmed = query.trim();
    try {
      const credentials = resolveAllNaverCredentials();
      if (credentials.length === 0) {
        console.warn(`${LOG} API 키 없음 — 뉴스 og:image 소스 건너뜀`);
        return [];
      }

      let articleUrls: NewsArticle[] = [];
      try {
        articleUrls = await searchNewsArticles(trimmed);
      } catch (error) {
        console.warn(`${LOG} 뉴스 검색 실패: ${(error as Error).message}`);
      }
      if (articleUrls.length === 0) return [];

      const targets = articleUrls.slice(0, MAX_ARTICLES);
      const results: IssueCandidateImage[] = [];
      const seenPhotos = new Set<string>();
      const articlePools: IssueCandidateImage[][] = [];
      // Give every fetched article up to two slots before taking its third photo.
      // An OG plus its first actual body photo keeps both the overview and material context.
      const takeRound = (pool: readonly IssueCandidateImage[]): void => {
        let added = 0;
        for (const candidate of pool) {
          if (added >= 2 || results.length >= limit) break;
          const key = normalizeIssueUrl(candidate.url);
          if (seenPhotos.has(key)) continue;
          seenPhotos.add(key);
          results.push(candidate);
          added++;
        }
      };
      for (const article of targets) {
        const articleUrl = article.url;
        if (results.length >= limit) break;
        try {
          const found = await fetchArticleOgImage(articleUrl);
          if (found) {
            const pool = articleCandidates(found, article, trimmed);
            articlePools.push(pool);
            takeRound(pool);
          }
        } catch (error) {
          console.warn(`${LOG} 기사 파싱 실패 (${articleUrl}): ${(error as Error).message}`);
        }
        await randomPause(150, 400);
      }
      // Sparse or failed later pages must not discard usable photos already fetched.
      while (results.length < limit) {
        const before = results.length;
        articlePools.forEach(takeRound);
        if (results.length === before) break;
      }

      console.log(`${LOG} "${trimmed}" → ${results.length}개`);
      return results;
    } catch (error) {
      console.warn(`${LOG} 실패: ${(error as Error).message}`);
      return [];
    }
  },
};
