// src/crawler/issueHarness/sceneCaptureFiles.ts
// Broadcast scenes captured from official YouTube clips live as small JPEG files in one temp folder and travel
// through the collector as `file://` addresses (the image-save IPC already reads file URLs). Only files in that
// folder with the capture name pattern are trusted, so no other local file can be smuggled in as a "photo".
// Kept free of browser imports: the URL policy and the downloader read it.

import { promises as fsp } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const YOUTUBE_SCENE_SOURCE = 'youtube-scene';

const DIR_NAME = 'bln-youtube-scenes';
const FILE_RE = /^yt-[\w-]{11}-\d+-\d+\.jpg$/;
/** Captures are copied into the post's image folder right after collection; older ones are leftovers. */
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function isBroadcastSceneCandidate(candidate: { sourceName?: string } | undefined | null): boolean {
  return candidate?.sourceName === YOUTUBE_SCENE_SOURCE;
}

export function sceneCaptureDir(): string {
  return path.join(os.tmpdir(), DIR_NAME);
}

export function sceneWatchUrl(videoId: string, second: number): string {
  return `https://www.youtube.com/watch?v=${videoId}&t=${Math.max(0, Math.round(second))}s`;
}

const sameDir = (a: string, b: string): boolean =>
  process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

/** Local path of a capture address, or null when the address is not one of our capture files. */
function scenePathOf(url: string, dir: string): string | null {
  if (!/^file:/i.test(String(url || ''))) return null;
  try {
    const filePath = fileURLToPath(url);
    return sameDir(path.dirname(filePath), dir) && FILE_RE.test(path.basename(filePath)) ? filePath : null;
  } catch {
    return null;
  }
}

export function isSceneCaptureUrl(url: string, dir: string = sceneCaptureDir()): boolean {
  return scenePathOf(url, dir) !== null;
}

/** Bytes of a capture file; null for any other address or a missing file. */
export async function readSceneCapture(url: string, dir: string = sceneCaptureDir()): Promise<Buffer | null> {
  const filePath = scenePathOf(url, dir);
  if (!filePath) return null;
  try {
    return await fsp.readFile(filePath);
  } catch {
    return null;
  }
}

/** Writes one capture and returns its `file://` address. */
export async function saveSceneCapture(buffer: Buffer, videoId: string, second: number, dir: string = sceneCaptureDir()): Promise<string> {
  await fsp.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `yt-${videoId}-${Math.max(0, Math.round(second))}-${Date.now()}.jpg`);
  await fsp.writeFile(filePath, buffer);
  return pathToFileURL(filePath).href;
}

/** Removes this folder's own capture files older than a day. Returns how many were removed; never throws. */
export async function pruneOldSceneCaptures(now: number = Date.now(), dir: string = sceneCaptureDir()): Promise<number> {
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
