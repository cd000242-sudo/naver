// [2026-11-29] Original-channel table of the "떡상 영상 보드": the channels' own uploads (broadcasters / producers, not re-edits)
// are collected next to the genre search. Table checks, uploads playlist, playlistItems parsing, the 14-day / long-form / 15-per-channel
// rules and the carry between search rounds. Fake client / fake fetch only — no real API call.
// Loaded by youtube-rising-genres.test.mjs (-> more -> floor -> youtube-rising.test.mjs, the file the deploy runs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRisingBoard, boardItems, normalizeVideo } from '../lib/youtube-rising-core.mjs';
import { CHANNELS, CHANNEL_CAP, CHANNEL_WINDOW_MS, LONGFORM_MIN_SEC, UPLOADS_PAGE, normalizeChannels, uploadsPlaylistOf } from '../lib/youtube-rising-channels.mjs';
import { carriedChannelEntries, gatherChannelItems } from '../lib/youtube-rising-channel-search.mjs';
import { BOARD_MAX_ITEMS, GENRES, GENRE_CAP, GENRE_FLOOR } from '../lib/youtube-rising-genres.mjs';
import { carriedEntries, mergeSources } from '../lib/youtube-rising-search.mjs';
import { createBudget, createYoutubeClient } from '../lib/youtube-rising-fetch.mjs';
import './youtube-rising-rework.test.mjs';
import './youtube-rising-pool.test.mjs';
import './youtube-rising-overflow.test.mjs';

