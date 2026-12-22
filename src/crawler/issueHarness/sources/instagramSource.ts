// src/crawler/issueHarness/sources/instagramSource.ts
// "instagram" photo source (2026-11-29 사장님: 인스타 사진은 부계정 로그인 세션으로). For the article's people (up to two):
// find the person's own verified account → read the newest posts once → per heading, the post whose text matches →
// original-size picture saved as a local file → candidate with the post address and "사진 : 이름 인스타그램".
// Background callers skip unavailable sessions. A direct collection may opt in to one login recovery; the collection
// browser releases the profile before that callback opens a login window, then the same search resumes.
// One source object lives for one collection run: the budget (90 s, profile once and at most 3 posts per person) covers the post.

import * as fs from 'node:fs';
import { getInstagramProfileDir } from '../../../social/instagram/instagramBrowser.js';
import { INSTAGRAM_SOURCE, instagramPostUrl, pruneOldInstagramPhotos, saveInstagramPhoto } from '../instagramPhotoFiles.js';
import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';
import type { InstagramPhotoBrowser } from '../../../social/instagram/instagramPageReader.js';
import type { InstagramSessionRecord } from '../../../social/instagram/instagramSessionStore.js';
import { normalizeSourcePublishedAt } from '../sourceRecency.js';
import {
  instagramCredit, instagramLatinNames, parseInstagramPostLinks, pickInstagramAccount, pickInstagramAccountByLatinName, pickInstagramPost,
  type InstagramAccount, type InstagramPostLink,
} from '../../../social/instagram/instagramPick.js';

const LOG = '[IssueSource:instagram]';
export const INSTAGRAM_SKIP_LINE = '📷 인스타그램 사진을 건너뜁니다 — 로그인이 필요합니다(환경 설정 > 로그인 연결)';
const DEFAULT_MAX_MS = 90_000;
const POSTS_PER_PERSON = 3;
const MAX_PEOPLE = 2;

export interface InstagramSourceDeps {
  readRecord(): Promise<InstagramSessionRecord | null>;
  writeRecord(record: InstagramSessionRecord): Promise<void>;
  profileExists(): boolean;
  openBrowser(): Promise<InstagramPhotoBrowser>;
  /** Stores a picture and returns its address. */
  save(buffer: Buffer, code: string): Promise<string>;
  /** Diagnostic log (app log file), not the owner's progress log. */
  log(message: string): void;
  now(): number;
}

export interface InstagramSourceOptions {
  persons: readonly string[];
  /** [2026-12-17] The plan's romanized subject, searched when the Korean name finds no verified account. */
  latinNames?: readonly string[];
  signal?: AbortSignal;
  /** One short line for the owner's progress log. */
  notify?: (message: string) => void;
  onInstagramLoginRequired?: () => Promise<boolean>;
  maxMs?: number;
  deps?: Partial<InstagramSourceDeps>;
}

interface PersonFeed { name: string; account: InstagramAccount; posts: InstagramPostLink[]; fetched: number }

export interface InstagramSourceSession { get(options: InstagramSourceOptions): IssueSourceAdapter }

/** One direct collection, including repairs, shares its post and active-time limits. Searches close their own browser. */
export function createInstagramSourceSession(): InstagramSourceSession {
  let source: IssueSourceAdapter | undefined;
  return { get: options => source ??= createInstagramSource(options) };
}

function defaultDeps(): InstagramSourceDeps {
  return {
    async readRecord() { return (await import('../../../social/instagram/instagramSessionStore.js')).readInstagramSessionRecord(); },
    async writeRecord(record) { await (await import('../../../social/instagram/instagramSessionStore.js')).writeInstagramSessionRecord(record); },
    profileExists: () => fs.existsSync(getInstagramProfileDir()),
    async openBrowser() { return (await import('../../../social/instagram/instagramPageReader.js')).openInstagramPhotoBrowser(); },
    async save(buffer, code) {
      const { default: sharp } = await import('sharp');
      const jpeg = await sharp(buffer).rotate().jpeg({ quality: 92 }).toBuffer();
      return saveInstagramPhoto(jpeg, code);
    },
    log: (message) => {
      void import('../../../main/utils/logger.js').then(({ Logger }) => Logger.info(message), () => undefined);
    },
    now: () => Date.now(),
  };
}

