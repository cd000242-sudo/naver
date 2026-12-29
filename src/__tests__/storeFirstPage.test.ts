import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readStoreFirstPage, watchStoreFirstPage } from '../crawler/storeFirstPage';
import { isEmptyProductCrawl } from '../crawler/storeCrawlSanity';

/** [2026-12-29 라이브] 팔고 있는 상품인데 페이지가 스스로 「상품이 존재하지 않습니다」로 바뀐 사고. 값은 그날 받은 페이지의 것이다. */
const PRODUCT = {
  id: 11821085353,
  category: { wholeCategoryName: '패션잡화>모자>방한모자' },
  name: '호주 AS 에버어그 성인 키즈 양털 양모 어그귀마개 이어머프 EARMUFF',
  dispName: '호주 AS 에버어그 성인 키즈 양털 양모 어그귀마개 이어머프 EARMUFF',
  salePrice: 67000,
  naverShoppingSearchInfo: { brandName: '에버어그', modelName: 'ASA016, ASA013' },
  benefitsView: { discountedSalePrice: 39600 },
  reviewAmount: { totalReviewCount: 31, averageReviewScore: 4.77 },
  representativeImageUrl: 'https://shop-phinf.pstatic.net/20261019_202/a_PNG/1.png',
  optionalImageUrls: ['https://shop-phinf.pstatic.net/20261019_243/b_JPEG/2.jpg', 'https://shop-phinf.pstatic.net/20261019_202/a_PNG/1.png'],
  detailContents: { detailContentText: '양가죽 & 양모로 만든 귀마개입니다.\n  현지에서 항공 직배송 됩니다.' },
  freeDelivery: true,
};
const URL = 'https://smartstore.naver.com/gb-company/products/11821085353?NaPm=ct%3Dx';
const pageWith = (data: unknown) => `<html><head><meta property="og:title" content="x"></head><body><script>window.__PRELOADED_STATE__={}</script>
<script>window.__QUERY_STATE__=${JSON.stringify({ mutations: [], queries: [
  { queryKey: ['homeSetting', 'detail', 'c'], state: { data: { id: 1 } } },
  { queryKey: ['simpleProduct', 'forDetailPage', 'c', 11821085353, {}], state: { data } },
] })}</script></body></html>`;

describe('처음 온 스토어 페이지에서 상품 읽기', () => {
  it('이름 · 할인가 · 사진 · 평점과 판매자 설명을 읽는다', () => {
    const product = readStoreFirstPage(pageWith(PRODUCT), '11821085353');
    expect(product).toMatchObject({ name: PRODUCT.name, price: 39600, reviewCount: 31, rating: '4.77', brand: '에버어그' });
    expect(product?.images).toEqual([
      'https://shop-phinf.pstatic.net/20261019_202/a_PNG/1.png?type=m1000_pd',
      'https://shop-phinf.pstatic.net/20261019_243/b_JPEG/2.jpg?type=m1000_pd',
    ]);
    expect(product?.description.split('\n')).toEqual([
      '브랜드: 에버어그', '모델: ASA016, ASA013', '분류: 패션잡화>모자>방한모자', '판매가: 39,600원', '정가: 67,000원',
      '배송비: 무료', '구매 평점: 4.77점 (리뷰 31건)', '판매자 설명: 양가죽 & 양모로 만든 귀마개입니다. 현지에서 항공 직배송 됩니다.',
    ]);
    expect(isEmptyProductCrawl({ ...product })).toBe(false);
  });

  it('페이지에 없는 값은 지어내지 않는다', () => {
    const product = readStoreFirstPage(pageWith({ id: 11821085353, name: '이름만 있는 상품', salePrice: 12000 }), '11821085353');
    expect(product).toEqual({ name: '이름만 있는 상품', price: 12000, images: [], description: '판매가: 12,000원', reviewCount: undefined, rating: undefined, brand: undefined });
  });

  it('다른 상품이거나, 정말 없는 상품이거나, 자료가 깨졌으면 없다고 한다', () => {
    expect(readStoreFirstPage(pageWith(PRODUCT), '999')).toBeNull();
    expect(readStoreFirstPage(pageWith(null), '11821085353')).toBeNull();
    expect(readStoreFirstPage('<script>window.__QUERY_STATE__={"queries":[</script>', '11821085353')).toBeNull();
    expect(readStoreFirstPage('<title>[에러] 에러페이지 - 시스템오류</title>', '11821085353')).toBeNull();
    expect(readStoreFirstPage(undefined, '11821085353')).toBeNull();
  });
});

describe('창이 처음 받은 페이지를 챙겨 두기', () => {
  function fakePage() {
    const listeners: Array<(response: any) => void> = [];
    const answer = (url: string, type: string, body: () => Promise<string>) => listeners.forEach((listen) => listen({
      url: () => url, text: body, request: () => ({ resourceType: () => type }),
    }));
    return { page: { on: (_: 'response', listen: (response: any) => void) => listeners.push(listen) }, answer };
  }

  it('뒤이은 요청이 거절돼도 처음 온 페이지의 상품을 돌려준다', async () => {
    const { page, answer } = fakePage();
    const first = watchStoreFirstPage(page);
    answer('https://brandconnect.naver.com/affiliates/1?channelProductNo=11821085353', 'document', async () => '<html></html>');
    answer(URL, 'document', async () => pageWith(PRODUCT));
    answer('https://smartstore.naver.com/i/v2/channels/c/products/11821085353?withWindow=false', 'xhr', async () => '[에러] 에러페이지');
    expect((await first.read(URL))?.name).toBe(PRODUCT.name);
  });

  it('페이지를 못 받았거나 읽다가 끊기면 없다고 한다', async () => {
    const { page, answer } = fakePage();
    const first = watchStoreFirstPage(page);
    expect(await first.read(URL)).toBeNull();
    answer(URL, 'document', async () => { throw new Error('closed'); });
    expect(await first.read(URL)).toBeNull();
    expect(await first.read('https://www.naver.com/')).toBeNull();
  });
});

describe('상품을 읽는 두 길에 이어져 있다', () => {
  const source = readFileSync(path.resolve(__dirname, '../crawler/productSpecCrawler.ts'), 'utf8').replace(/\r\n/g, '\n');

  it('창을 열기 전에 챙기기 시작하고, 없는 상품 화면이면 챙긴 것부터 본다', () => {
    const flow = source.slice(source.indexOf('export async function crawlFromAffiliateLink'));
    for (const [watch, open] of [['watchStoreFirstPage(bcPage)', 'bcPage.goto(resolvedUrl'], ['watchStoreFirstPage(page)', 'navigateWithRetry(page, resolvedUrl)']]) {
      expect(flow.indexOf(watch), watch).toBeGreaterThan(-1);
      expect(flow.indexOf(watch), watch).toBeLessThan(flow.indexOf(open));
    }
    expect(flow.match(/= await productFromFirstPage\(/g)).toHaveLength(2);
  });

  it('글 재료의 브랜드는 스토어 주소 이름이 아니라 상품의 브랜드다', () => {
    const assembler = readFileSync(path.resolve(__dirname, '../sourceAssembler.ts'), 'utf8');
    expect(assembler.match(/= productInfo\.brand \|\| storeName;/g)).toHaveLength(2);
    expect(assembler.match(/= retryInfo\.brand \|\| storeName;/g)).toHaveLength(2);
    expect(assembler).not.toMatch(/brand: storeName/);
  });
});