const NOW = Date.parse('2026-11-29T09:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(NOW - ms).toISOString();
const vid = (n) => `v${String(n).padStart(10, '0')}`;
const [KBS, GAGCON, DRAMA] = [CHANNELS[0], CHANNELS[1], CHANNELS.find((c) => c.genre === 'drama')];

const SPEC_IDS = [
  'UCXVfodmlGhUpLREncSjuYAw', 'UCzT7nHtzVqwiarTH8sqHaJA', 'UCiwQRG2sCcfjKkgxMEdJGPg', 'UCT3usBwYM36YFlJmsLY7bIA', 'UCx6jsZ02B4K3SECUrkgPyzg', 'UCK1sVuXaDvJeNwl9noN5nOA',
  'UCWYzc_p0GgfCepIWDHGFmEg', 'UCRMA_Nb5VF-YoWApSVeXPVA', 'UCaZS_XwAu1yBMNoQDD1mR7g', 'UCXIgINn0-8z51wfIOQPnbtA', 'UCikSO7mSQl-lx3BJOBzqA8w', 'UCUj6rrhMTR9pipbAWBAMvUQ',
  'UCU8uafr_iROxRVI6c23Q_bA', 'UCIwwoVAosjU8uE7pgNj_vAQ', 'UC2B5onlYkZ7IaVekR9yIB6w', 'UC9w-h_ciMmX64TcLRcb1xPg', 'UChpjIaEgwtDZtmWEkzFulSA',
  // Added 2026-11-29 (owner: web dramas / web entertainment / sketches that took off, and more broadcaster channels); genre of each below.
  'UC1B6SalAoiJD7eHfMUA9QrA', 'UCPqAop0fxZU3UH_i5Nmindg', 'UChgOgRNxrtCcVARDQT_c-Zg', 'UCV0qsJkUQXeaxiHsTcXsutw', 'UCePdAFPZ5985Y7nPuUcx7uw', 'UCReO0narAXjFs59KFqqtE8g',
  'UC-uIpGINZDL-VIHQQzJW8jw', 'UChK2DhvPSG3sY0jIYYngVBA', 'UCFL1sCAksD6_7JIZwwHcwjQ', 'UC78PMQprrZTbU0IlMDsYZPw', 'UCnx4Fi4cmkLGDiFfZ311wWw', 'UC6erIDuvbOaAO-OT5rB2Xew',
  // Added 2026-11-29 (second round, owner: "욱여서"): web drama / web entertainment / sketch channels and broadcaster channels found on the real boards.
  'UCKdfNLnTwKeTUn3l0m_hevA', 'UCYR9swrjJz6kSMLWNAOVrqQ', 'UC6QyH7yITx92iRpEW_AlrPQ',
  'UCZCH_GHFMsFO2hso59kwXHQ', 'UCLVwgJVAzHwA-zv88mrAeZw', 'UCm2FOcZ6T1TyXAd3vctkbWw',
  'UCCZ3InIIho_BmoaZIiiwDSg', 'UCzqOw51HyAq18r_Ok-z417Q', 'UCd_SdaxUfwY9jP2tJTrTOcA',
  'UCyt2RQ1S71i1Ypj9fyxpuvA', 'UCaYAYPZQKEPVQoMGQeOTeqA', 'UCeHBATiSgnC6foGr-PX98ew',
  'UC2fRmj7qqiuD5VXtBO4hh2A', 'UCtCgJ6RAwOHQK15FitaLgoQ', 'UCsbG5zt8H-GZD7ZW711C6XQ',
  'UCKLAkVVZf_ZyeoLD2LaZb5Q', 'UCeUJ8B3krxw8zuDi19AlhaA', 'UCwx6n_4OcLgzAGdty0RWCoA',
  'UCz1B9IThWrDgiUPcP6XDaSA', 'UClzB2iZ5jPoTNz0S-QU6Wiw', 'UClWg5n2YST6_697s-zQSMnA',
  'UCLdnzOfQa2c_6TZG-FFuIag', 'UCmJEpV4hLzGWLU5rrdOHMhQ', 'UCrAhzG4rf642oTUCpdyo5Vw',
  'UCNCH-FQB3GTfvEtBNK5lBiw', 'UCvpvxehqmA95v9Q5RS6B_DQ', 'UC3QsCXXj8b3uu9Elki3TE3A',
  'UC9ta639M37zzWKwo7kKc80A', 'UCfVWxOKzPwSZkEcxXmrH6yw', 'UCAMGWbOnDd9dpAK7BO0Wftw',
  'UC5xLohcPE65Y-U62X6snmRQ', 'UCOse3P58sDLm8Ry6fV4O_KA', 'UCsRIHt5FkbGc6cQtCxt-ufA',
  'UCr0adenI5KeQFJkMIGjq5qw', 'UC1rVspUVgsWRqvSPGe7mSRQ', 'UCW6dahBN55HTDrzELng_vtg',
  'UC-VbFgagk6GJGDJgRQIMpZw', 'UC271vX3c3kYZsgpz7-zPBoA', 'UCF3UEVPt5zZTlBVJwDG317g',
  'UCe-gh0jfKlR_EvsNyzYphww', 'UCjPqSbyqm5IZEoXu7I-KPag', 'UCcOYEm78CpaZQvPE6LtoSeA',
];
const ADDED_GENRES = ['comedy', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-ent', 'web-ent', 'web-ent', 'variety', 'variety', 'variety', 'drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-drama', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'web-ent', 'comedy', 'prank', 'variety', 'variety', 'variety', 'variety', 'variety', 'variety', 'variety', 'variety', 'variety', 'drama'];

test('channel table: the 71 channel numbers of the boards of 2026-11-28 (17 + 12 + 42 added on 2026-11-29), no other number; each row is well formed', () => {
  assert.equal(CHANNELS.length, 71);
  assert.deepEqual(CHANNELS.map((c) => c.id), SPEC_IDS);
  assert.deepEqual(CHANNELS.slice(17).map((c) => c.genre), ADDED_GENRES);
  assert.ok(CHANNELS.length * CHANNEL_CAP <= BOARD_MAX_ITEMS, 'every channel\'s videos alone fit in the board (the genre search shares what is left)');
  assert.ok(CHANNELS.every((c) => /^UC[A-Za-z0-9_-]{22}$/.test(c.id)), 'UC + 22 characters');
  assert.equal(new Set(CHANNELS.map((c) => c.id)).size, CHANNELS.length, 'no duplicate number');
  assert.equal(new Set(CHANNELS.map((c) => c.name)).size, CHANNELS.length, 'no duplicate name');
  assert.deepEqual([...new Set(CHANNELS.map((c) => c.genre))].sort(), ['comedy', 'drama', 'prank', 'variety', 'web-drama', 'web-ent']);
  const known = new Set(GENRES.map((g) => g.id));
  assert.ok(CHANNELS.every((c) => known.has(c.genre) && /[가-힣A-Za-z]/.test(c.name)), 'genre is a row of the genre table');
  assert.deepEqual(CHANNELS.filter((c) => c.genre === 'drama').map((c) => c.name), ['tvN DRAMA', 'KBS Drama', 'SBS 스브스 Drama', 'SBS']);
  assert.ok(Object.isFrozen(CHANNELS) && CHANNELS.every((c) => Object.isFrozen(c)));
});

test('channel table validation: a broken row throws a clear error naming the row', () => {
  const good = { id: SPEC_IDS[0], name: '이름', genre: 'variety' };
  assert.deepEqual(normalizeChannels([good]), [good]);
  const bad = (row, pattern) => assert.throws(() => normalizeChannels([good, row]), pattern);
  for (const id of ['', 'UCshort', `UC${'a'.repeat(21)}`, `UC${'a'.repeat(23)}`, `XX${'a'.repeat(22)}`, `UC${'a'.repeat(21)}!`, 7, undefined]) bad({ ...good, id }, /row 1 .*id must be UC \+ 22 characters/);
  bad({ ...good }, /row 1 .*duplicate id/);
  bad({ ...good, id: SPEC_IDS[1], name: '  ' }, /name must be a non-empty string/);
  bad({ ...good, id: SPEC_IDS[1], genre: 'movie' }, /genre must be one of/);
  bad({ ...good, id: SPEC_IDS[1], extra: 1 }, /unknown field "extra"/);
  bad(null, /must be an object/);
  for (const table of [[], null, 'x']) assert.throws(() => normalizeChannels(table), /non-empty array/);
});

test('uploads playlist: "UU" + the channel number from its third character on', () => {
  assert.equal(uploadsPlaylistOf('UCXVfodmlGhUpLREncSjuYAw'), 'UUXVfodmlGhUpLREncSjuYAw');
  assert.equal(uploadsPlaylistOf(SPEC_IDS[15]), 'UU9w-h_ciMmX64TcLRcb1xPg');
  assert.throws(() => uploadsPlaylistOf('nope'), /channel id/);
});

const reply = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });

