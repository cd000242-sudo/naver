/**
 * Posts written for a word, for the YouTube board from 2027-01-25 on: this week's from NAVER's blog tab (one page a word, slowly,
 * a few words a round), the total from the ledger or, below 200, from the search API. Nothing is estimated for a word that was not read.
 */
import { openBlogWeek } from './naver-blog-week.mjs';
import { callShare } from './naver-search-limits.mjs';

/** On 2026-12-24 NAVER refused after about 380 pages in 14 minutes: a round stays far below that. */
export const PAGES_A_ROUND = 30;
export const PAGES_A_DAY = 240;
/** Searches a day for the totals; the week does not need any. */
export const TOTALS_A_DAY = 80;
const WEEK_KEPT = 12 * 3_600_000;
const REFUSALS = 3;
const compact = (value) => String(value).replace(/\s+/g, '').toLowerCase();

export async function supplyAfterLimits(words, { cache, counter, now = Date.now(), stop = () => false, open = openBlogWeek, pause = 2200 }) {
    const pages = callShare(cache, 'blog-tab', PAGES_A_DAY, now);
    const found = new Map();
    let asked = 0, answered = 0, refused = 0;
    for (const word of words) {
        const key = `week:${compact(word)}`;
        let seen = cache.get(key, WEEK_KEPT, now);
        if (seen === undefined) {
            if (asked >= PAGES_A_ROUND || refused >= REFUSALS || stop() || !pages.take()) continue;
            if (asked > 0) await new Promise((done) => setTimeout(done, pause));
            asked += 1;
            seen = await open(word);
            if (!seen) { refused += 1; continue; }
            refused = 0; answered += 1;
            cache.set(key, seen, now);
        }
        const total = await counter.count(word);
        found.set(word, { total: total?.docs ?? null, week: seen.week, ...(seen.about ? { about: true } : {}), ...(total?.at ? { at: total.at } : {}), ...(total?.docs === null ? { many: true } : {}) });
    }
    return { found, asked, answered };
}
