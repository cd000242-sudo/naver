// src/analytics/lewordBriefRequest.ts
// [2026-11-27] Turn a LEWORD brief's writing guide into the sectioned request text that
// src/contentRequestSections.ts (parseRequestSections) already reads, so picking a brief in the
// app no longer drops the guide the owner used to paste by hand. Pure functions, no electron imports.

export interface LewordBriefGuide {
  direction: string;
  readerQuestion: string;
  /** Strict: must appear word for word (the adherence check fails without it). Only the core keyword. */
  targets: string[];
  /** Soft: long-tail phrases shown as a hint in the direction part, never checked word for word. */
  relatedSearches?: string[];
  mustInclude: string[];
  mustAvoid: string[];
}

/** The textarea allows 2000; keep headroom for what the user may append. */
export const LEWORD_REQUEST_MAX_CHARS = 1800;

const MAX_RELATED_SEARCHES = 3;
const MAX_MUST_INCLUDE = 6;
const MAX_AVOID = 5;
const MIN_MUST_INCLUDE = 2;
const MIN_AVOID = 1;
const LAST_RESORT_ITEM_CHARS = 200;

function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s*[\r\n]+\s*/g, ' ').trim() : '';
}

function cleanList(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(clean).filter(Boolean).slice(0, max);
}

/** Reads the guide fields of one topic-briefs.json row. Null when it has nothing to say. Never throws. */
export function parseBriefGuide(row: unknown): LewordBriefGuide | null {
  if (!row || typeof row !== 'object') return null;
  const brief = row as Record<string, unknown>;
  const guideRaw = brief.writingGuide;
  const guide = guideRaw && typeof guideRaw === 'object' ? guideRaw as Record<string, unknown> : {};

  const direction = clean(guide.direction);
  const mustInclude = cleanList(guide.mustInclude, MAX_MUST_INCLUDE);
  const mustAvoid = cleanList(guide.avoid, MAX_AVOID);
  if (!direction && mustInclude.length === 0 && mustAvoid.length === 0) return null;

  // " · " separates targets on one line, so a target must not contain it.
  const candidates = [clean(brief.coreKeyword), ...cleanList(brief.keywords, Number.MAX_SAFE_INTEGER)]
    .map((t) => t.replace(/\s+·\s+/g, ' ')).filter(Boolean);
  // A strict target that is missing from the post fails the adherence check, and on a paid engine that is one more
  // full generation. A synthesized long-tail phrase ("곡우 누적 유효 재생수") cannot be forced into a sentence, so only
  // the core keyword is strict.
  const [core, ...rest] = [...new Set(candidates)];
  return {
    direction,
    readerQuestion: clean(brief.primaryIntent),
    targets: core ? [core] : [],
    relatedSearches: rest.slice(0, MAX_RELATED_SEARCHES),
    mustInclude,
    mustAvoid,
  };
}

function renderLines(g: LewordBriefGuide): string {
  const lines: string[] = [];
  if (g.direction) {
    lines.push(`이렇게 쓰세요: ${g.direction}`);
    if (g.readerQuestion) lines.push(`독자가 궁금한 것: ${g.readerQuestion}`);
  } else if (g.readerQuestion) {
    // Keep the direction header on line one so the parser files the question under "direction".
    lines.push(`이렇게 쓰세요: 독자가 궁금한 것 — ${g.readerQuestion}`);
  }
  // Lines before the next header belong to the direction part, which is read by the model but not checked word for word.
  if (lines.length > 0 && g.relatedSearches?.length) lines.push(`같이 찾는 말(자연스러운 자리에만): ${g.relatedSearches.join(' · ')}`);
  if (g.targets.length) lines.push(`노릴 검색어: ${g.targets.join(' · ')}`);
  if (g.mustInclude.length) lines.push('반드시 들어갈 내용:', ...g.mustInclude.map((item) => `- ${item}`));
  if (g.mustAvoid.length) lines.push('넣지 않을 내용:', ...g.mustAvoid.map((item) => `- ${item}`));
  return lines.join('\n');
}

function ellipsize(text: string, keep: number): string {
  return `${text.slice(0, Math.max(0, keep)).trimEnd()}…`;
}

/** Cuts the headline text (direction, or the reader question that stands in for it) by `overflow` chars. */
function cutHeadline(g: LewordBriefGuide, overflow: number): LewordBriefGuide {
  const useDirection = g.direction.length > 0;
  const source = useDirection ? g.direction : g.readerQuestion;
  const keep = source.length - overflow - 1;
  if (keep < 1) return g;
  return useDirection ? { ...g, direction: ellipsize(source, keep) } : { ...g, readerQuestion: ellipsize(source, keep) };
}

function shortenItems(g: LewordBriefGuide): LewordBriefGuide {
  const shorten = (item: string) => (item.length > LAST_RESORT_ITEM_CHARS ? ellipsize(item, LAST_RESORT_ITEM_CHARS - 1) : item);
  return { ...g, mustInclude: g.mustInclude.map(shorten), mustAvoid: g.mustAvoid.map(shorten) };
}

/**
 * Renders the guide in the app's sectioned request format. Over the cap, it drops the tail of
 * must-include (keeping two), then the tail of avoid (keeping one), then cuts the direction text
 * with an ellipsis. Header lines are never cut. Only when the kept items alone are huge does it
 * shorten the items themselves, so the cap always holds for sane input.
 */
export function buildLewordRequestText(guide: LewordBriefGuide): string {
  let g: LewordBriefGuide = { ...guide };
  let text = renderLines(g);
  const apply = (next: LewordBriefGuide): void => { g = next; text = renderLines(g); };
  const over = (): boolean => text.length > LEWORD_REQUEST_MAX_CHARS;

  while (over() && g.mustInclude.length > MIN_MUST_INCLUDE) apply({ ...g, mustInclude: g.mustInclude.slice(0, -1) });
  while (over() && g.mustAvoid.length > MIN_AVOID) apply({ ...g, mustAvoid: g.mustAvoid.slice(0, -1) });
  if (over()) apply(cutHeadline(g, text.length - LEWORD_REQUEST_MAX_CHARS));
  if (over()) apply(shortenItems(g));
  if (over()) apply(cutHeadline(g, text.length - LEWORD_REQUEST_MAX_CHARS));
  return text;
}
