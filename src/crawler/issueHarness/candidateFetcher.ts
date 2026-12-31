// src/crawler/issueHarness/candidateFetcher.ts
// Downloads a candidate image and computes the cheap validation signals the
// funnel needs: real resolution (Sharp metadata) and a 64-bit perceptual
// dHash for duplicate detection. One download serves every funnel stage.

import sharp from 'sharp';
import type { EditorialEvidenceLevel, EditorialImageRole, IssueCandidateImage } from './types.js';
import { isSceneCaptureUrl, readSceneCapture } from './sceneCaptureFiles.js';
import { isInstagramPhotoUrl, readInstagramPhoto } from './instagramPhotoFiles.js';
import { isPageCaptureUrl, readPageCapture } from './pageCaptureFiles.js';
import { greyPrint, isCroppedCopy, type GreyPrint } from './croppedCopy.js';

const LOG = '[IssueFetcher]';
const FETCH_TIMEOUT_MS = 8000;
const MAX_BYTES = 6 * 1024 * 1024;
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export const ISSUE_MIN_WIDTH = 400;
export const ISSUE_MIN_HEIGHT = 300;

export interface FetchedCandidate {
  candidate: IssueCandidateImage;
  buffer: Buffer;
  width: number;
  height: number;
  dhash: bigint;
  panelPrint?: PanelPrint;
  composition?: import('./photoComposition.js').Composition;
  /** Vision 게이트가 채우는 랭킹 신호 — 주체 단독 사진이면 true (콜라주보다 우선). */
  soloSubject?: boolean;
  /** Validated 0..100 signals from the same vision call; absent on the free caption route. */
  relevanceScore?: number;
  qualityScore?: number;
  verifiedRoles?: EditorialImageRole[];
  evidenceLevel?: EditorialEvidenceLevel;
  /** Must not become the post's cover (coverFigures.ts). */
  coverUnfit?: boolean;
}

async function fetchBuffer(url: string): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': DESKTOP_UA },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const lenHeader = res.headers.get('content-length');
    if (lenHeader && Number(lenHeader) > MAX_BYTES) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength > MAX_BYTES || arr.byteLength < 1024) return null;
    return Buffer.from(arr);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// One 18x16 RGB thumbnail yields a 9x8 whole-image sample and four half-image samples.
// Compare only full vs half, never two halves: repeated backdrops are not duplicate photos.
export type PanelPrint = { ratio: number; full: Buffer; horizontal: Buffer[]; vertical: Buffer[]; grey?: GreyPrint };

export function makePanelPrint(rgb: Buffer, ratio: number): PanelPrint {
  const sample = (x: number, y: number, dx: number, dy: number) => {
    const out = Buffer.alloc(72 * 3);
    for (let i = 0; i < out.length; i++) {
      const start = (y + Math.floor(i / 27) * dy) * 54 + (x + Math.floor(i / 3) % 9 * dx) * 3 + i % 3;
      const b = start + (dx - 1) * 3;
      const row = (dy - 1) * 54;
      out[i] = Math.round((rgb[start] + rgb[b] + rgb[start + row] + rgb[b + row]) / 4);
    }
    return out;
  };
  return {
    ratio, full: sample(0,0,2,2),
    horizontal: [sample(0,0,1,2), sample(9,0,1,2)],
    vertical: [sample(0,0,2,1), sample(0,8,2,1)],
  };
}

function nearCopy(full: Buffer, part: Buffer): boolean {
  let distance = 0, contrast = 0;
  for (let i = 0; i < full.length; i++) {
    distance += Math.abs(full[i] - part[i]);
    if (i >= 27) contrast += Math.abs(full[i] - full[i - 27]);
  }
  return contrast >= 9 * (full.length - 27) && distance <= 8 * full.length && 2 * distance < contrast;
}

/** The same photo again: as one half of a collage, or re-posted with its edges cut off. */
export function sharesPanel(a?: PanelPrint, b?: PanelPrint): boolean {
  if (!a || !b) return false;
  if (isCroppedCopy(a.grey, b.grey)) return true;
  const [wide,tall] = a.ratio >= b.ratio ? [a,b] : [b,a];
  if (Math.abs(wide.ratio / tall.ratio - 2) > 0.12) return false;
  return wide.horizontal.some(part => nearCopy(tall.full,part))
    || tall.vertical.some(part => nearCopy(wide.full,part));
}

function grayscale(full: Buffer): Buffer {
  const raw=Buffer.alloc(72);
  for (let i=0;i<raw.length;i++) {
    raw[i]=Math.round(full[i*3]*0.299 + full[i*3+1]*0.587 + full[i*3+2]*0.114);
  }
  return raw;
}

/** 64-bit difference hash (9x8 grayscale, row-wise gradient). */
export function computeDhashFromRaw(raw: Buffer | Uint8Array): bigint {
  let hash = 0n;
  let bit = 0n;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const left = raw[row * 9 + col];
      const right = raw[row * 9 + col + 1];
      if (left > right) hash |= 1n << bit;
      bit++;
    }
  }
  return hash;
}

/** Hamming distance between two 64-bit hashes. */
export function hammingDistance(a: bigint, b: bigint): number {
  let x = a ^ b;
  let count = 0;
  while (x > 0n) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

/**
 * Download + validate one candidate.
 * Returns null when the image is unreachable, too small, or unparsable.
 * Falls back to thumbnailUrl when the main url fails (e.g. YouTube maxres 404).
 */
export async function fetchAndValidateCandidate(
  candidate: IssueCandidateImage,
  rejectSmall?: (url: string) => void,
): Promise<FetchedCandidate | null> {
  const urls = [candidate.url, candidate.thumbnailUrl].filter(
    (u): u is string => !!u && (/^https?:\/\//i.test(u) || isSceneCaptureUrl(u) || isInstagramPhotoUrl(u) || isPageCaptureUrl(u)),
  );
  for (const url of urls) {
    const buffer = isSceneCaptureUrl(url) ? await readSceneCapture(url)
      : isInstagramPhotoUrl(url) ? await readInstagramPhoto(url)
      : isPageCaptureUrl(url) ? await readPageCapture(url) : await fetchBuffer(url);
    if (!buffer) continue;
    try {
      const meta = await sharp(buffer).metadata();
      const width = meta.width || 0;
      const height = meta.height || 0;
      if (width < ISSUE_MIN_WIDTH || height < ISSUE_MIN_HEIGHT) {
        if (width && height) rejectSmall?.(url);
        console.log(`${LOG} ⏭️ 저해상도 제외 ${width}x${height}: ${url.slice(0, 70)}`);
        return null;
      }
      const pixels = await sharp(buffer).removeAlpha().toColourspace('srgb').resize(18, 16, { fit: 'fill' }).raw().toBuffer();
      const panelPrint = { ...makePanelPrint(pixels, width / height), grey: await greyPrint(buffer, width, height) };
      return {
        candidate: url === candidate.url ? candidate : { ...candidate, url },
        buffer,
        width,
        height,
        dhash: computeDhashFromRaw(grayscale(panelPrint.full)),
        panelPrint,
      };
    } catch (error) {
      console.warn(`${LOG} ⚠️ 디코딩 실패: ${(error as Error).message}`);
      return null;
    }
  }
  return null;
}

/** Resize + JPEG-encode a fetched image for a cheap Vision API payload. */
export async function toVisionJpegBase64(buffer: Buffer): Promise<string> {
  const resized = await sharp(buffer)
    .resize({ width: 512, withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer();
  return resized.toString('base64');
}
