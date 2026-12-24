/**
 * Remembers what Naver already answered, so the hourly round does not ask the same words again.
 *
 * Why (2026-12-24): the blog search allows 25,000 lookups a day. About 700 words were asked again every hour, the limit was
 * gone by the evening, and every board that needs a post count came out empty until midnight.
 * The file lives outside the repository data (.cache/, kept between runs by actions/cache). A missing or broken file is an empty memory.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const KEEP_MS = 3 * 86_400_000;
const MAX_ENTRIES = 12_000;

function readEntries(file) {
  if (!existsSync(file)) return [];
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    return Object.entries(saved.entries || {}).filter(([, entry]) => Array.isArray(entry) && Number.isFinite(entry[0]));
  } catch { return []; }
}

export function openMeasureCache(file) {
  const entries = new Map(readEntries(file));
  return {
    size: () => entries.size,
    /** The remembered value, or undefined when it was never measured or is older than maxAgeMs. */
    get(key, maxAgeMs, now = Date.now()) {
      const entry = entries.get(key);
      return entry && now - entry[0] <= maxAgeMs ? entry[1] : undefined;
    },
    set(key, value, now = Date.now()) { entries.set(key, [now, value]); },
    save(now = Date.now()) {
      const kept = [...entries].filter(([, [at]]) => now - at <= KEEP_MS).sort((a, b) => b[1][0] - a[1][0]).slice(0, MAX_ENTRIES);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ entries: Object.fromEntries(kept) }));
      return kept.length;
    },
  };
}
