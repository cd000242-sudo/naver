/**
 * Collection of the original-channel table (youtube-rising-channels.mjs) for the "떡상 영상 보드" (2026-11-29). Pure decisions +
 * a `client` that is injected (see youtube-rising-fetch.mjs), so the quota rules can be tested without the network.
 *
 * Same rhythm as the genre search (youtube-rising-search.mjs): the uploads of every channel are asked for only in a search
 * round (at most once per SEARCH_REFRESH_MS); between rounds the video ids found last time are kept on the board (items carry
 * `source: 'channel'`) and only their numbers are asked again with videos.list (1 unit per 50 ids).
 * Rules: uploads of the last 14 days, long form only (the board's form rule and at least 4 minutes), at most 15 videos of a
 * channel (the fastest by average views per hour). A channel that fails does not stop the others and keeps its old ids.
 */
import { boardItems } from './youtube-rising-core.mjs';
import { CONCURRENCY, mapLimit } from './youtube-rising-pool.mjs';
import { CHANNELS, CHANNEL_CAP, CHANNEL_WINDOW_MS, LONGFORM_MIN_SEC, channelById, uploadsPlaylistOf } from './youtube-rising-channels.mjs';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const HOUR_MS = 3_600_000;
const publishedOf = (value) => Date.parse(value);
const isRecent = (published, now) => Number.isFinite(published) && published <= now && now - published <= CHANNEL_WINDOW_MS;

/** Channel ids kept on a previous board (`items` and `more`): { videoId, channelId } of items from a table channel, younger than 14 days. */
export function carriedChannelEntries(previous, now) {
  return boardItems(previous)
    .filter((item) => item && item.source === 'channel' && VIDEO_ID.test(String(item.videoId)) && channelById(item.channelId) && isRecent(publishedOf(item.publishedAt), now))
    .map((item) => ({ videoId: item.videoId, channelId: item.channelId }));
}

const firstWins = (entries) => {
  const seen = new Set();
  return entries.filter((entry) => !seen.has(entry.videoId) && seen.add(entry.videoId));
};
const speedOf = (item, now) => (item.viewCount ?? -1) / Math.max(1, (now - publishedOf(item.publishedAt)) / HOUR_MS);

/** Entries → fresh numbers; keeps recent long videos of their own channel, the fastest CHANNEL_CAP per channel, tagged original. */
async function withNumbers(client, entries, now, channels) {
  if (entries.length === 0) return [];
  const channelOf = new Map(entries.map((entry) => [entry.videoId, entry.channelId]));
  const wanted = new Set(channels.map((channel) => channel.id));
  const kept = (await client.fetchVideos(entries.map((entry) => entry.videoId)))
    .filter((item) => channelOf.has(item.videoId) && wanted.has(channelOf.get(item.videoId)))
    .filter((item) => item.form === 'long' && item.durationSec >= LONGFORM_MIN_SEC && isRecent(publishedOf(item.publishedAt), now));
  const perChannel = new Map();
  for (const item of [...kept].sort((a, b) => speedOf(b, now) - speedOf(a, now))) {
    const channelId = channelOf.get(item.videoId);
    perChannel.set(channelId, [...(perChannel.get(channelId) || []), item]);
  }
  const genreOf = new Map(channels.map((channel) => [channel.id, channel.genre]));
  return [...perChannel.entries()].flatMap(([channelId, items]) => items.slice(0, CHANNEL_CAP)
    .map((item) => ({ ...item, genre: genreOf.get(channelId), source: 'channel', original: true })));
}

/**
 * → { items, fetched }. `searching` = this deploy runs a search round (planSearch said 'search'): every channel's newest
 * uploads are asked for. Otherwise only the ids of the previous board get fresh numbers. `fetched` is true when at least one
 * channel answered. A channel whose call failed keeps its ids from the previous board.
 */
export async function gatherChannelItems(client, previous, now, searching, channels = CHANNELS) {
  const carried = carriedChannelEntries(previous, now);
  if (!searching) return { items: await withNumbers(client, carried, now, channels), fetched: false };
  const failed = new Set();
  const fresh = [];
  const since = now - CHANNEL_WINDOW_MS;
  // CONCURRENCY channels at a time; the answers are read in table order, so the result does not depend on who answered first.
  const answers = await mapLimit(channels, CONCURRENCY, (channel) => client.fetchUploads(uploadsPlaylistOf(channel.id)));
  channels.forEach((channel, n) => {
    const uploads = answers[n];
    if (!Array.isArray(uploads)) {
      failed.add(channel.id);
      return;
    }
    fresh.push(...uploads.filter((upload) => !upload.publishedAt || publishedOf(upload.publishedAt) >= since).map((upload) => ({ videoId: upload.videoId, channelId: channel.id })));
  });
  const entries = firstWins([...fresh, ...carried.filter((entry) => failed.has(entry.channelId))]);
  return { items: await withNumbers(client, entries, now, channels), fetched: failed.size < channels.length };
}
