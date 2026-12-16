// src/crawler/issueHarness/sources/youtubeSceneOfficial.ts
// Which YouTube clips count as a broadcaster's own (only those are captured — never a personal channel's video)
// and the source line written under a captured scene, e.g. "사진 : JTBC 아는 형님".
//
// 2026-12-01 search pages: the verified badge does not decide it. "아는형님 Knowingbros" (JTBC's own program channel)
// has no badge while personal creators ("풀앤푸시") do. So a clip counts as official when the channel name names a
// broadcaster, when a verified channel calls itself official, or when the title carries a broadcaster airing tag
// such as "JTBC 261128 방송" (the program channels' own naming).

import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';

/** Order matters: the longer / more specific names first. Latin names need a non-letter on the left. */
const BROADCASTERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/TV\s?CHOSUN|TV조선/i, 'TV CHOSUN'],
  [/JTBC/i, 'JTBC'],
  [/채널\s?A(?![a-z])/i, '채널A'],
  [/엠뚜루마뚜루/, 'MBC'],
  [/스브스/, 'SBS'],
  [/(?<![a-z])KBS/i, 'KBS'],
  [/(?<![a-z])MBC/i, 'MBC'],
  [/(?<![a-z])SBS/i, 'SBS'],
  [/(?<![a-z])tvN(?!ews)/i, 'tvN'],
  [/(?<![a-z])Mnet/i, 'Mnet'],
  [/(?<![a-z])MBN/i, 'MBN'],
  [/(?<![a-z])ENA(?![a-z])/i, 'ENA'],
  [/(?<![a-z])EBS/i, 'EBS'],
  [/(?<![a-z])YTN/i, 'YTN'],
  [/연합뉴스/, '연합뉴스'],
  [/쿠팡플레이/, '쿠팡플레이'],
  [/(?<![a-z])SPOTV/i, 'SPOTV'],
  [/(?<![a-z])TVING|티빙/i, 'TVING'],
];

/** "JTBC 261128 방송" — how the broadcasters' program channels end their clip titles. */
const AIRING_TAG_RE = /(JTBC|KBS\s?\dTV|KBS|MBC|SBS|tvN|채널\s?A|MBN|TV\s?CHOSUN|TV조선|ENA|Mnet|EBS)\s*\d{6}\s*방송/i;
const OFFICIAL_WORD_RE = /공식|official/i;
const EPISODE_SEGMENT_RE = /^(.{2,30}?)\s*(?:시즌\s*\d+\s*)?\d+\s*회$/;

/** Canonical broadcaster named in a channel name or title fragment, or null. */
export function detectBroadcaster(text: string): string | null {
  const value = String(text || '');
  const hit = BROADCASTERS.find(([pattern]) => pattern.test(value));
  return hit ? hit[1] : null;
}

function airingBroadcaster(title: string): string | null {
  const tag = AIRING_TAG_RE.exec(title);
  return tag ? detectBroadcaster(tag[1]) : null;
}

/** A broadcaster's or program's own channel. Personal channels are refused even when verified. */
export function isOfficialBroadcastVideo(video: YoutubeSearchVideo): boolean {
  if (detectBroadcaster(video.channelName)) return true;
  if (video.verified && OFFICIAL_WORD_RE.test(video.channelName)) return true;
  return airingBroadcaster(video.title) !== null;
}

const normalize = (text: string): string => String(text || '').toLowerCase().replace(/\s+/g, '');

function titleSegments(title: string): string[] {
  return String(title || '').split(/[|｜]/).map((segment) => segment.trim()).filter(Boolean);
}

/** Program name read from a clip title: "아는 형님 553회" → "아는 형님", or the segment before the airing tag. */
export function extractProgramName(title: string): string | null {
  const segments = titleSegments(title);
  for (const segment of segments) {
    const episode = EPISODE_SEGMENT_RE.exec(segment);
    if (episode) return episode[1].trim();
  }
  const airingIndex = segments.findIndex((segment) => AIRING_TAG_RE.test(segment));
  if (airingIndex > 0) {
    const before = segments[airingIndex - 1];
    if (before.length >= 2 && before.length <= 20) return before;
  }
  return null;
}

/**
 * "사진 : {방송사} {프로그램}" when both are known, otherwise "사진 : {채널 이름}".
 * The plan's program name wins when the clip title carries it (spaces ignored).
 * [2026-12-16] A clip that is not a broadcaster's own (taken as a topical clip): "사진 : {채널 이름} 유튜브".
 */
export function buildSceneCredit(video: YoutubeSearchVideo, programHint?: string): string {
  const channel = String(video.channelName || '').trim();
  if (!isOfficialBroadcastVideo(video)) return ['사진 :', channel, '유튜브'].filter(Boolean).join(' ');
  const broadcaster = detectBroadcaster(channel) ?? airingBroadcaster(video.title);
  const hint = String(programHint || '').trim();
  const program = hint && normalize(video.title).includes(normalize(hint)) ? hint : extractProgramName(video.title);
  if (broadcaster && program) {
    return normalize(program).includes(normalize(broadcaster)) ? `사진 : ${program}` : `사진 : ${broadcaster} ${program}`;
  }
  return `사진 : ${channel || broadcaster || 'YouTube'}`;
}
