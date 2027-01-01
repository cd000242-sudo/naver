/**
 * Loads one community screen. The server answers `community-feed` with everything the screen needs in ONE call
 * (list, board settings, weekly top, counts, profile). A server that does not know the action yet (the site can be
 * deployed before the server) is read the old way — one call per piece — so deploy order never breaks the page.
 */
import { boardApi, callReader, type ApiFailure } from './communityApi';
import { keepToken } from './communityAuth';
import { boardPagesDue, keepBoardPages, MEMBER_PAGE_MS, warmGuestBoards } from './communityBoardPages';
import { COMMUNITY_ACTIONS, NOTICE_BOARD } from './communityContract.mjs';
import { normalizePosts, type PostItem } from './communityData';
import { GUEST_ID, findCachedPost, readFeedCache, writeFeedCache, type CachedFeed } from './communityFeedCache';
import { FEED_PAGE_SIZE, answerKnowsNotice, countsForOldServer, feedViewKey, isInvalidBoardReply, judgeFeedReply, pickConfig, pickCounts } from './communityFeedModel.mjs';
import { loadNewsSplit, markNoticeBoardNew, markNoticeBoardOld, noticeBoardIsOld } from './communityNoticeCompat';
import { ALL_BOARD, BOARD_ORDER, mergeBoardPages, type SortKey } from './communityModel.mjs';
import { GREETING_BOARD, LEVELUP_BOARD, SECRET_BOARD } from './communitySecret.mjs';
import { noteScreenAnswer } from './communityNewsStore';
import { normalizePlatform } from './communityPlatform.mjs';
import { loadCommunitySession, normalizeProfile } from './communitySession';

/** Boards that came with community-feed; an old server answers them INVALID_BOARD. */
const NEWER_BOARDS: readonly string[] = [GREETING_BOARD, LEVELUP_BOARD, SECRET_BOARD];

/** `platform` matters on the promo board only (naver when missing). */
export type FeedView = { board: string; sort: SortKey; page: number; platform?: string };

/** One screen's worth of data. `config` / `weekly` are null when the answer did not carry them (keep what is known). */
export type FeedBundle = CachedFeed;

export type FeedLoad =
    | { ok: true; bundle: FeedBundle; source: 'feed' | 'legacy' }
    | { ok: false; code: string; message: string };

/** Which extras the old way must fetch (the one-call way always brings them). */
export type LegacyWants = { config: boolean; weekly: boolean };

/** The weekly top is as long as the 인기글 grid needs: ten places (forum contract 1115 section B). */
const WEEKLY_LIMIT = 10;
const UNSUPPORTED_MEMORY_MS = 5 * 60 * 1000;
const UNSUPPORTED_KEY = 'leaderspro.community.feed.v1:unsupported';
let unsupportedUntil = 0;

/** True while the server is known to be old. Also remembered across reloads of this tab, so a reload does not pay again. */
function serverIsOld(): boolean {
    if (Date.now() < unsupportedUntil) return true;
    try {
        const saved = Number(sessionStorage.getItem(UNSUPPORTED_KEY));
        if (Number.isFinite(saved) && saved > Date.now()) { unsupportedUntil = saved; return true; }
    } catch {
        // No storage: the in-memory note is all there is.
    }
    return false;
}

function markServerOld(): void {
    markNoticeBoardOld(); // a server without the one-call feed predates the notice board too
    unsupportedUntil = Date.now() + UNSUPPORTED_MEMORY_MS;
    try { sessionStorage.setItem(UNSUPPORTED_KEY, String(unsupportedUntil)); } catch { /* in-memory note only */ }
}

/** Forget that the server is old (a test, or a deploy noticed mid-session). */
export function resetFeedSupport(): void {
    unsupportedUntil = 0;
    try { sessionStorage.removeItem(UNSUPPORTED_KEY); } catch { /* nothing to forget */ }
    markNoticeBoardNew();
}

type Reply = { posts: PostItem[]; pinned: PostItem[]; total: number };

function toReply(result: Record<string, unknown>): Reply {
    return { posts: normalizePosts(result.posts), pinned: normalizePosts(result.pinned), total: Number(result.total) || 0 };
}

function fromFeedAnswer(result: Record<string, unknown>): FeedBundle {
    const reply = toReply(result);
    return {
        pinned: reply.pinned,
        posts: reply.posts,
        total: reply.total,
        totalPages: Number(result.totalPages) || 0,
        counts: pickCounts(result.counts),
        config: pickConfig(result),
        weekly: Array.isArray(result.weeklyTop) ? normalizePosts(result.weeklyTop) : null,
    };
}

