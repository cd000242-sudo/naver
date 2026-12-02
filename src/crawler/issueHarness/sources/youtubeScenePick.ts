// src/crawler/issueHarness/sources/youtubeScenePick.ts
// Which clips to capture for one heading and at which moments. Pure — no network, no browser.

import { isOfficialBroadcastVideo } from './youtubeSceneOfficial.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';

export interface ScenePickOptions {
  /**
   * The post's main subject. When set, the clip title must be about it: a one-word subject (a person, a team) must
   * be in the title; a subject of several words (an event: "대학로 백골 28구") needs most of its words there.
   */
  readonly subject?: string;
  /** The heading's search query; its other words rank the clips. */
  readonly query: string;
  readonly limit: number;
  /** Clips shorter than this are skipped (teasers, shorts). */
  readonly minDurationSec?: number;
}

const DEFAULT_MIN_DURATION_SEC = 30;
const HEAD_SKIP_SEC = 5;
const TAIL_SKIP_SEC = 10;
const MIN_USABLE_SPAN_SEC = 10;

/** Moments per clip. Visited middle first, then far apart, so 2~3 shots of one heading cover the whole clip. */
export const SCENE_GRID_SIZE = 9;
const GRID_ORDER: readonly number[] = [4, 1, 7, 2, 6, 0, 8, 3, 5];
/**
 * [2026-12-02 v2.11.424] A long clip gets a second pass: the eight borders between the nine cells. Measured on the
 * owner's post: one 1107 s clip was the whole episode, three headings used its nine moments and the other three got
 * nothing. Fifteen minutes and up keeps the seventeen moments 50 s or more apart.
 */
const LONG_CLIP_SPAN_SEC = 900;
const BORDER_ORDER: readonly number[] = [4, 1, 7, 2, 6, 3, 5, 8];
export const SCENE_LONG_CLIP_MOMENTS = GRID_ORDER.length + BORDER_ORDER.length;

const normalize = (text: string): string =>
  String(text || '').toLowerCase().replace(/[\s'"“”‘’·|｜\-_,.!?()[\]【】「」『』#@~]+/g, '');

function queryWords(query: string, subject: string): string[] {
  const subjectKey = normalize(subject);
  const words = String(query || '').split(/\s+/).map(normalize).filter((word) => word.length >= 2 && word !== subjectKey);
  return [...new Set(words)];
}

/** Subject words of two or more characters, e.g. "대학로 백골 28구" → [대학로, 백골, 28구]. */
function subjectWords(subject: string): string[] {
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

/** Official, long enough, not live, about the subject; most subject words first, then best query match, then search order. */
export function pickSceneVideos(videos: readonly YoutubeSearchVideo[], options: ScenePickOptions): YoutubeSearchVideo[] {
  const minDuration = options.minDurationSec ?? DEFAULT_MIN_DURATION_SEC;
  const subjectKey = normalize(options.subject || '');
  const subjectParts = subjectWords(options.subject || '');
  const needed = subjectWordsNeeded(subjectParts.length);
  const words = queryWords(options.query, options.subject || '');
  const scored = videos
    .map((video, index) => {
      const title = normalize(video.title);
      const wordHits = words.filter((word) => title.includes(word)).length;
      const subjectHits = subjectParts.filter((word) => title.includes(word)).length;
      const aboutSubject = !subjectKey ? wordHits > 0
        : title.includes(subjectKey) || (subjectParts.length > 1 && subjectHits >= needed);
      return { video, index, wordHits, subjectHits: title.includes(subjectKey) ? subjectParts.length : subjectHits, aboutSubject };
    })
    .filter(({ video, aboutSubject }) => aboutSubject
      && video.durationSec !== null && video.durationSec >= minDuration
      && isOfficialBroadcastVideo(video));
  return scored
    .sort((a, b) => b.subjectHits - a.subjectHits || b.wordHits - a.wordHits || a.index - b.index)
    .slice(0, Math.max(0, options.limit))
    .map(({ video }) => video);
}

/**
 * Capture moments (whole seconds) of a clip: grid positions `start .. start+count-1` in visiting order.
 * The first 5 and last 10 seconds (intros, end cards) are never used. [] past the grid or for a too-short clip.
 */
export function sceneMomentsAt(durationSec: number, start: number, count: number): number[] {
  const span = durationSec - HEAD_SKIP_SEC - TAIL_SKIP_SEC;
  if (!Number.isFinite(span) || span < MIN_USABLE_SPAN_SEC) return [];
  const at = (cells: number): number => Math.round(HEAD_SKIP_SEC + (span * cells) / SCENE_GRID_SIZE);
  const moments = [
    ...GRID_ORDER.map((slot) => at(slot + 0.5)),
    ...(span >= LONG_CLIP_SPAN_SEC ? BORDER_ORDER.map((border) => at(border)) : []),
  ];
  return moments.slice(Math.max(0, start), Math.max(0, start) + Math.max(0, count));
}
