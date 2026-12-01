// src/social/instagram/instagramBrowser.ts
// Starts Chrome on the dedicated Instagram profile (~/.better-life-naver/instagram-profile, next to the Dropshot and
// Genspark profiles). Plain Playwright with the installed Chrome — no fingerprint changes and no hiding of the
// automation flags (2026-10-11 decision: disguise itself looked like a tampered machine). One user of the profile at a
// time inside this app (login window, check, logout or photo collection); another Chrome holding the profile is read
// from the lock file on disk, as the other engines do.

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { BrowserContext } from 'playwright';
import { isBrowserProfileOwnedByRunningBrowser, isProfileBusyAfterLaunchFailure, summarizeBrowserLaunchError } from '../../image/browserProfileLock.js';

export type InstagramProfileUse = 'login' | 'check' | 'logout' | 'collect';

export class InstagramProfileBusyError extends Error {
  constructor() {
    super('INSTAGRAM_PROFILE_IN_USE');
    this.name = 'InstagramProfileBusyError';
  }
}

export function getInstagramProfileDir(): string {
  return path.join(os.homedir(), '.better-life-naver', 'instagram-profile');
}

let profileUser: InstagramProfileUse | null = null;

/** Claims the profile for one use; false while another use inside this app holds it. */
export function tryClaimInstagramProfile(use: InstagramProfileUse): boolean {
  if (profileUser) return false;
  profileUser = use;
  return true;
}

export function releaseInstagramProfile(use: InstagramProfileUse): void {
  if (profileUser === use) profileUser = null;
}

export function instagramProfileUser(): InstagramProfileUse | null {
  return profileUser;
}

export interface InstagramLaunchOptions {
  profileDir?: string;
  /** true only for the login window a person types into. */
  visible?: boolean;
}

/** Opens the persistent profile. Throws InstagramProfileBusyError when another Chrome owns it. */
export async function launchInstagramContext(options: InstagramLaunchOptions = {}): Promise<BrowserContext> {
  const profileDir = options.profileDir ?? getInstagramProfileDir();
  fs.mkdirSync(profileDir, { recursive: true });
  if (await isBrowserProfileOwnedByRunningBrowser(profileDir)) throw new InstagramProfileBusyError();
  const { chromium } = await import('playwright');
  const base = { headless: options.visible !== true, viewport: { width: 1280, height: 900 }, locale: 'ko-KR' };
  let lastError: unknown = null;
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      return await chromium.launchPersistentContext(profileDir, channel ? { ...base, channel } : base);
    } catch (error) {
      lastError = error;
      if (isProfileBusyAfterLaunchFailure(error, profileDir)) throw new InstagramProfileBusyError();
    }
  }
  throw new Error(`인스타그램 창을 열지 못했습니다 (${summarizeBrowserLaunchError(lastError)})`);
}

/** Closes a context and never throws. */
export async function closeInstagramContext(context: BrowserContext | null | undefined): Promise<void> {
  if (!context) return;
  try {
    await context.close();
  } catch {
    // Already closed by the person or the browser.
  }
}
