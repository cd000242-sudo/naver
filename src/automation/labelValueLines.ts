/**
 * [2026-12-17] "label : value" fact lines.
 *
 * Owner's screen: a summary written as
 *   지원 금액 : 1인당 10만 원
 *   대상 : ...
 * was pasted with a blank paragraph between every line, because each line counted as its own paragraph. A run of two
 * or more such lines is one summary: the lines stay together and only the run as a whole is set apart.
 */

// Inlined into the renderer bundle (copy-static): one shared scope, so every top-level name carries the labelValue prefix.
const LABEL_VALUE_MAX_LABEL_CHARS = 18;
const LABEL_VALUE_MAX_LINE_CHARS = 140;
// Block syntax handled elsewhere: headings, quotes, tables, bullets, numbered items, [photo n: ...] slots.
const LABEL_VALUE_BLOCK_SYNTAX = /^(?:[#>|\[]|[-*+•]\s|\d+[.)]\s)/u;
const LABEL_VALUE_QA_LABEL = /^(?:Q\s*\d*|A\s*\d*|질문\s*\d*|답변\s*\d*)$/i;
const LABEL_VALUE_SENTENCE_MARK = /[.?!。？！…]/u;

/** True for a short "label : value" line. The colon must be followed by a space, so times and links never match. */
export function isLabelValueLine(line: string): boolean {
  const text = String(line ?? '').trim();
  if (!text || text.length > LABEL_VALUE_MAX_LINE_CHARS || LABEL_VALUE_BLOCK_SYNTAX.test(text)) return false;
  const match = text.match(/^([^:：∶]+?)\s?[:：∶]\s+\S/u);
  if (!match) return false;
  const label = match[1].trim();
  if (!label || label.length > LABEL_VALUE_MAX_LABEL_CHARS) return false;
  return !LABEL_VALUE_SENTENCE_MARK.test(label) && !LABEL_VALUE_QA_LABEL.test(label);
}

/** Removes the blank lines that sit between two consecutive fact lines. Everything else is returned unchanged. */
export function tightenLabelValueRuns(text: string): string {
  const out: string[] = [];
  let lastFactIndex = -1; // index in `out` of the last fact line, while only blank lines followed it
  for (const line of String(text ?? '').split('\n')) {
    if (!line.trim()) {
      out.push(line);
      continue;
    }
    const isFact = isLabelValueLine(line);
    if (isFact && lastFactIndex >= 0) out.length = lastFactIndex + 1;
    out.push(line);
    lastFactIndex = isFact ? out.length - 1 : -1;
  }
  return out.join('\n');
}

/** Joins each run of two or more consecutive fact lines into one entry with "\n" breaks. A new array is returned. */
export function mergeLabelValueRuns(lines: readonly string[]): string[] {
  const merged: string[] = [];
  let run: string[] = [];
  const flush = (): void => {
    if (run.length > 0) merged.push(run.join('\n'));
    run = [];
  };
  for (const line of lines) {
    if (isLabelValueLine(line)) {
      run = [...run, line];
      continue;
    }
    flush();
    merged.push(line);
  }
  flush();
  return merged;
}
