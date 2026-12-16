// src/crawler/issueHarness/sources/youtubeSceneSearch.ts
// Reads the public YouTube search results page (no API key) into plain video records for the youtube-scene source:
// id, title, channel name, verified badge, length, upload time and view count. The page embeds its results as `ytInitialData` JSON.

export interface YoutubeSearchVideo {
  readonly videoId: string;
  readonly title: string;
  readonly channelName: string;
  /** The channel carries YouTube's verified badge. Personal creators get it too, so it is never enough alone. */
  readonly verified: boolean;
  /** Clip length in seconds; null for live streams and anything without a length. */
  readonly durationSec: number | null;
  /** Relative upload time as the page shows it ("2주 전"); absent when the page has none (auto-generated clips). */
  readonly publishedText?: string;
  /** View count as the page shows it ("조회수 1,295,952회"); absent when the page has none. */
  readonly viewText?: string;
}

const SEARCH_TIMEOUT_MS = 10_000;
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const INITIAL_DATA_RE = /(?:var ytInitialData|window\["ytInitialData"\])\s*=\s*(\{.*?\});\s*<\/script>/s;
const VIDEO_ID_RE = /^[\w-]{11}$/;

/** "10:00" → 600, "1:02:03" → 3723. Anything else (live, empty) → null. */
export function parseDurationText(text: string | undefined): number | null {
  const parts = String(text || '').trim().split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

type Json = Record<string, unknown>;

function runsText(node: unknown): string {
  const runs = (node as { runs?: Array<{ text?: string }> } | undefined)?.runs;
  if (Array.isArray(runs)) return runs.map((run) => String(run?.text || '')).join('');
  return String((node as { simpleText?: string } | undefined)?.simpleText || '');
}

function isVerified(badges: unknown): boolean {
  if (!Array.isArray(badges)) return false;
  return badges.some((badge) => {
    const style = String((badge as { metadataBadgeRenderer?: { style?: string } })?.metadataBadgeRenderer?.style || '');
    return /VERIFIED/.test(style);
  });
}

function toVideo(renderer: Json): YoutubeSearchVideo | null {
  const videoId = String(renderer.videoId || '');
  if (!VIDEO_ID_RE.test(videoId)) return null;
  const length = renderer.lengthText as { simpleText?: string } | undefined;
  const publishedText = runsText(renderer.publishedTimeText).trim();
  const viewText = runsText(renderer.viewCountText).trim();
  return {
    videoId,
    title: runsText(renderer.title).trim(),
    channelName: runsText(renderer.ownerText || renderer.longBylineText).trim(),
    verified: isVerified(renderer.ownerBadges),
    durationSec: parseDurationText(length?.simpleText),
    // Only when the page carries them: a record without them stays exactly as before.
    ...(publishedText ? { publishedText } : {}),
    ...(viewText ? { viewText } : {}),
  };
}

function collectRenderers(node: unknown, out: Json[]): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((child) => collectRenderers(child, out));
    return;
  }
  const record = node as Json;
  if (record.videoRenderer && typeof record.videoRenderer === 'object') out.push(record.videoRenderer as Json);
  Object.values(record).forEach((child) => collectRenderers(child, out));
}

/** Pure: video records in page order, deduped by id. [] when the page carries no readable result data. */
export function parseYoutubeSearchVideos(html: string): YoutubeSearchVideo[] {
  const match = INITIAL_DATA_RE.exec(String(html || ''));
  if (!match) return [];
  let data: unknown;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return [];
  }
  const renderers: Json[] = [];
  collectRenderers(data, renderers);
  const seen = new Set<string>();
  const videos: YoutubeSearchVideo[] = [];
  for (const renderer of renderers) {
    const video = toVideo(renderer);
    if (!video || seen.has(video.videoId)) continue;
    seen.add(video.videoId);
    videos.push(video);
  }
  return videos;
}

/** Network: one search results page. Throws on HTTP failure; the caller turns that into an empty result. */
export async function searchYoutubeVideos(query: string, signal?: AbortSignal): Promise<YoutubeSearchVideo[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  const onAbort = (): void => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { 'User-Agent': DESKTOP_UA, 'Accept-Language': 'ko' }, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseYoutubeSearchVideos(await res.text());
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
