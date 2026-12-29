/**
 * "Is this word worth a post?" in one sentence, from what was measured and nothing else.
 *
 * The limits are the ones the tables already used: searches ÷ posts of 1 and 0.1, and 8 of the first 10 titles carrying
 * the word (FRONTAL_SATURATION). Nothing here promises a rank; a word that could not be measured gets no verdict.
 */
import { FRONTAL_SATURATION, frontalCount } from './expansionTier';

export type Standing = 'open' | 'narrow' | 'hard' | 'quiet' | 'unknown';

/** Under this many searches a month even the first place brings nobody. Same floor as grade B in goldenIndex. */
const QUIET_BELOW = 30;

/** many: the count is not known, only that it is 200 or more (NAVER tells no more from 2027-01-25). */
export interface Measured { volume: number | null | undefined; docs: number | null | undefined; many?: boolean; titles?: readonly string[]; keyword: string }

export function standingOf({ volume, docs, many, titles, keyword }: Measured): Standing {
    if (typeof volume !== 'number') return 'unknown';
    if (volume < QUIET_BELOW) return 'quiet';
    const frontal = frontalCount(titles, keyword);
    const packed = frontal !== null && frontal >= FRONTAL_SATURATION;
    // The first page alone never makes a word "open": of 223 board words with free seats, 144 had fewer searches than posts (2026-12-29).
    if (typeof docs !== 'number' && many) return frontal === null ? 'unknown' : packed ? 'hard' : 'narrow';
    if (typeof docs !== 'number' || docs <= 0) return 'unknown';
    const ratio = volume / docs;
    if (ratio >= 1) return packed ? 'narrow' : 'open';
    if (ratio >= 0.1) return packed ? 'hard' : 'narrow';
    return 'hard';
}

export const STANDING_LABEL: Record<Standing, string> = {
    open: '써 볼 만함', narrow: '자리 좁음', hard: '글이 많음', quiet: '찾는 사람 적음', unknown: '아직 못 잼',
};
export const STANDING_HEADLINE: Record<Standing, string> = {
    open: '지금 써 볼 만합니다.',
    narrow: '자리가 좁습니다. 제목을 더 좁혀 쓰세요.',
    hard: '이 말 하나로는 어렵습니다.',
    quiet: '찾는 사람이 적은 말입니다.',
    unknown: '아직 판단할 만큼 재지 못했습니다.',
};
/** Smaller comes first in a list: what can be written now, then what was not measured, then what is full. */
export const STANDING_RANK: Record<Standing, number> = { open: 0, narrow: 1, unknown: 2, hard: 3, quiet: 4 };

const count = (value: number) => value.toLocaleString('ko-KR');

/** The two measured facts behind the headline. */
export function verdictReason({ volume, docs, many, titles, keyword }: Measured): string {
    const parts: string[] = [];
    if (typeof volume === 'number' && typeof docs === 'number' && docs > 0) {
        const ratio = volume / docs;
        parts.push(ratio >= 1
            ? `한 달에 ${count(volume)}번 찾는데 쌓인 글은 ${count(docs)}개뿐입니다.`
            : `한 달에 ${count(volume)}번 찾는데 쌓인 글이 ${count(docs)}개입니다.`);
    } else if (typeof volume === 'number') parts.push(`한 달에 ${count(volume)}번 찾습니다.${many ? ' 쌓인 글은 200개가 넘습니다.' : ''}`);
    const frontal = frontalCount(titles, keyword);
    if (frontal !== null && titles) {
        const free = Math.min(10, titles.length) - Math.min(10, frontal);
        parts.push(free > 0 ? `첫 화면 글 ${Math.min(10, titles.length)}개 가운데 ${free}개는 제목에 이 말이 없습니다.` : '첫 화면 글이 모두 이 말을 제목에 넣었습니다.');
    }
    return parts.join(' ');
}

/** True for each of the first ten titles that does not carry the word: the seat a squarely written title can take. */
export function openSeats(titles: readonly string[] | undefined, keyword: string): boolean[] {
    return (titles ?? []).slice(0, 10).map((title) => frontalCount([title], keyword) === 0);
}

export interface NextWord { keyword: string; searchVolume: number | null; tier: number; drifted?: boolean; docs?: number; many?: boolean; titles?: readonly string[] }
export interface RankedWord extends NextWord { standing: Standing }

export function rankNextWords(words: readonly NextWord[]): RankedWord[] {
    return words
        .map((word) => ({ ...word, standing: standingOf({ volume: word.searchVolume, docs: word.docs, many: word.many, titles: word.titles, keyword: word.keyword }) }))
        .sort((a, b) => STANDING_RANK[a.standing] - STANDING_RANK[b.standing] || a.tier - b.tier || (b.searchVolume ?? 0) - (a.searchVolume ?? 0));
}

/** A same-subject word that stands better than the one just measured. null when there is none: no second-best is dressed up. */
export function betterWord(current: Standing, words: readonly RankedWord[]): RankedWord | null {
    if (current === 'open') return null;
    return words.find((word) => word.standing === 'open' && word.tier <= 2 && !word.drifted && (word.searchVolume ?? 0) >= 100) ?? null;
}
