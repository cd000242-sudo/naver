/**
 * One sheet for our article and the posts on the first page (2026-12-30). Nobody knows what material a stranger's post was written from, so the
 * evaluator called every figure in it unsupported: 30 of 30 posts got 35 points for safety, an article without a single figure got 95, and an
 * article mended with prices and conditions fell from 89 to 65. Here a text stands for its own material. Whether our own figures are true is
 * checked against the real material while the article is written and mended, not on this sheet.
 */
import { evaluate, type EvaluationResult, type Mode } from '../content/qualityEvaluator.js';
import { extractSemiAutoHeadingsFromBody } from '../renderer/utils/semiAutoHeadingExtractor.js';

export interface ComparedText {
  readonly title: string;
  readonly body: string;
  readonly keyword: string;
  readonly mode: Mode;
  /** Read from the body when they are not given. */
  readonly headings?: ReadonlyArray<{ readonly title: string; readonly content: string }>;
}

export function evaluateForComparison({ title, body, keyword, mode, headings }: ComparedText): EvaluationResult {
  return evaluate({
    title, body, mode, primaryKeyword: keyword, rawText: '', groundingText: body, firstPartyEvidenceAvailable: true,
    headings: headings ?? extractSemiAutoHeadingsFromBody(body).map((heading) => ({ title: heading.title, content: heading.content })),
  });
}
