/**
 * How many blog posts there were for a word, counted while NAVER still said so (until 2027-01-25). leword-app collects the
 * counts every day (data/doc-ledger.json: { words: { "공백없는말": [count, 20261224] } }); from that day on this is the only place
 * where a count of 200 or more can come from. A count always travels with the day it was made.
 */
import { searchLimitsApply } from './naver-search-limits.mjs';

const LEDGER_URL = 'https://raw.githubusercontent.com/cd000242-sudo/leword-app/main/data/doc-ledger.json';
/** Older counts are not used. Measured 2026-12-29: after nine weeks and more 68% were still within a fifth, fewer than 5% off by half. */
export const LEDGER_DAYS = 180;

/** The same key as src/utils/document-count-ledger.ts in leword-app. */
export const ledgerKey = (keyword) => String(keyword ?? '').normalize('NFKC').replace(/["“”„‟«»＂\s]+/g, '').toLowerCase();

export function ledgerFrom(data) {
    const words = data?.schemaVersion === 1 && data.words && typeof data.words === 'object' ? data.words : {};
    return {
        size: Object.keys(words).length,
        /** { docs, at: '2026-12-24' }, or null when the word is not known or its count is too old. */
        count(keyword, now = Date.now()) {
            const [docs, day] = Object.hasOwn(words, ledgerKey(keyword)) ? words[ledgerKey(keyword)] : [];
            const at = /^\d{8}$/.test(String(day)) ? String(day).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3') : '';
            const age = now - Date.parse(`${at}T00:00:00+09:00`);
            return Number.isFinite(docs) && docs > 0 && age >= 0 && age <= LEDGER_DAYS * 86_400_000 ? { docs, at } : null;
        },
    };
}

/** Before the day NAVER still answers, so nothing is loaded. A ledger that cannot be read is an empty one: words stay unknown. */
export async function openDocLedger({ now = Date.now(), url = LEDGER_URL } = {}) {
    if (!searchLimitsApply(now)) return ledgerFrom(null);
    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        return ledgerFrom(response.ok ? await response.json() : null);
    } catch {
        return ledgerFrom(null);
    }
}
