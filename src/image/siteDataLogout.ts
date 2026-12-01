// src/image/siteDataLogout.ts
// "로그아웃" of one site inside a dedicated Chrome profile (2026-12-01 "로그인 연결" 구역): removes only that site's
// cookies and its storage (local storage, IndexedDB, cache, service workers) — never the profile folder (a folder delete
// once followed a junction into another checkout, 2026-09-29). When the engine already has the profile open, the
// clearing happens in that open browser, so Chrome does not write the old cookies back when it closes.

import type { BrowserContext } from 'playwright';

export interface SiteDataTarget {
  /** Cookie domains to remove (matched against the cookie's domain). */
  cookieDomain: RegExp;
  /** Origins whose storage is removed. */
  origins: readonly string[];
}

const STORAGE_TYPES = 'local_storage,indexeddb,websql,cache_storage,service_workers,file_systems,shader_cache';

export const SITE_TARGETS = {
  instagram: { cookieDomain: /(?:^|\.)instagram\.com$/i, origins: ['https://www.instagram.com'] },
  dropshot: { cookieDomain: /(?:^|\.)dropshot\.io$/i, origins: ['https://aistudio.dropshot.io', 'https://stock.dropshot.io'] },
  genspark: { cookieDomain: /(?:^|\.)genspark\.ai$/i, origins: ['https://www.genspark.ai', 'https://genspark.ai'] },
  // The Flow profile is Flow's own: its login is the Google account signed in there (labs.google + Google sign-in cookies).
  flow: { cookieDomain: /(?:^|\.)(?:labs\.google|google\.com)$/i, origins: ['https://labs.google', 'https://accounts.google.com'] },
} as const satisfies Record<string, SiteDataTarget>;

export type SiteLogoutKind = keyof typeof SITE_TARGETS;

/** Removes the target's cookies and storage inside an open context. Storage clearing is best effort. */
export async function clearSiteDataInContext(context: BrowserContext, target: SiteDataTarget): Promise<void> {
  await context.clearCookies({ domain: target.cookieDomain });
  const page = await context.newPage();
  try {
    const cdp = await context.newCDPSession(page);
    for (const origin of target.origins) {
      await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: STORAGE_TYPES }).catch(() => undefined);
    }
    await cdp.detach().catch(() => undefined);
  } catch {
    // Cookies are the login; storage leftovers only cost a fresh login screen.
  } finally {
    await page.close().catch(() => undefined);
  }
}

export interface ProfileLogoutDeps {
  /** The engine's own open context for this profile, if any. */
  openContext: () => BrowserContext | null;
  profileExists: () => boolean;
  /** Is the profile held by a Chrome this app does not control? */
  profileBusy: () => Promise<boolean>;
  /** Plain headless Chrome on the profile (no other settings). */
  launchHeadless: () => Promise<BrowserContext>;
  clear?: (context: BrowserContext, target: SiteDataTarget) => Promise<void>;
}

export type ProfileLogoutResult = 'cleared' | 'nothing-saved' | 'busy';

export async function logoutProfileSite(target: SiteDataTarget, deps: ProfileLogoutDeps): Promise<ProfileLogoutResult> {
  const clear = deps.clear ?? clearSiteDataInContext;
  const open = deps.openContext();
  if (open) {
    await clear(open, target);
    return 'cleared';
  }
  if (!deps.profileExists()) return 'nothing-saved';
  if (await deps.profileBusy()) return 'busy';
  const context = await deps.launchHeadless();
  try {
    await clear(context, target);
  } finally {
    await context.close().catch(() => undefined);
  }
  return 'cleared';
}

/** Plain headless Chrome (then Edge, then the bundled Chromium) on a profile, only to clear data. */
export async function launchPlainHeadlessProfile(profileDir: string): Promise<BrowserContext> {
  const { chromium } = await import('playwright');
  let lastError: unknown = null;
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      return await chromium.launchPersistentContext(profileDir, channel ? { headless: true, channel } : { headless: true });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('browser launch failed');
}

/** Short screen line for one logout result. */
export function siteLogoutMessage(siteLabel: string, result: ProfileLogoutResult): string {
  if (result === 'busy') return `${siteLabel} 창이 열려 있어 지우지 못했습니다. 창을 닫은 뒤 다시 눌러 주세요.`;
  if (result === 'nothing-saved') return `이 PC에 저장된 ${siteLabel} 로그인이 없습니다.`;
  return `이 PC에 저장된 ${siteLabel} 로그인을 지웠습니다.`;
}
