// src/crawler/issueHarness/sources/daumResultMap.ts
// Pure helpers for the Daum image adapter: raw search-page values -> candidate images.
// [2026-12-02 live measurement] Daum's search page only carries 320px previews
// (search2.kakaocdn.net/argon/320x0_85_wr/<id>) and no original address, so every candidate failed the resolution
// check. Two public routes give bigger pictures:
//   1) the page's own viewer asks for the same id at 656x0_80_wr (9 of 14 answers were 600px wide or more);
//   2) each result links to its article page, whose og:image is the full-size photo.

import type { IssueCandidateImage } from '../types.js';

/** What the adapter reads from one result on the search page. */
export interface RawDaumResult {
  /** Preview address of the picture (kakaocdn argon). */
  thumb: string;
  /** Article page the result links to. */
  href: string;
  /** Link title (or the picture's alt text). */
  caption: string;
}

/** One article page's og:image answer. */
export interface OgPageAnswer {
  image: string;
  title: string;
}

/** Size code the Daum image viewer itself requests. */
const VIEWER_SIZE_CODE = '656x0_80_wr';
const ARGON_RE = /^(https?:\/\/[^/]*kakaocdn\.net\/argon\/)[^/]+(\/[^/?#]+)$/i;
/** Hosts whose pages are frames or login walls: their og:image is not the photo itself. */
const OG_SKIP_HOSTS = /(^|\.)(blog|m\.blog|cafe|m\.cafe|post|m\.post|in)\.naver\.com$/i;

/** 320px preview address -> the viewer-size address of the same picture; null when it is not a kakaocdn argon address. */
export function toViewerUrl(thumb: string): string | null {
  const match = ARGON_RE.exec((thumb || '').trim());
  return match ? `${match[1]}${VIEWER_SIZE_CODE}${match[2]}` : null;
}

/** img1.daumcdn.net/thumb/...?fname=<original> -> <original>; any other address is returned unchanged. */
export function unwrapDaumCdnUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (!/(^|\.)daumcdn\.net$/i.test(parsed.hostname)) return url;
    const inner = parsed.searchParams.get('fname');
    return inner && /^https?:\/\//i.test(inner) ? inner : url;
  } catch {
    return url;
  }
}

/** Daum leaves entities such as &amp; escaped twice in link titles. */
export function decodeDaumTitle(text: string): string {
  return (text || '')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

/** True when the article page is worth fetching for its og:image. */
export function canReadOgFrom(pageUrl: string): boolean {
  try {
    const parsed = new URL(pageUrl);
    return /^https?:$/.test(parsed.protocol) && !OG_SKIP_HOSTS.test(parsed.hostname);
  } catch {
    return false;
  }
}

/** First `limit` distinct article pages (in result order) that can be asked for an og:image. */
export function pagesForOg(raw: readonly RawDaumResult[], limit: number): string[] {
  const pages: string[] = [];
  for (const item of raw) {
    if (pages.length >= limit) break;
    if (canReadOgFrom(item.href) && !pages.includes(item.href)) pages.push(item.href);
  }
  return pages;
}

/**
 * Candidates in result order. A result whose article gave an og:image yields the unwrapped full-size photo first, then
 * the viewer-size preview of the matched picture. Addresses never repeat; the list stops at `maxImages`.
 */
export function buildDaumCandidates(
  raw: readonly RawDaumResult[],
  ogByPage: ReadonlyMap<string, string>,
  query: string,
  maxImages: number,
): IssueCandidateImage[] {
  const out: IssueCandidateImage[] = [];
  const seen = new Set<string>();
  const push = (candidate: IssueCandidateImage): void => {
    if (out.length >= maxImages || seen.has(candidate.url)) return;
    seen.add(candidate.url);
    out.push(candidate);
  };
  for (const item of raw) {
    const viewer = toViewerUrl(item.thumb);
    if (!viewer) continue;
    const caption = decodeDaumTitle(item.caption) || undefined;
    const pageUrl = item.href || undefined;
    // No thumbnailUrl on purpose: the fetcher falls back to it, and a 320px preview can never pass the 400px minimum.
    const base = { sourceName: 'daum', query, caption, pageUrl };
    const og = ogByPage.get(item.href);
    if (og) push({ ...base, url: unwrapDaumCdnUrl(og) });
    push({ ...base, url: viewer });
  }
  return out;
}

/**
 * Asks article pages for their og:image: at most `concurrency` at a time, nothing new started after `deadlineMs`.
 * Pages that fail or have no usable image are left out silently.
 */
export async function readOgPages(
  pages: readonly string[],
  read: (pageUrl: string) => Promise<OgPageAnswer | null>,
  options: { concurrency: number; deadlineMs: number },
): Promise<Map<string, OgPageAnswer>> {
  const found = new Map<string, OgPageAnswer>();
  const deadline = Date.now() + options.deadlineMs;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < pages.length && Date.now() < deadline) {
      const page = pages[next++];
      try {
        const answer = await read(page);
        if (answer && Date.now() < deadline) found.set(page, answer);
      } catch {
        // A page that fails is simply not used.
      }
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<void>((resolve) => { timer = setTimeout(resolve, options.deadlineMs); });
  const workers = Array.from({ length: Math.max(1, Math.min(options.concurrency, pages.length)) }, worker);
  await Promise.race([Promise.all(workers), expired]);
  if (timer) clearTimeout(timer);
  return new Map(found);
}
