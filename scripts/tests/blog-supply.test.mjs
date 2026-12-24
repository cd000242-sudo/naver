import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NAVER_CLIENT_ID = 'id';
process.env.NAVER_CLIENT_SECRET = 'secret';
delete process.env.NAVER_APIHUB_KEY_ID;
let reply;
const asked = [];
globalThis.fetch = async (url) => { asked.push(String(url)); return { ok: reply.status === 200, status: reply.status, json: async () => reply.body }; };
const { fetchBlogSupply } = await import('../lib/naver-measure.mjs');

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
