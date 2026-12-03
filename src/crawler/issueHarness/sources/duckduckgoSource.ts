// src/crawler/issueHarness/sources/duckduckgoSource.ts
// DuckDuckGo image search adapter for the issue harness.
// DDG's image search API requires a short-lived "vqd" token that is
// embedded in the HTML of the regular search results page — fetch that
// page first, extract the token, then call the JSON image endpoint.

import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';

const LOG = '[IssueSource:duckduckgo]';
const TIMEOUT_MS = 10_000;
/*
 * [2026-12-02 live measurement] Calls 4+ seconds apart answered 25 pictures each (5 of 5); a second call 0.3s after the
 * first got `i.js HTTP 403`, and after a burst of about a dozen calls the endpoint answered HTTP 202 with a
 * {"challenge":{"cc":"botnet"...}} body. So: keep a human pace between calls, and once DuckDuckGo says "too many /
 * automated" stop asking for a while instead of hammering. The challenge itself is never answered.
 */
const MIN_GAP_MS = 4000;
const BLOCK_COOLDOWN_MS = 10 * 60_000;
let lastSlot = 0;
let blockedUntil = 0;

/** Pure: when the next call may go out (`lastSlotAt` 0 = no call yet). */
export function nextDdgSlot(now: number, lastSlotAt: number, minGapMs: number): number {
  return lastSlotAt <= 0 ? now : Math.max(now, lastSlotAt + minGapMs);
}

/** Pure: true when the answer means "too many requests / automated access" (HTTP 403, 429 or a challenge body). */
export function isDdgBlockSignal(status: number, body: unknown): boolean {
  if (status === 403 || status === 429) return true;
  return typeof body === 'object' && body !== null && 'challenge' in body;
}

function noteBlock(): void {
  blockedUntil = Date.now() + BLOCK_COOLDOWN_MS;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** Pure helper: extract the `vqd` token from a DDG results HTML page. */
export function extractDdgVqd(html: string): string | null {
  if (!html) return null;
  const patterns = [
    /vqd=([\d-]+)&/,
    /vqd="([\d-]+)"/,
    /vqd='([\d-]+)'/,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match && match[1]) return match[1];
  }
  return null;
}

async function fetchWithTimeout(url: string, headers: Record<string, string>): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface DdgImageResult {
  image?: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  title?: string;
}

async function fetchVqd(query: string): Promise<string | null> {
  const url = `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`;
  const res = await fetchWithTimeout(url, {
    'User-Agent': DESKTOP_UA,
  });
  if (isDdgBlockSignal(res.status, undefined)) noteBlock();
  if (!res.ok) throw new Error(`vqd HTTP ${res.status}`);
  const html = await res.text();
  return extractDdgVqd(html);
}

async function fetchImages(query: string, vqd: string): Promise<DdgImageResult[]> {
  const url = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${vqd}&f=,,,&p=1`;
  const res = await fetchWithTimeout(url, {
    'User-Agent': DESKTOP_UA,
    Referer: 'https://duckduckgo.com/',
  });
  if (isDdgBlockSignal(res.status, undefined)) noteBlock();
  if (!res.ok) throw new Error(`i.js HTTP ${res.status}`);
  const data = (await res.json().catch(() => null)) as { results?: DdgImageResult[] } | null;
  if (isDdgBlockSignal(res.status, data)) {
    noteBlock();
    throw new Error(`i.js challenge (HTTP ${res.status})`);
  }
  return data?.results || [];
}

export const duckduckgoSource: IssueSourceAdapter = {
  name: 'duckduckgo',
  async search(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    if (!query || !query.trim()) return [];
    const trimmed = query.trim();
    if (Date.now() < blockedUntil) {
      console.warn(`${LOG} 차단 신호 뒤 쉬는 중 — 건너뜀`);
      return [];
    }
    // Reserve a slot first so concurrent callers queue up behind each other instead of bursting.
    const slot = nextDdgSlot(Date.now(), lastSlot, MIN_GAP_MS);
    lastSlot = slot;
    if (slot > Date.now()) await sleep(slot - Date.now());
    if (Date.now() < blockedUntil) return [];
    try {
      const vqd = await fetchVqd(trimmed);
      if (!vqd) {
        console.warn(`${LOG} vqd 토큰을 찾지 못함 — 건너뜀`);
        return [];
      }
      const results = await fetchImages(trimmed, vqd);
      const candidates: IssueCandidateImage[] = results
        .filter((r) => r.image && /^https?:\/\//i.test(r.image))
        .slice(0, maxImages)
        .map((r) => ({
          url: r.image as string,
          thumbnailUrl: r.thumbnail,
          sourceName: 'duckduckgo',
          query: trimmed,
          // [2026-09-12] title 은 이미 받아 두고 버리던 값이다 — 캡션 판정의 근거로 쓴다.
          caption: String(r.title || '').trim() || undefined,
          width: r.width,
          height: r.height,
        }));
      console.log(`${LOG} "${trimmed}" → ${candidates.length}개`);
      return candidates;
    } catch (error) {
      console.warn(`${LOG} 실패: ${(error as Error).message}`);
      return [];
    }
  },
};