export function createInstagramSource(options: InstagramSourceOptions): IssueSourceAdapter {
  const deps: InstagramSourceDeps = { ...defaultDeps(), ...(options.deps || {}) };
  const maxMs = options.maxMs ?? DEFAULT_MAX_MS;
  const persons = options.persons.slice(0, MAX_PEOPLE);
  const used = new Set<string>();
  let feeds: PersonFeed[] | null = null;
  let stopped = persons.length === 0;
  let spentMs = 0;
  let activeSince: number | null = null;
  let loginAttempted = false;
  let recoveredLogin = false;

  const say = (line: string): void => { deps.log(`${LOG} ${line}`); try { options.notify?.(line); } catch { /* display only */ } };
  const timeLeft = (): boolean => spentMs + (activeSince === null ? 0 : Math.max(0, deps.now() - activeSince)) < maxMs;
  const usable = (): boolean => !stopped && options.signal?.aborted !== true && timeLeft();

  async function skipForLogin(state: InstagramSessionRecord['state'], record = true): Promise<void> {
    stopped = true;
    if (record) await deps.writeRecord({ state, checkedAt: deps.now() }).catch(() => undefined);
    say(INSTAGRAM_SKIP_LINE);
  }

  async function recoverLogin(state: 'login-required' | 'challenge'): Promise<boolean> {
    await deps.writeRecord({ state, checkedAt: deps.now() }).catch(() => undefined);
    if (!options.onInstagramLoginRequired || loginAttempted || options.signal?.aborted) {
      await skipForLogin(state, false);
      return false;
    }
    loginAttempted = true;
    say('📷 인스타그램 로그인이 필요합니다 — 열린 로그인 창에서 연결하면 사진 수집을 이어갑니다.');
    const connected = await options.onInstagramLoginRequired().catch(() => false);
    if (!connected || options.signal?.aborted) { await skipForLogin(state, false); return false; }
    recoveredLogin = true;
    say('📷 인스타그램 로그인 완료 — 원본 사진 수집을 이어갑니다.');
    return true;
  }

  /** First call: is the saved session usable, and which accounts and posts belong to the article's people. */
  async function prepare(browser: InstagramPhotoBrowser): Promise<'login-required' | 'challenge' | undefined> {
    const state = await browser.checkSession();
    if (state === 'login-required' || state === 'challenge') return state;
    if (state !== 'connected') { stopped = true; deps.log(`${LOG} 로그인 상태를 판단하지 못해 이번 글은 건너뜀`); return; }
    const life = await browser.cookieLife();
    await deps.writeRecord({ state, checkedAt: deps.now(), ...(life.expiresAt ? { expiresAt: life.expiresAt } : {}) }).catch(() => undefined);
    feeds = [];
    const latinNames = instagramLatinNames((options.latinNames || []).join(', '), persons.length);
    for (const [index, name] of persons.entries()) {
      if (!usable()) break;
      const latin = latinNames[index];
      const account = pickInstagramAccount(await browser.searchAccounts(name), name)
        ?? (latin && usable() ? pickInstagramAccountByLatinName(await browser.searchAccounts(latin), latin) : null);
      if (!account) { deps.log(`${LOG} "${name}" 인증 계정 없음 — 건너뜀`); continue; }
      const posts = parseInstagramPostLinks(await browser.listPosts(account.handle), account.handle);
      feeds.push({ name, account, posts, fetched: 0 });
    }
    if (feeds.length === 0) { stopped = true; say('📷 인스타그램: 본인 인증 계정을 찾지 못해 건너뜁니다'); }
  }

  async function takeOne(browser: InstagramPhotoBrowser, query: string, attemptedPeople: Set<string>): Promise<IssueCandidateImage | null> {
    for (const feed of feeds || []) {
      // A broken hero candidate cannot consume this person's entire allowance before later required sections.
      if (!attemptedPeople.has(feed.account.handle) && feed.fetched < POSTS_PER_PERSON && usable()) {
        attemptedPeople.add(feed.account.handle);
        const post = pickInstagramPost(feed.posts, query, used, deps.now());
        if (!post) continue;
        used.add(post.code);
        feed.fetched += 1;
        const photo = await browser.fetchPostPhoto(feed.account.handle, post.code).catch(() => null);
        if (options.signal?.aborted) return null;
        if (!photo) continue;
        const url = await deps.save(photo.buffer, post.code);
        const sourcePublishedAt = normalizeSourcePublishedAt(post.postedAt, deps.now());
        return {
          url, sourceName: INSTAGRAM_SOURCE, query, width: photo.width, height: photo.height,
          caption: `${feed.name} 인스타그램 · ${post.alt}`.slice(0, 300),
          pageUrl: instagramPostUrl(feed.account.handle, post.code),
          credit: instagramCredit(feed.account, feed.name),
          ...(sourcePublishedAt ? { sourcePublishedAt, publicationDateSource: 'instagram-post' as const } : {}),
        };
      }
    }
    return null;
  }

  // A saved JPEG no longer needs the browser. Keep the session busy (and the
  // underlying profile locked) until the real close completes. Login needs
  // exclusive profile access, so it always waits for the close result.
  async function closeAfterRead(browser: InstagramPhotoBrowser, saved: boolean): Promise<boolean> {
    const started = activeSince ?? deps.now();
    const closing = Promise.resolve().then(() => browser.close()).then(() => true, () => false).then(closed => {
      spentMs += Math.max(0, deps.now() - started);
      activeSince = null;
      if (!closed) {
        stopped = true;
        deps.log(LOG + ' 인스타그램 창을 닫지 못해 추가 수집을 중단합니다.');
      }
      return closed;
    });
    if (!saved) return closing;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const gracePeriod = new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), 1_000); });
      return await Promise.race([closing, gracePeriod]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  // Reserve the session synchronously, including during sign-in and browser startup.
  let searching = false;
  async function search(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    if (searching) return [];
    searching = true;
    try {
      return await readPhotos(query, maxImages);
    } finally {
      searching = false;
    }
  }

  async function readPhotos(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    if (maxImages <= 0 || activeSince !== null || !usable()) return [];
    if (feeds === null && !recoveredLogin) {
      const record = await deps.readRecord().catch(() => null);
      // Background work trusts the stored state. A direct request checks an existing profile before prompting again.
      const storedLoginNeeded = record?.state === 'login-required' || record?.state === 'challenge';
      if (!deps.profileExists() || (storedLoginNeeded && !options.onInstagramLoginRequired)) {
        if (!(await recoverLogin(record?.state === 'challenge' ? 'challenge' : 'login-required'))) return [];
      }
    }
    let browser: InstagramPhotoBrowser;
    try {
      browser = await deps.openBrowser();
    } catch (error) {
      stopped = true;
      deps.log(`${LOG} 인스타그램 창을 열지 못해 건너뜀: ${(error as Error).message}`);
      return [];
    }
    activeSince = deps.now();
    const found: IssueCandidateImage[] = [];
    const attemptedPeople = new Set<string>();
    let loginRequired: 'login-required' | 'challenge' | undefined;
    let closed = false;
    try {
      if (feeds === null) {
        if (!options.deps?.save) await pruneOldInstagramPhotos().catch(() => 0);
        loginRequired = await prepare(browser);
      }
      while (!loginRequired && found.length < maxImages && usable()) {
        const candidate = await takeOne(browser, String(query || '').trim(), attemptedPeople);
        if (!candidate) break;
        found.push(candidate);
      }
    } catch (error) {
      deps.log(`${LOG} 실패 "${query}": ${(error as Error).message}`);
    } finally {
      closed = await closeAfterRead(browser, !loginRequired && found.length > 0);
    }
    if (options.signal?.aborted) return [];
    if (loginRequired) {
      if (closed && await recoverLogin(loginRequired)) return readPhotos(query, maxImages);
      if (!closed) await skipForLogin(loginRequired);
      return [];
    }
    if (found.length > 0) say(`📷 인스타그램 사진 "${query}": ${found.length}장`);
    return found;
  }

  // After the initial session check, takeOne only reads a previously verified feed.
  // A cold or expired profile must never initiate a speculative login.
  const canPrepareNext = () => !searching && usable() && activeSince === null && !!feeds?.some(feed =>
    feed.fetched < POSTS_PER_PERSON && feed.posts.some(post => !used.has(post.code)));
  return { name: INSTAGRAM_SOURCE, search, canPrepareNext };
}
