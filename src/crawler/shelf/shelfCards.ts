/**
 * The product cards a NAVER search page carries in its own data (2026-12-31).
 *
 * The shopping search API is gone (404), and reading prices out of the page's text gave shopping posts a "price range" made of blog
 * sentences and reward points (1,065 won for a pair of boots). The same page holds every card as JSON with the name, today's price, the
 * rating and the number of reviews, so only that is read. One page view per search word, the page anybody sees.
 */
export interface ShelfCard {
  readonly id: string;
  /** Number behind /products/ in a smart store address; '' on a price-comparison card. */
  readonly productId: string;
  readonly name: string;
  readonly price: number;
  /** A price-comparison card: the price is where the sellers begin, not one seller's price. */
  readonly from: boolean;
  readonly score: number;
  readonly reviews: number;
  readonly mall: string;
  /** The narrowest category NAVER put the product in. */
  readonly category: string;
  /** One step wider: NAVER splits some kinds by who wears them. */
  readonly family: string;
  readonly freeDelivery: boolean;
  /** The seller's picture and page; '' when the card carries none. */
  readonly image: string;
  readonly page: string;
  /** Shipped from abroad by a buying agent. Such cards are left out unless asked for. */
  readonly oversea: boolean;
  /** How many sellers a price-comparison card gathers. */
  readonly sellers: number;
  readonly brandStore: boolean;
}

export interface ShelfCardOptions { readonly oversea?: boolean }

const CARD = '{"cardType":"';
const MAX_CARDS = 120;
/** One card is about 5,000 characters; a longer run means the page changed its shape. */
const MAX_CARD_CHARS = 40_000;

/** The JSON object that starts at `from`, or '' when it does not close. Braces inside strings do not count. */
function objectAt(text: string, from: number): string {
  let depth = 0;
  let inString = false;
  const end = Math.min(text.length, from + MAX_CARD_CHARS);
  for (let i = from; i < end; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(from, i + 1);
    }
  }
  return '';
}

const record = (value: unknown): Record<string, unknown> => (value !== null && typeof value === 'object' ? value as Record<string, unknown> : {});
const text = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/** "[엔믹스 PICK] 도씨 … <mark>겨울</mark> 잠옷" → the name as a shopper would read it. */
const plainName = (value: unknown): string => text(value).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&quot;/g, "'").replace(/\s+/g, ' ').trim();

const pictureOf = (value: unknown): string => (Array.isArray(value) ? text(record(value[0]).imageUrl) : '');

function toCard(json: string, options: ShelfCardOptions): ShelfCard | null {
  let raw: Record<string, unknown>;
  try { raw = record(JSON.parse(json)); } catch { return null; }
  const extra = record(raw.shoppingExtraInfo);
  const name = plainName(raw.productName);
  const price = number(raw.discountedSalePrice) || number(raw.salePrice);
  const currency = text(extra.priceCurrency) || 'KRW';
  if (!name || price < 100 || currency !== 'KRW' || raw.isAdultContentRestricted === true || (raw.isOverseaProduct === true && !options.oversea)) return null;
  const fees = record(raw.productDeliveryInfo).deliveryFeeTypes;
  return {
    id: text(raw.nvMid) || text(raw.channelProductId) || name,
    productId: text(raw.channelProductId),
    name,
    price,
    from: raw.cardType === 'CATALOG_CARD',
    score: number(raw.averageReviewScore),
    reviews: number(raw.totalReviewCount),
    mall: text(raw.mallName),
    category: text(raw.ssCatId) || text(raw.sCatId) || text(raw.mCatId),
    family: text(raw.sCatId) || text(raw.mCatId),
    freeDelivery: Array.isArray(fees) && fees.length === 1 && fees[0] === 'FREE',
    image: pictureOf(raw.images),
    page: text(record(raw.productUrl).pcUrl),
    oversea: raw.isOverseaProduct === true,
    sellers: number(extra.mallCount),
    brandStore: raw.isBrandStore === true,
  };
}

export function parseShelfCards(html: string, options: ShelfCardOptions = {}): ShelfCard[] {
  const page = String(html || '');
  const cards = new Map<string, ShelfCard>();
  for (let at = page.indexOf(CARD); at >= 0 && cards.size < MAX_CARDS; at = page.indexOf(CARD, at + CARD.length)) {
    const card = toCard(objectAt(page, at), options);
    if (card && !cards.has(card.id)) cards.set(card.id, card);
  }
  return [...cards.values()];
}
