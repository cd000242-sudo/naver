// src/crawler/issueHarness/sceneCaptureView.ts
// [2026-12-16 사장님] "백그라운드가 아니라 창을 열고 어느 부분을 캡처하고 이미지를 들고 오는지 보여줘야 신뢰가 간다."
// What the owner sees of the broadcast-scene capture: where the small browser window sits, how a moment is read
// ("2분 13초") and the one hook that hands every kept scene to the progress window.
// Kept free of browser and Electron imports: the collector, the IPC handler and the tests all read it.
//
// 2026-12-16 실측 (F:\work\_tmp_collect_stage1\probe.ts, KBS News clip, this PC 1920x1080):
//   - A small viewport makes YouTube send a smaller stream: 800x500 gave 480p, so a frame taken there is an
//     upscaled 480p picture even with deviceScaleFactor 2 (1176x662 pixels, 854x480 of detail).
//   - `--force-device-scale-factor` draws the whole window at that fraction while the page keeps the hidden
//     browser's 1600x1000 layout: 720p stream, 1104x621 frame (hidden: 1112x626), window 808x544 at 0.5.
//   - With that flag `--window-position` counts in the browser's own units: asked -2400, the window sat at -1200.

import type { IssueCandidateImage } from './types.js';

/** Page layout of every capture, visible or hidden (the frame size depends on it). */
export const SCENE_PAGE = { width: 1600, height: 1000 } as const;
/** Window frame Playwright adds around that page in a visible Chromium (measured: 1616x1088 for 1600x1000). */
const WINDOW_FRAME = { width: 16, height: 88 } as const;
const OUTER = { width: SCENE_PAGE.width + WINDOW_FRAME.width, height: SCENE_PAGE.height + WINDOW_FRAME.height } as const;
const MIN_SCALE = 0.3;
const MAX_SCALE = 0.5;
const UNKNOWN_SCREEN_SCALE = 0.4;
const SCALE_STEP = 0.05;
/** The window takes about this share of the screen width. */
const SCREEN_WIDTH_SHARE = 1 / 3;
const EDGE_MARGIN_PX = 16;
const TITLE_MAX_CHARS = 24;

export const SCENE_WINDOW_FALLBACK_NOTICE = '⚠️ 캡처 창을 열지 못해 화면 없이 캡처합니다.';

/** The owner's screen work area as Electron reports it (its own units) and the display's scale factor. */
export interface SceneScreen {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scaleFactor?: number;
}

export interface SceneCaptureView {
  /** Open the capture browser as a window the owner can watch. Left out or false: hidden, as before. */
  readonly visible?: boolean;
  readonly screen?: SceneScreen;
  /** Every scene that was kept, with its JPEG bytes (display only). */
  readonly onScene?: (candidate: IssueCandidateImage, buffer: Buffer) => void;
  /** One short line for the owner's progress window. */
  readonly notify?: (message: string) => void;
}

export interface SceneWindowLayout {
  readonly scale: number;
  /** Extra Chromium launch arguments. */
  readonly args: string[];
}

export type SceneOrigin = NonNullable<IssueCandidateImage['sceneOrigin']>;

function pickScale(physicalWidth: number): number {
  const wanted = (physicalWidth * SCREEN_WIDTH_SHARE) / OUTER.width;
  const stepped = Math.round(wanted / SCALE_STEP) * SCALE_STEP;
  return Number(Math.min(MAX_SCALE, Math.max(MIN_SCALE, stepped)).toFixed(2));
}

/** A small window at the top right of the screen; without a known screen the system places it. */
export function sceneWindowLayout(screen?: SceneScreen): SceneWindowLayout {
  const factor = screen && Number.isFinite(screen.scaleFactor) && (screen.scaleFactor as number) > 0 ? (screen.scaleFactor as number) : 1;
  const usable = !!screen && [screen.x, screen.y, screen.width, screen.height].every(Number.isFinite) && screen.width > 0 && screen.height > 0;
  if (!screen || !usable) return { scale: UNKNOWN_SCREEN_SCALE, args: [`--force-device-scale-factor=${UNKNOWN_SCREEN_SCALE}`] };
  const px = { x: screen.x * factor, y: screen.y * factor, width: screen.width * factor, height: screen.height * factor };
  const scale = pickScale(px.width);
  const left = Math.max(px.x, px.x + px.width - Math.ceil(OUTER.width * scale) - EDGE_MARGIN_PX);
  const top = px.y + Math.max(0, Math.min(EDGE_MARGIN_PX, px.height - Math.ceil(OUTER.height * scale)));
  return {
    scale,
    args: [`--force-device-scale-factor=${scale}`, `--window-position=${Math.floor(left / scale)},${Math.ceil(top / scale)}`],
  };
}

/** Tells the view about a kept scene and returns the candidate unchanged; a broken view never loses the scene. */
export function announceScene<T extends IssueCandidateImage>(view: SceneCaptureView | undefined, buffer: Buffer, candidate: T): T {
  try { view?.onScene?.(candidate, buffer); } catch { /* display only */ }
  return candidate;
}

/** 133 → "2분 13초". */
export function formatSceneTime(second: number): string {
  const total = Number.isFinite(second) ? Math.max(0, Math.round(second)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}시간 ${minutes}분 ${seconds}초`;
  return minutes > 0 ? `${minutes}분 ${seconds}초` : `${seconds}초`;
}

function shortTitle(title: string): string {
  const clean = String(title || '').replace(/\s+/g, ' ').trim();
  return clean.length > TITLE_MAX_CHARS ? `${clean.slice(0, TITLE_MAX_CHARS)}…` : clean;
}

const clipAndMoment = (origin: SceneOrigin): string => `「${shortTitle(origin.videoTitle)}」 ${formatSceneTime(origin.second)}`;

/** "방송 장면 · KBS News 「영상 제목」 2분 13초" */
export function sceneOriginLabel(origin: SceneOrigin): string {
  const channel = String(origin.channelName || '').replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX_CHARS);
  return `방송 장면 · ${channel ? `${channel} ` : ''}${clipAndMoment(origin)}`;
}

/** Screen-only line: the existing source line with the clip and the moment after it. The caption itself is not changed. */
export function sceneSourceDetail(credit: string | undefined, origin: SceneOrigin): string {
  const line = String(credit || '').trim();
  return line ? `${line} · ${clipAndMoment(origin)}` : sceneOriginLabel(origin);
}
