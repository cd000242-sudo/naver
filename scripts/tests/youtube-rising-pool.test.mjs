// [2026-11-29] The channel table grew to dozens of channels, so the uploads calls (playlistItems.list) and the numbers calls (videos.list)
// go out several at a time (6). Order of the results, failure of one call, the shared time budget and the "at most 6 in the air" rule
// are checked with a fake fetch that waits a little — no real API call.
// Loaded by youtube-rising-channels.test.mjs (-> genres -> more -> floor -> youtube-rising.test.mjs, the file the deploy runs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONCURRENCY, mapLimit } from '../lib/youtube-rising-pool.mjs';
import { createBudget, createYoutubeClient } from '../lib/youtube-rising-fetch.mjs';
import { CHANNELS, uploadsPlaylistOf } from '../lib/youtube-rising-channels.mjs';
import { gatherChannelItems } from '../lib/youtube-rising-channel-search.mjs';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const vid = (n) => `v${String(n).padStart(10, '0')}`;

test('mapLimit: results in input order, never more than `limit` calls at once, a throwing call is null and does not stop the others', async () => {
  assert.equal(CONCURRENCY, 6);
  let inFlight = 0;
  let peak = 0;
  const out = await mapLimit(Array.from({ length: 20 }, (_, n) => n), 6, async (n) => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await wait(n % 3 === 0 ? 8 : 2);
    inFlight -= 1;
    if (n === 7) throw new Error('boom');
    return n * 2;
  });
  assert.deepEqual(out, Array.from({ length: 20 }, (_, n) => (n === 7 ? null : n * 2)));
  assert.equal(peak, 6);
  assert.deepEqual(await mapLimit([], 6, async () => 1), []);
  assert.deepEqual(await mapLimit([1, 2], 6, async (n) => n), [1, 2], 'fewer items than the limit');
  const started = [];
  await mapLimit([0, 1, 2, 3, 4, 5, 6, 7], 3, async (n) => { started.push(n); await wait(1); });
  assert.deepEqual(started, [0, 1, 2, 3, 4, 5, 6, 7], 'calls start in input order');
});

/** videos.list answer for the ids of the request (one normalized-looking resource per id). */
const videosReply = (ids) => ({ items: ids.map((id) => ({ id, snippet: { title: `영상 ${id}`, channelId: 'UCabcdefghijklmnopqrstuv', publishedAt: '2026-11-29T00:00:00Z', categoryId: '24' }, statistics: { viewCount: '10' }, contentDetails: { duration: 'PT10M' }, player: { embedWidth: '360', embedHeight: '203' } })) });
const reply = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });

test('fetchVideos: 50 ids per call, calls go out 6 at a time, the answers keep the order of the ids, one failed call loses only its own ids', async () => {
  const ids = Array.from({ length: 50 * 14 }, (_, n) => vid(n));
  let inFlight = 0;
  let peak = 0;
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await wait(3);
    inFlight -= 1;
    const asked = new URL(url).searchParams.get('id').split(',');
    return asked.includes(vid(50 * 4)) ? reply({ error: { errors: [{ reason: 'backendError' }] } }, 500) : reply(videosReply(asked));
  };
  const logs = [];
  const client = createYoutubeClient({ key: 'K', fetchImpl, log: (m) => logs.push(m), budget: createBudget(60_000) });
  const out = await client.fetchVideos(ids);
  assert.equal(urls.length, 14);
  assert.equal(peak, 6, 'six requests in the air at most');
  assert.deepEqual(out.map((item) => item.videoId), ids.filter((id) => !ids.slice(200, 250).includes(id)), 'the order of the ids is kept; the failed call (ids 200-249) is the only loss');
  assert.equal(logs.filter((m) => /받지 못함/.test(m)).length, 1);
  assert.ok(logs.every((m) => !/https?:|\bK\b/.test(m)), 'no address and no key in the log');
});

test('fetchUploads and fetchVideos share the one time budget: once it is spent, the waiting calls are skipped, not sent', async () => {
  let now = 0;
  const budget = createBudget(100, () => now);
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    now += 60;
    return reply(videosReply(new URL(url).searchParams.get('id').split(',')));
  };
  const logs = [];
  const client = createYoutubeClient({ key: 'K', fetchImpl, log: (m) => logs.push(m), budget });
  const out = await client.fetchVideos(Array.from({ length: 50 * 40 }, (_, n) => vid(n)));
  assert.ok(calls < 40, `not all 40 calls were sent (${calls})`);
  assert.ok(logs.some((m) => /시간 예산 소진/.test(m)));
  assert.ok(out.length >= 50);
});

test('gather: the uploads of the channels are asked 6 at a time, calls start in table order, one that fails (null) does not stop the others', async () => {
  let inFlight = 0;
  let peak = 0;
  const asked = [];
  const client = {
    fetchUploads: async (playlistId) => {
      asked.push(playlistId);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await wait(playlistId.charCodeAt(5) % 3 === 0 ? 6 : 2);
      inFlight -= 1;
      return asked.length === 3 ? null : [{ videoId: vid(asked.length), publishedAt: '' }];
    },
    fetchVideos: async () => [],
  };
  const out = await gatherChannelItems(client, null, Date.parse('2026-11-29T09:00:00Z'), true);
  assert.deepEqual(asked, CHANNELS.map((channel) => uploadsPlaylistOf(channel.id)), 'every channel is asked once, in table order');
  assert.equal(peak, 6);
  assert.equal(out.fetched, true);
});
