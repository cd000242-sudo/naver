import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NAVER_CLIENT_ID = 'id';
process.env.NAVER_CLIENT_SECRET = 'secret';
delete process.env.NAVER_APIHUB_KEY_ID;
let reply;
const asked = [];
globalThis.fetch = async (url) => { asked.push(String(url)); return { ok: reply.status === 200, status: reply.status, json: async () => reply.body }; };
const { fetchBlogSupply, fetchBusyWeek } = await import('../lib/naver-measure.mjs');

test('최근 7일(한국 날짜)에 올라온 글만 새 글로 센다', async () => {
  const now = Date.parse('2026-12-24T16:00:00Z'); // 12/25 01:00 in Korea
  reply = { status: 200, body: { total: 4210, items: ['20261225', '20261219', '20261218', '20250101', ''].map((postdate) => ({ postdate })) } };
  assert.deepEqual(await fetchBlogSupply('허경환 결혼', now), { total: 4210, week: 2 });
  assert.match(asked.at(-1), /display=100&sort=date$/);
});

test('한도가 끝났으면 0 이 아니라 모른다고 답한다', async () => {
  reply = { status: 429, body: {} };
  assert.equal(await fetchBlogSupply('허경환 결혼'), null);
});

test('100개를 넘는 이번 주 글은 최신순 쪽을 좁혀 정확히 센다', async () => {
  const now = Date.parse('2026-12-24T16:00:00Z');
  const plain = globalThis.fetch;
  const serve = (fresh) => { globalThis.fetch = async (url) => {
    asked.push(String(url));
    const start = Number(new URL(url).searchParams.get('start'));
    return { ok: true, status: 200, json: async () => ({ total: 90_000, items: Array.from({ length: 100 }, (_, index) => ({ postdate: start + index <= fresh ? '20261224' : '20261201' })) }) };
  }; };
  for (const fresh of [100, 101, 164, 200, 337, 499]) {
    serve(fresh);
    const before = asked.length;
    assert.equal(await fetchBusyWeek('곽진언', { now }), fresh);
    assert.ok(asked.length - before <= 3);
  }
  serve(5000);
  assert.equal(await fetchBusyWeek('둠스데이', { now }), 500); // means "500 or more"
  globalThis.fetch = plain;
  reply = { status: 429, body: {} };
  assert.equal(await fetchBusyWeek('둠스데이', { now }), null);
});