test('fetchUploads: one playlistItems.list call (part=contentDetails, 50 items), ids and publish times parsed, bad ids dropped', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    return reply({ items: [
      { contentDetails: { videoId: vid(1), videoPublishedAt: ago(DAY) } },
      { contentDetails: { videoId: vid(2) } },
      { contentDetails: { videoId: 'bad', videoPublishedAt: ago(DAY) } },
      { contentDetails: { videoId: vid(3), videoPublishedAt: 'garbage' } },
      {},
    ] });
  };
  const client = createYoutubeClient({ key: 'K', fetchImpl, budget: createBudget(60_000) });
  assert.deepEqual(await client.fetchUploads(uploadsPlaylistOf(KBS.id)), [
    { videoId: vid(1), publishedAt: ago(DAY) }, { videoId: vid(2), publishedAt: '' }, { videoId: vid(3), publishedAt: '' },
  ]);
  assert.equal(urls.length, 1);
  const url = new URL(urls[0]);
  assert.equal(`${url.origin}${url.pathname}`, 'https://www.googleapis.com/youtube/v3/playlistItems');
  assert.deepEqual(Object.fromEntries(url.searchParams), { part: 'contentDetails', playlistId: uploadsPlaylistOf(KBS.id), maxResults: String(UPLOADS_PAGE), key: 'K' });
  assert.equal(UPLOADS_PAGE, 50);
});

