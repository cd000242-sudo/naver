// Reads what a video says the way a viewer does: open the page, unfold the description,
// press "스크립트 표시" and read the panel. A video without that button is skipped.
import type { Browser, BrowserContext } from 'playwright';

const EXPAND = 'ytd-watch-metadata #expand, tp-yt-paper-button#expand';
const TRANSCRIPT_BUTTON = 'ytd-video-description-transcript-section-renderer button';
const SEGMENTS = 'ytd-transcript-segment-renderer .segment-text, transcript-segment-view-model';
const GOTO_TIMEOUT_MS = 10_000;
const STEP_TIMEOUT_MS = 6_000;

export interface TranscriptBrowser {
  /** Raw panel lines of one video; [] when the video offers no transcript. */
  read(videoId: string): Promise<string[]>;
  close(): Promise<void>;
}

/** Hidden browser: installed Chrome first, else the app's own Chromium. */
async function launchHidden(): Promise<Browser> {
  const { chromium } = await import('playwright');
  // Several tabs load at once; without these the ones behind are throttled by about two seconds.
  const args = ['--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'];
  try {
    return await chromium.launch({ headless: true, channel: 'chrome', args });
  } catch {
    const { getChromiumExecutablePath } = await import('../../browserUtils.js');
    return chromium.launch({ headless: true, executablePath: await getChromiumExecutablePath(), args });
  }
}

async function readPanel(context: BrowserContext, videoId: string): Promise<string[]> {
  const page = await context.newPage();
  try {
    await page.goto(`https://www.youtube.com/watch?v=${videoId}`, { waitUntil: 'domcontentloaded', timeout: GOTO_TIMEOUT_MS });
    await page.waitForSelector(EXPAND, { state: 'attached', timeout: STEP_TIMEOUT_MS });
    await page.evaluate((selector) => (document.querySelector(selector) as HTMLElement | null)?.click(), EXPAND);
    // The button arrives with the description; its absence means the video has no transcript.
    await page.waitForSelector(TRANSCRIPT_BUTTON, { state: 'attached', timeout: 2_000 });
    await page.evaluate((selector) => (document.querySelector(selector) as HTMLElement | null)?.click(), TRANSCRIPT_BUTTON);
    await page.waitForSelector(SEGMENTS, { state: 'attached', timeout: STEP_TIMEOUT_MS });
    return await page.$$eval(SEGMENTS, (nodes) => nodes.map((node) => String(node.textContent || '').trim()));
  } catch {
    return [];
  } finally {
    await page.close().catch(() => undefined);
  }
}

export async function openTranscriptBrowser(): Promise<TranscriptBrowser> {
  const browser = await launchHidden();
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1280, height: 900 } });
    await context.route('**/*', (route) =>
      (['image', 'font', 'media'].includes(route.request().resourceType()) ? route.abort() : route.continue()));
    return {
      read: (videoId) => readPanel(context, videoId),
      close: () => browser.close(),
    };
  } catch (error) {
    await browser.close().catch(() => undefined);
    throw error;
  }
}
