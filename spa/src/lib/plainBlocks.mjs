/**
 * A plain-text notice as blocks: "■" lines are headings, "•" / "-" and "1." lines are lists, the rest are paragraphs
 * (lines written under each other stay together). The published page and the screen both draw from this.
 */

/** `[{ t:'h', x } | { t:'p', lines } | { t:'ul', items } | { t:'ol', start, items }]` */
export function plainBlocks(body) {
    const blocks = [];
    let open = null;
    const start = (block) => { blocks.push(block); open = block; };
    const add = (kind, field, value, extra = {}) => {
        if (open?.t !== kind) start({ t: kind, ...extra, [field]: [] });
        open[field].push(value);
    };
    for (const raw of String(body ?? '').split(/\r?\n/)) {
        const line = raw.trim();
        const bullet = /^[•\-]\s+(.+)$/.exec(line);
        const step = /^(\d{1,2})\.\s+(.+)$/.exec(line);
        if (!line) open = null;
        else if (bullet) add('ul', 'items', bullet[1]);
        else if (step) add('ol', 'items', step[2], { start: Number(step[1]) });
        else if (line.startsWith('■')) { blocks.push({ t: 'h', x: line.slice(1).trim() }); open = null; }
        else add('p', 'lines', line);
    }
    return blocks;
}
