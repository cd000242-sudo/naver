import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { communityNews, describeNews } from './communityNews.mjs';
import { getNewsSnapshot, loadCommunityNews, openCommunityVisit, subscribeNews } from './communityNewsStore';

/** `count` = new posts + new comments since the last visit; `fresh` = never visited, and there is a post of the last three days. */
export type MenuNews = Readonly<{ count: number; fresh: boolean; title: string }>;

/** The page itself comes first: the menu asks for its number after this. */
const START_DELAY_MS = 1500;

export function useCommunityNews(): MenuNews {
    const { activity, seen } = useSyncExternalStore(subscribeNews, getNewsSnapshot, getNewsSnapshot);
    useEffect(() => {
        const timer = window.setTimeout(() => { void loadCommunityNews(); }, START_DELAY_MS);
        // Coming back to a tab that stayed open: ask again (at most once in two minutes, see the store).
        const onVisible = () => { if (document.visibilityState === 'visible') void loadCommunityNews(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, []);
    return useMemo(() => {
        const news = communityNews(activity, seen, Date.now());
        return { count: news.posts + news.comments, fresh: news.fresh, title: describeNews(news) };
    }, [activity, seen]);
}

/** Put on the community page: while it is open there is nothing new to announce. */
export function useCommunityVisit(): void {
    useEffect(() => openCommunityVisit(), []);
}