test('fetchUploads: a failed call (HTTP error, thrown error) is null and logs neither the key nor the address', async () => {
  const logs = [];
  const make = (fetchImpl) => createYoutubeClient({ key: 'SECRET', fetchImpl, log: (m) => logs.push(m), budget: createBudget(60_000) });
  assert.equal(await make(async () => reply({ error: { errors: [{ reason: 'playlistNotFound' }] } }, 404)).fetchUploads('UUabc'), null);
  assert.equal(await make(async () => { throw new TypeError('boom'); }).fetchUploads('UUabc'), null);
  assert.equal(logs.length, 2);
  assert.ok(logs.every((m) => !/SECRET|https?:/.test(m)), 'no key, no address in the log');
});

/** Fake video item as videos.list would give it (normalized): long by default, 10 min, 10 hours old. */
const video = (n, channelId, extra = {}) => normalizeVideo({
  id: vid(n),
  snippet: { title: `원본 ${n}`, channelTitle: '채널', channelId, publishedAt: ago(10 * HOUR), categoryId: '24', description: '', thumbnails: {} },
  statistics: { viewCount: String(extra.views ?? 1000) },
  contentDetails: { duration: extra.duration ?? 'PT10M' },
  player: { embedWidth: String(extra.w ?? 360), embedHeight: String(extra.h ?? 203) },
  ...(extra.snippet ? { snippet: { title: `원본 ${n}`, channelId, categoryId: '24', ...extra.snippet } } : {}),
});
/** Fake client: `uploads` maps a playlist id to its upload list (a missing one fails); every id gets a video of `byId` or of the default shape. */
function fakeClient({ uploads = {}, byId = {} } = {}) {
  const calls = { uploads: [], videos: [] };
  return {
    calls,
    fetchUploads: async (playlistId) => { calls.uploads.push(playlistId); return uploads[playlistId] ?? null; },
    fetchVideos: async (ids) => { calls.videos.push(ids); return ids.map((id) => byId[id]).filter(Boolean); },
  };
}
const upload = (n, ageMs) => ({ videoId: vid(n), publishedAt: ago(ageMs) });
const emptyUploads = () => Object.fromEntries(CHANNELS.map((c) => [uploadsPlaylistOf(c.id), []]));

test('gather in a search round: every channel is asked once, in table order; numbers come in one go; items are tagged original', async () => {
  const client = fakeClient({
    uploads: { ...emptyUploads(), [uploadsPlaylistOf(KBS.id)]: [upload(1, DAY), upload(2, 2 * DAY)], [uploadsPlaylistOf(DRAMA.id)]: [upload(3, 3 * DAY)] },
    byId: { [vid(1)]: video(1, KBS.id), [vid(2)]: video(2, KBS.id), [vid(3)]: video(3, DRAMA.id) },
  });
  const out = await gatherChannelItems(client, null, NOW, true);
  assert.deepEqual(client.calls.uploads, CHANNELS.map((c) => uploadsPlaylistOf(c.id)));
  assert.deepEqual(client.calls.videos, [[vid(1), vid(2), vid(3)]]);
  assert.deepEqual(out.items.map((i) => [i.videoId, i.genre, i.source, i.original]), [
    [vid(1), KBS.genre, 'channel', true], [vid(2), KBS.genre, 'channel', true], [vid(3), 'drama', 'channel', true],
  ]);
  assert.equal(out.fetched, true);
  assert.ok(out.items.every((i) => i.title.startsWith('원본') && i.form === 'long'), 'the item keeps what videos.list gave');
});

test('gather: only uploads of the last 14 days; a video that is older by its own date is dropped too', async () => {
  assert.equal(CHANNEL_WINDOW_MS, 14 * DAY);
  const client = fakeClient({
    uploads: { ...emptyUploads(), [uploadsPlaylistOf(KBS.id)]: [upload(1, 13 * DAY), upload(2, 15 * DAY), { videoId: vid(3), publishedAt: '' }, upload(4, 2 * DAY)] },
    byId: {
      [vid(1)]: video(1, KBS.id), [vid(2)]: video(2, KBS.id),
      [vid(3)]: video(3, KBS.id, { snippet: { publishedAt: ago(20 * DAY) } }), [vid(4)]: video(4, KBS.id, { snippet: { publishedAt: ago(DAY) } }),
    },
  });
  const out = await gatherChannelItems(client, null, NOW, true);
  assert.deepEqual(client.calls.videos, [[vid(1), vid(3), vid(4)]], 'the 15-day-old upload is never asked for; an unknown date is asked for and judged by the video');
  assert.deepEqual(out.items.map((i) => i.videoId).sort(), [vid(1), vid(4)]);
});

