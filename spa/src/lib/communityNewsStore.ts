import { addOwnComment, followDeletions, pickActivity, pickSeen, visitNow, type CommunityActivity, type CommunitySeen } from './communityNews.mjs';
import { recordBoardPosts } from './boardNewStore';
import { COMMUNITY_ACTIONS } from './communityContract.mjs';
import { FEED_PAGE_SIZE } from './communityFeedModel.mjs';
import { askRoutes, edgeRoute } from './communityTransport';

/**
 * What the top menu knows about the community: the numbers of now (asked from the edge copy only — never from Apps
 * Script, never with a login) and the numbers of this device's last visit. The question is the same one the community
 * page asks for a visitor, so both share one copy at the edge and the page opens on a warm one.
 */

export type NewsSnapshot = Readonly<{ activity: CommunityActivity | null; seen: CommunitySeen | null }>;

const SEEN_KEY = 'leaderspro:community-seen:v1';
const ACTIVITY_KEY = 'leaderspro:community-activity:v1';
/** A page change within this time asks nothing again. */
const REUSE_MS = 2 * 60 * 1000;
const QUESTION = { action: COMMUNITY_ACTIONS.feed, board: 'all', sort: 'latest', page: 1, pageSize: FEED_PAGE_SIZE, weeklyLimit: 10 };

let state: NewsSnapshot | null = null;
/** The numbers the community screen itself received (they may be some minutes ahead of the edge copy). */
let onScreen: CommunityActivity | null = null;
let viewing = 0;
let askedAt = 0;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function readJson(area: () => Storage, key: string): unknown {
    try {
        const raw = area().getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function writeJson(area: () => Storage, key: string, value: unknown): void {
    try {
        area().setItem(key, JSON.stringify(value));
    } catch {
        // The number is a convenience: without storage it lives as long as the page.
    }
}

const local = () => localStorage;
const session = () => sessionStorage;

function publish(next: NewsSnapshot): void {
    if (state && next.activity === state.activity && next.seen === state.seen) return;
    if (next.seen && next.seen !== state?.seen) writeJson(local, SEEN_KEY, next.seen);
    state = next;
    for (const listener of [...listeners]) listener();
}

/** The same object until something changes (useSyncExternalStore compares by identity). */
export function getNewsSnapshot(): NewsSnapshot {
    if (!state) state = { activity: null, seen: pickSeen(readJson(local, SEEN_KEY)) };
    return state;
}

export function subscribeNews(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function receive(activity: CommunityActivity): void {
    const { seen } = getNewsSnapshot();
    const now = Date.now();
    publish({ activity, seen: viewing > 0 ? visitNow([activity, onScreen], seen, now) : followDeletions(seen, activity, now) });
}

/** Asks the edge once; a silent or refusing edge leaves the menu as it was. */
export function loadCommunityNews(): Promise<void> {
    if (inflight) return inflight;
    if (Date.now() - askedAt < REUSE_MS) return Promise.resolve();
    const saved = readJson(session, ACTIVITY_KEY) as { at?: unknown; answer?: unknown } | null;
    const savedActivity = saved && Date.now() - Number(saved.at) < REUSE_MS ? pickActivity(saved.answer) : null;
    askedAt = savedActivity ? Number(saved?.at) : Date.now();
    if (savedActivity) { receive(savedActivity); return Promise.resolve(); }
    inflight = askRoutes([edgeRoute(QUESTION)]).then((reply) => {
        const activity = pickActivity(reply.payload);
        if (!activity || !reply.payload) return;
        const rows = [reply.payload.pinned, reply.payload.posts, reply.payload.weeklyTop].flatMap((list) => (Array.isArray(list) ? list : []));
        recordBoardPosts(rows as Array<{ board: string; createdAt: string }>); // the yellow NEW! marks of the opened menu
        writeJson(session, ACTIVITY_KEY, { at: Date.now(), answer: { counts: activity.counts, commentTotal: activity.comments, newestAt: activity.latest } });
        receive(activity);
    }).finally(() => { inflight = null; });
    return inflight;
}

/** The community screen received an answer: those numbers have been seen. */
export function noteScreenAnswer(answer: unknown): void {
    const activity = pickActivity(answer);
    if (!activity) return;
    onScreen = activity;
    if (viewing > 0) markSeen();
}

function markSeen(): void {
    const { activity, seen } = getNewsSnapshot();
    publish({ activity, seen: visitNow([activity, onScreen], seen, Date.now()) });
}

/** The community is on screen until the returned function is called: everything known now, and arriving meanwhile, counts as seen. */
export function openCommunityVisit(): () => void {
    viewing += 1;
    markSeen();
    return () => {
        viewing -= 1;
    };
}

export function noteOwnComment(): void {
    const { activity, seen } = getNewsSnapshot();
    publish({ activity, seen: addOwnComment(seen) });
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    // Another tab of the site opened the community: its visit counts here too.
    window.addEventListener('storage', (event: StorageEvent) => {
        if (event.key !== null && event.key !== SEEN_KEY) return;
        state = { activity: getNewsSnapshot().activity, seen: pickSeen(readJson(local, SEEN_KEY)) };
        for (const listener of [...listeners]) listener();
    });
}
