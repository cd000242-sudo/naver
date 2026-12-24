/*
 * Reads the direction written for a benchmark card (2026-12-24).
 *
 * The guide job writes three sentences: (1) whether search or the home feed is the target, (2) the angle other posts left
 * open, (3) why a reader would keep it. Measured on 1,140 directions: 1,131 open with sentence (1), an internal remark that
 * helps nobody write. It is taken out of the text and kept as a flag, and "벤치마크" (our own word) becomes "다른 글".
 */
export interface Direction {
    /** The strongest contrast named in the opening remark, when it quotes one. */
    hook: string;
    angle: string;
    reader: string;
    /** The job judged that people look this subject up rather than meet it on the home feed. */
    searchFirst: boolean;
}

const HOME = /홈판을 (?:우선 |먼저 |주력|노)|홈판이 (?:맞|낫|주력|먼저)|홈판으로|홈판형|홈판 (?:후킹|피드|쪽)|검색보다|병행|함께 노|홈판도/;
const SEARCH = /검색형|검색을 (?:우선 |먼저 )?노|검색 유입|홈판보다|검색에 맞|검색이 맞/;
const REMARK = /자동완성|검색|홈판/;

const plain = (text: string) => text
    .replace(/벤치마크(?:는|은)/g, '다른 글은').replace(/벤치마크(?:가|이)(?=\s)/g, '다른 글이')
    .replace(/벤치마크(?:를|을)/g, '다른 글을').replace(/벤치마크(?:와|과)/g, '다른 글과')
    .replace(/벤치마크/g, '다른 글').trim();

export function readDirection(text: string): Direction {
    const parts = text.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
    const remark = parts.length > 1 && REMARK.test(parts[0]) ? parts[0] : '';
    const rest = (remark ? parts.slice(1) : parts).map(plain);
    const searchFirst = !!remark && SEARCH.test(remark) && !HOME.test(remark);
    // "'최화정이 쓴 모자가 4만 원대 자라'라는 반전" — a quoted phrase with a space is a scene; '퀴즈·문제·뜻' is a list of search words.
    const quoted = remark && !searchFirst ? [...remark.matchAll(/['‘]([^'’]{8,44})['’]/g)].map((m) => m[1].trim()) : [];
    const hook = quoted.find((q) => /\s/.test(q) && !/[·,]/.test(q)) ?? '';
    return { hook, angle: rest[0] ?? '', reader: rest.slice(1).join(' '), searchFirst };
}
