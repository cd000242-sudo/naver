/**
 * The same spot before and after the work, in one 800x800 cover (2026-12-30).
 *
 * Phone photos of a floor or a wall are wide, and half a square is narrow: side by side, two thirds of each photo was cut away and the tiles
 * could not be told apart. Wide photos are therefore stacked and tall ones stand side by side. Each half says which one it is.
 */
import fs from 'fs';
import sharp from 'sharp';
import { FONT_FAMILY, THUMBNAIL_SIZE, readBackResult, writeEncoded, type ComposeResult } from './thumbnailComposer.js';

const GAP = 8;
const HALF = (THUMBNAIL_SIZE - GAP) / 2;
const GAP_COLOR = '#ffffff';
const LABEL = { width: 176, height: 68, font: 40, inset: 18 } as const;

interface Upright { readonly pixels: Buffer; readonly ratio: number }

async function upright(filePath: string): Promise<Upright> {
  const pixels = await sharp(fs.readFileSync(filePath)).rotate().toBuffer();
  const { width, height } = await sharp(pixels).metadata();
  if (!width || !height) throw new Error(`composeBeforeAfter800: unreadable image ${filePath}`);
  return { pixels, ratio: width / height };
}

const label = (text: string, color: string): Buffer => Buffer.from(
  `<svg width="${LABEL.width}" height="${LABEL.height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" rx="10" fill="${color}"/>`
  + `<text x="50%" y="${Math.round(LABEL.height / 2 + LABEL.font * 0.36)}" text-anchor="middle" fill="#fff" font-size="${LABEL.font}px" font-family="${FONT_FAMILY}" font-weight="900">${text}</text></svg>`,
);

export async function composeBeforeAfter800(beforePath: string, afterPath: string, outputPath: string): Promise<ComposeResult> {
  const [before, after] = await Promise.all([upright(beforePath), upright(afterPath)]);
  const stacked = before.ratio + after.ratio >= 2;
  const [width, height] = stacked ? [THUMBNAIL_SIZE, HALF] : [HALF, THUMBNAIL_SIZE];
  const half = ({ pixels }: Upright): Promise<Buffer> => sharp(pixels).resize(width, height, { fit: 'cover', position: 'centre' }).toBuffer();
  const [first, second] = await Promise.all([half(before), half(after)]);
  const [x, y] = stacked ? [0, HALF + GAP] : [HALF + GAP, 0];
  const pipeline = sharp({ create: { width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE, channels: 3, background: GAP_COLOR } }).composite([
    { input: first, left: 0, top: 0 },
    { input: second, left: x, top: y },
    { input: label('작업 전', '#3b4048'), left: LABEL.inset, top: LABEL.inset },
    { input: label('작업 후', '#1e6b4f'), left: x + LABEL.inset, top: y + LABEL.inset },
  ]);
  await writeEncoded(pipeline, outputPath);
  return readBackResult(outputPath, stacked ? 'before-after-stacked' : 'before-after-side');
}
