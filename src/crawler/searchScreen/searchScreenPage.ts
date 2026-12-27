/**
 * Opens the NAVER result page once, the way a person does, and reads what stands on it (2026-12-27).
 *
 * One page per article, in the installed Chrome without a window and without any disguise. The answer box and the related words arrive a
 * few seconds after the page, so the reader waits for them, but never longer than the time limit: writing must not hang on this. When
 * NAVER refuses, the reader stays away for an hour instead of knocking again.
 */
import type { Browser, Page } from 'playwright';
import { isEmptyScreen, parseSearchScreen } from './parseSearchScreen.js';
import type { RawScreenBlock, SearchScreen } from './screenTypes.js';

const TAG = '[검색 화면]';
const LOAD_TIMEOUT_MS = 12_000;
const TOTAL_TIMEOUT_MS = 20_000;
const LATE_BOX_MS = 9_000;
const POLL_MS = 500;
const KEEP_MS = 30 * 60 * 1000;
const REFUSED_MS = 60 * 60 * 1000;
/** Shorter than this the answer box has only drawn its heading. */
const READY_CHARS = 120;

interface Remembered { readonly at: number; readonly screen: Promise<SearchScreen | null> }
const remembered = new Map<string, Remembered>();
let refusedUntil = 0;

/** Runs inside the page. Plain strings and pairs only: it is serialized. */
function readBlocks(): RawScreenBlock[] {
  const root = document.querySelector('#main_pack');
  if (!root) return [];
  return Array.from(root.children).map((element) => ({
    text: ((element as HTMLElement).innerText || '').slice(0, 12_000),
    links: Array.from(element.querySelectorAll('a[href]')).slice(0, 160)
      .map((link) => [(link as HTMLAnchorElement).href, ((link as HTMLElement).innerText || '').slice(0, 300)] as [string, string])
      .filter(([, text]) => text.trim().length > 0),
  })).filter((block) => block.text.trim().length > 0);
}

/** -1: the page has no answer box; otherwise the number of letters it shows so far. */
function briefingLength(): number {
  const root = document.querySelector('#main_pack');
  const box = root ? Array.from(root.children).find((element) => /^\s*AI 브리핑/.test((element as HTMLElement).innerText || '')) : undefined;
  return box ? ((box as HTMLElement).innerText || '').trim().length : -1;
}

async function waitForLateBoxes(page: Page): Promise<void> {
  const until = Date.now() + LATE_BOX_MS;
  // The related words at the bottom are fetched only when somebody gets there.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  let before = -2;
  while (Date.now() < until) {
    await page.waitForTimeout(POLL_MS);
    const now = await page.evaluate(briefingLength);
    if (now < 0 && Date.now() > until - LATE_BOX_MS + 2_500) return;
    if (now >= READY_CHARS && now === before) return;
    before = now;
  }
}

/** The installed Chrome as it is; the app's own Chromium when there is none. */
async function launchHidden(): Promise<Browser> {
  const { chromium } = await import('playwright');
  const args = ['--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'];
  try {
    return await chromium.launch({ headless: true, channel: 'chrome', args });
  } catch {
    const { getChromiumExecutablePath } = await import('../../browserUtils.js');
    return chromium.launch({ headless: true, executablePath: await getChromiumExecutablePath(), args });
  }
}

async function openAndRead(keyword: string, log: (line: string) => void): Promise<SearchScreen | null> {
  let browser: Browser | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    browser = await launchHidden();
    const opened = browser;
    const limit = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error('시간이 다 됨')), TOTAL_TIMEOUT_MS); });
    const read = async (): Promise<SearchScreen | null> => {
      const context = await opened.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'ko-KR' });
      await context.route('**/*', (route) => (['image', 'font', 'media'].includes(route.request().resourceType()) ? route.abort() : route.continue()));
      const page = await context.newPage();
      const response = await page.goto(`https://search.naver.com/search.naver?where=nexearch&query=${encodeURIComponent(keyword)}`, { waitUntil: 'domcontentloaded', timeout: LOAD_TIMEOUT_MS });
      const status = response?.status() ?? 0;
      if (status === 403 || status === 429 || /captcha/iu.test(page.url())) {
        refusedUntil = Date.now() + REFUSED_MS;
        log(`${TAG} 네이버가 지금은 열어 주지 않습니다(${status}). 한 시간 동안 다시 열지 않고 모은 자료로 씁니다.`);
        return null;
      }
      // A bundler that keeps function names wraps them in __name(), which does not exist inside the page.
      await page.evaluate('globalThis.__name = globalThis.__name || ((fn) => fn)');
      await waitForLateBoxes(page);
      const screen = parseSearchScreen(keyword, await page.evaluate(readBlocks));
      return isEmptyScreen(screen) ? null : screen;
    };
    return await Promise.race([read(), limit]);
  } catch (error) {
    log(`${TAG} 읽지 못해 건너뜁니다: ${String((error as Error)?.message || error).split('\n')[0].slice(0, 90)}`);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    await browser?.close().catch(() => undefined);
  }
}

/** Never throws. The same keyword within half an hour is answered from memory, also while the first reading is still going on. */
export function readSearchScreen(keyword: string, log: (line: string) => void = console.log): Promise<SearchScreen | null> {
  const key = keyword.replace(/\s+/gu, ' ').trim();
  if (!key || process.env.BLN_SEARCH_SCREEN === '0' || Date.now() < refusedUntil) return Promise.resolve(null);
  for (const [old, entry] of remembered) if (Date.now() - entry.at > KEEP_MS) remembered.delete(old);
  const known = remembered.get(key);
  if (known) return known.screen;
  const screen = openAndRead(key, log).then((result) => {
    if (!result) remembered.delete(key);
    return result;
  });
  remembered.set(key, { at: Date.now(), screen });
  return screen;
}
