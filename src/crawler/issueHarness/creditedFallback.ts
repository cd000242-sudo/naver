// src/crawler/issueHarness/creditedFallback.ts
// Credited fallback (2026-12-05 사장님): when no clean photo exists for a heading, a photo that was rejected ONLY for a
// watermark / text overlay may fill the empty slot - with its source page named - instead of leaving it blank. Publishers
// the owner ruled out stay excluded. Pure logic: the vision gate reports candidates into a shared sink while the run goes
// on, and the collection run applies them once, after every repair round has ended.

import { diversifyFrames, type Composition } from './photoComposition.js';
import { hammingDistance, sharesPanel, type FetchedCandidate, type PanelPrint } from './candidateFetcher.js';
import type { IssueCandidateImage, IssueHarnessResult } from './types.js';

/**
 * Publishers whose photos are never used, not even with a source line (owner's list, 2026-12-05).
 * One entry per group; a host matches when it IS the domain or a sub-domain of it.
 * naverPress = the publisher's number on Naver News (read from media.naver.com/press/<number> on 2026-12-05): a Naver copy
 * of an article keeps Naver's host, so only that number in the address says whose photo it is.
 */
export const RISKY_PRESS_GROUPS: ReadonlyArray<{ readonly group: string; readonly domains: readonly string[]; readonly naverPress?: readonly string[] }> = [
  { group: '조선', domains: ['chosun.com', 'sportschosun.com', 'tvchosun.com'], naverPress: ['023', '076', '448'] },
  { group: '중앙', domains: ['joongang.co.kr', 'joins.com', 'isplus.com', 'jtbc.co.kr'], naverPress: ['025', '241', '437'] },
  { group: 'MBC', domains: ['imbc.com', 'mbc.co.kr'], naverPress: ['214'] },
  { group: '디스패치', domains: ['dispatch.co.kr'], naverPress: ['433'] },
  { group: '게티이미지', domains: ['gettyimages.com', 'gettyimagesbank.com', 'gettyimageskorea.com'] },
];

/** Same threshold as PHASH_DUP_DISTANCE in funnel.ts: a re-posted copy of a photo is the same photo. */
const SAME_PHOTO_DISTANCE = 8;
const NAVER_HOST = /(?:^|\.)(?:naver\.com|pstatic\.net|naver\.net)$/;

function parse(url: string | undefined): URL | null {
  try { return new URL(String(url || '')); } catch { return null; }
}

