// src/crawler/issueHarness/sources/youtubeSceneStoryboard.ts
// The storyboard of a clip: the small preview frames YouTube shows over the timeline, read from the public watch page
// as a few JPEG sheets — no playback, so no ad. Each cell is one moment of the clip.
//
// 2026-12-02 실측 (C:\vc\fix_rate\yt_watch_probe2.cjs, SBS DALI 1106 s clip): the watch page carries the spec in
// `"playerStoryboardSpecRenderer":{"spec":"…"}`; the 160x90 level is 112 cells (every 10 s) on 5 sheets, 177 KB,
// about 2 s. Cell n matched the frame captured at (n-1)×10 s best (dHash distance 3~9; +3 s / +6 s were farther).
// The captions route did not work signed out (timedtext answered 200 with 0 bytes, get_transcript 400).

import sharp from 'sharp';

export interface StoryboardLevel {
  readonly level: number;
  readonly width: number;
  readonly height: number;
  readonly count: number;
  readonly cols: number;
  readonly rows: number;
  /** Seconds between two cells. */
  readonly intervalSec: number;
  sheetUrl(sheet: number): string;
}

/** One storyboard cell: its JPEG and the second of the clip it shows. */
export interface StoryCell {
  readonly buffer: Buffer;
  readonly second: number;
}

const WATCH_TIMEOUT_MS = 10_000;
const SHEET_TIMEOUT_MS = 10_000;
const MIN_CELL_WIDTH = 100;
const WANTED_CELL_WIDTH = 160;
const MAX_SHEETS = 12;
const SHEETS_PER_BATCH = 2;
// Cache one decoded RGB sheet at a time, capped at 6 MiB. Unusual formats use the original path.
const MAX_RGB_PIXELS = 2 * 1024 * 1024;
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const SPEC_RE = /"playerStoryboardSpecRenderer":\{"spec":"((?:[^"\\]|\\.)*)"/;

/** Pure: "url|w#h#count#cols#rows#intervalMs#name#sigh|…" → levels in spec order. Broken parts are skipped. */
export function parseStoryboardSpec(spec: string, durationSec: number | null): StoryboardLevel[] {
  const [base, ...parts] = String(spec || '').split('|');
  if (!base || !base.includes('$L') || !base.includes('$N')) return [];
  const levels: StoryboardLevel[] = [];
  parts.forEach((part, level) => {
    const [w, h, count, cols, rows, interval, name, sigh] = part.split('#');
    const numbers = [w, h, count, cols, rows, interval].map(Number);
    if (numbers.some((n) => !Number.isFinite(n)) || !name || !sigh) return;
    const [width, height, cells, columns, lines, intervalMs] = numbers;
    if (width <= 0 || height <= 0 || cells <= 0 || columns <= 0 || lines <= 0) return;
    const intervalSec = intervalMs > 0 ? intervalMs / 1000 : (durationSec && durationSec > 0 ? durationSec / cells : 0);
    if (intervalSec <= 0) return;
    levels.push({
      level, width, height, count: cells, cols: columns, rows: lines, intervalSec,
      sheetUrl: (sheet) => `${base.replace('$L', String(level)).replace('$N', name.replace('$M', String(sheet)))}&sigh=${sigh}`,
    });
  });
  return levels;
}

/** The level whose cells are closest to 160 px wide (readable at a glance, few sheets); null when all are tiny. */
export function chooseStoryboardLevel(levels: readonly StoryboardLevel[]): StoryboardLevel | null {
  const usable = levels.filter((level) => level.width >= MIN_CELL_WIDTH);
  if (usable.length === 0) return null;
  return [...usable].sort((a, b) => Math.abs(a.width - WANTED_CELL_WIDTH) - Math.abs(b.width - WANTED_CELL_WIDTH))[0];
}

/** Pure: the spec string from the watch page HTML (JSON escapes such as \u0026 decoded), or null. */
export function readStoryboardSpec(html: string): string | null {
  const match = SPEC_RE.exec(String(html || ''));
  if (!match) return null;
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return null;
  }
}

async function fetchWithin<T>(
  fetchImpl: typeof fetch, url: string, timeoutMs: number,
  readBody: (response: Response) => Promise<T>, signal?: AbortSignal,
): Promise<T | null> {
  if (signal?.aborted) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = (): void => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetchImpl(url, { headers: { 'User-Agent': DESKTOP_UA, 'Accept-Language': 'ko' }, signal: controller.signal });
    if (!response.ok) return null;
    // Fetch resolves at headers; keep the deadline and owner cancellation alive until the body is consumed.
    return await readBody(response);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function cutSheet(sheet: Buffer, level: StoryboardLevel, first: number, signal?: AbortSignal): Promise<StoryCell[]> {
  const meta = await sharp(sheet).metadata();
  const decoded = meta.format === 'jpeg' && meta.space === 'srgb' && meta.channels === 3
    && meta.width && meta.height && meta.width * meta.height <= MAX_RGB_PIXELS
    ? await sharp(sheet).raw().toBuffer({ resolveWithObject: true }) : undefined;
  const cells: StoryCell[] = [];
  const perSheet = level.cols * level.rows;
  for (let at = 0; at < perSheet && first + at < level.count; at++) {
    if (signal?.aborted) return [];
    const left = (at % level.cols) * level.width;
    const top = Math.floor(at / level.cols) * level.height;
    if (left + level.width > (meta.width || 0) || top + level.height > (meta.height || 0)) break;
    const input = decoded ? sharp(decoded.data, { raw: decoded.info }) : sharp(sheet);
    const buffer = await input.extract({ left, top, width: level.width, height: level.height }).jpeg({ quality: 85 }).toBuffer();
    cells.push({ buffer, second: Math.round((first + at) * level.intervalSec) });
  }
  return cells;
}

/**
 * Network: every cell of the clip's storyboard, in time order. null when the page has no storyboard or any sheet
 * cannot be read — the caller then keeps its even grid. Never throws.
 */
export async function fetchStoryboardCells(
  videoId: string, durationSec: number | null, signal?: AbortSignal, fetchImpl: typeof fetch = fetch,
): Promise<StoryCell[] | null> {
  try {
    const page = await fetchWithin(fetchImpl, `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=ko`,
      WATCH_TIMEOUT_MS, (response) => response.text(), signal);
    if (page === null) return null;
    const spec = readStoryboardSpec(page);
    const level = spec ? chooseStoryboardLevel(parseStoryboardSpec(spec, durationSec)) : null;
    if (!level) return null;
    const perSheet = level.cols * level.rows;
    const sheets = Math.min(MAX_SHEETS, Math.ceil(level.count / perSheet));
    const cells: StoryCell[] = [];
    for (let start = 0; start < sheets; start += SHEETS_PER_BATCH) {
      const pair = new AbortController();
      const active = signal ? AbortSignal.any([signal, pair.signal]) : pair.signal;
      const count = Math.min(SHEETS_PER_BATCH, sheets - start);
      const bodies = await Promise.all(Array.from({length: count}, async (_, i) => {
        const body = await fetchWithin(fetchImpl, level.sheetUrl(start + i), SHEET_TIMEOUT_MS, response => response.arrayBuffer(), active);
        if (body === null) pair.abort();
        return body;
      })).finally(() => pair.abort());
      for (const [offset, body] of bodies.entries()) {
        if (body === null || signal?.aborted) return null;
        cells.push(...(await cutSheet(Buffer.from(body), level, (start + offset) * perSheet, signal)));
        if (signal?.aborted) return null;
      }
    }
    return cells.length > 0 ? cells : null;
  } catch {
    return null;
  }
}
