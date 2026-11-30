// src/crawler/issueHarness/sources/youtubeScenePick.ts
// Which clips to capture for one heading and at which moments. Pure — no network, no browser.

import { isOfficialBroadcastVideo } from './youtubeSceneOfficial.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';

export interface ScenePickOptions {
  /** The post's main subject (person / team). When set, the clip title must name it. */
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

const normalize = (text: string): string =>
  String(text || '').toLowerCase().replace(/[\s'"“”‘’·|｜\-_,.!?()[\]【】「」『』#@~]+/g, '');

function queryWords(query: string, subject: string): string[] {
  const subjectKey = normalize(subject);
  const words = String(query || '').split(/\s+/).map(normalize).filter((word) => word.length >= 2 && word !== subjectKey);
  return [...new Set(words)];
}

/** Official, long enough, not live, about the subject; best query match first, search order kept on ties. */
export function pickSceneVideos(videos: readonly YoutubeSearchVideo[], options: ScenePickOptions): YoutubeSearchVideo[] {
  const minDuration = options.minDurationSec ?? DEFAULT_MIN_DURATION_SEC;
  const subjectKey = normalize(options.subject || '');
  const words = queryWords(options.query, options.subject || '');
  const scored = videos
    .map((video, index) => {
      const title = normalize(video.title);
      const wordHits = words.filter((word) => title.includes(word)).length;
      return { video, index, wordHits, aboutSubject: subjectKey ? title.includes(subjectKey) : wordHits > 0 };
    })
    .filter(({ video, aboutSubject }) => aboutSubject
      && video.durationSec !== null && video.durationSec >= minDuration
      && isOfficialBroadcastVideo(video));
  return scored
    .sort((a, b) => b.wordHits - a.wordHits || a.index - b.index)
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
  return GRID_ORDER.slice(Math.max(0, start), Math.max(0, start) + Math.max(0, count))
    .map((slot) => Math.round(HEAD_SKIP_SEC + (span * (slot + 0.5)) / SCENE_GRID_SIZE));
}
