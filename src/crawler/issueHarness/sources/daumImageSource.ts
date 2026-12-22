// src/crawler/issueHarness/sources/daumImageSource.ts
// Daum image search adapter for the issue harness — browser-based scraper.
// Follows the launch/page/try-finally lifecycle used by googleImageSearch.ts.
// [2026-12-02] The search page only carries 320px previews (no `fname=` original any more), so candidates are built
// from the result links instead: the viewer-size address of each picture plus the og:image of its article page
// (see daumResultMap.ts for the measurements).

import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';
import { launchAdaptedBrowser, createOptimizedAdaptedPage, type AdaptedBrowser } from '../../../automation/browserAdapter.js';
import { fetchArticleOgImage } from './newsOgImageSource.js';
import { buildDaumCandidates, pagesForOg, readOgPages, type RawDaumResult } from './daumResultMap.js';

const LOG = '[IssueSource:daum]';
/** Article pages asked for an og:image per search, and the time they get in total. */
const MAX_OG_PAGES = 8;
const OG_CONCURRENCY = 4;
const OG_DEADLINE_MS = 9000;

/**
 * Reads every preview picture on the loaded Daum image search page together with the article link around it.
 * Runs inside page.evaluate — must stay self-contained (no closures over outer scope).
 */
function extractDaumResults(): RawDaumResult[] {
  const results: RawDaumResult[] = [];
  const seen = new Set<string>();

  for (const img of Array.from(document.querySelectorAll('img'))) {
    const rawSrc = img.getAttribute('data-original-src') || img.getAttribute('data-src') || img.getAttribute('src') || '';
    if (!/^https?:\/\/[^/]*kakaocdn\.net\/argon\//i.test(rawSrc)) continue;
    if (seen.has(rawSrc)) continue;
    seen.add(rawSrc);

    const link = img.closest('a');
    const href = link?.getAttribute('href') || '';
    // Link title first (the article title), then the picture's own alt text.
    const caption = (link?.getAttribute('title') || img.getAttribute('alt') || '').trim();
    results.push({ thumb: rawSrc, href: /^https?:\/\//i.test(href) ? href : '', caption });
  }

  return results;
}

async function readOgImages(raw: RawDaumResult[]): Promise<Map<string, string>> {
  const answers = await readOgPages(pagesForOg(raw, MAX_OG_PAGES), fetchArticleOgImage, {
    concurrency: OG_CONCURRENCY,
    deadlineMs: OG_DEADLINE_MS,
  });
  return new Map([...answers].map(([page, answer]) => [page, answer.image]));
}

// Playwright navigation timeouts do not cover browser startup, evaluation or
// teardown. In particular, a stalled close must not cost the next heading minutes.
const PAGE_BUDGET_MS = 15_000;
const CLOSE_BUDGET_MS = 1_000;

async function bounded<T>(task: () => Promise<T>, budget: number, stage: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expiry = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${stage} ${budget}ms 초과`)), budget);
  });
  try {
    // The race observes late rejections even if the timeout wins.
    return await Promise.race([task(), expiry]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function closeSearch(browser: AdaptedBrowser): Promise<void> {
  try {
    await bounded(() => browser.close(), CLOSE_BUDGET_MS, '브라우저 종료');
  } catch (error) {
    console.warn(`${LOG} 종료 지연 또는 실패: ${(error as Error)?.message}`);
  }
}

async function readSearchPage(query: string): Promise<RawDaumResult[]> {
  let owned: AdaptedBrowser | undefined;
  let stopped = false;
  const read = async (): Promise<RawDaumResult[]> => {
    const browser = await launchAdaptedBrowser();
    if (stopped) {
      // The launch completed after the deadline. We still own this browser.
      await closeSearch(browser);
      return [];
    }
    owned = browser;
    const page = await createOptimizedAdaptedPage(browser);
    if (stopped) return [];
    const searchUrl = `https://search.daum.net/search?w=img&q=${encodeURIComponent(query)}`;
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: PAGE_BUDGET_MS });
    if (stopped) return [];
    // Scroll twice to trigger lazy-loaded thumbnails.
    await page.evaluate(async () => {
      window.scrollBy(0, 600);
      await new Promise((r) => setTimeout(r, 700));
      window.scrollBy(0, 600);
      await new Promise((r) => setTimeout(r, 500));
    });
    return stopped ? [] : page.evaluate(extractDaumResults);
  };

  try {
    return await bounded(read, PAGE_BUDGET_MS, '검색 페이지');
  } finally {
    stopped = true;
    if (owned) await closeSearch(owned);
  }
}

export const daumImageSource: IssueSourceAdapter = {
  name: 'daum',
  async search(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    const trimmed = (query || '').trim();
    if (!trimmed) return [];

    try {
      const raw = await readSearchPage(trimmed);
      const ogByPage = await readOgImages(raw);
      const results = buildDaumCandidates(raw, ogByPage, trimmed, maxImages);
      console.log(`${LOG} "${trimmed}" → ${results.length}개 (결과 ${raw.length}개 · 원문 대표사진 ${ogByPage.size}개)`);
      return results;
    } catch (error) {
      console.warn(`${LOG} 실패: ${(error as Error)?.message}`);
      return [];
    }
  },
};
