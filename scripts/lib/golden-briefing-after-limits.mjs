/**
 * The free golden list from 2027-01-25 on. Its line is "searches for every post", so only words with a real count may be on it.
 * Words of the moment are often new to the ledger; on a thin day the list is filled up from today's recommended words, whose
 * volume and count leword-app measured. Nothing is estimated.
 */
const compact = (value) => String(value ?? '').replace(/\s+/g, '').toLowerCase();
const listOf = (value) => (Array.isArray(value) ? value : []);
/** The Korean day of a measurement: the ISO text itself is nine hours behind and may still be on the day before. */
const koreanDay = (iso) => {
    const ms = Date.parse(String(iso ?? ''));
    return Number.isFinite(ms) ? new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10) : '';
};
/** Enough rows for the home page. */
export const FILL_UP_TO = 32;

export function goldenRow({ keyword, searchVolume, docs, at }, { minVolume, maxDocs, minOpportunity }) {
    if (!keyword || !Number.isFinite(searchVolume) || searchVolume < minVolume || !Number.isFinite(docs) || docs <= 0 || docs > maxDocs) return null;
    const opportunity = Math.round((searchVolume / docs) * 10) / 10;
    return opportunity < minOpportunity ? null : { keyword, searchVolume, documentCount: docs, opportunity, ...(at ? { docsAt: at } : {}) };
}

/** Words that were not on the board before come first, then the best ones. */
export function fillFromPicks(rows, picks, rule, upTo = FILL_UP_TO) {
    const taken = new Set(rows.map((row) => compact(row.keyword)));
    const spare = listOf(picks?.topics).flatMap((topic) => listOf(topic.rows))
        .filter(({ tier }) => tier === 'niche' || tier === 'mid')
        .map((row) => ({ fresh: row.freshness?.status !== 'repeated', row: goldenRow({ keyword: row.keyword, searchVolume: row.searchVolume, docs: row.documentCount, at: koreanDay(row.measuredAt) }, rule) }))
        .filter(({ row }) => row && !taken.has(compact(row.keyword)) && taken.add(compact(row.keyword)))
        .sort((a, b) => Number(b.fresh) - Number(a.fresh) || b.row.opportunity - a.row.opportunity)
        .map(({ row }) => row);
    return [...rows, ...spare.slice(0, Math.max(0, upTo - rows.length))];
}
