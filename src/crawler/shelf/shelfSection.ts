/**
 * What a shopping post may say about the shelf its product stands on (2026-12-31, owner: "look whether the shopping posts are
 * trusted and make people want to buy" → "fix them").
 *
 * Read blind against the posts on the first page, ours lost points for four things: no price for two, no comparison with anything
 * else, no number of reviews, and flaws excused. The first three are facts, so they are looked up here and written into the
 * material; the writing rules (compactVoiceRules.ts) say what to do with them.
 */
import { parseShelfCards, type ShelfCard } from './shelfCards.js';
import { kindQuery, ownCard, pickRivals, priceBand, sameKind, type ShelfProduct } from './shelfPick.js';

export const SHELF_TITLE = '=== 같은 종류로 같이 뜨는 상품 ===';
const NAME_CHARS = 60;
const PAGE_TIMEOUT_MS = 12_000;
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

const won = (value: number): string => `${value.toLocaleString('ko-KR')}원`;
const shortName = (name: string): string => name.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_CHARS);
const judged = (card: ShelfCard): string => [card.score > 0 && card.reviews > 0 ? `별점 ${card.score}` : '', card.reviews > 0 ? `후기 ${card.reviews.toLocaleString('ko-KR')}개` : ''].filter(Boolean).join(', ');
const row = (card: ShelfCard): string => `- ${shortName(card.name)} / ${won(card.price)}${card.from ? '부터' : ''} / ${judged(card)}`;

function bandLine(kind: readonly ShelfCard[], price: number): string {
  const band = priceBand(kind);
  if (!band) return '';
  const place = !price ? '' : price < band.low ? ` 이 상품 ${won(price)}은 그보다 싸다.` : price > band.high ? ` 이 상품 ${won(price)}은 그보다 비싸다.` : ` 이 상품 ${won(price)}도 그 안에 든다.`;
  return `값: 같은 종류 ${band.count}개 가운데 절반이 ${won(band.low)}에서 ${won(band.high)} 사이다.${place}`;
}

export function renderShelf(product: ShelfProduct, cards: readonly ShelfCard[], today: string): string {
  const own = ownCard(cards, product);
  const kind = sameKind(cards, product, own);
  const rivals = pickRivals(kind, product);
  const groups: ReadonlyArray<readonly [string, readonly ShelfCard[]]> = [['더 싼 것', rivals.cheaper], [product.price ? '값이 비슷한 것' : '많이 산 것', rivals.alike], ['더 비싼 것', rivals.dearer]];
  const mine = own ? [judged(own), own.freeDelivery ? '무료 배송' : ''].filter(Boolean).join(', ') : '';
  const listed = groups.filter(([, items]) => items.length > 0).map(([label, items]) => `${label}\n${items.map(row).join('\n')}`);
  if (!mine && listed.length === 0) return '';
  return [
    SHELF_TITLE,
    `${today} 네이버 쇼핑에 적힌 이름, 값, 별점, 후기 수다. 여기 적힌 것 말고는 모르는 상품이다. 견줄 때만 쓰고, 이 글의 상품을 바꾸거나 아래 값을 이 상품의 값으로 쓰지 않는다. 견줄 때는 하나나 둘만 이름과 값으로 부르고, 저쪽으로 충분한 쓰임은 한 줄로 가른 뒤 이 상품이 맞는 사람 이야기로 맺는다.`,
    mine && `이 상품: ${mine}`,
    listed.length > 0 && bandLine(kind, product.price ?? 0),
    ...listed,
  ].filter(Boolean).join('\n');
}

export type ReadPage = (query: string) => Promise<string>;

/** The phone search page, once. '' on any failure: a missing comparison never stops an article. */
export const readSearchPage: ReadPage = async (query) => {
  try {
    const response = await fetch(`https://m.search.naver.com/search.naver?where=m&query=${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': PHONE, 'Accept-Language': 'ko-KR,ko;q=0.9' },
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    });
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
};

const dayOf = (now: Date): string => `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`;

/** Two page views at the most: the kind of thing, and the writer's own search word when the product was not among them. */
export async function collectShelf(product: ShelfProduct, readPage: ReadPage = readSearchPage, now = new Date()): Promise<string> {
  try {
    const kind = kindQuery(product);
    const keyword = String(product.keyword ?? '').trim();
    if (!kind) return '';
    const cards = parseShelfCards(await readPage(kind));
    const searchOwn = Boolean(product.url || product.price) && !ownCard(cards, product);
    const second = searchOwn ? (keyword && keyword !== kind ? keyword : product.name.replace(/\s:\s[^:]*$/, '').slice(0, 40)) : '';
    const more = second ? parseShelfCards(await readPage(second)) : [];
    return renderShelf(product, [...cards, ...more.filter((card) => !cards.some(({ id }) => id === card.id))], dayOf(now));
  } catch (error) {
    console.warn(`[쇼핑 자료] 비슷한 상품을 읽지 못함(그대로 진행): ${(error as Error).message}`);
    return '';
  }
}
