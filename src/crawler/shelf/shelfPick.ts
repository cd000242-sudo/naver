/**
 * Which cards on the shelf may stand next to the product of a shopping post (2026-12-31).
 *
 * Only things a shopper would take instead: the same narrow category, another brand, another seller, a price in the same world. What
 * cannot be told is left out, because a comparison with the wrong thing costs more trust than none.
 */
import { buildProductIdentity, cleanProductName, type ProductIdentity } from '../textResearch/productIdentity.js';
import type { ShelfCard } from './shelfCards.js';

export interface ShelfProduct {
  readonly name: string;
  readonly keyword?: string;
  readonly url?: string;
  readonly price?: number | null;
}
export interface ShelfRivals {
  readonly cheaper: readonly ShelfCard[];
  readonly alike: readonly ShelfCard[];
  readonly dearer: readonly ShelfCard[];
}

const PER_GROUP = 2;
const ENOUGH_REVIEWS = 30;
const FEW_REVIEWS = 5;
const ENOUGH_CARDS = 3;
const CHEAPER = 0.8;
const DEARER = 1.25;
/** Past this the thing is a part, a refill or another class of goods. */
const WORLD = 4;
const MIN_FOR_BAND = 8;

/** A listing that opens with one of these names no maker. */
export const NOT_A_MAKER = /^(?:남자|여자|남성|여성|남녀|남녀공용|공용|커플|가족|아동|신상|국산|정품|봄|여름|가을|겨울|사계절|\d.*)$/u;
/** 자켓 and 재킷 stand side by side on the shelf. */
const squash = (value: string): string => value.toLowerCase().replace(/자켓/g, '재킷').replace(/[^가-힣a-z0-9]/g, '');
const holds = (name: string, word: string): boolean => squash(name).includes(squash(word));
const unique = (words: readonly string[]): string[] => [...new Set(words.filter(Boolean))];

/** The words people type for this kind of thing, without the brand: "커플 겨울 잠옷", "후드 재킷", "와이퍼 자동차 블레이드". */
export function kindQuery(product: ShelfProduct, identity = buildProductIdentity(product.name, product.keyword)): string {
  const keyword = String(product.keyword ?? '').replace(/\s+/g, ' ').trim();
  if (!identity) return keyword;
  const own = [...identity.brands, ...identity.lines, ...identity.models, ...identity.codes];
  const named = own.some((word) => holds(keyword, word));
  // A search word that shares nothing with the listing belongs to another post.
  if (keyword && !named && identity.coreWords.some((word) => holds(keyword, word))) return keyword;
  return unique(identity.coreWords.filter((word) => !own.some((name) => holds(word, name)))).slice(0, 3).join(' ');
}

const productNumber = (url: string | undefined): string => /\/products\/(\d+)/.exec(String(url ?? ''))?.[1] ?? '';

/** The card of this very product: by its number, or by the whole name together with the same seller or the same price. Never by a likeness. */
export function ownCard(cards: readonly ShelfCard[], product: ShelfProduct): ShelfCard | null {
  const id = productNumber(product.url);
  const byNumber = id ? cards.find((card) => card.productId === id) : undefined;
  if (byNumber) return byNumber;
  const name = squash(cleanProductName(product.name));
  const seller = squash(/\s:\s([^:]+)$/.exec(product.name)?.[1] ?? '');
  return cards.find((card) => !card.from && squash(cleanProductName(card.name)) === name
    && (card.price === product.price || (seller !== '' && squash(card.mall) === seller))) ?? null;
}

const sharedWords = (name: string, identity: ProductIdentity | null): number => (identity?.coreWords ?? []).filter((word) => holds(name, word)).length;

/** The category most of the likely cards stand in, when the product's own card was not found. */
function commonCategory(cards: readonly ShelfCard[], identity: ProductIdentity | null): string {
  const counts = new Map<string, number>();
  for (const card of cards) if (card.category && sharedWords(card.name, identity) > 0) counts.set(card.category, (counts.get(card.category) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** Everything of the same kind from other brands and other sellers. */
export function sameKind(cards: readonly ShelfCard[], product: ShelfProduct, own: ShelfCard | null): ShelfCard[] {
  const identity = buildProductIdentity(product.name, product.keyword);
  const category = own?.category || commonCategory(cards, identity);
  if (!category) return [];
  const family = own?.family || cards.find((card) => card.category === category)?.family || '';
  const mine = unique([...(identity?.brands ?? []), ...(identity?.models ?? []), ...(identity?.codes ?? []), own?.mall ?? '']);
  const price = product.price || own?.price || 0;
  const fits = cards.filter((card) => (card.category === category || (family !== '' && card.family === family)) && card.id !== own?.id
    && !mine.some((word) => holds(card.name, word) || (card.mall !== '' && holds(card.mall, word)))
    && sharedWords(card.name, identity) > 0
    && (price === 0 || (card.price >= price / WORLD && card.price <= price * WORLD)));
  const narrow = fits.filter((card) => card.category === category);
  return narrow.length >= ENOUGH_CARDS ? narrow : fits;
}

/** Two of each at the most, the ones most people bought and described first. */
export function pickRivals(kind: readonly ShelfCard[], product: ShelfProduct): ShelfRivals {
  const identity = buildProductIdentity(product.name, product.keyword);
  const known = kind.filter((card) => card.reviews >= ENOUGH_REVIEWS);
  const usable = known.length >= 3 ? known : kind.filter((card) => card.reviews >= FEW_REVIEWS);
  const weight = (card: ShelfCard): number => sharedWords(card.name, identity) + Math.log10(card.reviews + 1);
  // One brand must not fill the list with its colours and sizes, or stand in it twice under a reseller's name.
  const makerOf = (card: ShelfCard): string => {
    const first = cleanProductName(card.name).split(' ')[0] ?? '';
    return NOT_A_MAKER.test(first) || (identity?.coreWords ?? []).some((word) => squash(word) === squash(first)) ? squash(card.mall) || card.id : squash(first);
  };
  const ranked = [...usable].sort((a, b) => weight(b) - weight(a)).reduce<ShelfCard[]>((kept, card) => (
    kept.some((other) => makerOf(other) === makerOf(card) || holds(card.name, makerOf(other))) ? kept : [...kept, card]), []);
  const price = product.price ?? 0;
  if (!price) return { cheaper: [], alike: ranked.slice(0, PER_GROUP * 2), dearer: [] };
  const group = (test: (ratio: number) => boolean): ShelfCard[] => ranked.filter((card) => test(card.price / price)).slice(0, PER_GROUP);
  return { cheaper: group((ratio) => ratio < CHEAPER), alike: group((ratio) => ratio >= CHEAPER && ratio <= DEARER), dearer: group((ratio) => ratio > DEARER) };
}

/** Where the middle half of the prices lies; null when there are too few to say. */
export function priceBand(kind: readonly ShelfCard[]): { readonly low: number; readonly high: number; readonly count: number } | null {
  if (kind.length < MIN_FOR_BAND) return null;
  const prices = kind.map((card) => card.price).sort((a, b) => a - b);
  const at = (share: number): number => prices[Math.round((prices.length - 1) * share)]!;
  return { low: at(0.25), high: at(0.75), count: prices.length };
}
