// src/crawler/issueHarness/sources/youtubeSceneOwnClip.ts
// The clip a post is about: "X said on X's YouTube channel yesterday". (2026-12-27)
// Measured that day: the very video of the post was one day old with 84,667 views, under the 100,000 a topical clip needs, so scenes of
// an older video of the same channel were captured instead. The search page also shows one video under two titles (the owner's title
// test), so a title match alone cannot find it: a brand-new upload on the subject's own marked channel counts as well.
// Pure — no network.

import { isOfficialBroadcastVideo } from './youtubeSceneOfficial.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';
import { normalize, parseAgeDays } from './youtubeSceneTopical.js';

/** A post is written within days of the video it tells about; an 8-day-old video of the channel was a different one. */
const NEW_UPLOAD_DAYS = 3;
/** The post quotes the clip's title: at least this many of its words, and most of them. */
const TITLE_WORDS_MIN = 4;
const TITLE_WORDS_SHARE = 0.7;
const TITLE_MATCH_RANK = 10;
const TELLS_OF_CHANNEL_RE = /유튜브|채널/;

/** The post tells what was shown on a YouTube channel, and it has a subject whose channel can be looked up. */
function tellsOfChannel(subject: string, postText: string | undefined): boolean {
  return normalize(subject).length >= 2 && TELLS_OF_CHANNEL_RE.test(String(postText || ''));
}

/** "백지영 유튜브" — one search for the whole post; '' when the post has nothing to do with the subject's channel. */
export function ownClipQuery(subject: string | undefined, postText: string | undefined): string {
  const name = String(subject || '').trim();
  return tellsOfChannel(name, postText) ? `${name} 유튜브` : '';
}

function titleQuoted(title: string, postText: string): boolean {
  const words = [...new Set(String(title || '').split(/\s+/).map(normalize).filter((word) => word.length >= 2))];
  if (words.length < TITLE_WORDS_MIN) return false;
  const text = normalize(postText);
  return words.filter((word) => text.includes(word)).length / words.length >= TITLE_WORDS_SHARE;
}

/**
 * 0 = not the post's own clip. Otherwise higher is surer: its title is quoted in the post, or it is a new upload on the subject's own
 * marked channel (the newer the higher). Unmarked channels never count: fan channels carry the name too.
 */
export function ownClipRank(video: YoutubeSearchVideo, subject: string | undefined, postText: string | undefined): number {
  const name = String(subject || '').trim();
  if (!tellsOfChannel(name, postText)) return 0;
  const ownChannel = video.verified && normalize(video.channelName).includes(normalize(name));
  if (!ownChannel && !isOfficialBroadcastVideo(video)) return 0;
  if (titleQuoted(video.title, String(postText))) return TITLE_MATCH_RANK;
  const age = parseAgeDays(video.publishedText);
  return ownChannel && age !== null && age <= NEW_UPLOAD_DAYS ? NEW_UPLOAD_DAYS + 1 - age : 0;
}
