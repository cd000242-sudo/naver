import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fillFromFirstPage } from '../crawler/storePageFill';
import type { StoreFirstPageProduct } from '../crawler/storeFirstPage';
import { selectDecisionUsefulReviewTexts } from '../crawler/shopping/utils/reviewTextSelection';

/** [2027-01-01 라이브] 화면의 칸 이름이 바뀌어 상품명은 검색용 제목, 설명은 0자, 사진은 1장, 브랜드는 주소의 "main" 으로 들어왔다. */
const READ = {
  name: '글리너 보풀 제거기 : 글리너 코리아',
  price: 36800,
  mainImage: 'https://shop-phinf.pstatic.net/20261223_223/a_PNG/1.png?type=m1000_pd',
  galleryImages: ['https://shop-phinf.pstatic.net/20261223_223/a_PNG/1.png?type=m1000_pd', 'https://phinf.pstatic.net/checkout.phinf/review1.jpg'],
  description: '',
  reviewTexts: ['스웨터 두 벌 하고 나니 힘들어요'],
};
const FIRST: StoreFirstPageProduct = {
  name: '글리너 수동 보풀제거기, 세탁소 전문가용',
  price: 36800,
  images: ['https://shop-phinf.pstatic.net/20261223_223/a_PNG/1.png?type=m1000_pd', 'https://shop-phinf.pstatic.net/20261223_9/b_JPEG/2.jpg?type=m1000_pd'],
  description: '브랜드: 글리너\n판매가: 36,800원\n판매자 설명: 날 세 개가 들어 있습니다.',
  reviewCount: 13299,
  rating: '4.63',
  brand: '글리너',
};

describe('화면에서 못 읽은 칸을 처음 온 페이지로 채우기', () => {
  it('상품명 · 설명 · 브랜드 · 별점 · 후기 수 · 사진첩을 채우고 후기는 그대로 둔다', () => {
    expect(fillFromFirstPage(READ, FIRST)).toEqual({
      ...READ,
      name: FIRST.name,
      description: FIRST.description,
      brand: '글리너',
      reviewCount: 13299,
      rating: '4.63',
      galleryImages: [...FIRST.images, 'https://phinf.pstatic.net/checkout.phinf/review1.jpg'],
    });
  });

  it('화면에서 읽은 값이 있으면 그 값을 지킨다', () => {
    const read = { ...READ, name: '글리너 수동 보풀제거기', price: 35000, brand: '글리너코리아', rating: '4.7', reviewCount: 20, description: '브랜드: 글리너\n무게: 140g' };
    const filled = fillFromFirstPage(read, FIRST);
    expect(filled).toMatchObject({ name: '글리너 수동 보풀제거기', price: 35000, brand: '글리너코리아', rating: '4.7', reviewCount: 20 });
    expect(filled.description).toBe('브랜드: 글리너\n무게: 140g\n판매가: 36,800원\n판매자 설명: 날 세 개가 들어 있습니다.');
  });

  it('값을 못 읽었으면 처음 온 페이지의 값을 쓰고, 처음 온 페이지가 없으면 손대지 않는다', () => {
    expect(fillFromFirstPage({ ...READ, price: 0, mainImage: null, galleryImages: [] }, FIRST)).toMatchObject({ price: 36800, mainImage: FIRST.images[0], galleryImages: FIRST.images });
    expect(fillFromFirstPage(READ, null)).toBe(READ);
  });

  it('상품을 읽는 두 길이 모두 채운 뒤에 돌려준다', () => {
    const source = readFileSync(path.resolve(__dirname, '../crawler/productSpecCrawler.ts'), 'utf8');
    expect(source.match(/return fillFromFirstPage\(\{/g)).toHaveLength(2);
    expect(source.match(/\}, await firstPage\.read\(resolvedUrl\)\);/g)).toHaveLength(2);
  });
});

describe('같은 후기가 두 번 들어오지 않는다', () => {
  it('뒤에 붙은 사진 · 동영상 표시를 떼고 하나로 본다', () => {
    const review = '전동 쓰다가 옷에 구멍이 나서 바꿨는데 수동이라 힘은 들어도 잘 돼요.';
    expect(selectDecisionUsefulReviewTexts([review, `${review}동영상컨텐츠`, `${review}사진/비디오 수6`])).toEqual([review]);
  });
});
