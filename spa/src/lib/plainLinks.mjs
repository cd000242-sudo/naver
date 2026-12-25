// Addresses inside a plain-text notice (written by the operator) become links; every other character stays text.
import { safeHref } from './communityRich.mjs';

const ADDRESS = /https:\/\/[^\s<>"'()\[\]]+/g;
const TAIL = /[.,;:!?…·」』]+$/u;

/** `[{ x }, { x, href }, …]` in reading order; joined, the `x` parts are exactly the given text. */
export function splitLinks(text) {
    const source = String(text ?? '');
    const parts = [];
    let from = 0;
    for (const match of source.matchAll(ADDRESS)) {
        const x = match[0].replace(TAIL, '');
        const href = safeHref(x);
        if (!href) continue;
        if (match.index > from) parts.push({ x: source.slice(from, match.index) });
        parts.push({ x, href });
        from = match.index + x.length;
    }
    if (from < source.length) parts.push({ x: source.slice(from) });
    return parts;
}
