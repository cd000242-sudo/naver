// src/social/instagram/instagramPageReader.ts
// Read-only Instagram page steps for the photo source (2026-12-01 실측, C:\vc\insta_probe\probe4.mjs · probe6.mjs).
//   - account search: the search APIs answer 404, so the explore page's search box is used — focus, type at a person's
//     pace (120~150 ms per letter), read the result links 5 seconds later.
//   - profile: the newest 9 grid links 6 seconds after opening.
//   - post: the first picture at least 600 px wide; its element screenshot is small (451×600), so the picture address
//     is fetched with the same browser's request (original size, cdninstagram.com).
// Never likes, follows, comments, saves or scrolls. The profile is claimed for the whole session and released on close.

import type { BrowserContext, Page } from 'playwright';
import {
  closeInstagramContext, getInstagramProfileDir, InstagramProfileBusyError, launchInstagramContext,
  releaseInstagramProfile, tryClaimInstagramProfile,
} from './instagramBrowser.js';
import { readInstagramState } from './instagramSession.js';
import { instagramSessionCookieLife, INSTAGRAM_ORIGIN, type InstagramConnectionState, type InstagramCookieLife } from './instagramSignals.js';
import type { InstagramSearchResult } from './instagramPick.js';

const EXPLORE_URL = 'https://www.instagram.com/explore/';
const GOTO = { waitUntil: 'domcontentloaded' as const, timeout: 45_000 };
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

export interface InstagramPostPhoto { buffer: Buffer; width: number; height: number }

export interface InstagramPhotoBrowser {
  checkSession(): Promise<InstagramConnectionState>;
  cookieLife(): Promise<InstagramCookieLife>;
  searchAccounts(name: string): Promise<InstagramSearchResult[]>;
  listPosts(handle: string): Promise<Array<{ href: string; alt: string }>>;
  fetchPostPhoto(handle: string, code: string): Promise<InstagramPostPhoto | null>;
  close(): Promise<void>;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/* Runs inside the explore page after typing. */
function readSearchResults(): InstagramSearchResult[] {
  return Array.from(document.querySelectorAll('a[href^="/"]')).map((a) => ({
    href: a.getAttribute('href') || '',
    text: (a as HTMLElement).innerText.replace(/\n+/g, ' | ').slice(0, 80),
    verified: !!a.querySelector('svg[aria-label="인증됨"], svg[aria-label="Verified"]'),
  })).filter((item) => /^\/[\w.]+\/$/.test(item.href) && item.text.includes('|')).slice(0, 8);
}

/* Runs inside the profile page. */
function readGridLinks(): Array<{ href: string; alt: string }> {
  return Array.from(document.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]')).slice(0, 9).map((a) => ({
    href: a.getAttribute('href') || '',
    alt: (a.querySelector('img')?.getAttribute('alt') || '').slice(0, 200),
  }));
}

/* Runs inside the post page. */
function readPostPicture(): { src: string; width: number; height: number } | null {
  const img = Array.from(document.querySelectorAll('article img, main img'))
    .find((el) => (el as HTMLImageElement).naturalWidth >= 600) as HTMLImageElement | undefined;
  return img ? { src: img.currentSrc || img.src, width: img.naturalWidth, height: img.naturalHeight } : null;
}

export function isInstagramPictureHost(src: string): boolean {
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && /(?:^|\.)(?:cdninstagram\.com|fbcdn\.net)$/i.test(url.hostname);
  } catch {
    return false;
  }
}

async function typeLikeAPerson(page: Page, text: string): Promise<void> {
  for (const letter of text) {
    await page.keyboard.type(letter);
    await wait(120 + Math.floor(Math.random() * 31));
  }
}

function createReader(context: BrowserContext, page: Page): InstagramPhotoBrowser {
  return {
    async checkSession() {
      await page.goto(EXPLORE_URL, GOTO).catch(() => undefined);
      let state: InstagramConnectionState = 'unavailable';
      for (let round = 0; round < 8 && state === 'unavailable'; round += 1) {
        if (round > 0) await wait(1_000);
        state = await readInstagramState(page);
      }
      return state;
    },
    async cookieLife() {
      try { return instagramSessionCookieLife(await context.cookies(INSTAGRAM_ORIGIN)); } catch { return { saved: false }; }
    },
    async searchAccounts(name) {
      await page.goto(EXPLORE_URL, GOTO);
      await wait(4_000);
      const box = page.locator('input[placeholder="검색"], input[placeholder="Search"]').first();
      if ((await box.count()) === 0) return [];
      await box.focus();
      await wait(500);
      await typeLikeAPerson(page, name);
      await wait(5_000);
      return page.evaluate(readSearchResults);
    },
    async listPosts(handle) {
      await page.goto(`https://www.instagram.com/${handle}/`, GOTO);
      await wait(6_000);
      return page.evaluate(readGridLinks);
    },
    async fetchPostPhoto(handle, code) {
      await page.goto(`https://www.instagram.com/${handle}/p/${code}/`, GOTO);
      await wait(6_000);
      const picture = await page.evaluate(readPostPicture);
      if (!picture || !isInstagramPictureHost(picture.src)) return null;
      const response = await context.request.get(picture.src, { timeout: 20_000 });
      if (!response.ok()) return null;
      const buffer = await response.body();
      if (buffer.length === 0 || buffer.length > MAX_PHOTO_BYTES) return null;
      return { buffer, width: picture.width, height: picture.height };
    },
    async close() {
      await closeInstagramContext(context);
      releaseInstagramProfile('collect');
    },
  };
}

/** Hidden Chrome on the dedicated profile. Throws InstagramProfileBusyError when the login window or a check holds it. */
export async function openInstagramPhotoBrowser(profileDir: string = getInstagramProfileDir()): Promise<InstagramPhotoBrowser> {
  if (!tryClaimInstagramProfile('collect')) throw new InstagramProfileBusyError();
  try {
    const context = await launchInstagramContext({ profileDir, visible: false });
    const page = context.pages()[0] ?? (await context.newPage());
    return createReader(context, page);
  } catch (error) {
    releaseInstagramProfile('collect');
    throw error;
  }
}
