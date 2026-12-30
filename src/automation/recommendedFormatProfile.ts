/**
 * [2026-12-01] "추천 서식" profile: the format most posts on the NAVER home feed use right now.
 *
 * This file is meant to be swapped by the daily measurement — change the values and the date below, nothing
 * else. The editor reads every switch from this one constant (articleBodyStyle.ts builds the per-post plan
 * from it), so no value lives anywhere else in the code.
 *
 * Only values the editor can already type are allowed:
 *   subheading: 'quotation-line'    NAVER quotation 2 (vertical line) — the classic subheading route
 *               'quotation-default' NAVER quotation 1 (quote marks) — the route the pull quote uses
 *               'styled-text'       coloured bold paragraph — the new format's subheading route
 *   emphasis:   'none'              no pastel highlight, no coloured phrase, no bold keyword
 *               'bold'              the primary keyword bold only (the new format's keyword-bold route)
 *               'highlight'         the classic pastel highlight
 *   closingQuestionColor needs the coloured-phrase paste route, which replaces pastel highlights, so it is
 *   ignored when emphasis is 'highlight'.
 *
 * alignment is recorded only: the app centres paragraphs by the owner's decision (paragraphAlign.ts). bodyFontSize is applied to the introduction,
 * the section bodies and the conclusion; it must be a size the NAVER editor offers (11/13/15/16/19/24/28/30).
 * bodyTextColor is applied to the pasted body paragraphs and the blank lines between them: 'default' = the editor's
 * own text colour, or '#rrggbb'. Any other value reads as the app's old brown (resolveBodyTextColor below).
 */

export type RecommendedSubheading = 'quotation-line' | 'quotation-default' | 'styled-text';
export type RecommendedEmphasis = 'none' | 'bold' | 'highlight';

export interface RecommendedFormatProfile {
  /** Date of the measurement these values come from (YYYY-MM-DD). */
  readonly measuredOn: string;
  /** Posts measured: the last 3 days and the last 7 days of home-feed posts. */
  readonly sampleSize: { readonly last3Days: number; readonly last7Days: number };
  readonly subheading: RecommendedSubheading;
  readonly emphasis: RecommendedEmphasis;
  /** A divider between the introduction / sections and the next subheading. */
  readonly divider: boolean;
  /** The reader question that ends the post in the accent colour. */
  readonly closingQuestionColor: boolean;
  /** A one-line remark lifted into a quotation 1 block. */
  readonly pullQuote: boolean;
  /** Recorded only (not applied). */
  readonly alignment: 'left';
  /** Body text size in px (applied). */
  readonly bodyFontSize: number;
  /** Body text colour (applied): 'default' (the editor's own colour) or '#rrggbb'. */
  readonly bodyTextColor: string;
}

/** What a post is pasted with: 'legacy' = the app's old brown, 'default' = the editor's own colour, or '#rrggbb'. */
export type BodyTextColor = 'legacy' | 'default' | `#${string}`;

/** 'default' and '#rrggbb' pass (hex lower-cased); anything else, a malformed profile value included, is 'legacy'. */
export function resolveBodyTextColor(value: unknown): BodyTextColor {
  if (value === 'default') return 'default';
  if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase() as BodyTextColor;
  return 'legacy';
}

export const RECOMMENDED_FORMAT_PROFILE: RecommendedFormatProfile = Object.freeze({
  measuredOn: '2026-12-01',
  sampleSize: Object.freeze({ last3Days: 261, last7Days: 300 }),
  subheading: 'quotation-line',
  emphasis: 'none',
  divider: false,
  closingQuestionColor: false,
  pullQuote: false,
  alignment: 'left',
  bodyFontSize: 16,
  bodyTextColor: 'default',
});
