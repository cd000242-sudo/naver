// 2027-01-25 부터 네이버는 글 수를 200 까지만 알려 준다. 200 은 수가 아니라 "200개 이상"이다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ledgerFrom } from '../../scripts/lib/doc-ledger.mjs';
import { honestDocs, honestMeasured, ledgerNote } from '../src/lib/postCounts.mjs';
import { createLoader, fakeBrowser, restoreBrowser } from './helpers/load-ts.mjs';

const BEFORE = Date.parse('2027-01-24T12:00:00+09:00');
const AFTER = Date.parse('2027-01-26T12:00:00+09:00');
const ledger = ledgerFrom({ schemaVersion: 1, words: { 겨울여행: [81234, 20270120], 오래된말: [900, 20260601] } });
const { standingOf, verdictReason } = createLoader()('../../src/lib/keywordVerdict.ts');

test('그날 전에는 서버의 답을 그대로 쓴다', async () => {
    assert.deepEqual(await honestDocs(['가'], { docs: { 가: 200 } }, { now: BEFORE, ledger }), { docs: { 가: 200 }, many: [], countedAt: {} });
    const measured = { searchVolume: 1000, documentCount: 200, kinCount: 200, ratio: 5 };
    assert.equal(await honestMeasured('가', measured, { now: BEFORE, ledger }), measured);
    assert.equal(ledgerNote(BEFORE), '');
    assert.match(ledgerNote(AFTER), /200개/);
});

test('199개까지는 방금 잰 수, 그 위는 장부의 수와 센 날, 장부에도 없으면 200개 이상', async () => {
    const answer = await honestDocs(['작은 말', '겨울 여행', '새 말', '오래된 말', '못 잰 말'], { docs: { '작은 말': 37, '겨울 여행': 200, '새 말': 200 }, many: ['오래된 말'] }, { now: AFTER, ledger });
    assert.deepEqual(answer, { docs: { '작은 말': 37, '겨울 여행': 81234 }, many: ['새 말', '오래된 말'], countedAt: { '겨울 여행': '2027-01-20' } });
});

test('200으로 나눈 가짜 비율은 남지 않는다', async () => {
    const fake = { searchVolume: 50_000, documentCount: 200, kinCount: 200, ratio: 250 };
    const unknown = await honestMeasured('새 말', fake, { now: AFTER, ledger });
    assert.deepEqual([unknown.documentCount, unknown.ratio, unknown.manyPosts, unknown.kinCount, unknown.manyQuestions], [null, null, true, null, true]);
    const known = await honestMeasured('겨울 여행', fake, { now: AFTER, ledger });
    assert.deepEqual([known.documentCount, known.ratio, known.docsAt, known.manyPosts], [81234, 0.6, '2027-01-20', false]);
    const patchedServer = await honestMeasured('새 말', { ...fake, documentCount: null, manyPosts: true, kinCount: null, manyQuestions: true, ratio: null }, { now: AFTER, ledger });
    assert.deepEqual([patchedServer.manyPosts, patchedServer.manyQuestions], [true, true]);
});

test('수를 모르는 말에는 "써 볼 만함"을 붙이지 않는다', () => {
    const page = (hits) => Array.from({ length: 10 }, (_, i) => (i < hits ? `새말 정리 ${i}` : `다른 글 ${i}`));
    const word = { keyword: '새말', volume: 50_000, docs: null, many: true };
    assert.equal(standingOf(word), 'unknown');
    assert.equal(standingOf({ ...word, titles: page(0) }), 'narrow');
    assert.equal(standingOf({ ...word, titles: page(9) }), 'hard');
    assert.match(verdictReason({ ...word, titles: page(0) }), /200개가 넘습니다\. 첫 화면 글 10개 가운데 10개/);
});

test('화면이 부르는 함수까지 이어져 있다', async () => {
    const realNow = Date.now;
    const realFetch = globalThis.fetch;
    const { fetchKeywordDocs, analyzeKeyword, formatPosts } = createLoader()('../../src/lib/keywordApi.ts');
    fakeBrowser({ 'keyword-docs': { ok: true, docs: { 새말: 200, 작은말: 5 } }, 'keyword-analyze': { ok: true, keyword: '새말', measured: { searchVolume: 9000, documentCount: 200, ratio: 45 }, related: [] } });
    const served = globalThis.fetch;
    globalThis.fetch = async (address, init) => (String(address).includes('doc-ledger.json') ? new Response('{"schemaVersion":1,"words":{}}') : served(address, init));
    Date.now = () => AFTER;
    try {
        assert.deepEqual((await fetchKeywordDocs(['새말', '작은말'])).data, { docs: { 작은말: 5 }, many: ['새말'], countedAt: {} });
        const { measured } = (await analyzeKeyword('새말')).data;
        assert.deepEqual([measured.documentCount, measured.ratio, formatPosts(measured.documentCount, measured.manyPosts)], [null, null, '200개 이상']);
    } finally { Date.now = realNow; globalThis.fetch = realFetch; restoreBrowser?.(); }
});
