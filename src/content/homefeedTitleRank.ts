// src/content/homefeedTitleRank.ts
//
// [2026-12-08 owner] "제목이 아직도 별로야 … 사람들이 어떻게든 클릭할 수밖에 없게 만들어야지."
//
// How the homefeed picks between title candidates. The 0~100 quality score is capped, and three candidates written
// to the new hook rules all scored 100 — so the picker could not tell a quote hook from a plain summary and left
// the model's own (usually blander) selectedTitle in place. The visible 0~100 score keeps its meaning (other code
// reads it); only the ORDER used to choose changes, for the homefeed only:
//   1. fewer gate issues  2. no empty exclamation (충격 · 경악 · 대박 …)  3. more of what makes people press (titlePress/titlePressScore.ts)
//   4. more hook devices  5. higher uncapped raw score
// [2026-12-31] Step 3 is new: on 610 stories the order without it put the title that rose ahead of its rivals 58 times in a hundred
// (a tie counts half), with it 64.
// A tie keeps the model's selectedTitle. A quote (double or single) that is not in the source or the body is not a
// device at all: selectBestTitleCandidate drops such candidates before ranking (see isHomefeedQuoteGrounded).

import { computeHomefeedTitleGateIssues } from './homefeedTitleGate.js';
import { countHomefeedTitleHookSignals, extractHomefeedDoubleQuotes, isConcealedIdentityPhrase } from './homefeedTitleHookFloor.js';
import { PRESS_CLEAR_GAIN, scoreTitlePress } from './titlePress/titlePressScore.js';

export interface HomefeedTitleRank {
  /** How many gate items the title misses (width, hook floor, quote use, keyword, ...). Fewer is better. */
  readonly gateIssues: number;
  /** The gate flags an empty exclamation ("과장·클릭베이트"). Among titles with the same number of gate issues it ranks last. */
  readonly hype: boolean;
  /** What makes people press, as far as letters show it (titlePressScore.ts). More is better. */
  readonly press: number;
  /** How many hook devices the title carries. More is better. */
  readonly hooks: number;
  /** Uncapped quality score — only separates titles that tie on the first two. */
  readonly rawScore: number;
}

/** On a structural tie, a candidate must beat the selected title by this much raw score (same bar as the 0~100 swap). */
export const RAW_SCORE_SWAP_MIN_GAIN = 8;

const HYPE_ISSUE = /과장·클릭베이트/;

export function rankHomefeedTitle(title: string, keyword: string | undefined, rawScore: number): HomefeedTitleRank {
  const issues = computeHomefeedTitleGateIssues(title, keyword);
  return {
    gateIssues: issues.length,
    hype: issues.some((issue) => HYPE_ISSUE.test(issue)),
    press: scoreTitlePress(title),
    hooks: countHomefeedTitleHookSignals(title),
    rawScore,
  };
}

/** Positive when `a` ranks ahead of `b`; zero on an exact tie. */
export function compareHomefeedTitleRank(a: HomefeedTitleRank, b: HomefeedTitleRank): number {
  if (a.gateIssues !== b.gateIssues) return b.gateIssues - a.gateIssues;
  if (a.hype !== b.hype) return a.hype ? -1 : 1;
  if (a.press !== b.press) return a.press - b.press;
  if (a.hooks !== b.hooks) return a.hooks - b.hooks;
  return a.rawScore - b.rawScore;
}

/** True when the structure differs (gate issues, empty exclamation, a clear gap in press or hook devices), i.e. the win is not just a score gap. */
export function differsInStructure(a: HomefeedTitleRank, b: HomefeedTitleRank): boolean {
  return a.gateIssues !== b.gateIssues || a.hype !== b.hype || Math.abs(a.press - b.press) >= PRESS_CLEAR_GAIN || a.hooks !== b.hooks;
}

/**
 * Whether `candidate` should replace the model's `current` pick.
 * A structural win (fewer gate issues, or the same with more devices) swaps at once; a raw-score win needs the gap.
 */
export function isClearlyBetterRank(candidate: HomefeedTitleRank, current: HomefeedTitleRank): boolean {
  if (candidate.gateIssues !== current.gateIssues) return candidate.gateIssues < current.gateIssues;
  if (candidate.hype !== current.hype) return !candidate.hype;
  if (Math.abs(candidate.press - current.press) >= PRESS_CLEAR_GAIN) return candidate.press > current.press;
  if (candidate.hooks !== current.hooks) return candidate.hooks > current.hooks;
  return candidate.rawScore - current.rawScore >= RAW_SCORE_SWAP_MIN_GAIN;
}

function normalizeForQuoteMatch(text: unknown): string {
  return String(text ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** Single-quoted spans. A quote mark between letters is an apostrophe ("Don't", "Let's"), not the start of a span. */
function extractSingleQuoted(title: string): string[] {
  const pattern = /(?<![\p{L}\p{N}])[‘']([^‘’']{1,200})[’'](?![\p{L}\p{N}])/gu;
  return Array.from(String(title || '').matchAll(pattern), (m) => m[1].trim()).filter(Boolean);
}

/**
 * False when a title carries a quoted fragment that appears in none of the given materials (the collected source,
 * the written body). Whitespace, punctuation and quote style are ignored. A quote nobody said is invention, not a
 * hook, so the picker must not count it as a device. A single-quoted span follows the same rule, except when the
 * whole span is a concealed-identity word ('이것', '그 사람') — that hides a name and asserts nothing.
 * With no quote, or no material at all, the answer cannot be "ungrounded" and is true.
 */
export function isHomefeedQuoteGrounded(title: string, materials: readonly (string | null | undefined)[]): boolean {
  const emphasis = extractSingleQuoted(title).filter((span) => !isConcealedIdentityPhrase(span));
  const quotes = [...extractHomefeedDoubleQuotes(title), ...emphasis].map(normalizeForQuoteMatch).filter(Boolean);
  if (quotes.length === 0) return true;
  const sources = materials.map(normalizeForQuoteMatch).filter(Boolean);
  if (sources.length === 0) return true;
  return quotes.every((quote) => sources.some((source) => source.includes(quote)));
}
