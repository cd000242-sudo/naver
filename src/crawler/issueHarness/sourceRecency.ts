import type { IssueCandidateImage } from './types.js';

/** A source publication date is not a photo capture date. Never infer one from filenames or URLs. */
export function normalizeSourcePublishedAt(value: unknown, now = Date.now()): string | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^(?:\d{4}-\d{2}-\d{2}(?:T|\s)|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s)/i.test(value))) return undefined;
  const timestamp = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(timestamp) && timestamp >= 0 && timestamp <= now + 86_400_000 ? new Date(timestamp).toISOString() : undefined;
}

export function sourcePublicationTime(candidate: IssueCandidateImage): number {
  if (!['news-api', 'article-meta', 'instagram-post'].includes(candidate.publicationDateSource || '')) return 0;
  const date = normalizeSourcePublishedAt(candidate.sourcePublishedAt);
  return date ? Date.parse(date) : 0;
}

/** Historical evidence must not lose to a newer, unrelated publication of equal visual quality. */
export function prefersRecentSources(body?: string): boolean {
  return !/(과거|회고|추억|당시|자료사진|자료 사진|지난\s*무대|예전\s*활동)/u.test(body || '');
}
