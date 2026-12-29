import assert from 'node:assert/strict';
import test from 'node:test';
import { HELPER, patchSearchLimits } from '../search-limits-worker-patch.mjs';

const AFTER = Date.parse('2027-01-26T12:00:00+09:00');
const SOURCE = `
async function board(keyword, json) {
  const blogFetch = (word) => fetch(\`https://openapi.naver.com/v1/search/blog.json?query=\${encodeURIComponent(word)}&display=10\`, {});
  const parsed = await (await blogFetch(keyword)).json(); let docs = null;
        docs = Number(parsed.total || 0);
  return json({ docs });
}
async function keywordDocs(wanted, json) {
        const docs = {};
        for (const keyword of wanted) {
          const res = await fetch(
              \`https://openapi.naver.com/v1/search/blog.json?query=\${encodeURIComponent(keyword)}&display=1\`, {});
            const parsed = await res.json();
            const total = Number(parsed && parsed.total);
            if (Number.isFinite(total)) docs[keyword] = total;
        }
        return json({ ok: true, docs });
}`;

/** A NAVER that refuses what it will refuse from that day on. */
function naver(total, seen = []) {
    return async (address) => {
        const q = new URL(address).searchParams;
        const start = Number(q.get('start') || 1);
        const display = Number(q.get('display') || 10);
        seen.push(q.toString());
        if (display > 20 || start > 181 || q.get('sort') === 'date') return new Response('{}', { status: 400 });
        const items = Array.from({ length: Math.max(0, Math.min(display, total - start + 1)) }, (_, i) => ({ link: `p${start + i}`, pubDate: new Date(AFTER - ((start + i) * 7919 % 61) * 60_000).toUTCString() }));
        return new Response(JSON.stringify({ total: Math.min(200, total), items }));
    };
}
const run = (source, name, fetch, now = AFTER) => new Function('fetch', 'Date', `${source}\nreturn ${name};`)(fetch, class extends Date { static now() { return now; } });
const json = (value) => value;

test('200개가 넘는 말은 수가 아니라 "200개 이상" 목록으로 온다', async () => {
    const patched = patchSearchLimits(SOURCE);
    assert.deepEqual(await run(patched, 'keywordDocs', naver(90_000))(['겨울'], json), { ok: true, docs: {}, many: ['겨울'] });
    assert.deepEqual(await run(patched, 'keywordDocs', naver(12))(['겨울'], json), { ok: true, docs: { 겨울: 12 }, many: [] });
    assert.deepEqual(await run(patched, 'board', naver(90_000))('겨울', json), { docs: null });
});

test('100개를 달라던 자리는 20개씩 다섯 번 묻고 순서를 지킨다', async () => {
    const seen = [];
    const answer = await (await run(HELPER, 'naverSearch', naver(5000, seen))('https://openapi.naver.com/v1/search/blog.json?query=a&display=100')).json();
    assert.equal(seen.length, 5);
    assert.deepEqual([answer.items.length, answer.items[0].link, answer.items[99].link, answer.total, answer.totalCapped], [100, 'p1', 'p100', undefined, true]);
});

test('최신순은 관련 글 60개 가운데 날짜로 고른다', async () => {
    const answer = await (await run(HELPER, 'naverSearch', naver(500))('https://openapi.naver.com/v1/search/news.json?query=a&display=10&sort=date')).json();
    // The 60 best matches are 1 to 60 minutes old, in no order.
    assert.deepEqual(answer.items.map((item) => (AFTER - Date.parse(item.pubDate)) / 60_000), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('그날 전에는 묻던 그대로 묻고, 거절은 그대로 돌려준다', async () => {
    const seen = [];
    const before = run(HELPER, 'naverSearch', async (address) => { seen.push(address); return new Response('{"total":90000}'); }, AFTER - 5 * 86_400_000);
    const address = 'https://openapi.naver.com/v1/search/blog.json?query=a&display=100&sort=date';
    assert.equal((await (await before(address)).json()).total, 90_000);
    assert.deepEqual(seen, [address]);
    const refused = await run(HELPER, 'naverSearch', async () => new Response('', { status: 429 }))(address);
    assert.equal(refused.status, 429);
});

test('두 번 덧대지 않고, 모르는 코드에는 덧대지 않는다', () => {
    const patched = patchSearchLimits(SOURCE);
    assert.equal(patchSearchLimits(patched), patched);
    assert.throws(() => patchSearchLimits(SOURCE.replace('docs[keyword] = total;', 'docs[keyword] = Number(total);')), /structure changed/);
    assert.throws(() => patchSearchLimits(`${SOURCE}\nconst other = get(\`https://openapi.naver.com/v1/search/news.json\`);`), /structure changed/);
});
