/**
 * Which words of a title do people really type into the search box?
 *
 * The rank used to be measured with the first two words of the title ("데뷔 만에", "신부 입으라고"): first place for a word
 * nobody searches. Here neighbours of a title become candidates, their monthly searches are measured, and only the ones
 * people search are used.
 */
const TAIL = /(에서는|에선|에서|에게|까지|부터|이라니|라니|이라|라고|으로|이나|은|는|이|가|을|를|의|에|도|로|와|과)$/;
/** Words that carry no subject: they glue a sentence together. */
const GLUE = /^(같은|또|없는|있는|있다|있었다|따로|이게|저|그|이|못|안|세|네|넉|딱|다|왜|뭐야|맞나|맞는|만에|매달|정작|근데|여기서|처음|활짝|전부|도로|님|이야기|하나|하는|되는|위한|대한|보는|보고|보면|모르고|아닌|아닌가|아니라|얼마|이렇게|어떻게|우리|내가|나의|진짜|정말|바로|지금|오늘|이번|가장|너무|완전|더|및|vs|그리고|하지만|번|건|날|수|것|한)$/i;
const VERB = /(더니|는데|은데|다면|했다|한다|된다|었다|았다|였다|졌다|났다|떴다|됐다|겠다|네요|습니다|입니다|합니다|세요|어요|아요|해요|까요|다니|나온|입던|받던|하던|가던|있던|싶은|만든|안긴|나른|입고|담은)$/;
const CLOCK = /^(\d{1,2}(일|시|분|초|월)|\d{1,3})$/;
const LETTERS = /[가-힣A-Za-z0-9]/;
/** The ad tool answers 20 for "under 10 on the phone and under 10 on a PC": nobody, in plain words. */
export const SEARCHED_FROM = 30;
const WORDS_IN_TITLE = 10;
const LONG_ENOUGH_ALONE = 5;

/** 고양이, 피부과, 전문가, 제주도, 자전거도로, 가을: the last letter may belong to the word. Only the search counts can tell. */
const MAYBE_PART = /(이|가|과|와|도|로|의|은|을)$/;

const bare = (word: string) => (word.length >= 3 && TAIL.test(word) && word.replace(TAIL, '').length >= 2 ? word.replace(TAIL, '') : word);
/** The word without its particle, and the word as written when that letter may be its own. */
const formsOf = (word: string): string[] => { const short = bare(word); return short !== word && MAYBE_PART.test(word) ? [short, word] : [short]; };

function rawTokens(title: string): string[] {
    return title.replace(/[“”"'‘’「」『』()[\]<>〈〉,!?~|·:;｜/≡]|\.{2,}|…/g, ' ').split(/\s+/)
        .filter((word) => LETTERS.test(word) && !GLUE.test(word) && !VERB.test(word) && !CLOCK.test(word))
        .filter((word) => !GLUE.test(bare(word))).slice(0, WORDS_IN_TITLE);
}
export const titleTokens = (title: string): string[] => rawTokens(title).map(bare);

/** The word a title opens its subject with, in every form it may have: "민생지원금 신청 …" -> 민생지원금. Bare numbers do not name a subject. */
export function leadForms(title: string): string[] {
    const lead = rawTokens(title).find((word) => word.length >= 3 && !/^\d/.test(word));
    return lead ? formsOf(lead) : [];
}

const joined = (...parts: (string[] | undefined)[]): string[] => (parts.some((part) => !part) ? [] : (parts as string[][]).reduce<string[]>((heads, part) => heads.flatMap((head) => part.map((form) => (head ? `${head} ${form}` : form))), ['']));

/** Neighbours (two, two with one between, three) and long words that are a search on their own. */
export function searchCandidates(title: string): string[] {
    const words = rawTokens(title).map(formsOf);
    const found = words.flatMap((word, i) => [
        ...joined(word, words[i + 1]), ...joined(word, words[i + 2]), ...joined(word, words[i + 1], words[i + 2]),
        ...word.filter((form) => form.length >= LONG_ENOUGH_ALONE),
    ]).filter((word) => word.length <= 25);
    return [...new Set(found)];
}

export interface SearchWord { word: string; volume: number }
export const volumeKey = (word: string) => word.replace(/\s+/g, '');

/** The most searched first. Empty = the title holds no word people search: fine for the home feed, invisible to search. */
export function searchedWords(title: string, volumes: Record<string, number>, max = 3): SearchWord[] {
    return searchCandidates(title)
        .map((word) => ({ word, volume: volumes[volumeKey(word)] ?? 0 }))
        .filter(({ volume }) => volume >= SEARCHED_FROM)
        .sort((a, b) => b.volume - a.volume || a.word.length - b.word.length)
        .slice(0, max);
}
