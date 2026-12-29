/**
 * How many blog posts there are for a word, as the analysis servers report it. They hand on what NAVER says, and from
 * 2027-01-25 NAVER says 200 for everything above 199. So from that day 200 is "200 or more": the count comes from the ledger
 * (counted while NAVER still told, with its day) or the word goes to `many`. A word in neither list was not measured.
 */
import { SEARCH_TOTAL_CAP, isTotalCapped, searchLimitsApply } from '../../../scripts/lib/naver-search-limits.mjs';
import { openDocLedger } from '../../../scripts/lib/doc-ledger.mjs';

let opened = null;
/** 250 KB once per visit, and only from that day on. */
const sharedLedger = (now) => (opened ??= openDocLedger({ now }));

export const LEDGER_NOTE = '200개가 넘는 쌓인 글 수는 2027년 1월 24일까지 센 것입니다. 네이버가 그 뒤로는 200개까지만 알려 줍니다.';
export const ledgerNote = (now = Date.now()) => (searchLimitsApply(now) ? LEDGER_NOTE : '');

const isCount = (value) => typeof value === 'number' && Number.isFinite(value);

/** @param answer { docs: { word: count }, many?: [word] } of the server */
export async function honestDocs(keywords, answer, { now = Date.now(), ledger } = {}) {
    if (!searchLimitsApply(now)) return { docs: answer.docs ?? {}, many: [], countedAt: {} };
    const known = ledger ?? await sharedLedger(now);
    const docs = {};
    const many = [];
    const countedAt = {};
    for (const word of keywords) {
        const live = answer.docs?.[word];
        if (isCount(live) && live < SEARCH_TOTAL_CAP) { docs[word] = live; continue; }
        const past = known.count(word, now);
        if (past) { docs[word] = past.docs; countedAt[word] = past.at; }
        else if (isTotalCapped(live, now) || answer.many?.includes(word)) many.push(word);
    }
    return { docs, many, countedAt };
}

/** The same for the one word of keyword-analyze. The questions on 지식인 have no ledger, so 200 of them is only "200 or more". */
export async function honestMeasured(keyword, measured, { now = Date.now(), ledger } = {}) {
    if (!searchLimitsApply(now)) return measured;
    const live = measured.documentCount;
    const { docs, many, countedAt } = await honestDocs([keyword], { docs: { [keyword]: live }, many: measured.manyPosts ? [keyword] : [] }, { now, ledger });
    const documentCount = docs[keyword] ?? null;
    const manyQuestions = Boolean(measured.manyQuestions) || isTotalCapped(measured.kinCount, now);
    return {
        ...measured,
        documentCount,
        docsAt: countedAt[keyword] ?? null,
        manyPosts: many.length > 0,
        kinCount: manyQuestions ? null : measured.kinCount ?? null,
        manyQuestions,
        ratio: measured.searchVolume && documentCount ? Math.round((measured.searchVolume / documentCount) * 10) / 10 : null,
    };
}
