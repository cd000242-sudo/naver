// src/crawler/issueHarness/sources/youtubeSceneCapture.ts
// Screenshots one moment of a YouTube clip in a headless browser (the video is never downloaded).
//
// 2026-11-29 실측 (C:\vc\frame_demo\grab.mjs):
//   - Every moment opens its own page at `watch?v=ID&t=Ns`. Seeking inside one page with `video.currentTime`
//     ends in the player's "문제가 발생했습니다" error screen.
//   - Wait until the video plays past the moment, pause, hide the player chrome, screenshot the <video> element only:
//     the broadcast frame with its burned-in subtitles (1112x626 on a 1600x1000 window).
//   - 1 of 8 frames was a mid-roll ad, so the ad check also compares the playing length (youtubeSceneFrame).
// The browser is a fresh headless instance with its own new context: no user profile, cookies or session.

import type { Browser, BrowserContext, Page } from 'playwright';
import { launchAdaptedBrowser } from '../../../automation/browserAdapter.js';
import { sceneWatchUrl } from '../sceneCaptureFiles.js';
import { isAdPlayback, type ScenePlayerState } from './youtubeSceneFrame.js';

export type SceneCaptureStatus = 'ok' | 'ad' | 'error' | 'timeout' | 'aborted';

export interface SceneCaptureResult {
  readonly status: SceneCaptureStatus;
  readonly buffer?: Buffer;
  readonly state?: ScenePlayerState;
}

export interface SceneBrowser {
  capture(videoId: string, second: number, expectedDurationSec: number | null, signal?: AbortSignal): Promise<SceneCaptureResult>;
  close(): Promise<void>;
}

const GOTO_TIMEOUT_MS = 45_000;
const READY_TIMEOUT_MS = 30_000;
const POLL_MS = 400;
/** A moment whose ad is still running after this long is dropped (most ads end or become skippable sooner). */
const AD_GIVE_UP_MS = 20_000;
/** The frame must be this far past the moment so the player really decoded it. */
const PAST_MOMENT_SEC = 0.8;
const WINDOW = { width: 1600, height: 1000 };

/* Runs inside the watch page — must stay self-contained (serialized by Playwright). */
function readPlayerState(): ScenePlayerState {
  const video = document.querySelector('#movie_player video') as HTMLVideoElement | null;
  const player = document.querySelector('#movie_player');
  const adSelector = '.ytp-ad-player-overlay, .ytp-ad-player-overlay-layout, .ytp-ad-text, .ytp-ad-simple-ad-badge, .ytp-ad-badge,'
    + ' .ytp-ad-preview-container, .ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-duration-remaining';
  const adUi = Array.from(document.querySelectorAll(adSelector))
    .some((el) => (el as HTMLElement).offsetWidth > 0 && (el as HTMLElement).offsetHeight > 0);
  return {
    currentTime: video ? video.currentTime : 0,
    duration: video ? video.duration : Number.NaN,
    readyState: video ? video.readyState : 0,
    paused: video ? video.paused : true,
    error: !!document.querySelector('.ytp-error'),
    adShowing: !!player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')),
    adUi,
  };
}

/* Runs inside the watch page: autoplay may be blocked until the video is muted. */
function startMuted(): void {
  const video = document.querySelector('#movie_player video') as HTMLVideoElement | null;
  if (!video) return;
  video.muted = true;
  void video.play().catch(() => undefined);
}

/* Runs inside the watch page: freeze the frame and hide everything the player draws over it. */
function freezeFrame(): void {
  const video = document.querySelector('#movie_player video') as HTMLVideoElement | null;
  if (video) { video.muted = true; video.pause(); }
  // The player rounds its corners; the page background would show as white corners in the screenshot.
  for (let el: HTMLElement | null = video; el; el = el.parentElement) el.style.borderRadius = '0';
  const chrome = '.ytp-chrome-top, .ytp-gradient-top, .ytp-chrome-bottom, .ytp-gradient-bottom, .ytp-pause-overlay, .ytp-watermark,'
    + ' .ytp-ce-element, .ytp-spinner, .ytp-iv-player-content, .ytp-paid-content-overlay, .ytp-overlays-container, .ytp-cards-teaser,'
    + ' .ytp-suggested-action, .ytp-player-content, .ytp-tooltip';
  document.querySelectorAll(chrome).forEach((el) => { (el as HTMLElement).style.display = 'none'; });
}

/* Runs inside the watch page: press the player's own "skip ad" button once it is offered (never the ad itself). */
function pressSkipAd(): void {
  const skip = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button') as HTMLElement | null;
  if (skip && skip.offsetWidth > 0) skip.click();
}

async function waitForMoment(page: Page, second: number, expected: number | null, signal?: AbortSignal): Promise<SceneCaptureResult> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let adState: ScenePlayerState | undefined;
  let adSince = 0;
  while (Date.now() < deadline) {
    if (signal?.aborted) return { status: 'aborted' };
    const state = await page.evaluate(readPlayerState);
    if (state.error) return { status: 'error', state };
    if (isAdPlayback(state, expected)) {
      adState = state;
      adSince ||= Date.now();
      // 2026-12-01 실측: a 340 s ad with no usable skip held a moment for the whole 30 s. Give the moment up sooner.
      if (Date.now() - adSince > AD_GIVE_UP_MS) return { status: 'ad', state };
      await page.evaluate(pressSkipAd);
    } else {
      if (state.paused) await page.evaluate(startMuted);
      if (state.readyState >= 3 && state.currentTime > second + PAST_MOMENT_SEC) return { status: 'ok', state };
    }
    await page.waitForTimeout(POLL_MS);
  }
  return adState ? { status: 'ad', state: adState } : { status: 'timeout' };
}

async function captureMoment(context: BrowserContext, videoId: string, second: number, expected: number | null, signal?: AbortSignal): Promise<SceneCaptureResult> {
  if (signal?.aborted) return { status: 'aborted' };
  const page = await context.newPage();
  try {
    await page.goto(sceneWatchUrl(videoId, second), { waitUntil: 'domcontentloaded', timeout: GOTO_TIMEOUT_MS });
    const ready = await waitForMoment(page, second, expected, signal);
    if (ready.status !== 'ok') return ready;
    await page.evaluate(freezeFrame);
    await page.waitForTimeout(300);
    const state = await page.evaluate(readPlayerState);
    // Checked again on the frozen frame: a mid-roll may have started between the wait and the pause.
    if (isAdPlayback(state, expected)) return { status: 'ad', state };
    const video = await page.$('#movie_player video');
    if (!video) return { status: 'error', state };
    const buffer = await video.screenshot({ type: 'jpeg', quality: 90 });
    return { status: 'ok', buffer, state };
  } catch {
    return { status: 'error' };
  } finally {
    await page.close().catch(() => undefined);
  }
}

/** A headless browser with a brand-new isolated context; close() must always be called. */
export async function openSceneBrowser(): Promise<SceneBrowser> {
  const adapted = await launchAdaptedBrowser({ headless: true });
  const browser: Browser = adapted.raw;
  let context: BrowserContext;
  try {
    context = await browser.newContext({ viewport: WINDOW, locale: 'ko-KR' });
  } catch (error) {
    await adapted.close().catch(() => undefined);
    throw error;
  }
  return {
    capture: (videoId, second, expected, signal) => captureMoment(context, videoId, second, expected, signal),
    async close() {
      await context.close().catch(() => undefined);
      await adapted.close();
    },
  };
}
