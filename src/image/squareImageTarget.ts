/**
 * NAVER FULL AUTO — "every generated image of this call is W x H" as an async-scoped setting.
 *
 * Engines save through imageUtils.writeImageFile deep inside their own code, and some (Flow,
 * Dropshot) ignore the requested aspect ratio. Threading a flag through every engine signature would
 * touch them all, so the main IPC handler runs one generation call inside
 * runWithImageFrameTarget(…) and writeImageFile reads currentImageFrameTarget().
 *
 * [2026-12-02 v2.11.420] The target is a frame (width x height), not only a square: homefeed body pictures are
 * portrait 3:4 (800x1067, owner decision 2026-11-17) while the thumbnail stays 800x800. The square helpers remain
 * for the thumbnail calls.
 *
 * Main process only (node:async_hooks). Collected/downloaded photos (keepAspect) are never forced.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export interface ImageFrameTarget { readonly width: number; readonly height: number }

const imageFrameTargetStorage = new AsyncLocalStorage<ImageFrameTarget>();

const MIN_SQUARE_TARGET = 256;
const MAX_SQUARE_TARGET = 2048;

/** The valid square size, or null when the value does not ask for one. */
export function normalizeSquareImageTarget(size: unknown): number | null {
  const value = Number(size);
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= MIN_SQUARE_TARGET && rounded <= MAX_SQUARE_TARGET ? rounded : null;
}

/** A frame with two numeric sides inside the same bounds as the square target, or null. */
export function normalizeImageFrameTarget(frame: unknown): ImageFrameTarget | null {
  if (frame === null || typeof frame !== 'object') return null;
  const { width, height } = frame as { width?: unknown; height?: unknown };
  if (typeof width !== 'number' || typeof height !== 'number') return null;
  const w = normalizeSquareImageTarget(width);
  const h = normalizeSquareImageTarget(height);
  return w !== null && h !== null ? { width: w, height: h } : null;
}

/**
 * The forced size of one generation call. A body-only call takes its frame; a call that carries a thumbnail item
 * never takes a portrait frame (the publish check wants the thumbnail square) and falls back to the square size.
 */
export function resolveCallImageFrameTarget(options: {
  targetImageFrame?: unknown; targetSquareSize?: unknown; items?: ReadonlyArray<{ heading?: unknown; isThumbnail?: unknown }>;
}): ImageFrameTarget | null {
  const square = normalizeSquareImageTarget(options.targetSquareSize);
  const squareFrame = square === null ? null : { width: square, height: square };
  const frame = normalizeImageFrameTarget(options.targetImageFrame);
  if (!frame) return squareFrame;
  const hasThumbnail = (options.items ?? []).some((item) => {
    const heading = String(item?.heading ?? '').toLowerCase();
    return item?.isThumbnail === true || heading.includes('썸네일') || heading.includes('thumbnail');
  });
  return hasThumbnail ? squareFrame : frame;
}

export function runWithImageFrameTarget<T>(frame: ImageFrameTarget | null, task: () => Promise<T>): Promise<T> {
  const target = normalizeImageFrameTarget(frame);
  return target === null ? task() : imageFrameTargetStorage.run(target, task);
}

export function runWithSquareImageTarget<T>(size: unknown, task: () => Promise<T>): Promise<T> {
  const target = normalizeSquareImageTarget(size);
  return target === null ? task() : imageFrameTargetStorage.run({ width: target, height: target }, task);
}

export function currentImageFrameTarget(): ImageFrameTarget | null {
  return imageFrameTargetStorage.getStore() ?? null;
}

/** The side of the active square target; null outside a run and inside a non-square frame. */
export function currentSquareImageTarget(): number | null {
  const frame = currentImageFrameTarget();
  return frame && frame.width === frame.height ? frame.width : null;
}
