import { describe, expect, it } from 'vitest';

import { buildProductIdentity, isSameProduct } from '../crawler/textResearch/productIdentity';
import { collectProductResearch, PRODUCT_SECTION_TITLE } from '../crawler/textResearch/productResearch';

const NAME = '[특가] 다이슨 V15 디텍트 무선청소기 (블랙) 무료배송';
const long = (text: string): string => `${text} ${'써 본 느낌을 적는다. '.repeat(40)}`;

describe('product identity', () => {
  const identity = buildProductIdentity(NAME)!;

  it('takes brand and model out of the listing name', () => {
    expect(identity.brands).toEqual(['다이슨']);
    expect(identity.models).toEqual(['V15']);
  });

  it('rejects a sibling model and another brand', () => {
    expect(isSameProduct('다이슨 V15 디텍트 후기', '', identity)).toBe(true);
    expect(isSameProduct('다이슨 V12 디텍트 무선청소기 후기', '', identity)).toBe(false);
    expect(isSameProduct('다이슨 V150 무선청소기', '', identity)).toBe(false);
    expect(isSameProduct('삼성 V15 디텍트 무선청소기', '', identity)).toBe(false);
  });

  it('needs two core words when there is no model code, and gives up on vague names', () => {
    const plain = buildProductIdentity('락앤락 스텐 진공 텀블러 500ml')!;
    expect(isSameProduct('락앤락 스텐 텀블러 후기', '', plain)).toBe(true);
    expect(isSameProduct('락앤락 텀블러 후기', '', plain)).toBe(false);
    expect(buildProductIdentity('무선청소기')).toBeNull();
  });

  // Names of the owner's real listings: all three found nothing before.
  it('searches with the writer’s words and the product line, not with season or stock codes', () => {
    const pajama = buildProductIdentity('[엔믹스 PICK] 도씨 26FW 긴팔 카라 커플 겨울 잠옷 세트 남녀공용 홈웨어 27종 : DOSSY', '커플 겨울 잠옷')!;
    expect(pajama.models).toEqual([]);
    expect(pajama.queries[0]).toBe('도씨 커플 겨울 잠옷');
    expect(isSameProduct('도씨 커플 잠옷 겨울 후기', '', pajama)).toBe(true);
    expect(isSameProduct('도씨 여름 잠옷', '', pajama)).toBe(false);
    const jacket = buildProductIdentity('[씬라이트] 스파오 후드 재킷 SPJPG4TC24 : SPAO')!;
    expect(jacket.queries).toEqual(['스파오 씬라이트 후드 재킷']);
    expect(isSameProduct('SPAO 씬라이트 재킷 입어본 후기', '', jacket)).toBe(true);
    expect(isSameProduct('스파오 푸퍼 재킷', '', jacket)).toBe(false);
  });
});

describe('collectProductResearch', () => {
  it('keeps only the same product, under its own section, within 8,000 characters', async () => {
    const titles = ['다이슨 V15 사용기', '다이슨 V12 사용기', '다이슨 V15 한 달'];
    const text = await collectProductResearch(NAME, {
      searchBlogs: async () => titles.map((title, i) => ({ title, link: String(i) })),
      fetchArticle: async (url) => ({ content: long(titles[Number(url)]) }),
      collectTranscripts: async () => [],
    });
    expect(text.startsWith(PRODUCT_SECTION_TITLE)).toBe(true);
    expect(text).toContain('V15 한 달');
    expect(text).not.toContain('V12');
    expect(text.length).toBeLessThanOrEqual(8200);
  });

  it('returns nothing when the search fails', async () => {
    const text = await collectProductResearch(NAME, {
      searchBlogs: async () => { throw new Error('down'); },
      fetchArticle: async () => ({}),
      collectTranscripts: async () => { throw new Error('down'); },
    });
    expect(text).toBe('');
  });
});