/** Press number of a Naver News article page or news image (…/article/023/…, …/image/023/…, ?oid=023); '' elsewhere. */
function naverPressOf(url: URL): string {
  if (!NAVER_HOST.test(url.hostname.toLowerCase())) return '';
  return url.pathname.match(/\/(?:article|image(?:\/origin)?)\/(\d{3})\//)?.[1] ?? url.searchParams.get('oid') ?? '';
}

/** true when the address (image or article page) belongs to a risky publisher: its own domain, a sub-domain, or its Naver copy. */
export function isRiskyPressUrl(url: string | undefined): boolean {
  const parsed = parse(url);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  const press = naverPressOf(parsed);
  return RISKY_PRESS_GROUPS.some(({ domains, naverPress }) =>
    domains.some((domain) => host === domain || host.endsWith(`.${domain}`)) || (press !== '' && naverPress?.includes(press) === true));
}

/** A photo that passed relevance, section and quality checks and failed only because of a watermark / overlay. */
export interface OverlayOnlyEntry {
  composition?: Composition;
  candidate: IssueCandidateImage;
  evidenceLevel?: FetchedCandidate['evidenceLevel'];
  soloSubject?: boolean;
  relevanceScore?: number;
  qualityScore?: number;
  dhash?: bigint;
  panelPrint?: PanelPrint;
  /** [2026-12-25] Right subject but not this paragraph's scene. Used only by the last resort (issueLastResort.ts). */
  near?: true;
  /** Must not become the post's cover (coverFigures.ts). */
  coverUnfit?: true;
}

/** heading (trimmed) -> overlay-only photos judged for it. A shared accumulator, like attemptedUrlsByHeading. */
export type CreditedFallbackSink = Map<string, OverlayOnlyEntry[]>;

export const createCreditedFallbackSink = (): CreditedFallbackSink => new Map();

/** Keeps the candidate and its verdict data only - never the downloaded bytes. One entry per address. */
export function addOverlayOnly(sink: CreditedFallbackSink, heading: string, item: FetchedCandidate, near = false): void {
  const key = heading.trim();
  const list = sink.get(key) ?? [];
  if (list.some((entry) => entry.candidate.url === item.candidate.url)) return;
  sink.set(key, [...list, {
    candidate: { ...item.candidate, width: item.width, height: item.height },
    evidenceLevel: item.evidenceLevel, soloSubject: item.soloSubject,
    relevanceScore: item.relevanceScore, qualityScore: item.qualityScore, dhash: item.dhash, composition: item.composition,
    ...(item.panelPrint ? { panelPrint: item.panelPrint } : {}), ...(near ? { near: true as const } : {}), ...(item.coverUnfit ? { coverUnfit: true as const } : {}),
  }]);
}

/** The callback the vision gate calls per overlay-only photo; absent when the caller keeps no sink. */
export function overlayOnlyCollector(sink: CreditedFallbackSink | undefined, heading: string, near = false): ((item: FetchedCandidate) => void) | undefined {
  return sink ? (item) => addOverlayOnly(sink, heading, item, near) : undefined;
}

const score = (value?: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : -1);

/** Exported for the last resort. A source page is required to name the source; neither the photo nor its page may sit on a risky publisher. */
export function creditableEntry(entry: OverlayOnlyEntry): boolean {
  const { url, pageUrl } = entry.candidate;
  return /^https?:\/\//i.test(pageUrl ?? '') && !isRiskyPressUrl(url) && !isRiskyPressUrl(pageUrl);
}

const isCoverSlot = (title: string): boolean => /썸네일|대표\s*이미지/.test(title);

function scenePriority(entry: OverlayOnlyEntry): number {
  return entry.evidenceLevel === 'direct' ? 2 : entry.evidenceLevel === 'context' ? 1 : 0;
}

function pickCreditedPhoto(
  entries: readonly OverlayOnlyEntry[], placedUrls: ReadonlySet<string>, placedHashes: readonly bigint[],
  title: string, frames: readonly Composition[], panels: readonly PanelPrint[],
): OverlayOnlyEntry | undefined {
  const cover = isCoverSlot(title);
  const ranked = [...entries].sort((a, b) => scenePriority(b) - scenePriority(a)
    || (cover ? Number(b.soloSubject === true) - Number(a.soloSubject === true) : 0)
    || score(b.relevanceScore) - score(a.relevanceScore) || score(b.qualityScore) - score(a.qualityScore));
  const eligible = ranked.filter((entry) => !entry.near && creditableEntry(entry) && !placedUrls.has(entry.candidate.url)
    && !panels.some(panel => sharesPanel(panel, entry.panelPrint))
    && !(entry.dhash !== undefined && placedHashes.some((hash) => hammingDistance(hash, entry.dhash as bigint) <= SAME_PHOTO_DISTANCE)));
  return diversifyFrames(eligible,{hashes:placedHashes,frames})[0];
}

export interface CreditedFallbackOutcome {
  result: IssueHarnessResult;
  count: number;
  headings: string[];
}

/**
 * Give direct scenes first choice so a generic portrait cannot take a later section's interview. Never reuse an
 * address (or a re-post of a photo) already placed in this result, never one used for another heading here.
 * Headings with a clean photo are left alone. Returns the same result object when nothing was filled; never mutates it.
 * `placedHashes` are the hashes of the photos placed in the whole post (the run's phash registry).
 */
export function applyCreditedFallback(
  result: IssueHarnessResult,
  sink: CreditedFallbackSink | undefined,
  headings: readonly string[],
  placedHashes: readonly bigint[] = [],
  placedFrames: readonly Composition[] = [],
  placedPanels: readonly PanelPrint[] = [],
): CreditedFallbackOutcome {
  if (!sink || sink.size === 0) return { result, count: 0, headings: [] };
  const images = { ...result.images };
  const candidates = { ...result.candidates };
  const usedUrls = new Set(Object.values(result.images).flat());
  const usedHashes = [...placedHashes];
  const frames: Composition[] = [...placedFrames];
  const panels = [...placedPanels];
  const filled: string[] = [];
  const usable = (title: string) => (sink.get(title.trim()) ?? []).filter(entry => !entry.near && creditableEntry(entry));
  const priority = (title: string) => Math.max(0, ...usable(title).map(scenePriority));
  // Among equal scenes the cover chooses first (it decides whether the post is opened); then, as one photo often suits
  // two paragraphs, the one it was scored highest for.
  const fit = (title: string) => Math.max(-1, ...usable(title).filter(entry => scenePriority(entry) === priority(title)).map(entry => score(entry.relevanceScore)));
  for (const title of [...headings].sort((a, b) => priority(b) - priority(a) || Number(isCoverSlot(b)) - Number(isCoverSlot(a)) || fit(b) - fit(a))) {
    if ((images[title]?.length ?? 0) > 0) continue;
    const picked = pickCreditedPhoto(sink.get(title.trim()) ?? [], usedUrls, usedHashes, title, frames, panels);
    if (!picked) continue;
    const { url } = picked.candidate;
    usedUrls.add(url);
    if (picked.composition) frames.push(picked.composition);
    if (picked.panelPrint) panels.push(picked.panelPrint);
    if (picked.dhash !== undefined) usedHashes.push(picked.dhash);
    images[title] = [url];
    candidates[title] = [...(candidates[title] ?? []), {
      ...picked.candidate,
      ...(picked.evidenceLevel ? { evidenceLevel: picked.evidenceLevel } : {}),
      ...(picked.relevanceScore !== undefined ? { relevanceScore: picked.relevanceScore } : {}),
      ...(picked.qualityScore !== undefined ? { qualityScore: picked.qualityScore } : {}),
      creditedFallback: true,
    }];
    filled.push(title);
  }
  if (filled.length === 0) return { result, count: 0, headings: [] };
  return { result: { ...result, images, candidates, stats: { ...result.stats, creditedFallbacks: filled.length } }, count: filled.length, headings: [...new Set(headings)].filter(title => filled.includes(title)) };
}
