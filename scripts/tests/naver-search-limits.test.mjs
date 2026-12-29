import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.NAVER_CLIENT_ID = 'id';
process.env.NAVER_CLIENT_SECRET = 'secret';
process.env.NAVER_APIHUB_KEY_ID = 'hub';
process.env.NAVER_APIHUB_KEY = 'hub-secret';
const measure = await import('../lib/naver-measure.mjs');
const { callShare, isTotalCapped, searchLimitsApply } = await import('../lib/naver-search-limits.mjs');
const { LEDGER_DAYS, ledgerFrom, openDocLedger } = await import('../lib/doc-ledger.mjs');
const { openDocumentCounter } = await import('../lib/document-counter.mjs');
const { fillFromPicks, goldenRow } = await import('../lib/golden-briefing-after-limits.mjs');
const { openMeasureCache } = await import('../lib/measure-cache.mjs');

const BEFORE = Date.parse('2027-01-24T23:59:00+09:00');
const AFTER = Date.parse('2027-01-26T09:00:00+09:00');
const RULE = { minVolume: 300, maxDocs: 20_000, minOpportunity: 1 };
const LEDGER = { schemaVersion: 1, words: { 엔진오일교체주기: [505_299, 20261224], 오래된말: [4000, 20260601] } };
const newCache = () => openMeasureCache(join(mkdtempSync(join(tmpdir(), 'limits-')), 'cache.json'));
const plain = globalThis.fetch;
const afterTheDay = () => { process.env.LEWORD_SEARCH_LIMITS_FROM = '2026-01-01T00:00:00+09:00'; };
afterEach(() => { globalThis.fetch = plain; delete process.env.LEWORD_SEARCH_LIMITS_FROM; });

/** NAVER as it will answer: no sort=date, 20 items, total stops at 200. */
function serve(posts, status = 200) {
    const asked = [];
    globalThis.fetch = async (url) => {
        asked.push(String(url));
        const start = Number(new URL(url).searchParams.get('start') || 1);
        return { ok: status === 200, status, json: async () => ({ total: Math.min(200, posts.length), items: posts.slice(start - 1, start + 19).map((postdate) => ({ postdate })) }) };
    };
    return asked;
}

test('the new rules start at midnight of 2027-01-25, and 200 is a number only before that', () => {
    assert.equal(searchLimitsApply(BEFORE), false);
    assert.equal(searchLimitsApply(BEFORE + 60_000), true);
    assert.equal(isTotalCapped(200, BEFORE), false);
    assert.equal(isTotalCapped(200, AFTER), true);
    assert.equal(isTotalCapped(199, AFTER), false);
});

test('a share is counted for one Korean day across rounds; before the day nothing is counted', () => {
    const cache = newCache();
    const tonight = callShare(cache, 'golden', 2, AFTER);
    assert.deepEqual([tonight.take(), tonight.take(), callShare(cache, 'golden', 2, AFTER).take()], [true, true, false]);
    assert.equal(callShare(cache, 'topic-now', 2, AFTER).take(), true, 'each script has its own');
    assert.equal(callShare(cache, 'golden', 2, AFTER + 86_400_000).take(), true, 'a new day');
    const early = callShare(cache, 'golden', 0, BEFORE);
    assert.equal(early.take(), true);
});

test('the ledger gives a count with its day, and none that is too old', async () => {
    const ledger = ledgerFrom(LEDGER);
    assert.deepEqual(ledger.count('엔진오일 "교체 주기"', AFTER), { docs: 505_299, at: '2026-12-24' });
    assert.equal(ledger.count('오래된 말', AFTER), null, `older than ${LEDGER_DAYS} days`);
    assert.equal(ledger.count('constructor', AFTER), null);
    globalThis.fetch = async () => { throw new Error('no network'); };
    assert.equal((await openDocLedger({ now: AFTER })).size, 0, 'an unreadable ledger is an empty one');
});

test('counts: ledger, then what was heard, then NAVER within the share; 200 or more is no number', async () => {
    const cache = newCache(); const asked = [];
    const totals = { '작은 말': 42, '새 큰 말': 200, '못 물은 말': 7 };
    const open = () => openDocumentCounter({ cache, name: 'golden', share: 2, now: AFTER, ledger: ledgerFrom(LEDGER), ask: async (word) => { asked.push(word); return totals[word]; } });
    const counter = await open();
    assert.deepEqual(await counter.count('엔진오일 교체주기'), { docs: 505_299, at: '2026-12-24' });
    assert.deepEqual(await counter.count('작은 말'), { docs: 42 });
    assert.deepEqual(await counter.count('새 큰 말'), { docs: null }, '200 or more');
    assert.equal(await counter.count('못 물은 말'), null, 'the share is used up');
    assert.deepEqual(await (await open()).count('작은말'), { docs: 42 }, 'heard in an earlier round');
    assert.deepEqual(asked, ['작은 말', '새 큰 말']);
});

test('a count of 200 is not a count from that day', async () => {
    afterTheDay();
    serve(Array(9000).fill('20270126'));
    assert.equal(await measure.fetchDocumentCount('큰 말'), null);
    serve(Array(150).fill('20270126'));
    assert.equal(await measure.fetchDocumentCount('중간 말'), 150);
});

test('from that day a used-up key is not swapped for the other one', async () => {
    const before = serve([], 429);
    await measure.fetchBlogTotal('아무 말');
    assert.equal(before.length, 2, 'until then the two applications have their own limits');
    afterTheDay();
    const after = serve([], 429);
    assert.equal(await measure.fetchBlogTotal('아무 말'), null);
    assert.equal(after.length, 1);
});

test('the free golden list keeps only real counts and is filled up from the recommended words', () => {
    assert.equal(goldenRow({ keyword: '모르는 말', searchVolume: 9000, docs: undefined }, RULE), null);
    const own = goldenRow({ keyword: '새 말', searchVolume: 900, docs: 90 }, RULE);
    assert.deepEqual(own, { keyword: '새 말', searchVolume: 900, documentCount: 90, opportunity: 10 });
    const row = (keyword, documentCount, tier, status) => ({ keyword, searchVolume: 1000, documentCount, tier, measuredAt: '2027-01-20T01:00:00Z', freshness: { status } });
    const picks = { topics: [{ rows: [row('되풀이', 10, 'niche', 'repeated'), row('새말', 10, 'niche', 'new'), row('큰 말', 10, 'big', 'new'), row('새 추천', 500, 'mid', 'new'), row('안 되는 말', null, 'mid', 'new')] }] };
    assert.deepEqual(fillFromPicks([own], picks, RULE).map((item) => item.keyword), ['새 말', '새 추천', '되풀이']);
    assert.equal(fillFromPicks([own], picks, RULE)[1].docsAt, '2027-01-20');
    // 23:30 UTC on the 20th is already the 21st in Korea.
    const night = { topics: [{ rows: [{ ...row('밤에 잰 말', 10, 'niche', 'new'), measuredAt: '2027-01-20T23:30:00Z' }] }] };
    assert.equal(fillFromPicks([], night, RULE)[0].docsAt, '2027-01-21');
    assert.equal(fillFromPicks([own], picks, RULE, 2).length, 2);
    assert.deepEqual(fillFromPicks([own], null, RULE), [own]);
});
