// src/crawler/issueHarness/sources/youtubeSceneFrame.ts
// Checks on one captured scene: was an ad playing, is the frame blank, and its perceptual hash for near-duplicates.

import sharp from 'sharp';
import { computeDhashFromRaw } from '../candidateFetcher.js';

/** What the watch page's player reported at capture time (read in the page, see youtubeSceneCapture). */
export interface ScenePlayerState {
  readonly currentTime: number;
  readonly duration: number;
  readonly readyState: number;
  readonly paused: boolean;
  readonly error: boolean;
  /** `#movie_player` carries `ad-showing` / `ad-interrupting`. */
  readonly adShowing: boolean;
  /** A visible ad control (ad badge, skip button, ad overlay, ad text). */
  readonly adUi: boolean;
}

/** Seconds the playing video may differ from the clip length on the search page before it counts as another video. */
const LENGTH_TOLERANCE_SEC = 3;

/**
 * An ad is on screen. Besides the player's own ad markers, a playing video whose length is not the clip's length
 * is another video — 2026-11-29 a mid-roll game ad was captured although `.ad-showing` was not seen.
 */
export function isAdPlayback(state: ScenePlayerState, expectedDurationSec: number | null): boolean {
  if (state.adShowing || state.adUi) return true;
  if (expectedDurationSec === null || !Number.isFinite(state.duration) || state.duration <= 0) return false;
  return Math.abs(state.duration - expectedDurationSec) > LENGTH_TOLERANCE_SEC;
}

export interface FrameStats {
  /** Mean grey level 0..255. */
  readonly mean: number;
  /** Grey level standard deviation — how much detail the frame has. */
  readonly stdev: number;
}

const DARK_MEAN = 16;
const BRIGHT_MEAN = 240;
const FLAT_STDEV = 10;

/** Nearly black, nearly white or flat (fade, title card colour, loading frame). */
export function isBlankFrame(stats: FrameStats): boolean {
  return stats.mean < DARK_MEAN || stats.mean > BRIGHT_MEAN || stats.stdev < FLAT_STDEV;
}

export interface MeasuredFrame extends FrameStats {
  readonly width: number;
  readonly height: number;
  readonly dhash: bigint;
}

/** Size, grey statistics and 64-bit dHash of a captured JPEG/PNG. */
export async function measureFrame(buffer: Buffer): Promise<MeasuredFrame> {
  const meta = await sharp(buffer).metadata();
  const stats = await sharp(buffer).grayscale().stats();
  const channel = stats.channels[0];
  const raw = await sharp(buffer).grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  return {
    width: meta.width || 0,
    height: meta.height || 0,
    mean: channel?.mean ?? 0,
    stdev: channel?.stdev ?? 0,
    dhash: computeDhashFromRaw(raw),
  };
}
