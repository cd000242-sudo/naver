// src/social/instagram/instagramSignals.ts
// Login-state signals of the Instagram web page and the session cookie's life (2026-12-01 실측, C:\vc\insta_probe\probe6.mjs).
//   connected      = the home icon (svg aria-label "홈"/"Home") shows and there is no login form
//   login-required = the login form shows or the address is /accounts/login
//   challenge      = the address asks for an identity check (challenge / checkpoint)
// Pure functions only: the page reader below runs inside the page and is serialized by Playwright.
// Cookie helpers read names, domains and expiry dates — a cookie value is never returned, kept or logged.

export type InstagramConnectionState = 'connected' | 'login-required' | 'challenge' | 'unavailable';

export interface InstagramPageSignals {
  url: string;
  loginForm: boolean;
  navHome: boolean;
}

/** Only whether the session cookie is saved and when it lapses (ms). Never a cookie value. */
export interface InstagramCookieLife {
  saved: boolean;
  expiresAt?: number;
}

export interface InstagramCookieLike {
  name?: unknown;
  expires?: unknown;
  domain?: unknown;
}

export const INSTAGRAM_HOME_URL = 'https://www.instagram.com/';
export const INSTAGRAM_LOGIN_URL = 'https://www.instagram.com/accounts/login/';
export const INSTAGRAM_ORIGIN = 'https://www.instagram.com';

function pathOf(url: string): string | null {
  try {
    return new URL(url).pathname;
  } catch {
    return null;
  }
}

export function classifyInstagramPage(signals: InstagramPageSignals | null | undefined): InstagramConnectionState {
  if (!signals) return 'unavailable';
  const path = pathOf(signals.url);
  if (path === null) return 'unavailable';
  if (/(?:^|\/)(?:challenge|checkpoint)(?:\/|$)/i.test(path)) return 'challenge';
  if (signals.loginForm || /^\/accounts\/login(?:\/|$)/i.test(path)) return 'login-required';
  if (signals.navHome) return 'connected';
  return 'unavailable';
}

/* Runs inside the Instagram page — must stay self-contained. */
export function readInstagramPageSignals(): InstagramPageSignals {
  return {
    url: location.href,
    loginForm: !!document.querySelector('input[name="username"]'),
    navHome: !!document.querySelector('svg[aria-label="홈"], svg[aria-label="Home"]'),
  };
}

const isInstagramDomain = (domain: unknown): boolean =>
  typeof domain === 'string' && /(?:^|\.)instagram\.com$/i.test(domain.replace(/^\./, ''));

/** Whether an unexpired `sessionid` cookie of instagram.com exists, and its expiry (absent for a browser-session cookie). */
export function instagramSessionCookieLife(cookies: readonly InstagramCookieLike[], nowSec: number = Date.now() / 1000): InstagramCookieLife {
  let saved = false;
  let latest = 0;
  for (const cookie of cookies || []) {
    if (cookie?.name !== 'sessionid' || !isInstagramDomain(cookie.domain)) continue;
    const expires = cookie.expires;
    if (expires === -1 || expires === undefined) { saved = true; continue; }
    if (typeof expires !== 'number' || !Number.isFinite(expires) || expires <= nowSec) continue;
    saved = true;
    latest = Math.max(latest, expires);
  }
  return saved && latest > 0 ? { saved, expiresAt: Math.round(latest * 1000) } : { saved };
}

/**
 * One look at the login window. After a login Instagram often stops on the "save login info" page (no home icon yet),
 * so a saved session cookie also counts — but never while the page still shows the login form or an identity check.
 */
export function decideInstagramLoginWindow(pageState: InstagramConnectionState, cookie: InstagramCookieLife): 'connected' | 'wait' {
  if (pageState === 'connected') return 'connected';
  if (pageState === 'unavailable' && cookie.saved) return 'connected';
  return 'wait';
}
