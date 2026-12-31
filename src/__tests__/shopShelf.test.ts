import { describe, expect, it, vi } from 'vitest';
import { parseShelfCards } from '../crawler/shelf/shelfCards';
import { kindQuery, ownCard, pickRivals, sameKind } from '../crawler/shelf/shelfPick';
import { collectShelf, renderShelf, SHELF_TITLE } from '../crawler/shelf/shelfSection';
import { withoutSupplement } from '../crawler/textResearch/supplementMark';

const raw = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  cardType: 'ORGANIC_CARD', nvMid: 1, channelProductId: '11', productName: '가온 남성 방한화 방수 털부츠', mallName: '가온상점',
  averageReviewScore: 4.7, totalReviewCount: 300, salePrice: 40000, discountedSalePrice: 30000, sCatId: '100', ssCatId: '101',
  shoppingExtraInfo: { priceCurrency: 'KRW' }, productDeliveryInfo: { deliveryFeeTypes: ['FREE'] }, ...over,
});
const page = (...cards: Array<Record<string, unknown>>): string => `<html><div>슬리퍼 최대 1,065원 적립</div><script>window.x={"cards":[${cards.map((card) => JSON.stringify(card)).join(',')}]}</script></html>`;
const MINE = { name: '다솜 방한화 남성 겨울 방수 기모 털 작업화 : DASOM', keyword: '남성 방수 방한화', url: 'https://smartstore.naver.com/main/products/77', price: 50000 };
const mine = raw({ nvMid: 7, channelProductId: '77', productName: '다솜 방한화 남성 겨울 방수 기모 털 작업화', mallName: 'DASOM', discountedSalePrice: 50000, averageReviewScore: 4.6, totalReviewCount: 143 });
const rival = (id: number, name: string, price: number, reviews: number, over: Record<string, unknown> = {}) => raw({ nvMid: id, channelProductId: String(id), productName: name, mallName: `몰${id}`, discountedSalePrice: price, totalReviewCount: reviews, ...over });

describe('shelf cards', () => {
  it('reads price, rating and review count from the cards, never from loose text', () => {
    const [card, ...rest] = parseShelfCards(page(raw({ productName: '[한정] 가온 <mark>방한화</mark> "털" {부츠}' })));
    expect(rest).toEqual([]);
    expect(card).toMatchObject({ name: '[한정] 가온 방한화 "털" {부츠}', price: 30000, score: 4.7, reviews: 300, mall: '가온상점', category: '101', family: '100', freeDelivery: true, from: false });
  });

  it('is empty for a page without cards, a cut card, a foreign price and an adult item', () => {
    expect(parseShelfCards('')).toEqual([]);
    expect(parseShelfCards('<html>부츠 39,000원</html>')).toEqual([]);
    expect(parseShelfCards(page(raw()).slice(0, 180))).toEqual([]);
    expect(parseShelfCards(page(raw({ shoppingExtraInfo: { priceCurrency: 'USD' } }), raw({ nvMid: 2, isAdultContentRestricted: true })))).toEqual([]);
  });

  it('counts one product once', () => {
    expect(parseShelfCards(page(raw(), raw()))).toHaveLength(1);
  });
});

