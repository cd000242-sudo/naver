// src/crawler/issueHarness/sources/youtubeScenePick.ts
// Which clips to capture for one heading and at which moments. Pure — no network, no browser.

import { isOfficialBroadcastVideo } from './youtubeSceneOfficial.js';
import { cohortCaptionRank, requestedCohort } from '../programCohort.js';
import { ownClipRank } from './youtubeSceneOwnClip.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';
import { isRecentUpload, isTopicalSceneVideo, matchWords, normalize, parseAgeDays, queryWords, subjectWords, titleHoldsSubject } from './youtubeSceneTopical.js';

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
  /**
   * [2026-12-16] Also take clips from other channels that are recent, widely watched and match the post
   * (youtubeSceneTopical). Off by default; the caller keeps it off for a private person.
   */
  readonly allowTopical?: boolean;
  /** The post's topic words (postTopicWords): used with allowTopical, they match and rank like query words. */
  readonly topicWords?: readonly string[];
  /**
   * [2026-12-17] The subject is a place, a public body or a policy, not a person (plan subjectType "entity"). A
   * broadcaster's clip then also needs one of the query's own words in its title and, when its upload time can be
   * read, a recent one (isRecentUpload). Measured on a subsidy post: the county's name alone let in a years-old clip
   * of another subsidy and a clip about an airport. Off by default — nothing changes for a person or a team.
   */
  readonly entitySubject?: boolean;
  /** [2026-12-27] What the post says: finds the very clip it tells about (youtubeSceneOwnClip). Used with allowTopical only. */
  readonly postText?: string;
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

/**
 * Official (or, when allowed, topical), long enough, not live, about the subject; most subject words first, then best
 * query match, then search order. A topical clip counts as about the subject with full marks: its title often leaves
 * the name out (the subject's own channel), and it would otherwise always rank last.
 */
export function pickSceneVideos(videos: readonly YoutubeSearchVideo[], options: ScenePickOptions): YoutubeSearchVideo[] {
  const minDuration = options.minDurationSec ?? DEFAULT_MIN_DURATION_SEC;
  const subjectKey = normalize(options.subject || '');
  const subjectParts = subjectWords(options.subject || '');
  const topicWords = options.allowTopical === true ? options.topicWords : undefined;
  const cohort = requestedCohort([options.query, ...(options.topicWords || [])].join(' '));
  const words = matchWords(options.query, options.subject || '', topicWords);
  const eventWords = queryWords(options.query, options.subject || '').filter((word) => !subjectParts.includes(word));
  const scored = videos
    .map((video, index) => {
      const title = normalize(video.title);
      const wordHits = words.filter((word) => title.includes(word)).length;
      const subjectHits = subjectParts.filter((word) => title.includes(word)).length;
      const official = isOfficialBroadcastVideo(video);
      // The clip the post tells about goes first, however new or little watched it is.
      const own = options.allowTopical === true ? ownClipRank(video, options.subject, options.postText) : 0;
      const topical = own > 0 || (!official && options.allowTopical === true
        && isTopicalSceneVideo(video, { subject: options.subject, query: options.query, topicWords }));
      const aboutSubject = topical || (!subjectKey ? wordHits > 0 : titleHoldsSubject(title, options.subject || ''));
      // [2026-12-16] On an equal match a recent clip goes first (measured: a 7-year-old broadcast clip took the slot of
      // the episode the post is about). Only with topical clips on, so the default order is unchanged.
      const recent = options.allowTopical === true && isRecentUpload(video);
      // [2026-12-17] Entity subject only: an official clip must be about this event and not known to be old.
      const onEvent = options.entitySubject !== true || !official
        || (eventWords.some((word) => title.includes(word)) && (parseAgeDays(video.publishedText) === null || isRecentUpload(video)));
      const episode = cohort ? cohortCaptionRank(cohort, video.title, options.subject || '') : 0;
      return { video, index, own, wordHits, episode, aboutSubject: aboutSubject && onEvent && episode >= 0, recent, allowed: official || topical,
        subjectHits: topical || title.includes(subjectKey) ? subjectParts.length : subjectHits };
    })
    .filter(({ video, aboutSubject, allowed }) => aboutSubject
      && video.durationSec !== null && video.durationSec >= minDuration
      && allowed);
  return scored
    .sort((a, b) => b.episode - a.episode || b.own - a.own || b.subjectHits - a.subjectHits || b.wordHits - a.wordHits || Number(b.recent) - Number(a.recent) || a.index - b.index)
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
