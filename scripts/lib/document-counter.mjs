/**
 * Blog post counts from 2027-01-25 on: the ledger first (with the day it was counted), then what an earlier round of these two
 * days heard, then NAVER while this script's share of the day lasts. 200 or more is not a number: such a word gets { docs: null }.
 */
import { openDocLedger } from './doc-ledger.mjs';
import { fetchBlogTotal } from './naver-measure.mjs';
import { callShare, isTotalCapped } from './naver-search-limits.mjs';

const HEARD_FOR = 48 * 3_600_000;

export async function openDocumentCounter({ cache, name, share, now = Date.now(), ledger, ask = fetchBlogTotal }) {
    const known = ledger ?? await openDocLedger({ now });
    const calls = callShare(cache, name, share, now);
    const heard = { ledger: 0, asked: 0 };
    return {
        heard,
        /** { docs, at? }: `at` only for a count from the ledger, docs null for "200 or more". null = no answer, or the share is used up. */
        async count(keyword) {
            const old = known.count(keyword, now);
            if (old) { heard.ledger += 1; return old; }
            const key = `heard:${String(keyword).replace(/\s+/g, '').toLowerCase()}`;
            let total = cache.get(key, HEARD_FOR, now);
            if (total === undefined) {
                total = calls.take() ? await ask(keyword) : null;
                if (total === null) return null;
                heard.asked += 1;
                cache.set(key, total, now);
            }
            return { docs: isTotalCapped(total, now) ? null : total };
        },
    };
}
