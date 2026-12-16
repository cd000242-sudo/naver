// src/crawler/issueHarness/sources/youtubeSceneTopical.ts
// "Topical" clips (2026-12-16 사장님: "글 주제와 맞으면 허용"). A clip on a channel that is not a broadcaster's may still
// be captured when it was uploaded recently, is widely watched and its title matches what the post talks about.
// Measured that day: the very video a post was about (a group's self-made show) sat on a channel without any mark and
// was never captured. Such a clip is credited "사진 : {채널명} 유튜브" (youtubeSceneOfficial.buildSceneCredit).
// Pure — no network. Also holds the title-matching words shared with the clip picker (youtubeScenePick).

import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';

/** Uploaded at most this many days ago. An upload time that cannot be read is refused. */
// 360 keeps "11개월 전" (330) and refuses "1년 전", which YouTube shows for anything from 12 to 23 months.
export const TOPICAL_MAX_AGE_DAYS = 360;
/** Watched at least this many times. A view count that cannot be read is refused. */
export const TOPICAL_MIN_VIEWS = 100_000;
/** Auto-generated album channels ("Gain - Topic"): a still cover image, nothing to capture. */
const TOPIC_CHANNEL_RE = /-\s*Topic$/i;
/** Lyric videos, covers, reactions and fan cams are not the post's own footage. Latin words need a non-letter on the left. */
const EXCLUDED_TITLE_RE = /가사|커버|리액션|직캠|(?<![a-z])(?:lyrics?|cover|reaction|fancam)/i;

/** Days per unit of YouTube's relative upload time. Anything under a day counts as today. */
const AGE_UNIT_DAYS: Readonly<Record<string, number>> = {
  초: 0, 분: 0, 시간: 0, 일: 1, 주: 7, 개월: 30, 달: 30, 년: 365,
  second: 0, minute: 0, hour: 0, day: 1, week: 7, month: 30, year: 365,
};
const AGE_KO_RE = /(\d+)\s*(초|분|시간|일|주|개월|달|년)\s*전/;
const AGE_EN_RE = /(\d+)\s*(second|minute|hour|day|week|month|year)s?\s+ago/i;

const VIEW_MARK_RE = /조회수|\d\s*회|views?/i;
const VIEW_NUMBER_RE = /(\d[\d,]*(?:\.\d+)?)\s*(천|만|억|[kmb](?![a-z]))?/i;
const VIEW_UNIT: Readonly<Record<string, number>> = { 천: 1e3, 만: 1e4, 억: 1e8, k: 1e3, m: 1e6, b: 1e9 };

/**
 * "2주 전" → 14, "11개월 전" → 330, "Streamed 3 days ago" → 3, "3시간 전" → 0. Unreadable → null.
 * YouTube rounds down ("1년 전" covers 12 to 23 months), so the result is the youngest the clip can be.
 */
export function parseAgeDays(text: string | undefined): number | null {
  const value = String(text || '');
  const match = AGE_KO_RE.exec(value) ?? AGE_EN_RE.exec(value);
  if (!match) return null;
  return Number(match[1]) * AGE_UNIT_DAYS[match[2].toLowerCase()];
}

/** "조회수 1,295,952회" → 1295952, "조회수 129만회" → 1290000, "1.2M views" → 1200000. Unreadable (live viewers, none) → null. */
export function parseViewCount(text: string | undefined): number | null {
  const value = String(text || '');
  if (!VIEW_MARK_RE.test(value)) return null;
  const match = VIEW_NUMBER_RE.exec(value);
  if (!match) return null;
  const count = Number(match[1].replace(/,/g, '')) * (VIEW_UNIT[(match[2] || '').toLowerCase()] ?? 1);
  return Number.isFinite(count) ? Math.round(count) : null;
}

