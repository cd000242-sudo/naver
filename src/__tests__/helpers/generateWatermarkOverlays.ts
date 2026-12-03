// Manual fixture maintenance only. Never run as part of a test or CI setup.
// npx tsx src/__tests__/helpers/generateWatermarkOverlays.ts
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { FIXTURE_DIR, WATERMARK_VARIANTS, loadCleanBases, watermarkOverlayFilename } from './watermarkVariants';

const hash = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

async function main(): Promise<void> {
  if (process.platform !== 'win32' || !existsSync('C:/Windows/Fonts/malgun.ttf')) {
    throw new Error('Regenerate only on the reviewed Windows calibration host with Malgun Gothic installed');
  }
  const records: Array<{ file: string; name: string; width: number; height: number; sha256: string; svgSha256: string }> = [];
  for (const height of [600, 800]) {
    const width = 800;
    for (const variant of WATERMARK_VARIANTS) {
      const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${variant.body(width, height)}</svg>`);
      const png = await sharp(svg).ensureAlpha().png().toBuffer();
      const file = watermarkOverlayFilename(variant, width, height);
      // A raster replacement must preserve the existing composite, not merely make detection easier.
      for (const base of loadCleanBases()) {
        const meta = await sharp(base.buffer).metadata();
        if (meta.width !== width || meta.height !== height) continue;
        const composite = (overlay: Buffer): Promise<Buffer> => sharp(base.buffer).composite([{ input: overlay }]).jpeg({ quality: 82 }).toBuffer();
        const [before, after] = await Promise.all([composite(svg), composite(png)]);
        if (!before.equals(after)) throw new Error(`Rasterization changed the calibrated composite: ${base.name}, ${variant.name}`);
      }
      writeFileSync(join(FIXTURE_DIR, file), png);
      records.push({ file, name: variant.name, width, height, sha256: hash(png), svgSha256: hash(svg) });
    }
  }
  writeFileSync(join(FIXTURE_DIR, 'overlay-manifest.json'), `${JSON.stringify({ font: 'Malgun Gothic, Arial, sans-serif', sharpVersion: sharp.versions.sharp, overlays: records }, null, 2)}\n`);
  console.log(`Wrote ${records.length} overlays; all 27 calibrated JPEG composites stayed byte-identical.`);
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
