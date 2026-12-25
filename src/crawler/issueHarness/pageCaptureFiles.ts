// src/crawler/issueHarness/pageCaptureFiles.ts
// Screens captured from public web pages (an official pricing page, a notice, a news headline) travel like the
// broadcast scenes: small JPEG files in one temp folder, passed through the collector as `file://` addresses.
// Only files of that folder with the name pattern are trusted. Kept free of browser imports.

import { createHash } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PAGE_CAPTURE_SOURCE = 'page-capture';

const DIR_NAME = 'bln-page-captures';
const FILE_RE = /^pg-[0-9a-f]{12}-\d+-\d+\.jpg$/;
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function isPageCaptureCandidate(candidate: { sourceName?: string } | undefined | null): boolean {
  return candidate?.sourceName === PAGE_CAPTURE_SOURCE;
}

export function pageCaptureDir(): string {
  return path.join(os.tmpdir(), DIR_NAME);
}

const sameDir = (a: string, b: string): boolean =>
  process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

function capturePathOf(url: string, dir: string): string | null {
  if (!/^file:/i.test(String(url || ''))) return null;
  try {
    const filePath = fileURLToPath(url);
    return sameDir(path.dirname(filePath), dir) && FILE_RE.test(path.basename(filePath)) ? filePath : null;
  } catch {
    return null;
  }
}

export function isPageCaptureUrl(url: string, dir: string = pageCaptureDir()): boolean {
  return capturePathOf(url, dir) !== null;
}

/** Bytes of a capture; null for any other address or a missing file. */
export async function readPageCapture(url: string, dir: string = pageCaptureDir()): Promise<Buffer | null> {
  const filePath = capturePathOf(url, dir);
  if (!filePath) return null;
  try {
    return await fsp.readFile(filePath);
  } catch {
    return null;
  }
}

/** Writes one capture and returns its `file://` address. */
export async function savePageCapture(buffer: Buffer, pageUrl: string, index: number, dir: string = pageCaptureDir()): Promise<string> {
  await fsp.mkdir(dir, { recursive: true });
  const key = createHash('sha256').update(pageUrl).digest('hex').slice(0, 12);
  const filePath = path.join(dir, `pg-${key}-${Math.max(0, Math.round(index))}-${Date.now()}.jpg`);
  await fsp.writeFile(filePath, buffer);
  return pathToFileURL(filePath).href;
}

/** Removes this folder's own captures older than a day. Never throws. */
export async function pruneOldPageCaptures(now: number = Date.now(), dir: string = pageCaptureDir()): Promise<number> {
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
