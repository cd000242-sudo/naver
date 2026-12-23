import { BOARD_ORDER } from './communityModel.mjs';
import { SECRET_BOARD } from './communitySecret.mjs';
import { NEW_WINDOW_MS, newestMillis } from './boardNew.mjs';

/**
 * The number next to 커뮤니티 in the top menu (2026-12-23): how many posts and comments came in since this device last
 * looked at the community. Pure rules on plain values; the browser memory is communityNewsStore.ts.
 *
 * It used to be the count of unread notices among the latest five, which reading the community never lowered: a
 * visitor saw a "5" for months. Now everything is compared with the last visit, so opening the community clears it.
 *
 *  - activity = what the server says now:  { counts: { board: posts }, comments: number | null, latest: ms }
 *  - seen     = what was there last visit: { counts, comments, at: ms }
 */

/**
 * The menu reads a shared copy that may be some minutes behind what the community screen showed. For this long after a
 * visit a smaller number is that delay, not a deletion, so the remembered numbers stay as they are.
 */
export const COPY_DELAY_MS = 30 * 60 * 1000;

const COUNTED_BOARDS = BOARD_ORDER.filter((board) => board !== SECRET_BOARD);

const toCount = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);

function toCounts(raw) {
    const known = COUNTED_BOARDS.map((board) => [board, toCount(raw?.[board])]).filter(([, count]) => count !== null);
    return Object.fromEntries(known);
}

/** A `community-feed` answer cut down to the numbers; null when it carries no post counts. `commentTotal` is missing on an older server. */
export function pickActivity(answer) {
    if (!answer || typeof answer !== 'object' || answer.ok === false) return null;
    const counts = toCounts(answer.counts);
    if (Object.keys(counts).length === 0) return null;
    const rows = [answer.pinned, answer.posts, answer.weeklyTop].flatMap((list) => (Array.isArray(list) ? list : []));
    // `newestAt` covers the boards a visitor cannot read; the rows are what an older server gives.
    return { counts, comments: toCount(answer.commentTotal), latest: newestMillis([answer.newestAt, ...rows.map((row) => row?.createdAt)]) };
}

/** A saved visit read back from storage; null when it is missing or damaged. */
export function pickSeen(raw) {
    const at = toCount(raw?.at);
    const counts = toCounts(raw?.counts);
    return at === null || Object.keys(counts).length === 0 ? null : { counts, comments: toCount(raw.comments), at };
}

const larger = (a, b) => (a === null || a === undefined ? b ?? null : Math.max(a, b ?? 0));

/** The visit now: the largest number known for each board (the screen may be ahead of the shared copy). */
export function visitNow(activities, previous, nowMs) {
    const known = activities.filter(Boolean);
    if (known.length === 0) return previous ?? null;
    const recent = previous && nowMs - previous.at < COPY_DELAY_MS ? [previous] : [];
    const sources = [...known, ...recent];
    const counts = {};
    for (const board of COUNTED_BOARDS) {
        const count = sources.reduce((top, source) => larger(top, source.counts[board] ?? null), null);
        if (count !== null) counts[board] = count;
    }
    return { counts, comments: sources.reduce((top, source) => larger(top, source.comments), null), at: nowMs };
}

/** My own new comment is not news to me. */
export function addOwnComment(seen) {
    return seen && seen.comments !== null ? { ...seen, comments: seen.comments + 1 } : seen;
}

/** Deleted posts and comments: the remembered numbers come down with them (after COPY_DELAY_MS), so the next new one is counted. The same object when nothing changed. */
export function followDeletions(seen, activity, nowMs) {
    if (!seen || !activity || nowMs - seen.at < COPY_DELAY_MS) return seen;
    const lowered = Object.entries(seen.counts).filter(([board, count]) => activity.counts[board] !== undefined && activity.counts[board] < count);
    const comments = seen.comments !== null && activity.comments !== null && activity.comments < seen.comments ? activity.comments : seen.comments;
    if (lowered.length === 0 && comments === seen.comments) return seen;
    return { ...seen, counts: { ...seen.counts, ...Object.fromEntries(lowered.map(([board]) => [board, activity.counts[board]])) }, comments };
}

/**
 * What the menu shows. Visited before = the posts and comments that came in since. Never visited = no number (there is
 * nothing to compare with), only "new" when the newest post is at most three days old.
 */
export function communityNews(activity, seen, nowMs) {
    if (!activity) return { posts: 0, comments: 0, fresh: false };
    if (!seen) return { posts: 0, comments: 0, fresh: activity.latest > 0 && nowMs - activity.latest <= NEW_WINDOW_MS };
    // A board (or the comment total) the last visit did not know yet is not counted: it would all look new at once.
    const posts = Object.entries(activity.counts).reduce((sum, [board, count]) => sum + Math.max(0, count - (seen.counts[board] ?? count)), 0);
    const comments = activity.comments === null || seen.comments === null ? 0 : Math.max(0, activity.comments - seen.comments);
    return { posts, comments, fresh: false };
}

/** "새 글 3개 · 새 댓글 2개" for the tooltip and screen readers. */
export function describeNews({ posts, comments }) {
    return [posts > 0 ? `새 글 ${posts}개` : '', comments > 0 ? `새 댓글 ${comments}개` : ''].filter(Boolean).join(' · ');
}
