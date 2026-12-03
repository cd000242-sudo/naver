// src/social/instagram/instagramSession.ts
// Instagram session for the photo source (2026-12-01 사장님: "인스타 로그인은 네이버 로그인과 똑같이 세션 확인").
//   status     — reads the last verdict + session expiry from a small json (never starts a browser)
//   check      — hidden Chrome on the dedicated profile, real verdict: connected / login-required / challenge / unavailable
//   login      — visible window on the login page; the person logs in (the app never types or stores a password),
//                the app looks every 3 seconds and closes the window once logged in (at most 10 minutes)
//   logout     — removes only instagram.com cookies and storage of that profile (the folder stays)

import * as fs from 'node:fs';
import type { BrowserContext, Page } from 'playwright';
import { clearSiteDataInContext, logoutProfileSite, siteLogoutMessage, SITE_TARGETS, type SiteDataTarget } from '../../image/siteDataLogout.js';
import { isBrowserProfileOwnedByRunningBrowser } from '../../image/browserProfileLock.js';
import {
  closeInstagramContext, getInstagramProfileDir, InstagramProfileBusyError, launchInstagramContext,
  releaseInstagramProfile, tryClaimInstagramProfile, type InstagramProfileUse,
} from './instagramBrowser.js';
import {
  classifyInstagramPage, decideInstagramLoginWindow, instagramSessionCookieLife, INSTAGRAM_HOME_URL, INSTAGRAM_LOGIN_URL,
  INSTAGRAM_ORIGIN, readInstagramPageSignals, type InstagramConnectionState, type InstagramCookieLife,
} from './instagramSignals.js';
import { readInstagramSessionRecord, writeInstagramSessionRecord, type InstagramSessionRecord } from './instagramSessionStore.js';

