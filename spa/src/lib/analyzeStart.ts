/** The door of the analysis tab: words people search more now than two weeks ago, and the words this reader measured before. */
const RECENT_KEY = 'leaderspro.leword.analyzeRecent.v1';
const RECENT_MAX = 6;
const TWO_DAYS = 48 * 3_600_000;
/** Words that point at pirated or adult pages are measured by the feed but not offered as something to write. */
const NOT_OFFERED = /뒷갤|무료\s?(티비|다시|보기|웹툰)|다시보기|토렌트|성인|야동|노출|도박|카지노|토토/;

export interface TodayWord { keyword: string; topic: string; searchVolume: number; rise: number }
interface TopicRow { keyword?: unknown; topic?: unknown; searchVolume?: unknown; documentCount?: unknown; daily?: { points?: unknown } | null }

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** How many times more the last three whole days were searched than the first week. The last point is a day still running. */
export function riseOf(points: unknown): number | null {
    const days = (Array.isArray(points) ? points.slice(0, -1) : []).filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (days.length < 10) return null;
    const before = mean(days.slice(0, 7));
    return before > 0 ? mean(days.slice(-3)) / before : null;
}

export function pickTodayWords(data: unknown, now: number, max = 6): TodayWord[] {
    const feed = data as { builtAt?: string; rows?: TopicRow[] } | null;
    if (!Array.isArray(feed?.rows) || !(now - Date.parse(feed.builtAt ?? '') < TWO_DAYS)) return [];
    const words = feed.rows.flatMap((row) => {
        const rise = riseOf(row.daily?.points);
        const { keyword, topic, searchVolume, documentCount } = row;
        if (typeof keyword !== 'string' || NOT_OFFERED.test(keyword) || typeof searchVolume !== 'number' || typeof documentCount !== 'number') return [];
        if (rise === null || rise < 1.2 || searchVolume < 1000 || documentCount <= 0 || searchVolume / documentCount < 1) return [];
        return [{ keyword, topic: typeof topic === 'string' ? topic : '', searchVolume, rise }];
    }).sort((a, b) => b.rise - a.rise);
    const topics = new Set<string>();
    return words.filter(({ topic }) => !topics.has(topic) && Boolean(topics.add(topic))).slice(0, max);
}

export async function loadTodayWords(): Promise<TodayWord[]> {
    try {
        const response = await fetch('/data/topic-now.json', { cache: 'no-cache' });
        return response.ok ? pickTodayWords(await response.json(), Date.now()) : [];
    } catch { return []; }
}

export function recentWords(): string[] {
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
        return Array.isArray(saved) ? saved.filter((word): word is string => typeof word === 'string').slice(0, RECENT_MAX) : [];
    } catch { return []; }
}

export function rememberWord(keyword: string): string[] {
    const next = [keyword, ...recentWords().filter((word) => word !== keyword)].slice(0, RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* private window: only this visit forgets */ }
    return next;
}