test('gather: long form only (a Short or a video under 4 minutes is left out; over 3 minutes is long by the existing form rule, vertical or not)', async () => {
  assert.equal(LONGFORM_MIN_SEC, 240);
  const ids = [1, 2, 3, 4, 5];
  const client = fakeClient({
    uploads: { ...emptyUploads(), [uploadsPlaylistOf(GAGCON.id)]: ids.map((n) => upload(n, DAY)) },
    byId: {
      [vid(1)]: video(1, GAGCON.id), [vid(2)]: video(2, GAGCON.id, { duration: 'PT45S', w: 203, h: 360 }), [vid(3)]: video(3, GAGCON.id, { duration: 'PT3M30S' }),
      [vid(4)]: video(4, GAGCON.id, { duration: 'PT4M' }), [vid(5)]: video(5, GAGCON.id, { duration: 'PT12M', w: 203, h: 360 }),
    },
  });
  const out = await gatherChannelItems(client, null, NOW, true);
  assert.deepEqual(out.items.map((i) => i.videoId).sort(), [vid(1), vid(4), vid(5)]);
});

test('gather: at most 10 per channel, the fastest by average views per hour; another channel is not affected', async () => {
  assert.equal(CHANNEL_CAP, 10);
  const kbs = Array.from({ length: 22 }, (_, n) => n + 1);
  const byId = Object.fromEntries(kbs.map((n) => [vid(n), video(n, KBS.id, { views: 1000 + n * 10 })]));
  const other = Array.from({ length: 4 }, (_, n) => 100 + n);
  for (const n of other) byId[vid(n)] = video(n, DRAMA.id, { views: 5 });
  const client = fakeClient({
    uploads: { ...emptyUploads(), [uploadsPlaylistOf(KBS.id)]: kbs.map((n) => upload(n, DAY)), [uploadsPlaylistOf(DRAMA.id)]: other.map((n) => upload(n, DAY)) },
    byId,
  });
  const out = await gatherChannelItems(client, null, NOW, true);
  const mine = out.items.filter((i) => i.channelId === KBS.id);
  assert.equal(mine.length, 10);
  assert.deepEqual(mine.map((i) => i.videoId).sort(), kbs.slice(12).map((n) => vid(n)).sort(), 'the 12 slowest are cut');
  assert.equal(out.items.filter((i) => i.channelId === DRAMA.id).length, 4);
});

test('gather: one channel that fails does not stop the others; its ids of the last round stay (with fresh numbers)', async () => {
  const previous = { builtAt: ago(HOUR), items: [{ videoId: vid(9), source: 'channel', original: true, channelId: GAGCON.id, genre: GAGCON.genre, publishedAt: ago(3 * DAY) }] };
  const uploads = emptyUploads();
  delete uploads[uploadsPlaylistOf(GAGCON.id)];
  uploads[uploadsPlaylistOf(KBS.id)] = [upload(1, DAY)];
  const client = fakeClient({ uploads, byId: { [vid(1)]: video(1, KBS.id), [vid(9)]: video(9, GAGCON.id) } });
  const out = await gatherChannelItems(client, previous, NOW, true);
  assert.equal(client.calls.uploads.length, CHANNELS.length, 'every channel is still tried');
  assert.deepEqual(client.calls.videos, [[vid(1), vid(9)]]);
  assert.deepEqual(out.items.map((i) => i.videoId).sort(), [vid(1), vid(9)]);
  assert.equal(out.fetched, true);
  const allFail = await gatherChannelItems(fakeClient(), null, NOW, true);
  assert.deepEqual([allFail.items, allFail.fetched], [[], false]);
});

