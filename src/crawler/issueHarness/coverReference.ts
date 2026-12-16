// src/crawler/issueHarness/coverReference.ts
// [2026-12-16 사장님] "핵심 파악 → 검색 → 다른 블로그 썸네일 → 눌릴 썸네일 판단 → 그 장면 캡처."
// Reads the covers (og:image) of other NAVER blog posts on the same topic, so the picture-check engine can look at
// what readers click on. A reference cover is analysed only: this file hands back the reference and its bytes and
// nothing here builds a collector candidate, so a reference has no way into the photos placed in the post.

import { callNaverSearch, resolveAllNaverCredentials } from '../../naver/index.js';
import { extractOgImage } from './sources/newsOgImageSource.js';
import type { IssueQueryPlan } from './types.js';

export interface CoverReference { postUrl: string; blogName: string; title: string; imageUrl: string }
export interface CoverReferenceShot { ref: CoverReference; buffer: Buffer }
export interface CoverBlogPost { blogId: string; logNo: string; postUrl: string; blogName: string; title: string }

export interface CoverReferenceDeps {
  /** One blog search; the raw result items ({ title, link, bloggername }). */
  search(query: string, signal: AbortSignal): Promise<unknown>;
  fetchText(url: string, signal: AbortSignal): Promise<string>;
  fetchBuffer(url: string, signal: AbortSignal): Promise<Buffer>;
  /** The owner's blog id: their own posts are not a reference. */
  ownBlogId?: string;
  /** Time limit of each request (search, page, picture). */
  timeoutMs?: number;
}

const LOG = '[IssueCoverReference]';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 8000;
const SEARCH_DISPLAY = 20;
/** Pages read beyond the wanted number, because some posts have no usable cover. */
const SPARE_POSTS = 4;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** The cover slot only: "마무리" / "서론" are image-slot headings too (queryFanout.isMetaHeading) but not the cover. */
const COVER_HEADING_WORDS = ['썸네일', '대표이미지', '대표 이미지'];
const BLOG_HOST_RE = /^(?:m\.)?blog\.naver\.com$/i;
const COVER_HOST_RE = /(?:^|\.)pstatic\.net$/i;
const NOT_A_COVER_RE = /\/static\/|og_default|default_(?:image|profile)|\/profile\/|no_?image/i;

const oneLine = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();

export function isCoverHeading(title: string): boolean {
  const text = String(title || '');
  return COVER_HEADING_WORDS.some(word => text.includes(word));
}

/** What to search: the cover slot's own query, else subject + programme, else nothing. */
export function coverSearchQuery(plan: IssueQueryPlan): string {
  const own = oneLine(plan.querySets.find(set => isCoverHeading(set.heading))?.koreanQuery);
  return own || [oneLine(plan.mainSubject), oneLine(plan.programName)].filter(Boolean).join(' ');
}

function blogPostKey(link: unknown): { blogId: string; logNo: string } | null {
  let url: URL;
  try { url = new URL(String(link)); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !BLOG_HOST_RE.test(url.hostname)) return null;
  const path = url.pathname.match(/^\/([A-Za-z0-9_-]+)\/(\d+)\/?$/);
  const blogId = path?.[1] ?? url.searchParams.get('blogId') ?? '';
  const logNo = path?.[2] ?? url.searchParams.get('logNo') ?? '';
  return /^[A-Za-z0-9_-]+$/.test(blogId) && /^\d+$/.test(logNo) ? { blogId, logNo } : null;
}

function plainText(html: unknown): string {
  return oneLine(String(html ?? '').replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
}

/** NAVER blog posts of a search result, once each, without the owner's own blog. */
export function parseBlogPosts(items: unknown, ownBlogId?: string): CoverBlogPost[] {
  const own = String(ownBlogId || '').trim().toLowerCase();
  const seen = new Set<string>();
  const posts: CoverBlogPost[] = [];
  for (const raw of Array.isArray(items) ? items : []) {
    const entry = (raw && typeof raw === 'object' ? raw : {}) as { title?: unknown; link?: unknown; bloggername?: unknown };
    const key = blogPostKey(entry.link);
    if (!key) continue;
    const id = `${key.blogId.toLowerCase()}/${key.logNo}`;
    if (seen.has(id) || (own && key.blogId.toLowerCase() === own)) continue;
    seen.add(id);
    posts.push({ ...key, postUrl: `https://blog.naver.com/${key.blogId}/${key.logNo}`, blogName: plainText(entry.bloggername), title: plainText(entry.title) });
  }
  return posts;
}

/** The post's cover address, or null for a profile / default picture and for anything outside NAVER's image hosts. */
export function coverImageFromHtml(html: string): string | null {
  let address = oneLine(extractOgImage(html) || '');
  while (/&amp;/i.test(address)) address = address.replace(/&amp;/gi, '&');
  if (address.startsWith('//')) address = `https:${address}`;
  if (!/^https?:\/\//i.test(address)) return null;
  let host: string;
  try { host = new URL(address).hostname.toLowerCase(); } catch { return null; }
  if (!COVER_HOST_RE.test(host) || host.startsWith('blogpfthumb') || NOT_A_COVER_RE.test(address)) return null;
  return address;
}

const mobilePostUrl = (post: CoverBlogPost): string => `https://m.blog.naver.com/PostView.naver?blogId=${post.blogId}&logNo=${post.logNo}`;

/** Runs one request with its own time limit; the outer cancel signal stops it as well. */
async function withLimit<T>(work: (signal: AbortSignal) => Promise<T>, timeoutMs: number, outer?: AbortSignal): Promise<T> {
  if (outer?.aborted) throw new Error('cancelled');
  const controller = new AbortController();
  const stop = (): void => controller.abort();
  outer?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, timeoutMs);
  const gaveUp = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(new Error('cancelled or timed out')), { once: true });
  });
  gaveUp.catch(() => undefined);
  try {
    return await Promise.race([work(controller.signal), gaveUp]);
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', stop);
  }
}

