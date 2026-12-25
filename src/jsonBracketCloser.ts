/**
 * Close a JSON document whose only defect is missing trailing closers ("}" / "]").
 *
 * Model answers sometimes drop the outermost brace. The generic repair cascade in jsonParser
 * rewrites commas before it balances brackets and corrupts compact keys, so this narrow pass
 * runs first: it scans string-aware, and only appends the closers the open stack still needs.
 *
 * Returns null when nothing is missing, when the text ends inside a string (a real truncation),
 * or when a closer does not match its opener — those cases stay with the generic repairs.
 */
export function closeUnbalancedJson(text: string): string | null {
  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (const ch of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') {
      if (stack.pop() !== ch) return null;
    }
  }

  if (inString || stack.length === 0) return null;
  const body = text.trimEnd().replace(/,$/, '');
  return body + stack.reverse().join('');
}

/**
 * Remove a "}" typed once too often between the elements of a list: `[{…}},{…}]` (2026-12-25, a real answer).
 *
 * Only that shape is touched — a "}" right after "}" while a list is still open, with the next element or the end of the
 * list behind it. Anything else that does not match returns null and stays with the generic repairs.
 */
export function dropStrayClosers(text: string): string | null {
  const stack: string[] = [];
  const dropped: number[] = [];
  let inString = false;
  let escaped = false;
  let previous = '';

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (/\s/.test(ch)) continue;
    if (ch === '"') inString = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') {
      const open = stack[stack.length - 1];
      if (open === ch) stack.pop();
      else if (ch === '}' && open === ']' && previous === '}' && /^\s*(?:,\s*\{|\])/.test(text.slice(i + 1, i + 80))) {
        dropped.push(i);
        continue;
      } else return null;
    }
    previous = ch;
  }

  if (inString || stack.length > 0 || dropped.length === 0) return null;
  return dropped.reduceRight((out, i) => out.slice(0, i) + out.slice(i + 1), text);
}
