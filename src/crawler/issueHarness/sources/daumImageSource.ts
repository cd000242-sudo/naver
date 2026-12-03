// src/crawler/issueHarness/sources/daumImageSource.ts
// Daum image search adapter for the issue harness — browser-based scraper.
// Follows the launch/page/try-finally lifecycle used by googleImageSearch.ts.
// [2026-12-02] The search page only carries 320px previews (no `fname=` original any more), so candidates are built
// from the result links instead: the viewer-size address of each picture plus the og:image of its article page
// (see daumResultMap.ts for the measurements).

import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';
import { launchAdaptedBrowser, createOptimizedAdaptedPage } from '../../../automation/browserAdapter.js';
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

export const daumImageSource: IssueSourceAdapter = {
  name: 'daum',
  async search(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    const trimmed = (query || '').trim();
    if (!trimmed) return [];

    let browser;
    try {
      browser = await launchAdaptedBrowser();
      const page = await createOptimizedAdaptedPage(browser);

      const searchUrl = `https://search.daum.net/search?w=img&q=${encodeURIComponent(trimmed)}`;
      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });

      // Scroll twice to trigger lazy-loaded thumbnails.
      await page.evaluate(async () => {
        window.scrollBy(0, 600);
        await new Promise((r) => setTimeout(r, 700));
        window.scrollBy(0, 600);
        await new Promise((r) => setTimeout(r, 500));
      });

      const raw = await page.evaluate(extractDaumResults);
      // The browser is only needed for the search page itself; close it before the article fetches.
      await browser.close().catch(() => undefined);
      browser = undefined;

      const ogByPage = await readOgImages(raw);
      const results = buildDaumCandidates(raw, ogByPage, trimmed, maxImages);

      console.log(`${LOG} "${trimmed}" → ${results.length}개 (결과 ${raw.length}개 · 원문 대표사진 ${ogByPage.size}개)`);
      return results;
    } catch (error) {
      console.warn(`${LOG} 실패: ${(error as Error).message}`);
      return [];
    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch {
          // Ignore close failures.
        }
      }
    }
  },
};
