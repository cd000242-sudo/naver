import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { mapBrandStoreCollectionToAffiliateProduct } from '../crawler/shopping/brandStoreAffiliateCrawler';
import { BrandStoreProvider } from '../crawler/shopping/providers/BrandStoreProvider';
import { collectionFromFirstPage } from '../crawler/shopping/providers/brandStore/brandFirstPage';

/** [2026-12-29 라이브] 사진 9장짜리 브랜드 상점 상품이 45초 제한에 걸려 이름 · 가격까지 빈손이 된 사고. */
const LINK = 'https://brand.naver.com/pulio_official/products/11236043404';
const PRODUCT = {
  name: '풀리오 풀리지 허벅지 마사지기 선물세트 쇼핑백 M',
  price: 219000,
  images: ['https://shop-phinf.pstatic.net/a/1.jpg?type=m1000_pd', 'https://shop-phinf.pstatic.net/a/2.jpg?type=m1000_pd'],
  description: '브랜드: 풀리오\n판매가: 219,000원',
  reviewCount: 6057,
  rating: '4.82',
  brand: '풀리오',
};

describe('브랜드 상점: 처음 온 페이지로 답하기', () => {
  it('이름 · 가격 · 사진 · 평점이 글 재료까지 간다', () => {
    const product = mapBrandStoreCollectionToAffiliateProduct(collectionFromFirstPage(PRODUCT, 3), LINK);
    expect(product).toMatchObject({ name: PRODUCT.name, price: 219000, reviewCount: 6057, rating: '4.82', galleryImages: PRODUCT.images, description: PRODUCT.description });
    expect(product?.reviewTexts).toBeUndefined();
  });

  it('처음 온 페이지에 상품이나 사진이 없으면 성공이라 하지 않는다', () => {
    expect(collectionFromFirstPage(null, 0).success).toBe(false);
    expect(collectionFromFirstPage({ ...PRODUCT, images: [] }, 0).success).toBe(false);
  });

  it('창에서 읽기가 끊기면 바로 다음 차례이고, 그 창이 연 상품일 때만 답한다', async () => {
    const provider = new BrandStoreProvider();
    const order = [...provider.strategies].sort((a, b) => a.priority - b.priority).map((one) => one.name);
    expect(order).toEqual(['puppeteer-direct', 'store-first-page', 'mobile-og-meta']);

    const answer = (url: string) => provider.strategies.find((one) => one.name === 'store-first-page')!.execute(url);
    expect((await answer(LINK)).success).toBe(false);
    (provider as any).firstPage = { pageUrl: LINK, read: async () => PRODUCT };
    expect((await answer(LINK.replace('https://brand', 'https://m.brand'))).productInfo?.name).toBe(PRODUCT.name);
    expect((await answer('https://brand.naver.com/pulio_official/products/1')).success).toBe(false);
  });

  it('처음 온 페이지에 큰 사진이 있으면 사진을 하나씩 누르지 않는다', () => {
    const source = readFileSync(path.resolve(__dirname, '../crawler/shopping/providers/BrandStoreProvider.ts'), 'utf8').replace(/\r\n/g, '\n');
    expect(source.indexOf('watchStoreFirstPage(page)')).toBeLessThan(source.indexOf('navigateWithRetry(page, pageUrl)'));
    expect(source).toContain('Math.max(directThumbUrls.length, firstPageImages.length) < Math.min(3, thumbImgs.length)');
  });
});
