import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  assertStoreMaterial, looksLikeProductGonePage, STORE_CRAWL_FAILED, STORE_PAGE_UNREADABLE_MESSAGE,
  STORE_PRODUCT_GONE_MESSAGE, StoreProductGoneError, waitForStoreProduct,
} from '../crawler/storeProductGone';
import { gstopClassify } from '../generationStop/stopClassifier';

/** [2026-12-28 라이브] 없는 상품 화면이 8초 대기 → 다시 열기 → "클로드 코드 한도 초과"로 끝난 사고 */
const GONE = '상품이 존재하지 않습니다.\n상품이 삭제되었거나 변경 혹은 삭제되어\n요청하신 페이지를 찾을 수 없습니다.\n이전 페이지로 가기';
const readSource = (file: string) => readFileSync(path.resolve(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');

function fakePage(bodies: string[], readyAt = -1) {
  let look = 0;
  return {
    looks: () => look,
    isClosed: () => false,
    waitForSelector: vi.fn(async () => { if (look !== readyAt) throw new Error('Timeout'); }),
    evaluate: vi.fn(async () => bodies[Math.min(look++, bodies.length - 1)]),
  };
}

describe('없는 상품 화면', () => {
  it('화면 윗부분의 문장으로 알아보고, 아래쪽 후기에 같은 말이 있어도 속지 않는다', () => {
    expect(looksLikeProductGonePage(GONE)).toBe(true);
    expect(looksLikeProductGonePage('겨울 잠옷 세트 23,900원 구매하기')).toBe(false);
    expect(looksLikeProductGonePage(`${'상품 설명 '.repeat(300)}상품이 존재하지 않습니다`)).toBe(false);
  });

  it('두 번 이어서 보이면 바로 멈춘다', async () => {
    const page = fakePage([GONE]);
    await expect(waitForStoreProduct(page, 'h3', 8000, 1)).rejects.toBeInstanceOf(StoreProductGoneError);
    expect(page.looks()).toBe(2);
  });

  it('그려지는 도중 한 번 스친 것은 넘기고 상품을 기다린다', async () => {
    await expect(waitForStoreProduct(fakePage([GONE, '', '잠옷 세트'], 3), 'h3', 8000, 1)).resolves.toBe('ready');
  });

  it('상품 이름이 끝내 안 보이면 전처럼 시간 초과로 돌려준다', async () => {
    await expect(waitForStoreProduct(fakePage(['잠옷 세트 23,900원']), 'h3', 20, 1)).resolves.toBe('timeout');
    await expect(waitForStoreProduct({ ...fakePage(['']), isClosed: () => true }, 'h3', 8000, 1)).resolves.toBe('timeout');
  });
});

describe('재료 없는 상품 글 막기', () => {
  const link = { rssUrl: 'https://naver.me/FfsPUleb' };

  it('없는 상품이면 그렇게 말하고, 못 읽었으면 못 읽었다고 말한다', () => {
    expect(() => assertStoreMaterial(link, { rawText: '짧은 단서' }, [`URL 크롤링 실패 (x): ${STORE_PRODUCT_GONE_MESSAGE}`])).toThrow(StoreProductGoneError);
    expect(() => assertStoreMaterial(link, { rawText: '짧은 단서' }, [`URL 크롤링 실패 (x): ${STORE_CRAWL_FAILED}`])).toThrow(STORE_PAGE_UNREADABLE_MESSAGE);
    expect(() => assertStoreMaterial({ url: 'https://brand.naver.com/a/products/1' }, { rawText: '가'.repeat(900) })).toThrow(STORE_PAGE_UNREADABLE_MESSAGE);
  });

  it('상품 이름·가격·후기 가운데 하나라도 있으면 지나간다', () => {
    expect(() => assertStoreMaterial(link, { metadata: { productInfo: { name: '도씨 겨울 잠옷 세트' } } })).not.toThrow();
    expect(() => assertStoreMaterial(link, { productPrice: '23,900원' })).not.toThrow();
    expect(() => assertStoreMaterial(link, { productReviews: ['따뜻해요'] })).not.toThrow();
  });

  it('기사나 블로그로 이어진 짧은 링크는 상품으로 따지지 않는다', () => {
    expect(() => assertStoreMaterial(link, { rawText: '기사 본문 '.repeat(100) })).not.toThrow();
    expect(() => assertStoreMaterial({ rssUrl: 'https://n.news.naver.com/article/1/2' }, { rawText: '' })).not.toThrow();
    expect(() => assertStoreMaterial(link, { rawText: '긴 초안 '.repeat(200) }, [`URL 크롤링 실패 (x): ${STORE_CRAWL_FAILED}`])).toThrow();
  });
});

describe('멈춘 까닭을 한도 초과라고 하지 않는다', () => {
  it('두 문구 모두 엔진을 바꾸라는 창을 띄우지 않고, 한도로 읽힐 말이 없다', () => {
    for (const message of [STORE_PRODUCT_GONE_MESSAGE, STORE_PAGE_UNREADABLE_MESSAGE]) {
      expect(gstopClassify(new Error(message), 'text', 'agent-claude')).toBeNull();
      expect(message).not.toMatch(/429|한도|할당량|quota|로그인|인증|타임아웃/i);
    }
    expect(gstopClassify(new Error('원인 코드: rate_limited'), 'text', 'agent-claude')?.cause).toBe('limit');
  });

  it('없는 상품이면 다시 열지 않고 위로 알린다', () => {
    expect(readSource('crawler/productSpecCrawler.ts').match(/instanceof StoreProductGoneError\) throw/g)).toHaveLength(2);
    expect(readSource('sourceAssembler.ts').match(/instanceof StoreProductGoneError\)/g)).toHaveLength(3);
    expect(readSource('main.ts').match(/assertStoreMaterial\(/g)).toHaveLength(2);
  });
});
