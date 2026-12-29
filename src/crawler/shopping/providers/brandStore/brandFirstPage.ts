/**
 * [2026-12-29 live] A brand store product with nine photos came back empty: opening each photo one by one used up the
 * 45 second limit before the name, price and reviews were read. The first page already carries all of the official
 * photos and the product facts, so its photos replace the clicking, and its facts are the answer when time runs out.
 */
import type { StoreFirstPageProduct } from '../../../storeFirstPage.js';
import type { CollectionResult } from '../../types.js';

export const FIRST_PAGE_STRATEGY = 'store-first-page';

export function collectionFromFirstPage(product: StoreFirstPageProduct | null, timing: number): CollectionResult {
  if (!product || product.images.length === 0) {
    return { success: false, images: [], usedStrategy: FIRST_PAGE_STRATEGY, timing, error: '처음 온 페이지에 상품이 없습니다' };
  }
  return {
    success: true,
    images: product.images.map((url, index) => ({ url, type: index === 0 ? 'main' as const : 'gallery' as const })),
    productInfo: {
      name: product.name,
      ...(product.price ? { price: String(product.price) } : {}),
      description: product.description,
      ...(product.brand ? { brand: product.brand } : {}),
      ...(product.reviewCount ? { reviewCount: product.reviewCount } : {}),
      ...(product.rating ? { rating: product.rating } : {}),
    },
    usedStrategy: FIRST_PAGE_STRATEGY,
    timing,
  };
}
