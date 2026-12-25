/** Rank of each post by day, in this browser: "14th last time, 8th now" needs a last time. */
const KEY = 'leaderspro.leword.rankHistory.v1';
const DAYS_KEPT = 12;
const POSTS_KEPT = 300;

export interface RankMark { day: string; word: string; rank: number | null }
export type RankHistory = Record<string, RankMark[]>;

export const seoulDay = (now: number) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

export function loadHistory(): RankHistory {
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(KEY) || '{}');
        return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved as RankHistory : {};
    } catch { return {}; }
}

export function saveHistory(history: RankHistory): void {
    const newest = (marks: RankMark[]) => marks[marks.length - 1]?.day ?? '';
    const kept = Object.entries(history).sort(([, a], [, b]) => newest(b).localeCompare(newest(a))).slice(0, POSTS_KEPT);
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept))); } catch { /* full storage: the ranks of today are still on the screen */ }
}

/** One mark a day for a word: measuring twice on the same day keeps the later one. */
export function withMark(history: RankHistory, link: string, mark: RankMark): RankHistory {
    const others = (history[link] ?? []).filter(({ day, word }) => day !== mark.day || word !== mark.word);
    return { ...history, [link]: [...others, mark].sort((a, b) => a.day.localeCompare(b.day)).slice(-DAYS_KEPT) };
}

/** The last mark of the same word on an earlier day. Another word is another race: it is not compared. */
export function markBefore(history: RankHistory, link: string, word: string, day: string): RankMark | null {
    return (history[link] ?? []).filter((mark) => mark.word === word && mark.day < day).pop() ?? null;
}

export interface RankMove { way: 'up' | 'down' | 'same' | 'new' | 'gone'; text: string }

export function moveOf(before: RankMark | null, rank: number | null): RankMove | null {
    if (!before) return null;
    if (before.rank === null) return rank === null ? null : { way: 'new', text: '새로 잡힘' };
    if (rank === null) return { way: 'gone', text: `지난번 ${before.rank}위에서 빠짐` };
    if (before.rank === rank) return { way: 'same', text: '지난번과 같음' };
    return before.rank > rank ? { way: 'up', text: `지난번 ${before.rank}위에서 오름` } : { way: 'down', text: `지난번 ${before.rank}위에서 내림` };
}
