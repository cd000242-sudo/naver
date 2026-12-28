import type { IssueCandidateImage } from './types.js';
import { filterIssueCandidates, isIssueBlockedUrl, normalizeIssueUrl } from './urlPolicy.js';
import { cohortCaptionRank, requestedCohort } from './programCohort.js';

/** Source captions can guide inspection, but can never approve a photo. */
export function prioritizeEpisodePhotos(pool: IssueCandidateImage[], topic: string, subject: string): IssueCandidateImage[] {
  const cohort = requestedCohort(topic);
  if (!cohort) return pool;
  return pool.map(candidate => ({
    candidate,
    rank: cohortCaptionRank(cohort, [candidate.caption, candidate.photoCaption].filter(Boolean).join(' '), subject),
  })).filter(entry => entry.rank >= 0).sort((a, b) =>
    b.rank - a.rank || Number(!!b.candidate.pageUrl) - Number(!!a.candidate.pageUrl)
    || (b.candidate.sourcePublishedAt || '').localeCompare(a.candidate.sourcePublishedAt || '')
  ).map(entry => entry.candidate);
}

/** Photos whose own source text names this season and this person. They go to the picture check even without the scene's words. */
export function sameSeasonPhotos(pool: IssueCandidateImage[], topic: string, subject: string): IssueCandidateImage[] {
  const cohort = requestedCohort(topic);
  if (!cohort || !subject) return [];
  return pool.filter(candidate => cohortCaptionRank(cohort, [candidate.caption, candidate.photoCaption].filter(Boolean).join(' '), subject) === 2);
}

/** Season topics only: the picture check may keep a verified broadcast still as the spare for an empty slot. */
export function withSameSeason(evident: IssueCandidateImage[], found: IssueCandidateImage[], topic: string, subject: string): IssueCandidateImage[] {
  return [...evident, ...sameSeasonPhotos(found, topic, subject).filter(photo => !evident.includes(photo))];
}

function articleBodyPhotos(pool: IssueCandidateImage[]): IssueCandidateImage[] {
  return pool.filter(candidate => candidate.sourceName === 'news-og' && candidate.articlePhotoKind === 'body'
    && typeof candidate.photoCaption === 'string' && candidate.photoCaption.trim());
}

function preferActualBodyRecords(pool: IssueCandidateImage[]): IssueCandidateImage[] {
  const originals = new Map<string, IssueCandidateImage>();
  const actualBodies = new Set(articleBodyPhotos(pool));
  for (const candidate of pool) {
    if (isIssueBlockedUrl(candidate.url)) continue;
    const key = normalizeIssueUrl(candidate.url);
    const existing = originals.get(key);
    if (!existing || (actualBodies.has(candidate) && !actualBodies.has(existing))) originals.set(key, candidate);
  }
  return [...originals.values()];
}

function pickBodyPhotos(pool: IssueCandidateImage[], limit: number, seenPages = new Set<string>()): IssueCandidateImage[] {
  const selected: IssueCandidateImage[] = [];
  for (const candidate of pool) {
    if (selected.length >= limit) break;
    if (!candidate.pageUrl || seenPages.has(candidate.pageUrl)) continue;
    seenPages.add(candidate.pageUrl);
    selected.push(candidate);
  }
  for (const candidate of pool) {
    if (selected.length >= limit) break;
    if (!selected.includes(candidate)) selected.push(candidate);
  }
  return selected;
}

/** Apply URL policy before a bounded pool gives every available source one seat. */
export function admitSourceDiverseCandidates(pool: IssueCandidateImage[], cap: number, reserveBodies = false): IssueCandidateImage[] {
  const limit = Number.isFinite(cap) ? Math.max(0, Math.floor(cap)) : 0;
  if (!limit) return [];
  const eligible = filterIssueCandidates(reserveBodies ? preferActualBodyRecords(pool) : pool, pool.length);
  const sources = new Set<string>();
  const selected = new Set<number>();
  for (let index = 0; index < eligible.length && selected.size < limit; index++) {
    if (sources.has(eligible[index].sourceName)) continue;
    sources.add(eligible[index].sourceName);
    selected.add(index);
  }
  // Otherwise an OG-only first news result could consume the sole news seat and
  // discard the body photos before the later vision-batch reservation can see them.
  if (reserveBodies) {
    for (const candidate of pickBodyPhotos(articleBodyPhotos(eligible), 2)) {
      if (selected.size >= limit) break;
      selected.add(eligible.indexOf(candidate));
    }
  }
  for (let index = 0; index < eligible.length && selected.size < limit; index++) selected.add(index);
  return eligible.filter((_, index) => selected.has(index));
}

/** Give at most two real article photos a chance at the end of the first vision batch.
 * Metadata only changes inspection order: it never certifies relevance or image roles.
 */
export function reserveArticleBodyCandidates(ordered: IssueCandidateImage[], windowSize: number): IssueCandidateImage[] {
  const seen = new Set<string>();
  const unique = ordered.filter(candidate => {
    const key = normalizeIssueUrl(candidate.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const size = Number.isFinite(windowSize) ? Math.max(0, Math.floor(windowSize)) : 0;
  if (!size || unique.length <= size) return unique;
  const bodyPhotos = articleBodyPhotos(unique.slice(size));
  const limit = Math.min(2, size);
  const pages = new Set(unique.slice(0, size).map(candidate => candidate.pageUrl).filter((page): page is string => Boolean(page)));
  const reserved = pickBodyPhotos(bodyPhotos, limit, pages);
  const remaining = unique.filter(candidate => !reserved.includes(candidate));
  const prefixLength = size - reserved.length;
  return [...remaining.slice(0, prefixLength), ...reserved, ...remaining.slice(prefixLength)];
}
