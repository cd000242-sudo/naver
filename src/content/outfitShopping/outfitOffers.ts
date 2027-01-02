/**
 * Which cards on a shopping page are this very product, and which merely look like it (2027-01-02).
 *
 * Told apart strictly: a page for a 3-million-won jacket is full of 50,000-won copies, used things and other items of the same brand. Sending
 * a reader to one of those as "the jacket she wore" costs more trust than saying nothing.
 */
import type { ShelfCard } from '../../crawler/shelf/shelfCards.js';
import { colourIn, kindOf, kindsIn, properNames, squash, tellingWords } from './outfitWords.js';
import type { Offer, WornPiece } from './outfitTypes.js';

const SAME_KEPT = 2;
const ALIKE_KEPT = 3;
const COPY = /(?:^|[\s(])st(?:[\s)]|$)|스타일|느낌|레플|미러|커스텀|정품\s?급|비슷한|디자인\s?참고/iu;
const USED = /중고|빈티지|리퍼|대여|렌탈|렌트|구제|민트급|[SA]급|사용감/iu;
const CHILD = /아동|키즈|주니어|유아|베이비|강아지|애견|인형|코스프레|코스튬|도안|패턴|diy/iu;
const WOMAN = /여성|여자|우먼|레이디/u;
const MAN = /남성|남자|맨즈|옴므|(?<![A-Za-z])MEN(?![A-Za-z])/iu;
/** Made for a need the worn thing does not have, so it looks like it only by name. */
const OTHER_NEED = /빅\s?사이즈|대두|레인\s?부츠|장화|방한화|작업화|안전화|등산|골프|낚시|군용|임산부|수유|환자/u;
const LONG = /롱|맥시|무릎|발목/u;
const SHORT = /하프|숏|미니|크롭/u;
/** Shops a reader knows; anybody may open a stall with any name. */
const KNOWN_SHOP = /SSG|신세계|롯데|현대H?\s?(?:몰|백화점)|더현대|갤러리아|W\s?컨셉|무신사|29CM|지그재그|에이블리|LF\s?몰|한섬|SSF|코오롱|에스아이빌리지|CJ\s?온스타일|GS\s?샵|머스트잇|트렌비|발란|캐치패션|유니클로|올리브영|CROCS|나이키|아디다스|뉴발란스/iu;
/** A price this far under the middle one belongs to a copy or an accessory of the thing. */
const TOO_CHEAP = 0.45;
/** Something to wear instead is no choice at many times what the others cost, nor at the price of the thing itself. */
const TOO_DEAR = 4;
const CLEARLY_CHEAPER = 0.7;
const MIN_PRICE = 5_000;

const shopOf = (card: ShelfCard): string => card.mall || (card.from ? '네이버 쇼핑 가격 비교' : '');
const toOffer = (card: ShelfCard): Offer => ({ name: card.name.replace(/\s+/gu, ' ').trim().slice(0, 60), price: card.price, from: card.from, place: shopOf(card), oversea: card.oversea, image: card.image, page: card.page });

/** How much a reader may rely on the seller: the brand's own store, then a shop everybody knows, then several sellers compared. */
function standing(card: ShelfCard): number {
  if (card.brandStore) return 4;
  if (KNOWN_SHOP.test(card.mall)) return 3;
  if (card.from && card.sellers >= 3) return 2;
  return card.reviews >= 10 ? 1 : 0;
}

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

const fits = (card: ShelfCard, kind: number): boolean => card.price >= MIN_PRICE && kindsIn(card.name).has(kind) && !COPY.test(card.name) && !USED.test(`${card.name} ${card.mall}`) && !CHILD.test(card.name);

/**
 * The product itself: its brand, its kind and the words that tell it from the brand's other things, its own name above all. "프라다 미드 카프
 * 가죽 부츠" has none, and the shelf answered with a brown platform boot for the round black one she wore (2027-01-02): then nothing is claimed.
 */
export function sameOffers(cards: readonly ShelfCard[], piece: WornPiece): Offer[] {
  const kind = kindOf(piece.name || piece.what);
  const telling = tellingWords(piece.name, piece.spellings);
  const words = telling.map(squash);
  const own = properNames(telling).map(squash);
  if (!piece.brand || own.length === 0 || kind < 0) return [];
  const makers = piece.spellings.map(squash);
  const matching = cards.filter((card) => {
    const name = squash(card.name);
    const maker = makers.some((word) => name.includes(word) || squash(card.mall).includes(word));
    return maker && fits(card, kind) && own.some((word) => name.includes(word)) && words.filter((word) => name.includes(word)).length / words.length >= 0.6;
  });
  const middle = median(matching.map((card) => card.price));
  const usable = matching.filter((card) => standing(card) >= 1 && card.price >= middle * TOO_CHEAP);
  return [...usable].sort((a, b) => standing(b) - standing(a) || a.price - b.price).slice(0, SAME_KEPT).map(toOffer);
}

/** Something to wear instead, the best one first: the same kind, sex and length, the colour when there is one, from a seller in this country. */
export function alikeOffers(cards: readonly ShelfCard[], piece: WornPiece, ownPrice = 0): Offer[] {
  const kind = kindOf(piece.like) >= 0 ? kindOf(piece.like) : kindOf(piece.what);
  if (kind < 0) return [];
  const colour = colourIn(piece.like) || colourIn(piece.what);
  const makers = piece.spellings.map(squash);
  const wanted = piece.like.split(' ').map(squash).filter((word) => word.length >= 2);
  const sexes = WOMAN.test(piece.like) ? MAN : MAN.test(piece.like) ? WOMAN : null;
  const score = (card: ShelfCard): number => wanted.filter((word) => squash(card.name).includes(word)).length * 2 + (colour && card.name.includes(colour) ? 1 : 0) + Math.log10(card.reviews + 1) + standing(card) * 0.8;
  const needed = OTHER_NEED.test(`${piece.like} ${piece.what}`);
  const usable = cards.filter((card) => fits(card, kind) && (needed || !OTHER_NEED.test(card.name)) && !card.oversea && card.image !== '' && standing(card) >= 1
    && !(LONG.test(piece.like) ? SHORT.test(card.name) && !LONG.test(card.name) : SHORT.test(piece.like) && LONG.test(card.name) && !SHORT.test(card.name))
    && !makers.some((word) => squash(card.name).includes(word)) && !(sexes?.test(card.name) && !(sexes === MAN ? WOMAN : MAN).test(card.name)));
  const dearest = Math.min(median(usable.map((card) => card.price)) * TOO_DEAR, ownPrice > 0 ? ownPrice * CLEARLY_CHEAPER : Infinity);
  const ranked = usable.filter((card) => card.price <= dearest).sort((a, b) => score(b) - score(a));
  // One maker once: a listing repeated in five colours is one choice.
  const chosen = ranked.reduce<ShelfCard[]>((kept, card) => (kept.some((other) => squash(other.name).slice(0, 5) === squash(card.name).slice(0, 5) || (card.mall !== '' && !KNOWN_SHOP.test(card.mall) && other.mall === card.mall)) ? kept : [...kept, card]), []);
  return chosen.slice(0, ALIKE_KEPT).map(toOffer);
}
