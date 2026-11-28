/**
 * [2026-11-29] Pull quotes for the modern article format.
 *
 * A paragraph block that is nothing but one short quoted remark ("“내 얼굴이 왜 이래?”") goes into
 * NAVER's quotation 1 block instead of the body paste. Only whole blocks are cut out, so pasting the
 * remaining text pieces yields the same visible text as pasting the section at once — the editor
 * commit boundary compares exactly that. Anything that could change the paste result (Q/A numbering,
 * the table-reference fallback table) keeps the section in one piece.
 */
import { normalizeEditorSubtitleText } from './editorWriterTextSemantics.js';
import {
  buildMobileRichHtml,
  pickSoftHeadingTheme,
  pickSoftHighlightTheme,
  pickSoftTableTheme,
} from './richTextPaste.js';

export interface PullQuoteSegment {
  readonly kind: 'text' | 'quote';
  readonly text: string;
}

const PULL_QUOTE_RE = /^(?:“[^“”\n]{2,40}”|"[^"\n]{2,40}")$/;
const QA_LINE_RE = /^\s*[QA]\s*\d*\s*[.:]/im;
const TABLE_REFERENCE_CUE_RE = /(?:아래\s*표|표로\s*정리|표를\s*(?:보|참고)|표에서|비교표)/;

const collapse = (value: string): string => value.replace(/\s+/g, ' ').trim();

export function isPullQuoteLine(line: string): boolean {
  return PULL_QUOTE_RE.test(String(line ?? '').trim());
}

/** The quote is typed as-is, so it must survive the paste normaliser and the subtitle normaliser unchanged. */
function typesUnchanged(line: string): boolean {
  const fixed = () => 0;
  const plain = buildMobileRichHtml(line, {
    highlight: false,
    tableTheme: pickSoftTableTheme(fixed),
    highlightTheme: pickSoftHighlightTheme(fixed),
    headingTheme: pickSoftHeadingTheme(fixed),
  }).plainText;
  return collapse(plain) === collapse(line) && collapse(normalizeEditorSubtitleText(line)) === collapse(line);
}

export function splitPullQuoteSegments(text: string, budget: number): PullQuoteSegment[] {
  const source = String(text ?? '');
  const whole: PullQuoteSegment[] = [{ kind: 'text', text: source }];
  if (budget <= 0 || QA_LINE_RE.test(source) || TABLE_REFERENCE_CUE_RE.test(source)) return whole;

  const blocks = source.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  const segments: PullQuoteSegment[] = [];
  let pending: string[] = [];
  let left = budget;
  const flush = () => {
    if (pending.length > 0) segments.push({ kind: 'text', text: pending.join('\n\n') });
    pending = [];
  };

  for (const block of blocks) {
    if (left > 0 && !block.includes('\n') && isPullQuoteLine(block) && typesUnchanged(block)) {
      flush();
      segments.push({ kind: 'quote', text: block });
      left -= 1;
    } else {
      pending = [...pending, block];
    }
  }
  flush();
  return segments.some((segment) => segment.kind === 'quote') ? segments : whole;
}
