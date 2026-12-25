/**
 * Finding a heading inside the body text (2026-12-26).
 *
 * The body carries its headings as plain lines, and code cut the sections at the first place the words appeared. A heading made of
 * words the article also says ("걱정되는 점 하나" inside a sentence of the section before) then cut that section in the middle.
 * A line that holds nothing but the heading wins; the first place is only the fallback for bodies that run them together.
 * When an earlier section also says the very same line, the one followed by the section's own first words is the heading, then the
 * one that stands after a blank line.
 */
const BEFORE = /^[ \t]*(?:#{1,6}[ \t]+)?(?:\d{1,2}[ \t]*[).:：-][ \t]*)?(?:\*\*|__)?[ \t]*$/;
const AFTER = /^[ \t]*(?:\*\*|__)?[ \t]*(?:[:：]|\r?$)/;

const firstLineOf = (text: unknown): string => String(text ?? '').split('\n').map((line) => line.trim()).find(Boolean) ?? '';

/** Start of the heading's words where they stand on a line of their own, at or after `from`; -1 when no line does. */
export function findHeadingLine(text: string, title: string, from = 0, content?: unknown): number {
  if (!title) return -1;
  const lines: number[] = [];
  for (let at = text.indexOf(title, from); at >= 0; at = text.indexOf(title, at + title.length)) {
    const lineStart = text.lastIndexOf('\n', at - 1) + 1;
    const lineEnd = text.indexOf('\n', at);
    if (BEFORE.test(text.slice(lineStart, at)) && AFTER.test(text.slice(at + title.length, lineEnd < 0 ? text.length : lineEnd))) lines.push(at);
  }
  if (lines.length < 2) return lines[0] ?? -1;
  const opening = firstLineOf(content);
  const followed = opening ? lines.find((at) => firstLineOf(text.slice(at + title.length).replace(/^[*_\s:：]+/, '')).startsWith(opening)) : undefined;
  return followed ?? lines.find((at) => /(?:^|\n[ \t]*\r?\n)[^\n]*$/.test(text.slice(0, at))) ?? lines[0] ?? -1;
}

/** The heading's own line, else the first place its words appear, else -1. */
export function findHeadingTitle(text: string, title: string, from = 0, content?: unknown): number {
  const line = findHeadingLine(text, title, from, content);
  return line >= 0 || !title ? line : text.indexOf(title, from);
}