export const normalize = (text: string): string =>
  String(text || '').toLowerCase().replace(/[\s'"“”‘’·|｜\-_,.!?()[\]【】「」『』#@~]+/g, '');

/** The query's words of two or more characters, without the subject itself. */
export function queryWords(query: string, subject: string): string[] {
  const subjectKey = normalize(subject);
  const words = String(query || '').split(/\s+/).map(normalize).filter((word) => word.length >= 2 && word !== subjectKey);
  return [...new Set(words)];
}

/** Subject words of two or more characters, e.g. "대학로 백골 28구" → [대학로, 백골, 28구]. */
export function subjectWords(subject: string): string[] {
  return [...new Set(String(subject || '').split(/\s+/).map(normalize).filter((word) => word.length >= 2))];
}

/**
 * How many of the subject's words a title must hold: both of two, two of three, three of four.
 * [2026-12-02 v2.11.423] A title used to need the whole subject string. Measured on the owner's post: of 15 official
 * clips found for "대학로 백골 28구", none held that string, while SBS's own clip of the episode ("서울에서 발견된 28구의
 * 백골 사체…") holds two of its three words. One shared word is not enough — another episode of the same program
 * ("관광지에서 발견된 백골…") shares exactly one.
 */
function subjectWordsNeeded(count: number): number {
  return count <= 2 ? count : Math.ceil((count * 2) / 3);
}

/** A normalized title names the subject: the whole subject, or enough of its words when it has several. False without a subject. */
export function titleHoldsSubject(normalizedTitle: string, subject: string): boolean {
  const subjectKey = normalize(subject);
  if (!subjectKey) return false;
  if (normalizedTitle.includes(subjectKey)) return true;
  const parts = subjectWords(subject);
  return parts.length > 1 && parts.filter((word) => normalizedTitle.includes(word)).length >= subjectWordsNeeded(parts.length);
}

export interface TopicalContext {
  /** The post's main subject. */
  readonly subject?: string;
  /** The heading's search query. */
  readonly query: string;
  /** Words of the post's own title and main keyword (postTopicWords); they count like query words. */
  readonly topicWords?: readonly string[];
}

const TOPIC_WORDS_MAX = 16;

/**
 * Words of the post's title and main keyword, without the subject. [2026-12-16] Measured: the plan's query spelled a
 * group out ("브라운아이드걸스") while the group's own clips abbreviate it ("브아걸"); the post itself used the short form.
 */
export function postTopicWords(post: { title?: string; mainKeyword?: string } | undefined, subject: string): string[] {
  return queryWords(`${post?.mainKeyword || ''} ${post?.title || ''}`, subject).slice(0, TOPIC_WORDS_MAX);
}

/** Uploaded within the topical age limit. False when the upload time cannot be read. */
export function isRecentUpload(video: YoutubeSearchVideo): boolean {
  const ageDays = parseAgeDays(video.publishedText);
  return ageDays !== null && ageDays <= TOPICAL_MAX_AGE_DAYS;
}

/** Query words and the post's topic words, each once. */
export function matchWords(query: string, subject: string, topicWords: readonly string[] | undefined): string[] {
  return [...new Set([...queryWords(query, subject), ...(topicWords || [])])];
}

/**
 * A clip from any channel that is recent, widely watched and about the post. The title must match in one of three ways:
 * (a) it names the subject and holds another query word, (b) it holds two query words, or (c) the channel name holds
 * the subject or a query word and the title holds one query word (the subject's own channel rarely repeats the name).
 * Length and live streams are the picker's rule; whether the subject may get topical clips at all is the caller's.
 */
export function isTopicalSceneVideo(video: YoutubeSearchVideo, context: TopicalContext): boolean {
  const ageDays = parseAgeDays(video.publishedText);
  if (ageDays === null || ageDays > TOPICAL_MAX_AGE_DAYS) return false;
  const views = parseViewCount(video.viewText);
  if (views === null || views < TOPICAL_MIN_VIEWS) return false;
  if (TOPIC_CHANNEL_RE.test(String(video.channelName || '').trim()) || EXCLUDED_TITLE_RE.test(video.title)) return false;

  const subject = context.subject || '';
  const title = normalize(video.title);
  const words = matchWords(context.query, subject, context.topicWords);
  const wordHits = words.filter((word) => title.includes(word)).length;
  if (wordHits === 0) return false;
  if (wordHits >= 2 || titleHoldsSubject(title, subject)) return true;
  const channel = normalize(video.channelName);
  const subjectKey = normalize(subject);
  return (subjectKey.length >= 2 && channel.includes(subjectKey)) || words.some((word) => channel.includes(word));
}
