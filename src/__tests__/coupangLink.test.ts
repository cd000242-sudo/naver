// [2026-12-29] A Coupang link is never opened: the product name the owner typed leads, and no name or no material stops the run.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildCoupangSource, COUPANG_IMAGES_REFUSED_MESSAGE, COUPANG_NAME_NEEDED_MESSAGE, coupangNameTooShortMessage,
  coupangNothingFoundMessage, imagesRefusedMessage, isCoupangLink, nameLedShop, nameNeededMessage, requireCoupangProductName, splitCoupangLinks, type CoupangSourceDeps,
} from '../crawler/coupangLink';
import { PRODUCT_SECTION_TITLE } from '../crawler/textResearch/productResearch';
import { assembleContentSource } from '../sourceAssembler';

const NAME = '크리넥스 안심 3겹 키친타올';
const LINK = 'https://link.coupang.com/a/abc123';
const read = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8');

const deps = (over: Partial<CoupangSourceDeps> = {}): CoupangSourceDeps => ({
  research: vi.fn(async (source) => ({ ...source, rawText: `${source.rawText}\n${PRODUCT_SECTION_TITLE}\n\n[자료 1 — ${NAME} 한 달 후기]\n한 장으로 물기가 닦였다.` })),
  comparison: vi.fn(async () => '\n=== 유사 상품 시장 맥락 (비교 기준용 참고 자료) ===\n'),
  canSearch: true,
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe('which links are Coupang', () => {
  it('goes by the host, not by words elsewhere in the address', () => {
    for (const url of [LINK, 'https://www.coupang.com/vp/products/1?itemId=2', 'https://coupa.ng/x', ' https://m.coupang.com/vm/products/1 ']) {
      expect(isCoupangLink(url)).toBe(true);
    }
    for (const url of ['https://blog.naver.com/a/1?from=coupang.com', 'https://notcoupang.com/vp/1', 'https://naver.me/5Ne', 'coupang.com', '', undefined]) {
      expect(isCoupangLink(url)).toBe(false);
    }
  });

  it('keeps the other links of a mixed list', () => {
    expect(splitCoupangLinks(`${LINK}\nhttps://blog.naver.com/a/1`)).toEqual({ coupang: [LINK], others: 'https://blog.naver.com/a/1' });
    expect(splitCoupangLinks('https://naver.me/5Ne')).toEqual({ coupang: [], others: 'https://naver.me/5Ne' });
  });
});

describe('a Toss share link goes the same way', () => {
  const TOSS = 'https://toss.im/_m/xY_1-z';
  it('is known by the share address only: articles on toss.im are read like any page', () => {
    expect([TOSS, `${TOSS}/`, LINK].map(nameLedShop)).toEqual(['토스', '토스', '쿠팡']);
    for (const url of ['https://toss.im/tossfeed/article/1', 'https://toss.im.evil.kr/_m/a', 'https://toss.im/_m/a/b', 'https://naver.me/5Ne', '', undefined]) expect(nameLedShop(url)).toBe('');
    expect(splitCoupangLinks(`${TOSS}\nhttps://toss.im/tossfeed/article/1`)).toEqual({ coupang: [TOSS], others: 'https://toss.im/tossfeed/article/1' });
  });
  it('writes under its own shop name and never says Coupang', async () => {
    const { source, warnings } = await buildCoupangSource({ url: TOSS, name: NAME }, deps());
    expect(source.rawText).toContain('판매처: 토스');
    expect([source.rawText, ...warnings, nameNeededMessage('토스'), imagesRefusedMessage('토스'), coupangNameTooShortMessage('컵', '토스')].join(' ')).not.toContain('쿠팡');
  });
  it('stops without opening the page when the name is missing', async () => {
    const fetchSpy = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await expect(assembleContentSource({ rssUrl: TOSS, keywords: [] })).rejects.toThrow(nameNeededMessage('토스'));
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('the product name', () => {
  it('takes the listing name from the keyword box, with the amounts its commas split off', () => {
    expect(requireCoupangProductName({ keywords: [NAME, '140매', '8개', '주방 청소'] })).toBe(`${NAME}, 140매, 8개`);
    expect(requireCoupangProductName({ keywords: `${NAME}, 140매` })).toBe(`${NAME}, 140매`);
  });

  it('falls to the title when the keyword is too thin, and never to a link', () => {
    expect(requireCoupangProductName({ keywords: ['키친타올'], titles: [`${NAME} 써 보니`] })).toBe(`${NAME} 써 보니`);
    expect(() => requireCoupangProductName({ keywords: [LINK], titles: [undefined, LINK] })).toThrow(COUPANG_NAME_NEEDED_MESSAGE);
  });

  it('says what to type when there is no name, or when the name could be any product', () => {
    expect(() => requireCoupangProductName({ keywords: [], titles: [''] })).toThrow(COUPANG_NAME_NEEDED_MESSAGE);
    expect(() => requireCoupangProductName({ keywords: ['키친타올'] })).toThrow(coupangNameTooShortMessage('키친타올'));
  });

  it('lets the owner who used a plainly named product write about it', () => {
    const memo = '두 달째 정수기 대신 마시는데 물맛이 순하고 병이 얇아서 버릴 때 구기기 쉬웠다. 뚜껑은 조금 뻑뻑하다.';
    expect(requireCoupangProductName({ keywords: ['탐사 샘물', '2L', '12개'], personalExperience: memo })).toBe('탐사 샘물, 2L, 12개');
    expect(() => requireCoupangProductName({ keywords: [], personalExperience: memo })).toThrow(COUPANG_NAME_NEEDED_MESSAGE);
  });

  it('uses no words the stop window reads as an engine limit or an account problem', () => {
    const all = [COUPANG_NAME_NEEDED_MESSAGE, COUPANG_IMAGES_REFUSED_MESSAGE, coupangNameTooShortMessage(NAME),
      coupangNothingFoundMessage(NAME, true), coupangNothingFoundMessage(NAME, false)].join(' ');
    expect(all).not.toMatch(/한도|초과|쿼터|로그인|403|429|denied|quota|limit/i);
  });
});

describe('the source', () => {
  const input = { url: LINK, name: NAME };

  it('writes from what others said about the product and never invents a price or a review', async () => {
    const { source, warnings } = await buildCoupangSource(input, deps());
    expect(source.title).toBe(NAME);
    expect(source.rawText).toContain(`상품명: ${NAME}`);
    expect(source.rawText).toContain('판매처: 쿠팡');
    expect(source.rawText).toContain('확인되지 않았으니 쓰지 않는다');
    expect(source.rawText.indexOf(PRODUCT_SECTION_TITLE)).toBeLessThan(source.rawText.indexOf('유사 상품 시장 맥락'));
    expect(source.productPrice).toBeUndefined();
    expect(source.productReviews).toBeUndefined();
    expect(source.productSpec).toBeUndefined();
    expect(warnings.join(' ')).toContain(NAME);
  });

  it('stops instead of writing about nothing, and does not look for prices either', async () => {
    const empty = deps({ research: vi.fn(async (source) => source) });
    await expect(buildCoupangSource(input, empty)).rejects.toThrow(coupangNothingFoundMessage(NAME, true));
    expect(empty.comparison).not.toHaveBeenCalled();
    await expect(buildCoupangSource(input, { ...empty, canSearch: false })).rejects.toThrow('네이버 검색 키가 없어');
  });

  it('does not take a list of the brand\'s other items for this product', async () => {
    const withPiece = (title: string, body: string) => deps({ research: async (source) => ({ ...source, rawText: `${source.rawText}\n${PRODUCT_SECTION_TITLE}\n\n[자료 1 — ${title}]\n${body}` }) });
    const brush = { url: LINK, name: '코멧 홈 욕실 청소솔' };
    await expect(buildCoupangSource(brush, withPiece('욕실 청소솔 추천 7종', '코멧 변기솔 세트\n코멧 롱 스탠드 바닥솔'))).rejects.toThrow('찾지 못해');
    await expect(buildCoupangSource(brush, withPiece('살림템 2가지 (코멧 테이프 클리너·변기 청소솔)', '코멧 압축봉 5종\n욕실은 습하다'))).rejects.toThrow('찾지 못해');
    await expect(buildCoupangSource(input, withPiece('크리넥스 키친타올 써 보니', '크리넥스 안심 3겹 키친타올을 한 통 다 썼다.'))).resolves.toBeTruthy();
    const memo = '욕실 바닥을 두 달 닦아 보니 솔이 빳빳해서 줄눈은 잘 닦이는데 손잡이가 짧아 허리를 숙여야 했다.';
    const { source } = await buildCoupangSource({ ...brush, personalExperience: memo }, withPiece('욕실 청소솔 추천 7종', '코멧 변기솔 세트'));
    expect(source.rawText).not.toContain('변기솔');
  });

  it('goes on with the owner\'s own memo, but a queue that repeats the link or the name is not a draft', async () => {
    const empty = deps({ research: async (source) => source });
    const memo = '주방에서 한 달 썼는데 두 장이면 기름이 다 닦이고 젖어도 잘 안 찢어졌다. 다만 심이 얇다.';
    await expect(buildCoupangSource({ ...input, personalExperience: memo }, empty)).resolves.toMatchObject({ source: { personalExperience: memo } });
    await expect(buildCoupangSource({ ...input, draftText: `${LINK}?${'a'.repeat(300)}` }, empty)).rejects.toThrow();
    await expect(buildCoupangSource({ ...input, draftText: NAME }, empty)).rejects.toThrow();
  });
});

describe('wiring', () => {
  it('stops without a single request when the name is missing', async () => {
    const fetchSpy = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    await expect(assembleContentSource({ rssUrl: LINK, keywords: [] })).rejects.toThrow(COUPANG_NAME_NEEDED_MESSAGE);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('comes before the store crawl, and the photo collector answers without opening the page', () => {
    const assembler = read('sourceAssembler.ts');
    expect(assembler.indexOf('splitCoupangLinks(rssUrlInput)')).toBeLessThan(assembler.indexOf('const isNaverStoreUrl = rssUrlInput'));
    const collector = read('main/ipc/imageCollectShoppingHandlers.ts');
    expect(collector.indexOf('const closedShop = nameLedShop(url);')).toBeLessThan(collector.indexOf('collectShoppingImages(url'));
    expect(collector).toContain('!nameLedShop(url) && hopCount');
  });
});
