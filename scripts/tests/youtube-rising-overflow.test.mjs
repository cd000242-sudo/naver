// [2026-11-29] When the reserved items (the original-channel videos, the genre search results) are more than the 1,000 board slots,
// the board gives up news and re-edits first, then the slowest genre-search results; the original-channel videos stay as long as they fit.
// Pure board build only — no network. Loaded by youtube-rising-channels.test.mjs (-> genres -> more -> floor -> youtube-rising.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardItems, buildRisingBoard } from '../lib/youtube-rising-core.mjs';
import { BOARD_MAX_ITEMS, GENRE_CAP, GENRE_FLOOR } from '../lib/youtube-rising-genres.mjs';

const NOW = Date.parse('2026-11-29T09:00:00Z');
const TEN_HOURS_AGO = new Date(NOW - 10 * 3_600_000).toISOString();
const OPTIONS = { maxItems: BOARD_MAX_ITEMS, genreCap: GENRE_CAP, genreFloor: GENRE_FLOOR };
const id = (prefix, n) => `${prefix}${String(n).padStart(10, '0')}`;
const item = (videoId, viewCount, extra = {}) => ({ videoId, title: `제목 ${videoId}`, categoryId: '24', channel: '채널', viewCount, publishedAt: TEN_HOURS_AGO, genre: '', source: 'chart', ...extra });
const channelItem = (n, views) => item(id('c', n), views, { genre: 'variety', source: 'channel', original: true });
const GENRES_OF_SEARCH = ['variety', 'web-ent', 'web-drama', 'drama', 'comedy', 'prank', 'ent', 'ent-long', 'house'];
const ALL_GENRES = [...GENRES_OF_SEARCH, 'ex-a', 'ex-b', 'ex-c', 'ex-d', 'ex-e'];
/** `n` must stay under 10^7; the id carries the genre number, so two genres never share an id. */
const searchItem = (genre, n, views, extra = {}) => item(`s${String(ALL_GENRES.indexOf(genre)).padStart(2, '0')}${String(n).padStart(8, '0')}`, views, { genre, source: 'search', ...extra });

test('overflow: 710 channel videos + 450 genre results + re-edits > 1000 slots -> every channel video stays, re-edits go first, then the slowest genre results', () => {
  // The channel videos are the slowest of all on purpose: only the priority (not the speed) may keep them.
  const channel = Array.from({ length: 710 }, (_, n) => channelItem(n, 100 + n));
  const search = GENRES_OF_SEARCH.flatMap((genre) => Array.from({ length: 50 }, (_, n) => searchItem(genre, n, 100_000 + n * 7)));
  const reworked = ['ex-a', 'ex-b', 'ex-c', 'ex-d'].flatMap((genre, g) => Array.from({ length: 50 }, (_, n) => searchItem(genre, 1000 + g * 100 + n, 9_000_000 - g * 100 - n, { title: '영화 리뷰 결말포함' })));
  const chart = Array.from({ length: 300 }, (_, n) => item(id('x', n), 5_000_000 - n));
  const built = boardItems(buildRisingBoard([...chart, ...reworked, ...search, ...channel], null, NOW, OPTIONS));
  assert.equal(built.length, BOARD_MAX_ITEMS);
  assert.equal(built.filter((entry) => entry.source === 'channel').length, 710, 'not one original-channel video is lost');
  assert.equal(built.filter((entry) => entry.kind !== '').length, 0, 'news and re-edits are the first to go');
  const keptSearch = built.filter((entry) => entry.source === 'search');
  assert.equal(keptSearch.length, 290, 'the 290 slots that are left go to the genre results');
  const worstKept = Math.min(...keptSearch.map((entry) => entry.viewCount));
  const cut = search.filter((entry) => !keptSearch.some((kept) => kept.videoId === entry.videoId));
  assert.equal(cut.length, 160);
  assert.ok(cut.every((entry) => entry.viewCount <= worstKept), 'only the slowest genre results were given up');
  assert.equal(built.filter((entry) => entry.source === 'chart').length, 0, 'the popular chart gets nothing when the reserved items fill the board');
});

test('overflow: with room to spare nothing changes — re-edits keep their place at the back and the chart fills the rest', () => {
  const channel = Array.from({ length: 100 }, (_, n) => channelItem(n, 5000 + n));
  const reworked = Array.from({ length: 30 }, (_, n) => searchItem('variety', 1000 + n, 9_000_000 - n, { title: '영화 리뷰 결말포함' }));
  const chart = Array.from({ length: 1200 }, (_, n) => item(id('x', n), 1_000_000 - n * 10));
  const all = boardItems(buildRisingBoard([...chart, ...reworked, ...channel], null, NOW, OPTIONS));
  assert.equal(all.length, BOARD_MAX_ITEMS);
  assert.equal(all.filter((entry) => entry.source === 'channel').length, 100);
  assert.equal(all.filter((entry) => entry.kind === 'rework').length, 30, 'reserved re-edits stay while there is room');
  const firstFlagged = all.findIndex((entry) => entry.kind !== '');
  assert.ok(all.slice(firstFlagged).every((entry) => entry.kind !== ''), 'and they sit behind every other item');
});

test('overflow: re-edits that are reserved but do not fit give way to everything else, the fastest re-edits kept first', () => {
  const channel = Array.from({ length: 700 }, (_, n) => channelItem(n, 100 + n));
  const clean = GENRES_OF_SEARCH.slice(0, 4).flatMap((genre) => Array.from({ length: 50 }, (_, n) => searchItem(genre, n, 50_000 + n)));
  const flagged = ['ex-a', 'ex-b', 'ex-c', 'ex-d', 'ex-e'].flatMap((genre, g) => Array.from({ length: 50 }, (_, n) => searchItem(genre, 2000 + g * 100 + n, 9_000_000 - g * 1000 - n, { title: '드라마 결말포함 리뷰' })));
  const built = boardItems(buildRisingBoard([...flagged, ...clean, ...channel], null, NOW, OPTIONS));
  assert.equal(built.length, BOARD_MAX_ITEMS);
  assert.equal(built.filter((entry) => entry.kind === '').length, 900, 'every clean item stays: 700 channel videos + 200 genre results');
  const kept = built.filter((entry) => entry.kind === 'rework');
  assert.equal(kept.length, 100, 'the 100 slots that are left go to re-edits');
  const slowestKept = Math.min(...kept.map((entry) => entry.viewCount));
  assert.ok(flagged.filter((entry) => entry.viewCount > slowestKept).every((entry) => kept.some((k) => k.videoId === entry.videoId)), 'and they are the fastest 100');
});
