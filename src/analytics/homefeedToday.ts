// src/analytics/homefeedToday.ts
// [2026-12-28] "오늘의 홈판" — today's home-feed topics for the first screen, replacing the calendar nobody used.
//
// The site builds one small file on every deploy (leaderspro.kr/data/homefeed-app.json): topics measured as hot in the last
// two days, each split into up to three angles, with our own titles, search words and a writing guide per angle.
// This module only checks the shape. Anything unexpected is dropped, never guessed.

export const HOMEFEED_TODAY_URL = 'https://leaderspro.kr/data/homefeed-app.json';

export interface HomefeedTodayAngle {
  readonly kind: string;
  readonly why: string;
  readonly titles: readonly string[];
  readonly keyword: string;
  readonly photo: string;
  readonly guide: string;
}

export interface HomefeedTodayStory {
  readonly id: string;
  /** Tab on the first screen. */
  readonly group: string;
  /** Exact label of an option of #unified-article-type, or '' when unknown. */
  readonly field: string;
  /** 0 = picked by the board and under a day old, 1 = picked, 2 = fills a thin tab. */
  readonly tier: number;
  readonly publishedAt: string;
  readonly signs: readonly string[];
  readonly words: readonly string[];
  readonly seen: string;
  readonly angles: readonly HomefeedTodayAngle[];
}

export interface HomefeedToday {
  readonly generatedAt: string;
  readonly stories: readonly HomefeedTodayStory[];
}

/** The request box holds 2,000 characters and the chosen title goes in front of the guide. */
const GUIDE_MAX = 1800;
/** A topic older than this has cooled down. The saved copy can be days old when the PC was offline. */
export const HOMEFEED_TODAY_MAX_AGE_MS = 48 * 60 * 60 * 1000;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);

/** One line of plain text. The screen escapes it again; control characters and markup never belong here. */
function line(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return /[<>]|https?:|javascript:/i.test(text) ? '' : text.slice(0, max);
}
const lines = (value: unknown, count: number, max: number): string[] => (Array.isArray(value) ? value.map((item) => line(item, max)).filter(Boolean).slice(0, count) : []);

/** The keyword box splits on commas, so "1,400만원" would become two keywords. */
const keywordLine = (value: unknown): string => line(value, 60).replace(/(\d),(?=\d{3})/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();

function guideText(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim();
  return /https?:|<script/i.test(text) || text.length > GUIDE_MAX ? '' : text;
}

function parseAngle(raw: Record<string, unknown>): HomefeedTodayAngle | null {
  const angle = {
    kind: line(raw.kind, 12), why: line(raw.why, 100), titles: lines(raw.titles, 2, 80),
    keyword: keywordLine(raw.keyword), photo: line(raw.photo, 80), guide: guideText(raw.guide),
  };
  return angle.kind && angle.titles.length > 0 && angle.keyword && angle.guide ? angle : null;
}

function parseStory(raw: Record<string, unknown>): HomefeedTodayStory | null {
  const angles = records(raw.angles).map(parseAngle).filter((angle): angle is HomefeedTodayAngle => angle !== null).slice(0, 3);
  const publishedAt = line(raw.publishedAt, 40);
  const story = {
    id: line(raw.id, 120), group: line(raw.group, 20), field: line(raw.field, 20),
    tier: raw.tier === 0 || raw.tier === 1 ? raw.tier : 2,
    publishedAt, signs: lines(raw.signs, 3, 40), words: lines(raw.words, 3, 24), seen: line(raw.seen, 120), angles,
  };
  return story.id && story.group && story.seen && Number.isFinite(Date.parse(publishedAt)) && angles.length > 0 ? story : null;
}

/** null = not the file we know (an error page, another version). An empty list is a valid answer. */
export function parseHomefeedToday(raw: unknown, now: number = Date.now()): HomefeedToday | null {
  if (!isRecord(raw) || raw.schemaVersion !== 1 || !Array.isArray(raw.stories)) return null;
  const generatedAt = line(raw.generatedAt, 40);
  if (!Number.isFinite(Date.parse(generatedAt))) return null;
  const seen = new Set<string>();
  const stories = records(raw.stories).slice(0, 400).map(parseStory).filter((story): story is HomefeedTodayStory => {
    if (!story || seen.has(story.id) || now - Date.parse(story.publishedAt) > HOMEFEED_TODAY_MAX_AGE_MS) return false;
    seen.add(story.id);
    return true;
  });
  return { generatedAt, stories };
}
