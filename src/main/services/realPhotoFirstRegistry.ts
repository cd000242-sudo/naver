/**
 * [2026-12-01] Remembers which recently generated posts are issue · entertainment · sports, so the image request that
 * follows (renderer full auto, continuous, multi-account queue, single post) can be matched to its post in main.
 * Image requests carry the post title and heading texts, not the category, so the post is found by its title or,
 * when the title was edited, by one of its headings. No match = today's behaviour.
 */
import type { RealPhotoField } from '../../image/realPhotoFirst/realPhotoField.js';

interface RealPhotoEntry {
  readonly key: string;
  readonly title: string;
  readonly headings: readonly string[];
  readonly field: RealPhotoField | null;
}

const MAX_ENTRIES = 40;
let realPhotoEntries: readonly RealPhotoEntry[] = [];
let realPhotoTried: ReadonlyMap<string, ReadonlySet<string>> = new Map();
let realPhotoNoticed: ReadonlySet<string> = new Set();
let realPhotoSequence = 0;

const normalize = (value: unknown): string => String(value ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim();

export function rememberRealPhotoField(input: { title: string; headings: readonly string[]; field: RealPhotoField | null }): string {
  realPhotoSequence += 1;
  const key = `post-${realPhotoSequence}`;
  const entry: RealPhotoEntry = Object.freeze({
    key, title: normalize(input.title), headings: Object.freeze(input.headings.map(normalize).filter(Boolean)), field: input.field,
  });
  const kept = [entry, ...realPhotoEntries].slice(0, MAX_ENTRIES);
  const keptKeys = new Set(kept.map(item => item.key));
  realPhotoEntries = kept;
  realPhotoTried = new Map([...realPhotoTried].filter(([entryKey]) => keptKeys.has(entryKey)));
  realPhotoNoticed = new Set([...realPhotoNoticed].filter(entryKey => keptKeys.has(entryKey)));
  return key;
}

export function lookupRealPhotoField(request: { title?: string; headings: readonly string[] }): { key: string; field: RealPhotoField | null } | undefined {
  const title = normalize(request.title);
  const headings = new Set(request.headings.map(normalize).filter(Boolean));
  const found = (title ? realPhotoEntries.find(entry => entry.title === title) : undefined)
    || realPhotoEntries.find(entry => entry.headings.some(heading => headings.has(heading)));
  return found ? { key: found.key, field: found.field } : undefined;
}

export function markRealPhotoAttempted(key: string, headings: readonly string[]): void {
  const next = new Set([...(realPhotoTried.get(key) || []), ...headings.map(normalize)]);
  realPhotoTried = new Map([...realPhotoTried, [key, next]]);
}

/** Headings already searched for this post: a retry of one slot does not search again (it already found nothing). */
export function realPhotoAttempted(key: string): ReadonlySet<string> {
  return realPhotoTried.get(key) || new Set();
}

/** True the first time only, so the "no consent" notice is written once per post. */
export function realPhotoNoticeOnce(key: string): boolean {
  if (realPhotoNoticed.has(key)) return false;
  realPhotoNoticed = new Set([...realPhotoNoticed, key]);
  return true;
}

export function clearRealPhotoFields(): void {
  realPhotoEntries = [];
  realPhotoTried = new Map();
  realPhotoNoticed = new Set();
}
