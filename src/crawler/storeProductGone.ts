/**
 * [2026-12-28 live] A shopping link opened "상품이 존재하지 않습니다". The crawler waited 8 seconds for a product name,
 * opened the same page once more, and the run ended as "클로드 코드 한도 초과" because the failure text carried "429".
 * This file recognises that page at once, says plainly what is wrong with the link, and keeps the wording free of
 * words that the stop window reads as an engine limit or a login problem.
 */
import { isStorePageTitle } from './storeCrawlSanity.js';

export const STORE_PRODUCT_GONE_MESSAGE =
  '「상품이 존재하지 않습니다」 화면이 나와 글을 만들지 않았습니다. 평소 쓰는 크롬에서 같은 링크를 열어 보세요. '
  + '안 열리면 다른 상품 링크로 바꿔 주시고, 열리면 10~30분 뒤 다시 시도해 주세요.';

export const STORE_PAGE_UNREADABLE_MESSAGE =
  '상품 페이지를 읽지 못했습니다. 네이버 스토어가 잠시 접속을 막았거나 상품 정보가 비어 있습니다. '
  + '10~30분 뒤 같은 링크로 다시 시도해 주세요. 이 상태로 글을 만들면 상품과 무관한 글이 나옵니다.';

/** The source assembler's note for a store link that gave nothing. */
export const STORE_CRAWL_FAILED = '스마트스토어 상품 정보 수집 실패 (OG 폴백 포함)';

export class StoreProductGoneError extends Error {
  constructor() {
    super(STORE_PRODUCT_GONE_MESSAGE);
    this.name = 'StoreProductGoneError';
  }
}

/** Only the top of the page counts: a review further down may quote the same words. */
export function looksLikeProductGonePage(bodyText: unknown): boolean {
  const top = String(bodyText || '').slice(0, 800).replace(/\s+/g, ' ');
  return top.includes('상품이 존재하지 않습니다')
    || (top.includes('상품이 삭제되었거나') && top.includes('페이지를 찾을 수 없습니다'));
}

interface ProductPage {
  waitForSelector(selector: string, options: { timeout: number }): Promise<unknown>;
  evaluate(read: () => string): Promise<string>;
  isClosed(): boolean;
}

/**
 * Waits for the product name, and throws StoreProductGoneError when the page says there is no such product.
 * The sentence has to be there on two looks in a row, so a half-drawn page is not taken for a missing product.
 */
export async function waitForStoreProduct(
  page: ProductPage,
  selector: string,
  timeoutMs: number,
  sliceMs = 500,
): Promise<'ready' | 'timeout'> {
  const deadline = Date.now() + timeoutMs;
  let goneLooks = 0;
  while (Date.now() < deadline && !page.isClosed()) {
    const ready = await page.waitForSelector(selector, { timeout: sliceMs }).then(() => true, () => false);
    if (ready) return 'ready';
    const body = await page.evaluate(() => (document.body?.innerText || '').slice(0, 800)).catch(() => '');
    goneLooks = looksLikeProductGonePage(body) ? goneLooks + 1 : 0;
    if (goneLooks >= 2) throw new StoreProductGoneError();
  }
  return 'timeout';
}

const STORE_LINK = /smartstore\.naver\.com|brand\.naver\.com|brandconnect\.naver\.com/i;
const SHORT_LINK = /naver\.me\//i;
/** A short link that gave this much text led to an article or a blog post, not to a store. */
const READ_AS_ARTICLE = 400;

/**
 * [2026-09-03 live] A store link that gave no name, price, review or spec must not become an article about nothing.
 * Throws with the reason the crawl found; does nothing for other links or when any material came back.
 */
export function assertStoreMaterial(assembly: unknown, source: unknown, warnings: readonly string[] = []): void {
  const input = (assembly || {}) as Record<string, unknown>;
  const links = [input.rssUrl, input.affiliateLink, input.url, ...(Array.isArray(input.urlPatterns) ? input.urlPatterns : [])]
    .map((value) => String(value || ''));
  const got = (source || {}) as Record<string, any>;
  if (!links.some((link) => STORE_LINK.test(link))) {
    if (!links.some((link) => SHORT_LINK.test(link))) return;
    const storeFailed = warnings.some((warning) => warning.includes(STORE_CRAWL_FAILED) || warning.includes(STORE_PRODUCT_GONE_MESSAGE));
    if (!storeFailed && String(got.rawText || '').trim().length >= READ_AS_ARTICLE) return;
  }

  const name = String(got.productInfo?.name || got.metadata?.productInfo?.name || '').trim();
  const nameUsable = name.length >= 3 && !isStorePageTitle(name);
  const reviews = Array.isArray(got.productReviews) ? got.productReviews.length : 0;
  const hasSpec = String(got.productSpec || '').trim().length >= 40;
  const hasPrice = Boolean(got.productPrice || got.productInfo?.price);
  if (nameUsable || reviews > 0 || hasSpec || hasPrice) return;

  console.error(`[Main] ❌ 스토어 상품 재료 0 — 상품명="${name.slice(0, 60)}" 리뷰=0 스펙=없음 가격=없음. 글 생성을 시작하지 않습니다.`);
  if (warnings.some((warning) => warning.includes(STORE_PRODUCT_GONE_MESSAGE))) throw new StoreProductGoneError();
  throw new Error(STORE_PAGE_UNREADABLE_MESSAGE);
}
