import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { refreshCommunityProfile } from './communityAuth';
import type { PostItem } from './communityData';
import { loadCommunityFeed, onBoardPagesReady, peekCommunityFeed, prepareGooglePromo, recentMemberPage, warmOtherBoards, type FeedBundle, type FeedView } from './communityFeed';
import type { FeedConfig } from './communityFeedModel.mjs';

export type Feed = {
    /** loading = nothing to draw yet (skeleton); ready = rows are drawn (saved or fresh); error = the last read failed. */
    status: 'loading' | 'ready' | 'error';
    /** A read is in flight while rows are already drawn: show a small sign, never blank the list. */
    refreshing: boolean;
    /** The rows drawn are the saved ones from the last visit, not yet replaced by the server's answer. */
    stale: boolean;
    pinned: PostItem[];
    posts: PostItem[];
    total: number;
    totalPages: number;
    message: string;
    /** Server code of the last failed read ('' when none): LOGIN_REQUIRED tells a guest page the server is still members-only. */
    code: string;
    /** Post counts per board, as far as they are known. */
    counts: Record<string, number>;
    /** Board settings and this week's top: from the same answer as the list, or saved from the last visit. */
    config: FeedConfig | null;
    weekly: PostItem[];
};

type Extras = { config: FeedConfig | null; weekly: PostItem[] | null; counts: Record<string, number> };
type Fresh = { key: string; bundle: FeedBundle };

/**
 * The list for the current view, in ONE server call (`community-feed`; an old server is read the old way, see
 * communityFeed.ts). What the browser saved last time is drawn first, at once, and replaced when the answer
 * arrives. `reloadKey` forces a fresh read (after writing, deleting, reloading).
 */
export function useBoardFeed(view: FeedView, reloadKey: number, sessionToken?: string): Feed & { reload: () => void } {
    const key = `${view.board}|${view.sort}|${view.page}|${view.board === 'promo' ? view.platform ?? 'naver' : ''}`;
    // Counts the answers that may have saved other boards too: a tab opened meanwhile looks again and stops waiting.
    const [arrivals, setArrivals] = useState(0);
    const saved = useMemo(() => peekCommunityFeed(view)?.bundle ?? null, [key, arrivals, sessionToken]); // eslint-disable-line react-hooks/exhaustive-deps
    const [fresh, setFresh] = useState<Fresh | null>(null);
    const [extras, setExtras] = useState<Extras>({ config: null, weekly: null, counts: {} });
    const [lastRead, setRead] = useState({ key, refreshing: true, error: '', code: '' });
    const read = lastRead.key === key ? lastRead : { refreshing: true, error: '', code: '' };
    const [again, setAgain] = useState(0);
    const reload = useCallback(() => setAgain((value) => value + 1), []);
    const revision = useRef({ reloadKey, again });
    // Only an old server needs the settings and the weekly top as calls of their own.
    const settingsRead = useRef(false);
    const weeklyFor = useRef<number | null>(null);
    const profileFor = useRef<number | null>(null);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => onBoardPagesReady(() => setArrivals((value) => value + 1)), []);

    useEffect(() => {
        let alive = true;
        const force = revision.current.reloadKey !== reloadKey || revision.current.again !== again;
        revision.current = { reloadKey, again };
        const reuse = () => {
            if (force || !sessionToken || !recentMemberPage(view)) return false;
            const cached = peekCommunityFeed(view);
            if (!cached) return false;
            setFresh({ key, bundle: cached.bundle });
            setRead({ key, refreshing: false, error: '', code: '' });
            return true;
        };
        if (reuse()) return;
        setRead({ key, refreshing: true, error: '', code: '' });
        const wants = { config: !settingsRead.current, weekly: weeklyFor.current !== reloadKey };
        const update = async () => {
            if (!alive || reuse()) return;
            const result = await loadCommunityFeed(view, wants, force);
            if (mounted.current && result.ok) {
                void warmOtherBoards(view).then((more) => { if (more && mounted.current) setArrivals((value) => value + 1); });
            }
            if (!alive) return;
            if (!result.ok) { setRead({ key, refreshing: false, error: result.message, code: result.code }); return; }
            const { bundle } = result;
            if (bundle.config) settingsRead.current = true;
            if (bundle.weekly) weeklyFor.current = reloadKey;
            if (result.source === 'legacy' && profileFor.current !== reloadKey) {
                profileFor.current = reloadKey;
                void refreshCommunityProfile();
            }
            setFresh({ key, bundle });
            setExtras((previous) => ({
                config: bundle.config ?? previous.config,
                weekly: bundle.weekly ?? previous.weekly,
                counts: { ...previous.counts, ...bundle.counts },
            }));
            setRead({ key, refreshing: false, error: '', code: '' });
        };
        // Cached rows already painted. Avoid a request for each tab the reader only passes through.
        let timer: number | undefined;
        if (saved && !force) timer = window.setTimeout(update, 240);
        else void update();
        return () => { alive = false; window.clearTimeout(timer); };
    }, [view.board, view.sort, view.page, view.platform, reloadKey, again, sessionToken]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (sessionToken && !(view.board === 'promo' && view.platform === 'google')) void prepareGooglePromo();
    }, [sessionToken, view.board === 'promo']); // eslint-disable-line react-hooks/exhaustive-deps

    const shown = fresh && fresh.key === key ? fresh.bundle : saved;
    const status = read.error ? 'error' : shown ? 'ready' : 'loading';
    return {
        status,
        refreshing: read.refreshing && shown !== null,
        stale: read.refreshing && shown !== null && shown === saved,
        pinned: shown?.pinned ?? [],
        posts: shown?.posts ?? [],
        total: shown?.total ?? 0,
        totalPages: shown?.totalPages ?? 0,
        message: read.error,
        code: read.code,
        counts: { ...shown?.counts, ...extras.counts },
        config: extras.config ?? shown?.config ?? null,
        weekly: extras.weekly ?? shown?.weekly ?? [],
        reload,
    };
}
