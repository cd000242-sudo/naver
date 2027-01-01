/**
 * Which words people really type for the product of a shopping post (2027-01-01, owner: "make the shopping titles found by search too").
 *
 * Our own 88 shopping titles nearly all named the thing (97 in 100), but sometimes by a name
 * nobody types at all: the search box completes "글리너 보풀제거기" in ten ways and "핫앤핫 방한화" in none, while "남자 방수 방한화" is there.
 *
 * So the search box itself is asked. A completed word is kept only when everything in it fits this product: its own listing words, or a
 * tail such as 추천. Another maker, another sex, another use stays out.
 */
import { buildProductIdentity, cleanProductName } from '../../crawler/textResearch/productIdentity.js';

export type Suggest = (word: string) => Promise<readonly string[]>;
export interface SearchedWords {
  /** Best first; every one was completed by the search box, or typed by the writer. */
  readonly words: readonly string[];
  /** The maker's name when nobody types it together with this kind of thing. */
  readonly unknownBrand: string;
  /** What the thing is called: "방한화". */
  readonly kind: string;
}
export interface SearchedProduct { readonly name: string; readonly keyword?: string; readonly material?: string }

const WORDS_KEPT = 6;
const NOUNS_ASKED = 5;
const LONGEST = 22;
const SAME: ReadonlyArray<readonly string[]> = [['남성', '남자', '남성용', '남자용'], ['여성', '여자', '여성용', '여자용'], ['재킷', '자켓', '쟈켓'], ['아기', '유아'], ['커플', '부부']];
/** What may follow the name of a thing; the second kind only when the material speaks of it. */
const OPEN_TAILS = ['추천', '비교'];
const TOLD_TAILS: Readonly<Record<string, RegExp>> = { 사이즈: /사이즈|치수/u, 세탁: /세탁/u, 세척: /세척/u, 사용법: /사용법|쓰는 법/u, 교체방법: /교체|갈아\s?끼/u, 교체: /교체|갈아\s?끼/u, 리필: /리필/u, 설치: /설치/u, 차이: /차이/u, 세트: /세트/u };
const LISTING_ONLY = /^(?:정품|공식|본사|국내|무료배송|당일발송|특가|할인|신상|인기|선물|사은품|최저가|\d+종)$/u;

export const squash = (text: string): string => String(text ?? '').replace(/[\s,·]+/gu, '').toLowerCase();
const tidy = (text: string): string => String(text ?? '').replace(/\s+/gu, ' ').trim();
const unique = (words: readonly string[]): string[] => words.map(tidy).filter((word, at, all) => word !== '' && all.findIndex((one) => squash(one) === squash(word)) === at);
/** "남성 겨울 방한화" and "겨울 방한화 남성" are one search. */
const sameWords = (word: string): string => word.toLowerCase().split(' ').sort().join(' ');
const repeats = (word: string): boolean => new Set(word.split(' ')).size < word.split(' ').length;
const family = (word: string): readonly string[] => SAME.find((group) => group.includes(word)) ?? [word];

/** The listing's words as the writer of a search would use them: "남성" also as "남자". */
function ownWords(product: SearchedProduct): string[] {
  const listed = `${String(product.name ?? '').replace(/[[\]【】()]/gu, ' ')} ${product.keyword ?? ''}`.replace(/[^가-힣A-Za-z0-9\s.+-]+/gu, ' ').split(/\s+/u);
  return unique(listed.filter((word) => word.length >= 2 && !LISTING_ONLY.test(word)).flatMap(family)).sort((a, b) => b.length - a.length);
}

/** Nothing is left of the word once the kind, the listing's words and the allowed tails are taken out of it. */
export function belongs(word: string, kind: string, own: readonly string[], material = ''): boolean {
  const whole = squash(word);
  if (!whole.includes(squash(kind)) || word.length > LONGEST) return false;
  const tails = [...OPEN_TAILS, ...Object.keys(TOLD_TAILS).filter((tail) => TOLD_TAILS[tail]!.test(material))];
  const rest = [...own.map(squash), ...tails].sort((a, b) => b.length - a.length).reduce((left, part) => left.split(part).join(' '), whole.split(squash(kind)).join(' '));
  return rest.trim() === '';
}

/** "보풀제거기" ends most of what the box completes for it ("다이소 보풀제거기"); "수동" and "겨울" only begin things. */
const endsWith = (word: string, suggestions: readonly string[]): number => suggestions.filter((one) => squash(one).endsWith(squash(word)) && squash(one) !== squash(word)).length;

