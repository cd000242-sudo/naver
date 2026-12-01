// src/crawler/issueHarness/instagramPhotoFiles.ts
// Photos taken from a person's own Instagram posts travel like the broadcast scenes (sceneCaptureFiles.ts): small JPEG
// files in one temp folder, passed through the collector as `file://` addresses. Only files of that folder with the
// name pattern are trusted, so no other local file can be smuggled in; files older than a day are removed by the source.
// Kept free of browser imports: the URL policy and the downloader read it.

import { promises as fsp } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const INSTAGRAM_SOURCE = 'instagram';

const DIR_NAME = 'bln-instagram-photos';
const FILE_RE = /^ig-[\w-]{5,40}-\d+\.jpg$/;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function isInstagramCandidate(candidate: { sourceName?: string } | undefined | null): boolean {
  return candidate?.sourceName === INSTAGRAM_SOURCE;
}

export function instagramPhotoDir(): string {
  return path.join(os.tmpdir(), DIR_NAME);
}

export function instagramPostUrl(handle: string, code: string): string {
  return `https://www.instagram.com/${handle}/p/${code}/`;
}

const sameDir = (a: string, b: string): boolean =>
  process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

function photoPathOf(url: string, dir: string): string | null {
  if (!/^file:/i.test(String(url || ''))) return null;
  try {
    const filePath = fileURLToPath(url);
    return sameDir(path.dirname(filePath), dir) && FILE_RE.test(path.basename(filePath)) ? filePath : null;
  } catch {
    return null;
  }
}

export function isInstagramPhotoUrl(url: string, dir: string = instagramPhotoDir()): boolean {
  return photoPathOf(url, dir) !== null;
}

/** Bytes of a saved photo; null for any other address or a missing file. */
export async function readInstagramPhoto(url: string, dir: string = instagramPhotoDir()): Promise<Buffer | null> {
  const filePath = photoPathOf(url, dir);
  if (!filePath) return null;
  try {
    return await fsp.readFile(filePath);
  } catch {
    return null;
  }
}

/** Writes one photo and returns its `file://` address. */
export async function saveInstagramPhoto(buffer: Buffer, code: string, dir: string = instagramPhotoDir()): Promise<string> {
  if (!/^[\w-]{5,40}$/.test(code)) throw new Error('invalid post code');
  await fsp.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `ig-${code}-${Date.now()}.jpg`);
  await fsp.writeFile(filePath, buffer);
  return pathToFileURL(filePath).href;
}

/** Removes this folder's own photo files older than a day. Never throws. */
export async function pruneOldInstagramPhotos(now: number = Date.now(), dir: string = instagramPhotoDir()): Promise<number> {
  let removed = 0;
  try {
    for (const name of await fsp.readdir(dir)) {
      if (!FILE_RE.test(name)) continue;
      const filePath = path.join(dir, name);
      const info = await fsp.stat(filePath).catch(() => null);
      if (info?.isFile() && now - info.mtimeMs > STALE_AFTER_MS) {
        await fsp.unlink(filePath).then(() => { removed += 1; }, () => undefined);
      }
    }
  } catch {
    // Folder missing or unreadable: nothing to tidy.
  }
  return removed;
}
