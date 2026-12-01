/**
 * Instagram login-state signals (2026-12-01 실측): home icon without a login form = connected, login form or
 * /accounts/login = login required, challenge/checkpoint address = identity check. Cookie life reads expiry only.
 */
import { describe, expect, it } from 'vitest';
import {
  classifyInstagramPage,
  decideInstagramLoginWindow,
  instagramSessionCookieLife,
} from '../social/instagram/instagramSignals';

const home = { url: 'https://www.instagram.com/', loginForm: false, navHome: true };

describe('classifyInstagramPage', () => {
  it('is connected when the home icon shows and no login form does', () => {
    expect(classifyInstagramPage(home)).toBe('connected');
  });
  it('needs a login on the login form or the login address', () => {
    expect(classifyInstagramPage({ ...home, loginForm: true })).toBe('login-required');
    expect(classifyInstagramPage({ url: 'https://www.instagram.com/accounts/login/?next=%2F', loginForm: false, navHome: false })).toBe('login-required');
  });
  it('asks for an identity check on challenge and checkpoint addresses, even with a form', () => {
    expect(classifyInstagramPage({ url: 'https://www.instagram.com/challenge/action/', loginForm: true, navHome: false })).toBe('challenge');
    expect(classifyInstagramPage({ url: 'https://www.instagram.com/accounts/checkpoint/', loginForm: false, navHome: false })).toBe('challenge');
  });
  it('cannot tell on any other page or without signals', () => {
    expect(classifyInstagramPage({ url: 'https://www.instagram.com/accounts/onetap/', loginForm: false, navHome: false })).toBe('unavailable');
    expect(classifyInstagramPage(null)).toBe('unavailable');
    expect(classifyInstagramPage({ url: 'not a url', loginForm: false, navHome: false })).toBe('unavailable');
  });
});

describe('instagramSessionCookieLife', () => {
  const now = 1_800_000_000;
  it('reports the sessionid expiry in ms and never a value', () => {
    const life = instagramSessionCookieLife([
      { name: 'sessionid', value: 'secret', expires: now + 100, domain: '.instagram.com' },
      { name: 'csrftoken', value: 'other', expires: now + 50, domain: '.instagram.com' },
    ], now);
    expect(life).toEqual({ saved: true, expiresAt: (now + 100) * 1000 });
    expect(JSON.stringify(life)).not.toContain('secret');
  });
  it('is not saved when the cookie is missing, expired or from another site', () => {
    expect(instagramSessionCookieLife([], now)).toEqual({ saved: false });
    expect(instagramSessionCookieLife([{ name: 'sessionid', expires: now - 1, domain: '.instagram.com' }], now)).toEqual({ saved: false });
    expect(instagramSessionCookieLife([{ name: 'sessionid', expires: now + 9, domain: '.example.com' }], now)).toEqual({ saved: false });
  });
  it('keeps a browser-session cookie as saved without a date', () => {
    expect(instagramSessionCookieLife([{ name: 'sessionid', expires: -1, domain: 'www.instagram.com' }], now)).toEqual({ saved: true });
  });
});

describe('decideInstagramLoginWindow', () => {
  it('finishes when the page shows the home icon', () => {
    expect(decideInstagramLoginWindow('connected', { saved: false })).toBe('connected');
  });
  it('finishes on the "save login info" page once the session cookie exists', () => {
    expect(decideInstagramLoginWindow('unavailable', { saved: true })).toBe('connected');
  });
  it('keeps waiting on the login form or an identity check, cookie or not', () => {
    expect(decideInstagramLoginWindow('login-required', { saved: true })).toBe('wait');
    expect(decideInstagramLoginWindow('challenge', { saved: true })).toBe('wait');
    expect(decideInstagramLoginWindow('unavailable', { saved: false })).toBe('wait');
  });
});
