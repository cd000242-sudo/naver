// src/crawler/issueHarness/croppedCopy.ts
// [2026-12-28] The same photo re-posted with its edges cut off. A whole-picture hash misses it, and one post then showed
// the same moment twice. A small grey copy of each picture is laid over the other at several sizes and places.
// Measured on real posts: cropped re-posts match at 0.99 and above, the closest different pictures (two moments of one
// broadcast scene) at 0.89.

import sharp from 'sharp';

export interface GreyPrint { readonly width: number; readonly height: number; readonly pixels: Uint8Array }

const LONG_SIDE = 40;
const SHORTEST_SIDE = 8;
const SMALLEST_PART = 0.6;
const PART_STEP = 0.04;
const SAME_PICTURE = 0.97;
/** The quarter-sized look that comes first: different pictures end here, which keeps a comparison near a millisecond. */
const MAY_BE_SAME = 0.85;

export async function greyPrint(buffer: Buffer, width: number, height: number): Promise<GreyPrint> {
  const scale = LONG_SIDE / Math.max(width, height);
  const size = { width: Math.max(SHORTEST_SIDE, Math.round(width * scale)), height: Math.max(SHORTEST_SIDE, Math.round(height * scale)) };
  const pixels = await sharp(buffer).greyscale().resize(size.width, size.height, { fit: 'fill' }).raw().toBuffer();
  return { ...size, pixels };
}

function resized(print: GreyPrint, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const fromY = Math.max(0, (y + 0.5) * print.height / height - 0.5);
    const top = Math.floor(fromY); const bottom = Math.min(print.height - 1, top + 1); const down = fromY - top;
    for (let x = 0; x < width; x++) {
      const fromX = Math.max(0, (x + 0.5) * print.width / width - 0.5);
      const left = Math.floor(fromX); const right = Math.min(print.width - 1, left + 1); const across = fromX - left;
      const at = (row: number): number => print.pixels[row * print.width + left] * (1 - across) + print.pixels[row * print.width + right] * across;
      out[y * width + x] = at(top) * (1 - down) + at(bottom) * down;
    }
  }
  return out;
}

/** Normalised correlation of `part` with the window of `whole` at (left, top): 1 = the same picture, whatever its brightness. */
function likeness(whole: GreyPrint, part: Float32Array, width: number, height: number, left: number, top: number): number {
  const count = width * height;
  let sumA = 0; let sumB = 0; let squareA = 0; let squareB = 0; let product = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = whole.pixels[(top + y) * whole.width + left + x]; const b = part[y * width + x];
      sumA += a; sumB += b; squareA += a * a; squareB += b * b; product += a * b;
    }
  }
  const spread = (squareA - sumA * sumA / count) * (squareB - sumB * sumB / count);
  // A flat area (plain wall, black screen) looks like any other flat area.
  return spread <= count * count * 100 ? 0 : (product - sumA * sumB / count) / Math.sqrt(spread);
}

function halved(print: GreyPrint): GreyPrint {
  const width = Math.max(1, Math.floor(print.width / 2)); const height = Math.max(1, Math.floor(print.height / 2));
  const at = (x: number, y: number): number => print.pixels[y * print.width + x];
  const pixels = Uint8Array.from({ length: width * height }, (_, i) => {
    const x = (i % width) * 2; const y = Math.floor(i / width) * 2;
    return (at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x + 1, y + 1)) / 4;
  });
  return { width, height, pixels };
}

function holds(whole: GreyPrint, part: GreyPrint, enough: number, shortest: number): boolean {
  const fit = Math.min(whole.width / part.width, whole.height / part.height);
  for (let share = 1; share >= SMALLEST_PART; share -= PART_STEP) {
    const width = Math.round(part.width * fit * share); const height = Math.round(part.height * fit * share);
    if (width < shortest || height < shortest) return false;
    const small = resized(part, width, height);
    for (let top = 0; top + height <= whole.height; top++) {
      for (let left = 0; left + width <= whole.width; left++) if (likeness(whole, small, width, height, left, top) >= enough) return true;
    }
  }
  return false;
}

const isPartOf = (whole: GreyPrint, part: GreyPrint): boolean => holds(halved(whole), halved(part), MAY_BE_SAME, SHORTEST_SIDE / 2) && holds(whole, part, SAME_PICTURE, SHORTEST_SIDE);

export function isCroppedCopy(a?: GreyPrint, b?: GreyPrint): boolean {
  return Boolean(a && b) && (isPartOf(a as GreyPrint, b as GreyPrint) || isPartOf(b as GreyPrint, a as GreyPrint));
}