test('gather between search rounds: no uploads call; the ids of the last round get fresh numbers; old, unknown-channel and non-channel items are not carried', async () => {
  const entry = (n, extra) => ({ videoId: vid(n), source: 'channel', original: true, channelId: KBS.id, genre: 'variety', publishedAt: ago(2 * DAY), ...extra });
  const previous = { builtAt: ago(HOUR), items: [
    entry(1), entry(2, { publishedAt: ago(15 * DAY) }), entry(3, { channelId: 'UCzzzzzzzzzzzzzzzzzzzzzz' }), { ...entry(4), source: 'search' }, entry(5, { videoId: 'bad' }),
  ], more: [entry(6, { channelId: DRAMA.id })] };
  assert.deepEqual(carriedChannelEntries(previous, NOW), [{ videoId: vid(1), channelId: KBS.id }, { videoId: vid(6), channelId: DRAMA.id }]);
  assert.deepEqual([carriedChannelEntries(null, NOW), carriedChannelEntries({ items: 'x' }, NOW)], [[], []]);
  const client = fakeClient({ byId: { [vid(1)]: video(1, KBS.id), [vid(6)]: video(6, DRAMA.id) } });
  const out = await gatherChannelItems(client, previous, NOW, false);
  assert.equal(client.calls.uploads.length, 0);
  assert.deepEqual(client.calls.videos, [[vid(1), vid(6)]]);
  assert.deepEqual(out.items.map((i) => [i.videoId, i.genre, i.source, i.original]), [[vid(1), KBS.genre, 'channel', true], [vid(6), 'drama', 'channel', true]]);
  assert.equal(out.fetched, false);
});

test('merge: a channel item beats the same video from the chart or the search; the old two-argument call is unchanged', () => {
  const chartItem = { ...video(1, KBS.id), genre: '' };
  const searchItem = { ...video(2, KBS.id), genre: 'variety', source: 'search' };
  const channelItems = [{ ...video(1, KBS.id), genre: 'variety', source: 'channel', original: true }, { ...video(2, KBS.id), genre: 'variety', source: 'channel', original: true }];
  const merged = mergeSources([chartItem], [searchItem], channelItems);
  assert.deepEqual(merged.map((i) => [i.videoId, i.source, i.original === true]), [[vid(1), 'channel', true], [vid(2), 'channel', true]]);
  assert.deepEqual(mergeSources([chartItem], [searchItem]).map((i) => [i.videoId, i.source]), [[vid(1), 'chart'], [vid(2), 'search']]);
});

test('genre search never carries a channel item (it has its own carry)', () => {
  const items = [{ videoId: vid(1), genre: 'variety', source: 'channel' }, { videoId: vid(2), genre: 'variety', source: 'search' }];
  assert.deepEqual(carriedEntries({ builtAt: ago(HOUR), items }), [{ videoId: vid(2), genre: 'variety' }]);
});

test('board: channel items do not use the genre cap — 50 searched + 60 channel items of one genre all stay, and a slow one is not pushed out by the chart', () => {
  const at = (n, extra) => ({ videoId: `x${String(n).padStart(10, '0')}`, title: `t${n}`, categoryId: '24', publishedAt: ago(10 * HOUR), ...extra });
  const searched = Array.from({ length: GENRE_CAP }, (_, n) => at(n, { viewCount: 100_000 + n, genre: 'variety', source: 'search' }));
  const channel = Array.from({ length: 60 }, (_, n) => at(100 + n, { viewCount: 50 + n, genre: 'variety', source: 'channel', original: true }));
  const chart = Array.from({ length: 1200 }, (_, n) => at(1000 + n, { viewCount: 5_000_000 - n * 10, genre: '', source: 'chart' }));
  const built = boardItems(buildRisingBoard([...chart, ...searched, ...channel], null, NOW, { maxItems: BOARD_MAX_ITEMS, genreCap: GENRE_CAP, genreFloor: GENRE_FLOOR }));
  assert.equal(built.length, BOARD_MAX_ITEMS);
  assert.equal(built.filter((i) => i.source === 'search').length, GENRE_CAP);
  assert.equal(built.filter((i) => i.source === 'channel').length, 60);
});