describe('what may stand next to the product', () => {
  it('searches the kind of thing, not the brand', () => {
    expect(kindQuery(MINE)).toBe('남성 방수 방한화');
    expect(kindQuery({ name: '[라이트핏] 가온 후드 재킷 GAPG4TC24 : GAON', keyword: '가온 라이트핏 후드 재킷' })).toBe('후드 재킷');
  });

  it('knows its own card by the number, or by the whole name with the seller or the price', () => {
    const cards = parseShelfCards(page(raw(), mine));
    expect(ownCard(cards, MINE)?.id).toBe('7');
    expect(ownCard(cards, { ...MINE, url: '', price: 1 })?.id).toBe('7');
    expect(ownCard(cards, { ...MINE, name: '다솜 방한화 여성 : DASOM', url: '' })).toBeNull();
    expect(ownCard(cards, { name: '다솜 방한화 남성 겨울 방수 기모 털 작업화' })).toBeNull();
  });

  it('leaves out the same brand, the same seller, another kind and another world of prices', () => {
    const cards = parseShelfCards(page(mine,
      rival(1, '가온 방한화 방수', 30000, 300), rival(2, '다솜 방한화 여성', 30000, 300), rival(3, '나래 방한화', 30000, 300, { mallName: 'DASOM' }),
      rival(4, '두리 방한 안전화 방수', 30000, 300, { sCatId: '200', ssCatId: '201' }), rival(5, '마루 방한화 깔창', 3000, 300), rival(6, '바론 방한화', 260000, 300)));
    expect(sameKind(cards, MINE, ownCard(cards, MINE)).map((card) => card.name)).toEqual(['가온 방한화 방수']);
  });

  it('goes one category wider only when the narrow one is nearly empty', () => {
    const wide = { ssCatId: '102' };
    const cards = parseShelfCards(page(mine, rival(1, '가온 방한화', 30000, 300, wide), rival(2, '나래 방한화', 30000, 300, wide)));
    expect(sameKind(cards, MINE, ownCard(cards, MINE))).toHaveLength(2);
  });

  it('groups by price and lets one maker in once', () => {
    const cards = parseShelfCards(page(mine, rival(1, '가온 방한화 방수 털', 20000, 3000), rival(2, '가온 방한화 방수', 21000, 200), rival(3, '나래 방한화 털', 52000, 100), rival(4, '두리 방한화', 90000, 80), rival(5, '남자 방한화 방수', 22000, 500), rival(6, '남자 방한화 털', 23000, 400)));
    const { cheaper, alike, dearer } = pickRivals(sameKind(cards, MINE, ownCard(cards, MINE)), MINE);
    expect(cheaper.map((card) => card.name)).toEqual(['가온 방한화 방수 털', '남자 방한화 방수']);
    expect(alike.map((card) => card.name)).toEqual(['나래 방한화 털']);
    expect(dearer.map((card) => card.name)).toEqual(['두리 방한화']);
  });
});

describe('the section for the writer', () => {
  const cards = parseShelfCards(page(mine, ...Array.from({ length: 9 }, (_, i) => rival(20 + i, `회사${i} 방한화 방수`, 20000 + i * 5000, 100 + i))));

  it('tells its own rating, where the price stands, and the others with price and reviews', () => {
    const text = renderShelf(MINE, cards, '2026년 12월 31일');
    expect(text.startsWith(SHELF_TITLE)).toBe(true);
    expect(text).toContain('이 상품: 별점 4.6, 후기 143개, 무료 배송');
    expect(text).toContain('같은 종류 9개 가운데 절반이 30,000원에서 50,000원 사이다. 이 상품 50,000원도 그 안에 든다.');
    expect(text).toMatch(/더 싼 것\n- 회사\d 방한화 방수 \/ [\d,]+원 \/ 별점 4\.7, 후기 \d+개/);
    expect(text).toContain('이 값을 이 상품의 값으로 쓰지 않는다'.replace('이 값을', '아래 값을'));
  });

  it('is empty when there is nothing to say', () => {
    expect(renderShelf(MINE, [], '오늘')).toBe('');
  });

  it('opens one page when the product stands on it, two when it does not, and never throws', async () => {
    const both = vi.fn(async () => page(mine, rival(1, '가온 방한화', 30000, 300)));
    expect(await collectShelf(MINE, both)).toContain('이 상품: 별점 4.6');
    expect(both).toHaveBeenCalledTimes(1);
    const branded = { ...MINE, keyword: '다솜 방한화' };
    const pages = vi.fn(async (query: string) => (query.startsWith('다솜') ? page(mine) : page(rival(1, '가온 방한화 겨울', 30000, 300))));
    expect(await collectShelf(branded, pages)).toMatch(/이 상품: 별점 4\.6[\s\S]*가온 방한화 겨울/);
    expect(pages.mock.calls.map(([query]) => query)).toEqual(['방한화 겨울 방수', '다솜 방한화']);
    expect(await collectShelf(MINE, async () => { throw new Error('막힘'); })).toBe('');
  });

  it('is not counted as the text of the link', () => {
    expect(withoutSupplement(`상품명: 다솜 방한화\n\n${renderShelf(MINE, cards, '오늘')}`)).toBe('상품명: 다솜 방한화');
  });
});
