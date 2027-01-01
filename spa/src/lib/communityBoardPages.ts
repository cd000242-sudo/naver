/**
 * Every board's first page, kept before anybody opens it (2026-12-25). Apps Script needs 2-3 s for any answer, so a tab
 * that has to ask first always feels slow. A member's feed answer therefore brings the first page of each board along
 * (`withBoards` -> `boardPages`), and a visitor's other open boards are read from the edge copy (0.2-0.6 s) behind the
 * first list. They go into the saved lists, so the next tab draws at once and its own read only freshens it.
 */
import { COMMUNITY_ACTIONS } from './communityContract.mjs';
import { normalizePosts } from './communityData';
import { GUEST_ID, readFeedCache, writeFeedCache, type CachedFeed } from './communityFeedCache';
import { FEED_PAGE_SIZE, pickCounts } from './communityFeedModel.mjs';
import { GUEST_BOARDS } from './communityGuest.mjs';
import { BOARD_ORDER } from './communityModel.mjs';
import { askRoutes, edgeRoute } from './communityTransport';

export const MEMBER_PAGE_MS = 60_000;
let broughtFor = '';
let broughtAt = 0;

const firstPage = (board: string) => ({ board, sort: 'latest', page: 1 });

/** True when this reader's other boards are not kept yet, or were brought a while ago. */
export function boardPagesDue(userId: string, board: string): boolean {
    const ttl = userId === GUEST_ID ? 5 * 60_000 : MEMBER_PAGE_MS;
    if (broughtFor !== userId || Date.now() - broughtAt >= ttl) return true;
    return !readFeedCache(userId, firstPage(board === 'news' ? 'notice' : 'news'));   // emptied by a logout meanwhile
}

const toList = (raw: unknown, counts: Record<string, number>): CachedFeed => {
    const page = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
        pinned: normalizePosts(page.pinned), posts: normalizePosts(page.posts),
        total: Number(page.total) || 0, totalPages: Number(page.totalPages) || 0, counts, config: null, weekly: null,
    };
};

/** Saves the `boardPages` of a feed answer. An older server sends none: nothing happens. */
export function keepBoardPages(userId: string, answer: Record<string, unknown>, startedAt = Date.now(), onSaved?: (board: string) => void): boolean {
    const pages = answer.boardPages;
    if (!userId || !pages || typeof pages !== 'object') return false;
    const counts = pickCounts(answer.counts);
    for (const board of BOARD_ORDER) {
        const page = (pages as Record<string, unknown>)[board];
        if (page && writeFeedCache(userId, firstPage(board), toList(page, counts), startedAt)) onSaved?.(board);
    }
    broughtFor = userId;
    broughtAt = Date.now();
    return true;
}

/** A visitor: the other open boards, from the edge copy only (it never costs Apps Script a second call). */
export async function warmGuestBoards(shown: string): Promise<boolean> {
    if (!boardPagesDue(GUEST_ID, shown)) return false;
    broughtFor = GUEST_ID;
    broughtAt = Date.now();
    const kept = await Promise.all(GUEST_BOARDS.filter((board) => board !== shown).map(async (board) => {
        const { payload } = await askRoutes([edgeRoute({ action: COMMUNITY_ACTIONS.feed, ...firstPage(board), pageSize: FEED_PAGE_SIZE, weeklyLimit: 10 })]);
        if (payload?.ok !== true) return false;
        writeFeedCache(GUEST_ID, firstPage(board), toList(payload, pickCounts(payload.counts)));
        return true;
    }));
    return kept.some(Boolean);
}
