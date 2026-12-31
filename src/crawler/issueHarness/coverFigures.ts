// src/crawler/issueHarness/coverFigures.ts
// [2026-12-31] A post about an electric-mat bill took another blogger's own number card as its cover: the card said
// 13,065 won, the post 19,980 won. The picture check now reports the amounts it can read and whether a blogger made the
// card; code, not the model's opinion, decides that such material never becomes the cover. Photos are not affected.

import type { IssueCollectPayload } from './types.js';

const UNITS: ReadonlyArray<readonly [string, number]> = [['조', 1e12], ['억', 1e8], ['만', 1e4]];
const SMALL: Readonly<Record<string, number>> = { 천: 1e3, 백: 1e2 };
const WON_RE = /(?<![\d.])((?:\d[\d,]*(?:\.\d+)?\s*[천백]?\s*[조억만]?\s*)+)원/g;
const PART_RE = /(\d[\d,]*(?:\.\d+)?)\s*([천백]?)\s*([조억만]?)/g;
const AMOUNT_MAX = 60;

/** "330만원" → 3300000, "1만 9,980원" → 19980. */
function wonOf(text: string): number {
  return [...text.matchAll(PART_RE)].reduce((sum, [, digits, small, unit]) =>
    sum + Number(digits.replace(/,/g, '')) * (SMALL[small] ?? 1) * (UNITS.find(([name]) => name === unit)?.[1] ?? 1), 0);
}

/** Every amount in won a text names, as plain numbers. */
export function wonAmounts(text: string): number[] {
  const found = [...String(text || '').matchAll(WON_RE)].map(match => Math.round(wonOf(match[1]))).filter(value => value > 0);
  return [...new Set(found)].slice(0, AMOUNT_MAX);
}

/** The amounts of the whole post: the cover speaks for all of it, not only for the introduction. */
export function articleAmounts(payload: Pick<IssueCollectPayload, 'title' | 'intro' | 'articleBody' | 'headings'>): number[] {
  return wonAmounts([payload.title, payload.intro, payload.articleBody, ...payload.headings.flatMap(heading => [heading.title, heading.body])].join('\n'));
}

/** Why this material must not be the cover; undefined for a photo and for a notice that agrees with the post. */
export function coverRefusal(verdict: Readonly<Record<string, unknown>>, ownAmounts: readonly number[] = []): string | undefined {
  if (verdict.isPhoto === true) return undefined;
  if (verdict.selfMade === true) return '다른 글쓴이가 만든 카드';
  const seen = (Array.isArray(verdict.amounts) ? verdict.amounts : []).flatMap(value => wonAmounts(String(value)));
  return ownAmounts.length > 0 && seen.length > 0 && !seen.some(value => ownAmounts.includes(value)) ? '글에 없는 금액이 적힌 자료' : undefined;
}