/** The old way: the settings, the weekly top and one list per board (all boards = the five old boards merged here). */
async function loadLegacy(view: FeedView, wants: LegacyWants): Promise<FeedLoad> {
    // An old server has no notice board; its notices are inside `news` and come out as 공지사항 rows by themselves.
    // An old server (no community-feed) knows only the boards it had: 가입인사 / 등업신청 / 시크릿 클래스 came with the feed.
    const boards = view.board === ALL_BOARD ? BOARD_ORDER.filter((id) => id !== NOTICE_BOARD && !NEWER_BOARDS.includes(id)) : [view.board];
    const [settings, weekly, ...lists] = await Promise.all([
        wants.config ? boardApi.boards() : Promise.resolve(null),
        wants.weekly ? boardApi.weeklyTop(WEEKLY_LIMIT) : Promise.resolve(null),
        ...boards.map((board) => boardApi.posts({ board, sort: view.sort, page: view.board === ALL_BOARD ? 1 : view.page, platform: view.platform })),
    ]);
    const failed = lists.find((result) => !result.ok);
    if (failed && !failed.ok && lists.every((result) => !result.ok)) return { ok: false, code: failed.code, message: failed.message };
    const replies = lists.map((result) => (result.ok ? toReply(result) : null));
    const counts: Record<string, number> = {};
    boards.forEach((board, index) => { const reply = replies[index]; if (reply) counts[board] = reply.total; });
    if (view.board === ALL_BOARD) delete counts.news; // includes the notices on an old server
    const base = view.board === ALL_BOARD
        ? mergeBoardPages(replies, { sort: view.sort, page: view.page })
        : { pinned: replies[0]?.pinned ?? [], posts: replies[0]?.posts ?? [], total: replies[0]?.total ?? 0, totalPages: Number((lists[0] as { totalPages?: unknown }).totalPages) || 0 };
    const bundle: FeedBundle = {
        ...base,
        counts,
        config: settings && settings.ok ? pickConfig(settings) : null,
        weekly: weekly && weekly.ok ? normalizePosts(weekly.posts) : null,
    };
    return { ok: true, bundle, source: 'legacy' };
}

/** A fresh profile in the answer updates the stored login (token kept); nothing is written when nothing changed. */
function adoptProfile(profile: unknown): void {
    const current = loadCommunitySession();
    if (!current || !profile || typeof profile !== 'object') return;
    const incoming = profile as Record<string, unknown>;
    const next = { ...current, ...normalizeProfile({ ...incoming, userId: incoming.userId || current.userId }) };
    if (JSON.stringify(next) !== JSON.stringify(current)) keepToken(current, incoming);
}

/** Whose saved lists this browser uses now: the member's, or the visitor's. */
const readerId = (): string => loadCommunitySession()?.userId || GUEST_ID;
const pending = new Map<string, { token?: string; result: Promise<FeedLoad> }>();
let bulk: { token: string } | undefined;
const superseded: FeedLoad = { ok: false, code: 'SUPERSEDED', message: '' };
const arrivals = new Set<() => void>();
const googlePromo: FeedView = { board: 'promo', platform: 'google', page: 1, sort: 'latest' };
// Only pages actually returned during THIS login can skip a read. Persisted rows alone never qualify.
let verifiedToken: string | undefined;
const verified = new Map<string, number>();

function rememberPage(token: string, view: FeedView) {
    if (verifiedToken !== token) verified.clear();
    verifiedToken = token;
    if (view.page === 1) verified.set(feedViewKey(view), Date.now());
}

export function recentMemberPage(view: FeedView, now = Date.now()): boolean {
    if (!verifiedToken || verifiedToken !== loadCommunitySession()?.communityToken) return false;
    const at = verified.get(feedViewKey(view));
    return at !== undefined && now >= at && now - at < MEMBER_PAGE_MS;
}

/** The all-board reply only carries the Naver promo page. Keep the two platform results separate. */
export async function prepareGooglePromo() {
    if (!loadCommunitySession() || serverIsOld() || recentMemberPage(googlePromo)) return;
    const result = await loadCommunityFeed(googlePromo, undefined, false, 'warmup');
    if (result.ok) arrivals.forEach((notify) => notify());
}

/** A request started in the menu can finish after a different board has already mounted. */
export function onBoardPagesReady(listener: () => void) {
    arrivals.add(listener);
    return () => { arrivals.delete(listener); };
}

/**
 * One screen from the server. Never throws. On success the answer is also saved for the next visit.
 * `wants` only matters for an old server (which needs separate calls for the settings and the weekly top).
 */
export function loadCommunityFeed(view: FeedView, wants: LegacyWants = { config: true, weekly: true }, force = false, mode: 'screen' | 'warmup' = 'screen'): Promise<FeedLoad> {
    const session = loadCommunitySession();
    const reader = session?.userId || GUEST_ID;
    const token = session?.communityToken;
    const key = feedViewKey(view);
    const previous = pending.get(key);
    if (!force && previous && previous.token === token) return previous.result;
    if (force) {
        verified.clear();
        pending.clear();
        bulk = undefined;
    }
    const current = (): boolean => pending.get(key)?.result === result && loadCommunitySession()?.communityToken === token;
    const result: Promise<FeedLoad> = loadFresh(view, wants, current, mode === 'screen').then((loaded) => {
        if (loaded.ok && !current()) return superseded;
        if (loaded.ok) {
            const saved = writeFeedCache(reader, view, loaded.bundle);
            if (saved && token && loaded.source === 'feed') rememberPage(token, view);
        }
        return loaded;
    }).finally(() => {
        if (pending.get(key)?.result === result) pending.delete(key);
    });
    pending.set(key, { token, result });
    return result;
}