async function findKind(keyword: string, nouns: readonly string[], own: readonly string[], suggest: Suggest): Promise<{ readonly kind: string; readonly found: readonly string[] }> {
  const typed = keyword.split(' ');
  // "자동차 와이퍼", "와이퍼 블레이드": the box knows the thing together with other words of this listing. "세탁소" and "비전" it knows from elsewhere.
  const together = (word: string, found: readonly string[]): number => found.filter((one) => own.some((other) => !squash(word).includes(squash(other)) && !squash(other).includes(squash(word)) && squash(one).includes(squash(other)))).length;
  const answers = await Promise.all(nouns.map(async (word) => ({ word, found: await suggest(word) })));
  // A search word the writer chose names the kind of thing, mostly at its end ("남성 방수 방한화", but "벤딕트 와이퍼 더 비전").
  const scored = answers.map(({ word, found }) => ({ word, found, score: Math.min(endsWith(word, found), 4) + Math.min(together(word, found), 3) * 2 + (typed.includes(word) ? 2 : 0) + (word === typed[typed.length - 1] ? 1 : 0) })).sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score >= 2 ? { kind: scored[0].word, found: scored[0].found } : { kind: '', found: [] };
}

const shortKeyword = (keyword: string): string => (keyword.length >= 2 && keyword.length <= LONGEST && !/[,[\]()/]/u.test(keyword) ? keyword : '');

/** Null when the search box knows no such thing, or cannot be reached: the title rule then falls back to the plain name of the kind. */
export async function findSearchedWords(product: SearchedProduct, suggest: Suggest): Promise<SearchedWords | null> {
  const typed = shortKeyword(tidy(product.keyword ?? ''));
  const identity = buildProductIdentity(product.name, product.keyword);
  const listed = cleanProductName(product.name).split(' ');
  const brand = identity?.brands[0] ?? listed[0] ?? '';
  // "IH전기압력밥솥" is searched as "전기압력밥솥".
  const nouns = unique([typed.split(' ').pop() ?? '', ...(identity?.coreWords ?? listed.slice(1))].map((word) => word.replace(/^[A-Za-z]+(?=[가-힣]{2})/u, ''))).filter((word) => word.length >= 2 && !/\d/u.test(word)).slice(0, NOUNS_ASKED);
  const own = ownWords(product);
  const { kind, found } = await findKind(typed, nouns, own, suggest);
  if (!kind) return typed ? { words: [typed], unknownBrand: '', kind: '' } : null;

  const named = brand && brand !== kind ? `${brand} ${kind}` : '';
  const line = identity?.lines[0] ?? identity?.models[0] ?? '';
  const sides = identity?.coreWords.filter((word) => word !== kind).slice(0, 2) ?? [];
  const asked = unique([named, line && `${brand} ${line}`, typed, ...sides.map((word) => `${word} ${kind}`)].filter(Boolean));
  const answers = new Map(await Promise.all(asked.map(async (word) => [word, await suggest(word)] as const)));
  const byName = (answers.get(named) ?? []).filter((word) => squash(word).includes(squash(brand)));
  const fits = (word: string): boolean => belongs(word, kind, own, product.material);
  const pool = unique([...byName, ...[...answers.values()].flat(), ...found]).filter((word) => fits(word) && !repeats(word))
    .filter((word, at, all) => all.findIndex((one) => sameWords(one) === sameWords(word)) === at);
  const weight = (word: string): number => {
    const said = own.filter((one) => one !== squash(kind) && squash(word).includes(squash(one))).length;
    // Two of its own words narrow the search down to this product; the bare kind is every shop in the country.
    return Math.min(said, 2) * 2 + (squash(word) === squash(named) ? 2 : 0) - (Object.keys(TOLD_TAILS).some((tail) => word.endsWith(tail)) ? 1 : 0);
  };
  const ranked = pool.map((word, at) => ({ word, at, weight: weight(word) })).sort((a, b) => b.weight - a.weight || a.at - b.at).map(({ word }) => word);
  const narrow = ranked.filter((word) => squash(word) !== squash(kind));
  return { words: unique([typed, ...(narrow.length >= 3 ? narrow : ranked)]).slice(0, WORDS_KEPT), unknownBrand: named && byName.length === 0 && !typed.includes(brand) ? brand : '', kind };
}
