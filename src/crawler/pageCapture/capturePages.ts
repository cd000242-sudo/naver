// src/crawler/pageCapture/capturePages.ts
// Opens public pages in a hidden, fresh browser (no profile, no login) and screenshots the parts that fit each heading.
// One page that fails never stops the others, and the whole step has its own time limit.

import type { Browser, Page } from 'playwright';
import { launchAdaptedBrowser } from '../../automation/browserAdapter.js';
import { publicPageUrl } from '../issueHarness/officialPages.js';
import { PAGE_CAPTURE_SOURCE, pruneOldPageCaptures, savePageCapture } from '../issueHarness/pageCaptureFiles.js';
import type { IssueCandidateImage } from '../issueHarness/types.js';
import { CLIP_WIDTH, CLIP_HEIGHT, clipSpan, pageRefusal, pageWidthFor, planClips, type ClipSection, type PageClip, type PageLayout } from './clipPlan.js';
import { readLayoutInPage } from './readLayout.js';

const LOG = '[PageCapture]';
const LOAD_TIMEOUT_MS = 15_000;
const SETTLE_MS = 1_500;
const REFLOW_MS = 400;
const PARALLEL_PAGES = 3;
const JPEG_QUALITY = 88;

export interface CaptureTarget {
  readonly url: string;
  /** Sections this page may serve; every section when left out. */
  readonly headings?: readonly string[];
}

export interface CaptureOptions {
  readonly signal?: AbortSignal;
  readonly log?: (message: string) => void;
  readonly perSection?: number;
  readonly timeLimitMs?: number;
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const sizeOf = (layout: PageLayout, clip: PageClip): { width: number; height: number } =>
  ({ width: clipSpan(layout.lines, clip.y, clip.y + clip.height, layout.width).width, height: clip.height });

/** The layout at a width that shows whole lines; `width` in the answer is the width the page is open at. */
async function readWholeLayout(page: Page): Promise<PageLayout> {
  const first = await page.evaluate(readLayoutInPage);
  const width = pageWidthFor(first);
  if (width <= CLIP_WIDTH) return { ...first, width: CLIP_WIDTH };
  await page.setViewportSize({ width, height: CLIP_HEIGHT });
  await page.waitForTimeout(REFLOW_MS);
  return { ...await page.evaluate(readLayoutInPage), width };
}

async function shootPage(page: Page, target: CaptureTarget, sections: readonly ClipSection[], perSection: number): Promise<IssueCandidateImage[]> {
  const response = await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: LOAD_TIMEOUT_MS });
  await page.waitForTimeout(SETTLE_MS);
  // A redirect may end somewhere the first address would never have been allowed.
  if (!publicPageUrl(page.url())) throw new Error('이동한 주소가 열 수 없는 곳');
  // A bundler that keeps function names wraps them in __name(), which does not exist inside the page.
  await page.evaluate('globalThis.__name = globalThis.__name || ((fn) => fn)');
  const layout = await readWholeLayout(page);
  const refusal = pageRefusal(response?.status() ?? 0, layout);
  if (refusal) throw new Error(refusal);
  const mine = target.headings ? sections.filter(section => target.headings?.includes(section.heading)) : sections;
  const clips = planClips(layout, mine, perSection);
  const shots = new Map<number, string>();
  const pageUrl = page.url().split('#')[0];
  for (const clip of clips) {
    if (shots.has(clip.y)) continue;
    const buffer = await page.screenshot({ type: 'jpeg', quality: JPEG_QUALITY, fullPage: true, clip: { ...clipSpan(layout.lines, clip.y, clip.y + clip.height, layout.width), y: clip.y, height: clip.height } });
    shots.set(clip.y, await savePageCapture(buffer, pageUrl, shots.size));
  }
  return clips.map(clip => ({
    url: shots.get(clip.y) as string, sourceName: PAGE_CAPTURE_SOURCE, query: clip.heading, ...sizeOf(layout, clip),
    caption: layout.title.slice(0, 120), photoCaption: `화면 글자: ${clip.text.slice(0, 500)}`, pageUrl,
  }));
}

/** Captures of all pages, as collector candidates (`query` = the heading each one was taken for). Never throws. */
export async function capturePages(targets: readonly CaptureTarget[], sections: readonly ClipSection[], options: CaptureOptions = {}): Promise<IssueCandidateImage[]> {
  if (!targets.length || !sections.length || options.signal?.aborted) return [];
  const limit = AbortSignal.timeout(options.timeLimitMs ?? 45_000);
  const active = options.signal ? AbortSignal.any([options.signal, limit]) : limit;
  const found: IssueCandidateImage[] = [];
  let browser: Browser | undefined;
  const close = (): void => { void browser?.close().catch(() => undefined); };
  try {
    await pruneOldPageCaptures();
    browser = (await launchAdaptedBrowser({ headless: true })).raw;
    active.addEventListener('abort', close, { once: true });
    const context = await browser.newContext({ viewport: { width: CLIP_WIDTH, height: CLIP_HEIGHT }, deviceScaleFactor: 1.5, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    const queue = [...targets];
    const work = async (): Promise<void> => {
      for (let target = queue.shift(); target && !active.aborted; target = queue.shift()) {
        const page = await context.newPage();
        try {
          const shots = await shootPage(page, target, sections, options.perSection ?? 3);
          found.push(...shots);
          options.log?.(`📸 ${hostOf(target.url)} 화면 ${new Set(shots.map(shot => shot.url)).size}장 캡처`);
        } catch (error) {
          console.warn(`${LOG} 건너뜀 ${target.url.slice(0, 90)} - ${(error as Error).message.split('\n')[0]}`);
        } finally {
          await page.close().catch(() => undefined);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL_PAGES, targets.length) }, work));
  } catch (error) {
    if (!active.aborted) console.warn(`${LOG} 화면 캡처 중단 - ${(error as Error).message.split('\n')[0]}`);
  } finally {
    active.removeEventListener('abort', close);
    await browser?.close().catch(() => undefined);
  }
  console.log(`${LOG} 페이지 ${targets.length}곳 → 화면 ${new Set(found.map(item => item.url)).size}장`);
  return found;
}
