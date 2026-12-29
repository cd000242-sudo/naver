/**
 * [2026-12-29 live] A link to a product on sale ended as "상품이 존재하지 않습니다". The store's first page arrives
 * complete (name, price, photos, rating) and is drawn; about a second later the page asks for the product once more,
 * NAVER answers 429, and the page replaces the product with the "no such product" screen. The crawler looked only at
 * that last screen. This file keeps the first page and reads the product from it. It sends no request of its own.
 */
import { mergeOfficialNaverProductGallery } from './shopping/utils/officialNaverProductGallery.js';

const PRODUCT_URL = /^https:\/\/(?:m\.)?(?:smartstore|brand)\.naver\.com\/[^/?#]+\/products\/(\d+)/;
const STATE_MARK = 'window.__QUERY_STATE__=';
const SELLER_TEXT_MAX = 1500;

export interface StoreFirstPageProduct {
  readonly name: string;
  readonly price: number;
  readonly images: string[];
  readonly description: string;
  readonly reviewCount?: number;
  readonly rating?: string;
  readonly brand?: string;
}

interface DocumentResponse {
  url(): string;
  text(): Promise<string>;
  request(): { resourceType(): string };
}

interface WatchedPage {
  on(event: 'response', listener: (response: DocumentResponse) => void): unknown;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const amount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);
const won = (value: number): string => `${value.toLocaleString('ko-KR')}원`;

function parseState(html: string): any {
  const start = html.indexOf(STATE_MARK);
  if (start < 0) return null;
  const end = html.indexOf('</script>', start);
  const raw = html.slice(start + STATE_MARK.length, end < 0 ? undefined : end).trim().replace(/;$/, '');
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** What the page itself states about the product, one fact a line. Nothing is worked out or filled in. */
function describe(product: any, price: number): string {
  const search = product.naverShoppingSearchInfo || {};
  const listPrice = amount(product.salePrice);
  const reviews = amount(product.reviewAmount?.totalReviewCount);
  const score = amount(product.reviewAmount?.averageReviewScore);
  const facts: ReadonlyArray<readonly [string, string]> = [
    ['브랜드', text(search.brandName)],
    ['모델', text(search.modelName)],
    ['분류', text(product.category?.wholeCategoryName)],
    ['판매가', price ? won(price) : ''],
    ['정가', listPrice > price && price ? won(listPrice) : ''],
    ['배송비', product.freeDelivery === true ? '무료' : ''],
    ['구매 평점', reviews && score ? `${score}점 (리뷰 ${reviews.toLocaleString('ko-KR')}건)` : ''],
    ['판매자 설명', text(product.detailContents?.detailContentText).slice(0, SELLER_TEXT_MAX)],
  ];
  return facts.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n');
}

/** The product in the first page's own data, or null when that page does not carry this product. */
export function readStoreFirstPage(html: unknown, productNo: string): StoreFirstPageProduct | null {
  const queries = parseState(String(html || ''))?.queries;
  if (!Array.isArray(queries)) return null;
  const product = queries
    .filter((query) => Array.isArray(query?.queryKey) && query.queryKey[0] === 'simpleProduct')
    .map((query) => query.state?.data)
    .find((data) => data && String(data.id) === productNo);
  const name = text(product?.dispName) || text(product?.name);
  if (!name) return null;

  const price = amount(product.benefitsView?.discountedSalePrice) || amount(product.salePrice);
  const optional = Array.isArray(product.optionalImageUrls) ? product.optionalImageUrls : [];
  return {
    name,
    price,
    images: mergeOfficialNaverProductGallery([product.representativeImageUrl], optional),
    description: describe(product, price),
    reviewCount: amount(product.reviewAmount?.totalReviewCount) || undefined,
    rating: amount(product.reviewAmount?.averageReviewScore) ? String(product.reviewAmount.averageReviewScore) : undefined,
    brand: text(product.naverShoppingSearchInfo?.brandName) || undefined,
  };
}

/** Call before the page is opened. `read` gives the product that the first page of that address carried. */
export function watchStoreFirstPage(page: WatchedPage): { read(url: string): Promise<StoreFirstPageProduct | null> } {
  const pages = new Map<string, Promise<string>>();
  page.on('response', (response) => {
    const productNo = PRODUCT_URL.exec(response.url())?.[1];
    if (!productNo || response.request().resourceType() !== 'document') return;
    pages.set(productNo, response.text().catch(() => ''));
  });
  return {
    async read(url) {
      const productNo = PRODUCT_URL.exec(url)?.[1];
      const html = productNo ? await pages.get(productNo) : undefined;
      return productNo && html ? readStoreFirstPage(html, productNo) : null;
    },
  };
}