/**
 * One search → the top posts' pages together → their covers together. A post that fails is dropped; a failed search,
 * an empty query or a cancelled run is an empty list. Never throws.
 */
export async function fetchCoverReferences(
  query: string, deps: CoverReferenceDeps, options: { max?: number; signal?: AbortSignal } = {},
): Promise<CoverReferenceShot[]> {
  const max = Math.max(1, Math.floor(options.max ?? 6));
  const { signal } = options;
  const timeoutMs = deps.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const wanted = oneLine(query);
  try {
    if (!wanted || signal?.aborted) return [];
    const items = await withLimit(inner => deps.search(wanted, inner), timeoutMs, signal);
    const posts = parseBlogPosts(items, deps.ownBlogId).slice(0, max + SPARE_POSTS);
    const found = await Promise.all(posts.map(async (post): Promise<CoverReference | null> => {
      try {
        const imageUrl = coverImageFromHtml(await withLimit(inner => deps.fetchText(mobilePostUrl(post), inner), timeoutMs, signal));
        return imageUrl ? { postUrl: post.postUrl, blogName: post.blogName, title: post.title, imageUrl } : null;
      } catch { return null; }
    }));
    if (signal?.aborted) return [];
    const seen = new Set<string>();
    const refs = found.filter((ref): ref is CoverReference => Boolean(ref && !seen.has(ref.imageUrl) && seen.add(ref.imageUrl))).slice(0, max);
    const shots = await Promise.all(refs.map(async (ref): Promise<CoverReferenceShot | null> => {
      try {
        const buffer = await withLimit(inner => deps.fetchBuffer(ref.imageUrl, inner), timeoutMs, signal);
        return buffer?.length ? { ref, buffer } : null;
      } catch { return null; }
    }));
    return signal?.aborted ? [] : shots.filter((shot): shot is CoverReferenceShot => shot !== null);
  } catch (error) {
    console.warn(`${LOG} 참고 표지 수집 실패: ${error instanceof Error ? error.message : String(error)}`);
    return [];
  }
}

/** The real search (NAVER gateway: keys, failover and quota rotation live there) and plain page / picture reads. */
export function defaultCoverReferenceDeps(ownBlogId?: string): CoverReferenceDeps {
  const read = async (url: string, signal: AbortSignal): Promise<Response> => {
    // Covers are served without a Referer (measured 2026-12-16), so none is sent.
    const res = await fetch(url, { headers: { 'User-Agent': DESKTOP_UA }, signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  };
  return {
    ...(ownBlogId ? { ownBlogId } : {}),
    async search(query) {
      const credentials = resolveAllNaverCredentials();
      if (credentials.length === 0) return [];
      const result = await callNaverSearch<{ items?: unknown[] }>('blog', { query, display: SEARCH_DISPLAY, sort: 'sim' },
        { credentials, maxAttempts: Math.max(2, credentials.length), rotateOnQuota: true, timeoutMs: REQUEST_TIMEOUT_MS });
      if (!result.ok) throw new Error(result.error ?? `HTTP ${result.status}`);
      return result.data?.items ?? [];
    },
    fetchText: async (url, signal) => (await read(url, signal)).text(),
    async fetchBuffer(url, signal) {
      const res = await read(url, signal);
      if (!/^image\//i.test(res.headers.get('content-type') || '')) throw new Error('not a picture');
      const buffer = Buffer.from(await res.arrayBuffer());
      if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) throw new Error('unusable picture size');
      return buffer;
    },
  };
}