/** After a visitor's list is drawn: the other open boards, so their tabs open at once. Resolves true when something new was saved. */
export const warmOtherBoards = (view: FeedView): Promise<boolean> => (readerId() === GUEST_ID ? warmGuestBoards(view.board) : Promise.resolve(false));

/** The two screens an old server mixes up: it lists the notices inside `news`. */
const isMixedBoard = (view: FeedView): boolean => view.board === NOTICE_BOARD || view.board === 'news';

/** One call of the new action. */
async function askFeed(view: FeedView, allowBatch = true) {
    const session = loadCommunitySession();
    const batch = allowBatch && session && bulk?.token !== session.communityToken && boardPagesDue(session.userId, view.board)
        ? { token: session.communityToken } : null;
    if (batch) bulk = batch;
    try {
        return await callReader(COMMUNITY_ACTIONS.feed, {
            board: view.board, sort: view.sort, page: view.page, pageSize: FEED_PAGE_SIZE, weeklyLimit: WEEKLY_LIMIT,
            ...(view.board === 'promo' ? { platform: normalizePlatform(view.platform) } : {}),
            ...(batch ? { withBoards: true } : {}),
        });
    } finally {
        if (batch === bulk) bulk = undefined;
    }
}

/** An old server: 공지사항 / 최근 소식 are cut out of the news board here. An empty 공지사항 asks the feed once more, in case the server was updated meanwhile. */
async function loadOldNotices(view: FeedView, wants: LegacyWants, current: () => boolean): Promise<FeedLoad> {
    const split = await loadNewsSplit(view, wants);
    if (!current()) return superseded;
    if (!split.ok || view.board !== NOTICE_BOARD || split.bundle.posts.length + split.bundle.pinned.length > 0 || serverIsOld()) return split;
    const result = await askFeed(view);
    if (!current()) return superseded;
    if (judgeFeedReply(result) !== 'use' || !result.ok) return split;
    markNoticeBoardNew();
    adoptProfile((result as { profile?: unknown }).profile);
    return { ok: true, bundle: fromFeedAnswer(result), source: 'feed' };
}

async function loadFresh(view: FeedView, wants: LegacyWants, current: () => boolean, screen: boolean): Promise<FeedLoad> {
    if (isMixedBoard(view) && (noticeBoardIsOld() || serverIsOld())) return loadOldNotices(view, wants, current);
    if (serverIsOld()) return loadLegacy(view, wants);
    const startedAt = Date.now();
    const result = await askFeed(view, screen);
    if (result.ok && !current()) return superseded;
    const verdict = judgeFeedReply(result);
    if (verdict === 'use' && result.ok) {
        if (screen) {
            adoptProfile((result as { profile?: unknown }).profile);
            noteScreenAnswer(result);
        }
        const member = loadCommunitySession();
        if (member && keepBoardPages(member.userId, result, startedAt, (board) =>
            rememberPage(member.communityToken, { board, page: 1, sort: 'latest' }))) {
            arrivals.forEach((notify) => notify());
        }
        const bundle = fromFeedAnswer(result);
        if (answerKnowsNotice(result)) {
            markNoticeBoardNew();
            return { ok: true, bundle, source: 'feed' };
        }
        // The server answers, but it predates the notice board: its `news` rows and counts still include the notices.
        markNoticeBoardOld();
        if (view.board === 'news') return loadOldNotices(view, wants, current);
        return { ok: true, bundle: { ...bundle, counts: countsForOldServer(bundle.counts) }, source: 'feed' };
    }
    if (verdict === 'fatal') {
        const failure = result as ApiFailure;
        return { ok: false, code: failure.code, message: failure.message };
    }
    if (view.board === NOTICE_BOARD && isInvalidBoardReply(result)) {
        markNoticeBoardOld();
        return loadOldNotices(view, wants, current);
    }
    if (verdict === 'unsupported') markServerOld();
    return isMixedBoard(view) ? loadOldNotices(view, wants, current) : loadLegacy(view, wants);
}

/** What the browser saved last time for this screen and this person, to draw before the server answers. */
export function peekCommunityFeed(view: FeedView): { bundle: FeedBundle } | null {
    const saved = readFeedCache(readerId(), view);
    return saved ? { bundle: saved } : null;
}

/** A post already seen in a saved list, for the detail page to draw while the full text is on its way. */
export function findKnownPost(id: string): PostItem | null {
    return findCachedPost(readerId(), id);
}
