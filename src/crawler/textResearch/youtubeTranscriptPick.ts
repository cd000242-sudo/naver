// Pure choices for the "what was said on YouTube" material: which search results to open,
// how to clean a transcript, and how one video becomes a source document.
import { isOnTopicForKeyword, isSentenceKeyword } from '../../content/supplementTopicGuard.js';
import { makeSourceId, type SourceDocument } from '../../content/sourceDocument.js';
import { STALE_WARNING } from '../../content/sourceFreshness.js';
import type { YoutubeSearchVideo } from '../issueHarness/sources/youtubeSceneSearch.js';

export const MIN_VIDEO_SEC = 20;
export const MAX_VIDEO_SEC = 40 * 60;
export const MAX_TRANSCRIPT_CHARS = 6000;
export const TRANSCRIPT_NOTICE = '※ 자동으로 받아 적은 말이라 이름·숫자가 틀릴 수 있다. 이름·숫자는 다른 자료와 맞을 때만 쓰고, 분위기·상황·말투는 살려 쓴다.';

const DAYS_PER_UNIT: Readonly<Record<string, number>> = { 초: 0, 분: 0, 시간: 0, 일: 1, 주: 7, 개월: 30, 년: 365 };

/** "2주 전" → 14, "2020. 3. 5." → days since then. Unknown → null. */
export function publishedAgeDays(text: string | undefined, now = Date.now()): number | null {
  const match = /(\d+)\s*(초|분|시간|일|주|개월|년)\s*전/.exec(String(text || ''));
  if (match) return Number(match[1]) * DAYS_PER_UNIT[match[2]];
  const date = /(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/.exec(String(text || ''));
  return date ? Math.floor((now - Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]))) / 86_400_000) : null;
}

/** "1년 전" already means a year or more. */
const isOld = (video: YoutubeSearchVideo): boolean => (publishedAgeDays(video.publishedText) ?? 0) >= 365;

/**
 * The title has to be about the keyword. For a noun-phrase keyword its first word (the subject)
 * must appear too: "결혼 임신" alone would match another person's news.
 */
export function isVideoOnTopic(title: string, keyword: string): boolean {
  if (!isOnTopicForKeyword(title, keyword)) return false;
  if (isSentenceKeyword(keyword)) return true;
  const subject = String(keyword || '').split(/[^가-힣A-Za-z0-9]+/u).find((word) => /^[가-힣]{2,}$/.test(word));
  return !subject || title.includes(subject);
}

/** Lower is better: page rank, moved up for recent uploads. */
function preference(video: YoutubeSearchVideo, rank: number): number {
  const age = publishedAgeDays(video.publishedText);
  const recency = age === null ? 0 : age <= 7 ? -4 : age <= 31 ? -2 : age > 365 ? 4 : 0;
  return rank + recency;
}

export function pickTranscriptVideos(
  videos: readonly YoutubeSearchVideo[],
  keyword: string,
  limit = 4,
): YoutubeSearchVideo[] {
  // What is said becomes writing material, so only verified channels (broadcasters, press, makers) are
  // read: a live run brought in an unverified gossip channel's claims.
  const ranked = videos
    .filter((v) => v.verified === true)
    .filter((v) => v.durationSec !== null && v.durationSec >= MIN_VIDEO_SEC && v.durationSec <= MAX_VIDEO_SEC)
    .filter((v) => isVideoOnTopic(v.title, keyword))
    .map((video, rank) => ({ video, score: preference(video, rank) }))
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.video);
  const current = ranked.filter((video) => !isOld(video));
  // Old talk repeats old amounts and deadlines: one is read only when there is nothing else.
  return current.length > 0 ? current.slice(0, limit) : ranked.slice(0, 1);
}

// The panel glues the visible time and its spoken form to each line: "0:099초", "1:051분 5초".
const SEGMENT_TIME_RE = /^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\s*(?:\d+\s*시간\s*)?(?:\d+\s*분\s*)?(?:\d+\s*초)?/;

export function cleanTranscript(segments: readonly string[], maxChars = MAX_TRANSCRIPT_CHARS): string {
  const text = segments
    .map((segment) => String(segment || '').replace(SEGMENT_TIME_RE, '').replace(/\[(음악|박수|웃음)\]/g, ' '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return lastSpace > maxChars * 0.8 ? cut.slice(0, lastSpace) : cut;
}

export function toTranscriptDocument(video: YoutubeSearchVideo, transcript: string, index: number): SourceDocument {
  const facts = ['유튜브 영상에서 말한 내용', video.channelName, video.publishedText].filter(Boolean).join(' · ');
  // Square brackets would break the "[자료 N — title]" header the bundle parser reads.
  const title = `${video.title} (${facts})`.replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    id: makeSourceId(index + 1),
    title,
    sourceType: 'web',
    sourceName: `${video.channelName || '채널 미상'} (유튜브)`,
    domain: 'youtube.com',
    url: `https://www.youtube.com/watch?v=${video.videoId}`,
    dateStatus: 'UNKNOWN_DATE',
    body: `${isOld(video) ? `${STALE_WARNING}\n` : ''}${TRANSCRIPT_NOTICE}\n${transcript}`,
    sourceTier: 'UNKNOWN',
  };
}
