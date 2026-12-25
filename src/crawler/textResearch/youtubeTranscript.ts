// "What was said on YouTube" as writing material. Runs beside the article collection, never
// throws and never outlives its time budget: a failure only means no transcript material.
import type { SourceDocument } from '../../content/sourceDocument.js';
import { searchYoutubeVideos, type YoutubeSearchVideo } from '../issueHarness/sources/youtubeSceneSearch.js';
import { readConcurrency } from './orderedPrefetch.js';
import { openTranscriptBrowser, type TranscriptBrowser } from './youtubeTranscriptPage.js';
import { cleanTranscript, pickTranscriptVideos, toTranscriptDocument } from './youtubeTranscriptPick.js';

// Reading a watch page takes 5-9 s; this keeps the whole collection close to what the articles alone took.
const TOTAL_BUDGET_MS = 11_000;
const TABS = Math.min(3, readConcurrency());
/** Shorter than this is a jingle or a greeting, not material. */
const MIN_TRANSCRIPT_CHARS = 200;
const CACHE_MS = 30 * 60_000;

export interface TranscriptOptions {
  readonly deadlineAt?: number;
  readonly maxVideos?: number;
  readonly logger?: (message: string) => void;
  readonly signal?: AbortSignal;
  readonly deps?: {
    readonly search: (query: string, signal?: AbortSignal) => Promise<YoutubeSearchVideo[]>;
    readonly openBrowser: () => Promise<TranscriptBrowser>;
  };
}

// The same post often collects twice (keyword collection, then assembly): read each query once.
let cache: ReadonlyMap<string, { at: number; documents: SourceDocument[] }> = new Map();

export function clearTranscriptCache(): void {
  cache = new Map();
}

/** Three pages load at once, another replaces each one that had nothing; resolves as soon as enough answered. */
function readVideos(
  videos: readonly YoutubeSearchVideo[],
  browser: TranscriptBrowser,
  found: SourceDocument[],
  maxVideos: number,
  isOver: () => boolean,
): Promise<void> {
  return new Promise((resolve) => {
    let next = 0;
    let running = 0;
    const startOne = (): void => {
      const video = videos[next];
      next += 1;
      running += 1;
      const settle = (): void => {
        running -= 1;
        if (found.length < maxVideos && next < videos.length && !isOver()) startOne();
        if (running === 0 || found.length >= maxVideos) resolve();
      };
      browser.read(video.videoId).then((segments) => {
        const text = cleanTranscript(segments);
        if (text.length >= MIN_TRANSCRIPT_CHARS && found.length < maxVideos) {
          found.push(toTranscriptDocument(video, text, found.length));
        }
      }).then(settle, settle);
    };
    while (next < Math.min(TABS, videos.length)) startOne();
  });
}

async function collect(query: string, maxVideos: number, endAt: number, options: TranscriptOptions, found: SourceDocument[]): Promise<void> {
  const deps = options.deps ?? { search: searchYoutubeVideos, openBrowser: openTranscriptBrowser };
  const videos = pickTranscriptVideos(await deps.search(query, options.signal), query);
  const isOver = (): boolean => Date.now() >= endAt || options.signal?.aborted === true;
  if (videos.length === 0 || isOver()) return;
  const browser = await deps.openBrowser();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      readVideos(videos, browser, found, maxVideos, isOver),
      new Promise<void>((resolve) => { timer = setTimeout(resolve, Math.max(0, endAt - Date.now())); }),
    ]);
  } finally {
    clearTimeout(timer);
    await browser.close().catch(() => undefined);
  }
}

export async function collectYoutubeTranscripts(rawQuery: string, options: TranscriptOptions = {}): Promise<SourceDocument[]> {
  const query = String(rawQuery || '').trim();
  const maxVideos = options.maxVideos ?? 2;
  const logger = options.logger ?? console.log;
  const cached = cache.get(query);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.documents.slice(0, maxVideos);
  const startedAt = Date.now();
  const endAt = Math.min(options.deadlineAt ?? Number.POSITIVE_INFINITY, startedAt + TOTAL_BUDGET_MS);
  if (!query || endAt <= startedAt) return [];

  const found: SourceDocument[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // The search and the browser launch have to respect the budget too.
    await Promise.race([
      collect(query, maxVideos, endAt, options, found),
      new Promise<void>((resolve) => { timer = setTimeout(resolve, endAt - startedAt + 500); }),
    ]);
  } catch (error) {
    logger(`[유튜브 자료] ⚠️ 읽지 못했습니다 (글쓰기는 계속합니다): ${(error as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
  const documents = [...found];
  if (documents.length > 0) cache = new Map([...cache, [query, { at: Date.now(), documents }]]);
  const chars = documents.reduce((sum, d) => sum + d.body.length, 0);
  logger(`[유튜브 자료] 영상 ${documents.length}개에서 말한 내용 ${chars.toLocaleString()}자 (${Date.now() - startedAt}ms)`);
  return documents;
}