export interface InstagramSessionDeps {
  launch(visible: boolean): Promise<BrowserContext>;
  profileExists(): boolean;
  profileBusy(): Promise<boolean>;
  readRecord(): Promise<InstagramSessionRecord | null>;
  writeRecord(record: InstagramSessionRecord): Promise<void>;
  clear(context: BrowserContext, target: SiteDataTarget): Promise<void>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

export interface InstagramStatusView {
  state: InstagramConnectionState | 'unchecked';
  checkedAt?: number;
  expiresAt?: number;
  busy: boolean;
}

export interface InstagramSessionReply {
  state: InstagramConnectionState;
  message: string;
  checkedAt?: number;
  expiresAt?: number;
  code?: 'BUSY' | 'LOGIN_WINDOW_CLOSED' | 'LOGIN_TIMEOUT' | 'LOGIN_CANCELLED';
}

export const INSTAGRAM_LOGIN_POLL_MS = 3_000;
export const INSTAGRAM_LOGIN_MAX_WAIT_MS = 600_000;
const CHECK_WAIT_ROUNDS = 10;

const MESSAGES: Record<InstagramConnectionState, string> = {
  connected: '인스타그램 로그인을 확인했습니다.',
  'login-required': '인스타그램 로그인이 필요합니다. [로그인 창 열기]를 눌러 직접 로그인해 주세요.',
  challenge: '인스타그램이 본인 확인을 요구합니다. [로그인 창 열기]에서 직접 마쳐 주세요.',
  unavailable: '지금은 인스타그램 로그인 상태를 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
};
const BUSY_REPLY: InstagramSessionReply = { state: 'unavailable', code: 'BUSY', message: '인스타그램 창이 다른 작업에 쓰이고 있습니다. 끝난 뒤 다시 눌러 주세요.' };

function defaultDeps(): InstagramSessionDeps {
  const profileDir = getInstagramProfileDir();
  return {
    launch: (visible) => launchInstagramContext({ profileDir, visible }),
    profileExists: () => fs.existsSync(profileDir),
    profileBusy: () => isBrowserProfileOwnedByRunningBrowser(profileDir),
    readRecord: () => readInstagramSessionRecord(),
    writeRecord: (record) => writeInstagramSessionRecord(record),
    clear: clearSiteDataInContext,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  };
}

const withDeps = (overrides: Partial<InstagramSessionDeps>): InstagramSessionDeps => ({ ...defaultDeps(), ...overrides });

async function readCookieLife(context: BrowserContext): Promise<InstagramCookieLife> {
  try {
    return instagramSessionCookieLife(await context.cookies(INSTAGRAM_ORIGIN));
  } catch {
    return { saved: false };
  }
}

/** Reads the page's signals; 'unavailable' while the page is between addresses. */
export async function readInstagramState(page: Page): Promise<InstagramConnectionState> {
  try {
    return classifyInstagramPage(await page.evaluate(readInstagramPageSignals));
  } catch {
    return 'unavailable';
  }
}

async function firstPage(context: BrowserContext): Promise<Page> {
  return context.pages()[0] ?? (await context.newPage());
}

async function withProfile<T>(use: InstagramProfileUse, busy: T, task: () => Promise<T>): Promise<T> {
  if (!tryClaimInstagramProfile(use)) return busy;
  try {
    return await task();
  } catch (error) {
    if (error instanceof InstagramProfileBusyError) return busy;
    throw error;
  } finally {
    releaseInstagramProfile(use);
  }
}

/** Read only: the last verdict and the session expiry. No browser is started. */
export async function instagramSessionStatus(overrides: Partial<InstagramSessionDeps> = {}): Promise<InstagramStatusView> {
  const deps = withDeps(overrides);
  const record = await deps.readRecord();
  const busy = await deps.profileBusy().catch(() => false);
  if (!record) return { state: deps.profileExists() ? 'unchecked' : 'login-required', busy };
  return { ...record, busy };
}

/** Hidden Chrome on the profile, opens Instagram and records the verdict (state, time, expiry only). */
export function checkInstagramSession(overrides: Partial<InstagramSessionDeps> = {}): Promise<InstagramSessionReply> {
  const deps = withDeps(overrides);
  return withProfile('check', BUSY_REPLY, async () => {
    if (!deps.profileExists()) {
      const record: InstagramSessionRecord = { state: 'login-required', checkedAt: deps.now() };
      await deps.writeRecord(record);
      return { ...record, message: MESSAGES['login-required'] };
    }
    const context = await deps.launch(false);
    try {
      const page = await firstPage(context);
      await page.goto(INSTAGRAM_HOME_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
      let state: InstagramConnectionState = 'unavailable';
      for (let round = 0; round < CHECK_WAIT_ROUNDS && state === 'unavailable'; round += 1) {
        if (round > 0) await deps.sleep(1_000);
        state = await readInstagramState(page);
      }
      const cookie = await readCookieLife(context);
      const record: InstagramSessionRecord = { state, checkedAt: deps.now(), ...(cookie.expiresAt ? { expiresAt: cookie.expiresAt } : {}) };
      await deps.writeRecord(record);
      return { ...record, message: MESSAGES[state] };
    } finally {
      await closeInstagramContext(context);
    }
  });
}

/** Visible login window; the person logs in. Closed as soon as the login shows, or after 10 minutes. */
export function openInstagramLoginWindow(overrides: Partial<InstagramSessionDeps> & { maxWaitMs?: number; signal?: AbortSignal } = {}): Promise<InstagramSessionReply> {
  const deps = withDeps(overrides);
  const cancelled: InstagramSessionReply = { state: 'login-required', code: 'LOGIN_CANCELLED', message: '인스타그램 로그인 요청을 취소했습니다.' };
  if (overrides.signal?.aborted) return Promise.resolve(cancelled);
  const maxRounds = Math.max(1, Math.ceil((overrides.maxWaitMs ?? INSTAGRAM_LOGIN_MAX_WAIT_MS) / INSTAGRAM_LOGIN_POLL_MS));
  return withProfile('login', BUSY_REPLY, async () => {
    const context = await deps.launch(true);
    const cancel = (): void => { void closeInstagramContext(context).catch(() => undefined); };
    overrides.signal?.addEventListener('abort', cancel, { once: true });
    let closedByPerson = false;
    try {
      if (overrides.signal?.aborted) return cancelled;
      context.on('close', () => { closedByPerson = true; });
      await (await firstPage(context)).goto(INSTAGRAM_LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
      for (let round = 0; round < maxRounds; round += 1) {
        if (round > 0) await deps.sleep(INSTAGRAM_LOGIN_POLL_MS);
        if (overrides.signal?.aborted) return cancelled;
        if (closedByPerson || context.pages().length === 0) { closedByPerson = true; break; }
        const page = context.pages()[context.pages().length - 1];
        const cookie = await readCookieLife(context);
        if (decideInstagramLoginWindow(await readInstagramState(page), cookie) !== 'connected') continue;
        if (overrides.signal?.aborted) return cancelled;
        const record: InstagramSessionRecord = { state: 'connected', checkedAt: deps.now(), ...(cookie.expiresAt ? { expiresAt: cookie.expiresAt } : {}) };
        await deps.writeRecord(record);
        return { ...record, message: '인스타그램 로그인을 확인했습니다. 창을 닫았습니다.' };
      }
      return closedByPerson
        ? { state: 'login-required', code: 'LOGIN_WINDOW_CLOSED', message: '로그인 창이 닫혔지만 로그인이 확인되지 않았습니다. 다시 눌러 주세요.' }
        : { state: 'login-required', code: 'LOGIN_TIMEOUT', message: '로그인 시간(10분)이 지났습니다. 다시 눌러 주세요.' };
    } finally {
      overrides.signal?.removeEventListener('abort', cancel);
      await closeInstagramContext(context);
    }
  });
}

/** Removes only instagram.com cookies and storage of the dedicated profile. */
export function logoutInstagram(overrides: Partial<InstagramSessionDeps> = {}): Promise<{ success: boolean; message: string }> {
  const deps = withDeps(overrides);
  const busy = { success: false, message: siteLogoutMessage('인스타그램', 'busy') };
  return withProfile('logout', busy, async () => {
    const result = await logoutProfileSite(SITE_TARGETS.instagram, {
      openContext: () => null,
      profileExists: deps.profileExists,
      profileBusy: deps.profileBusy,
      launchHeadless: () => deps.launch(false),
      clear: deps.clear,
    });
    if (result !== 'busy') await deps.writeRecord({ state: 'login-required', checkedAt: deps.now() });
    return { success: result !== 'busy', message: siteLogoutMessage('인스타그램', result) };
  });
}
