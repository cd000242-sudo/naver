/** A public post on the Advisor daily ranking. day is the KST ranking day, not a publication time. */
export type DailyProof = { url: string; title: string; day: string; rank: number | null };

const PER_DAY = 20;
const DAYS = 7;
const DAY_MS = 86_400_000;
const KST = 9 * 3_600_000;
const record = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

/** Keep the full (blog ID, log number) pair. Never use author history or a matching title as proof. */
export function canonicalPostUrl(raw: unknown): string | null {
    if (typeof raw !== 'string' || raw.length > 2048) return null;
    const input = raw.trim();
    if (/[\s\\\u0000-\u001f\u007f]/u.test(input)) return null;
    const match = /^https?:\/\/(?:m\.)?blog\.naver\.com\/([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(input);
    if (!match) return null;
    const path = /^([a-z0-9_-]{1,50})\/([1-9]\d{0,19})\/?$/i.exec(match[1]);
    if (path) return 'https://blog.naver.com/' + path[1].toLowerCase() + '/' + path[2];
    if (!/^PostView\.(?:naver|nhn)$/i.test(match[1])) return null;
    const query = new URLSearchParams(match[2]);
    const ids = query.getAll('blogId'), numbers = query.getAll('logNo');
    if (ids.length !== 1 || numbers.length !== 1 ||
        !/^[a-z0-9_-]{1,50}$/i.test(ids[0]) || !/^[1-9]\d{0,19}$/.test(numbers[0])) return null;
    return 'https://blog.naver.com/' + ids[0].toLowerCase() + '/' + numbers[0];
}

function recent(day: unknown, today: number): day is string {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const time = Date.parse(day);
    return time < today && time >= today - DAYS * DAY_MS && new Date(time).toISOString().slice(0, 10) === day;
}

function cleanTitle(value: unknown): string {
    if (typeof value !== 'string' || value.length > 240 ||
        /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]|<\/?[a-z!]|https?:\/\/|javascript:/iu.test(value)) return '';
    const title = value.replace(/[\u200b-\u200f\ufeff]/gu,'').replace(/\s+/gu,' ').trim();
    return /[가-힣a-z0-9]/i.test(title) ? title : '';
}

/**
 * Only mainInflowContentRanks fields from loadAdvisorDaily(). Ignore personal posts,
 * myHomefeedHits and blog aggregates. A missing connection produces no evidence.
 */
export function dailyProofs(daily: unknown, nowMs: number): DailyProof[] {
    if (!record(daily) || !Number.isFinite(nowMs)) return [];
    const today = Math.floor((nowMs + KST) / DAY_MS) * DAY_MS;
    const entries = new Map<string, DailyProof>();
    function add(row: unknown, day: unknown, sourceRank: unknown) {
        if (!record(row) || !recent(day, today)) return;
        const url = canonicalPostUrl(row.url), title = cleanTitle(row.title);
        if (!url || !title) return;
        const rank = typeof sourceRank === 'number' && Number.isInteger(sourceRank)
            && sourceRank > 0 && sourceRank <= PER_DAY ? sourceRank : null;
        const previous = entries.get(url);
        if (previous && (previous.day > day || (previous.day === day && previous.rank !== null))) return;
        entries.set(url, { url, title, day, rank });
    }
    // The explicit rank survives upstream removal of malformed titles. Legacy records only contain a list.
    if (Array.isArray(daily.homefeedWeek)) {
        for (const row of daily.homefeedWeek.slice(0, DAYS * PER_DAY)) {
            if (record(row)) add(row, row.day, row.rank);
        }
    }
    if (Array.isArray(daily.homefeedTitles)) {
        daily.homefeedTitles.slice(0, PER_DAY).forEach((row, i) => add(row, daily.day, i + 1));
    }
    return [...entries.values()].sort((a, b) =>
        b.day.localeCompare(a.day) || (a.rank ?? Infinity) - (b.rank ?? Infinity));
}
