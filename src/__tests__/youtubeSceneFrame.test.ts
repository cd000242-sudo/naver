/**
 * Frame checks of the youtube-scene source: a black / white / flat frame and an ad are never kept.
 * 2026-11-29 실측: 8 captures, 1 was a mid-roll game ad that `.ad-showing` alone did not flag, so the player state
 * also compares the playing video's length with the clip length read from the search page.
 */
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { isAdPlayback, isBlankFrame, measureFrame, type ScenePlayerState } from '../crawler/issueHarness/sources/youtubeSceneFrame';

const state = (over: Partial<ScenePlayerState> = {}): ScenePlayerState => ({
  currentTime: 100, duration: 600.2, readyState: 4, paused: false, error: false, adShowing: false, adUi: false, ...over,
});

describe('isAdPlayback', () => {
  it('is false for the clip itself', () => {
    expect(isAdPlayback(state(), 600)).toBe(false);
  });
  it('flags the ad-showing class and visible ad controls', () => {
    expect(isAdPlayback(state({ adShowing: true }), 600)).toBe(true);
    expect(isAdPlayback(state({ adUi: true }), 600)).toBe(true);
  });
  it('flags a playing video whose length is not the clip length (the missed game ad)', () => {
    expect(isAdPlayback(state({ duration: 15.1 }), 600)).toBe(true);
    expect(isAdPlayback(state({ duration: 603.5 }), 600)).toBe(true);
  });
  it('does not guess from length when either length is unknown', () => {
    expect(isAdPlayback(state({ duration: Number.NaN }), 600)).toBe(false);
    expect(isAdPlayback(state({ duration: 15 }), null)).toBe(false);
  });
});

describe('isBlankFrame', () => {
  it.each([[{ mean: 5, stdev: 3 }], [{ mean: 250, stdev: 4 }], [{ mean: 120, stdev: 6 }]] as const)('%o is blank', (stats) => {
    expect(isBlankFrame(stats)).toBe(true);
  });
  it('keeps an ordinary scene, including a dark one with detail', () => {
    expect(isBlankFrame({ mean: 110, stdev: 55 })).toBe(false);
    expect(isBlankFrame({ mean: 40, stdev: 30 })).toBe(false);
  });
});

describe('measureFrame', () => {
  const solid = (value: number) => sharp({ create: { width: 640, height: 360, channels: 3, background: { r: value, g: value, b: value } } }).jpeg().toBuffer();
  it('reads size, brightness spread and a perceptual hash', async () => {
    const black = await measureFrame(await solid(0));
    expect(black).toMatchObject({ width: 640, height: 360 });
    expect(isBlankFrame(black)).toBe(true);
    expect(typeof black.dhash).toBe('bigint');
  });
  it('sees detail in a striped frame', async () => {
    const stripes = Buffer.alloc(640 * 360 * 3);
    for (let i = 0; i < stripes.length; i += 3) {
      const x = (i / 3) % 640;
      stripes.fill(x % 80 < 40 ? 230 : 30, i, i + 3);
    }
    const frame = await measureFrame(await sharp(stripes, { raw: { width: 640, height: 360, channels: 3 } }).jpeg().toBuffer());
    expect(isBlankFrame(frame)).toBe(false);
  });
});
