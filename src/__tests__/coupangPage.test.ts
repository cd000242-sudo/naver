// 「쿠팡 화면 가져오기」: the owner copies the page in their own browser; the app keeps the product's parts and nobody's name (2026-12-30).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildCoupangSource } from '../crawler/coupangLink';
import { coupangPageMaterial, findCoupangPage, parseCoupangPage, productIdOf, rememberCoupangPage } from '../crawler/coupangPage';
import { createCoupangPageWatch } from '../main/services/coupangPageWatch';
import { assembleContentSource } from '../sourceAssembler';

const NAME = '한빛 스티커 제거제, 250ml, 1개';
const LINK = 'https://link.coupang.com/a/abc123';
/** Laid out like a page that was really copied on 2026-12-30, with made-up words. */
const PAGE = `판매자 가입고객센터로그아웃김*수 님즐겨찾기입점신청
카테고리

최근본상품
20
쿠팡 홈
생활용품
한빛
브랜드샵
${NAME}
28,001 개 상품평

한 달간 1만명 이상 구매했어요



4,890원
(1개당 4,890원)
새벽도착
무료배송
내일(목) 12/31 새벽 7시 전 도착
적립
최대 49원
수량빼기
수량더하기
장바구니 담기
바로구매
형태: 스프레이형
제형: 액상형
쿠팡상품번호: 8341574995 - 23187328234
추천이런건 어때요?
다른 회사 접착제 제거제, 3개
함께 비교하면 좋을 상품
다른 회사 스크래퍼 세트, 1세트
할인
40,500
82%
6,900
상품상세
상품평 (28,001)
상품문의
배송/교환/반품 안내
필수 표기 정보
품목 및 제품명\t제거제 / 스티커제거제\t용도(표백제의 경우 계열을 함께표시) 및 제형\t일반용(접착제제거용) / 스프레이형
효과,효능 (승인대상 제품에 한함)\t해당없음\t제조국 및 제조사\t컨텐츠 참조
필수 표기 정보 더보기
더보기
특장점
테이프 잔여물, 자동차 타르 등을 제거할 때 사용
스크래퍼로 흠집을 내고 제거제를 뿌린 뒤 조금씩 밀어 제거
다른 고객이 함께 본 상품
다른 회사 크리너 420ml, 1개
6,330원
상품평
동일한 상품에 대해 작성된 상품평으로, 판매자는 다를 수 있습니다.
박*영
2026.12.20
판매자: 쿠팡(주)
한빛 스티커 제거제, 250ml, 1개
유리에 붙은 스티커를 뿌리고 삼 분 두었더니 한 번에 밀렸어요
냄새가 있어서 창문을 열고 썼어요
세정력
아주 좋아요
12명에게 도움 됨
도움이 돼요
신고하기
리뷰쓰는고양이
2026.12.11
판매자: 쿠팡(주)
플라스틱 통에 쓰니 겉이 살짝 뿌옇게 됐으니 작은 곳에 먼저 해 보세요
문의는 010-1234-5678 로 주세요
도움이 돼요
신고하기
상품문의
문의하기
질문
250ml | 1개 쿠팡
2026/12/28 07:46:24
창틀 실리콘때(곰팡이)제거도 가능한가요
답변
[COUPANG]
2026/12/28 10:10:12
안녕하세요
스티커 제거제로 안내되어 있으며 곰팡이 제거제는 아닌 점 참고 부탁드립니다.
감사합니다.
질문
250ml | 1개 쿠팡
2026/12/26 22:32:13
바닥 매트에 남은 끈끈이에 사용 가능 할까요?
답변
[COUPANG]
2026/12/27 09:17:56
고객님의 문의 사항은 업체(제조사) 확인 후에 답변 드릴 수 있습니다.
답변
[COUPANG]
2026/12/29 14:40:48
안녕하세요. 테이프의 점착 잔여물에도 사용 가능합니다.
질문
250ml | 1개 쿠팡
2026/12/16 16:15:25
차에 써도 흠집이 안 나나요?
답변
by AI
AI 답변은 내용에 오류가 있을 수 있습니다.
2026/12/16 16:16:31
사전 테스트 후 사용하시기 바랍니다.
전체보기
배송정보
배송방법\t순차배송\t배송비\t무료배송
다른 고객이 함께 구매한 상품
다른 회사 크리너, 2개
회사소개`;
const page = parseCoupangPage(PAGE)!;

describe('복사한 쿠팡 화면 읽기', () => {
  it('이름, 값, 상품평 수, 제품 정보를 읽는다', () => {
    expect(page).toMatchObject({ id: '8341574995', name: NAME, price: '4,890원', was: '', reviewCount: '28,001', sold: '한 달간 1만명 이상 구매했어요' });
    expect(page.specs).toEqual(['형태: 스프레이형', '제형: 액상형', '품목 및 제품명: 제거제 / 스티커제거제', '용도 및 제형: 일반용(접착제제거용) / 스프레이형']);
    expect(page.detail).toEqual(['테이프 잔여물, 자동차 타르 등을 제거할 때 사용', '스크래퍼로 흠집을 내고 제거제를 뿌린 뒤 조금씩 밀어 제거']);
  });
  it('사람 이름과 연락처, 상품평, 다른 상품은 남기지 않는다', () => {
    const all = JSON.stringify(page) + coupangPageMaterial(page, '2026년 12월 30일');
    for (const word of ['김*수', '박*영', '리뷰쓰는고양이', '010-1234', '다른 회사', '2026.12.20']) expect(all).not.toContain(word);
    expect(all).not.toContain('삼 분 두었더니');
  });
  it('판매처가 답한 문의만 쓰고, 기계가 쓴 답과 답이 아닌 답은 뺀다', () => {
    expect(page.questions).toEqual([
      { question: '창틀 실리콘때(곰팡이)제거도 가능한가요', answer: '스티커 제거제로 안내되어 있으며 곰팡이 제거제는 아닌 점 참고 부탁드립니다.' },
      { question: '바닥 매트에 남은 끈끈이에 사용 가능 할까요?', answer: '안녕하세요. 테이프의 점착 잔여물에도 사용 가능합니다.' },
    ]);
  });
  it('할인은 앞뒤 값과 할인율이 맞을 때만 정하고, 아니면 값을 쓰지 않는다', () => {
    const with_ = (lines: string) => parseCoupangPage(PAGE.replace('\n4,890원\n', `\n${lines}\n`))!;
    expect(with_('10%\n10,000원\n9,000원')).toMatchObject({ price: '9,000원', was: '10,000원' });
    expect(with_('10,000원\n9,500원\n9,000원')).toMatchObject({ price: '', was: '' });
    expect(coupangPageMaterial(with_('10,000원\n9,500원'), '오늘')).toContain('가격과 할인율은 쓰지 않는다');
  });
  it('상품평이 하나도 없는 상품도 읽고, 쿠팡 상품 화면이 아니면 읽지 않는다', () => {
    expect(parseCoupangPage(PAGE.replace('28,001 개 상품평\n', ''))).toMatchObject({ name: NAME, reviewCount: '' });
    for (const other of ['', '그냥 복사한 글', LINK, '쿠팡 홈\n전기요 싱글\n전체 상품\n4,890원']) expect(parseCoupangPage(other)).toBeNull();
    expect(parseCoupangPage(PAGE.replace(/\n/g, '\r\n'))).toEqual(page);
  });
});

describe('복사를 기다리기', () => {
  const play = (texts: string[], link = LINK) => {
    let now = 0; let at = 0;
    const watch = createCoupangPageWatch({ readText: () => texts[Math.min(at, texts.length - 1)]!, now: () => now, sleep: async (ms) => { now += ms; at += 1; } });
    return { watch, found: watch.wait(link) };
  };
  it('상품 화면이 복사될 때까지 기다린다', async () => {
    await expect(play(['전에 복사한 것', '전에 복사한 것', '다른 글', PAGE]).found).resolves.toMatchObject({ page: { name: NAME } });
  });
  it('주소의 상품과 다르면 알리고, 10분이 지나거나 멈추면 끝난다', async () => {
    await expect(play(['', PAGE], 'https://www.coupang.com/vp/products/1').found).resolves.toEqual({ stopped: 'other-product', name: NAME });
    await expect(play(['', PAGE], 'https://www.coupang.com/vp/products/8341574995?itemId=2').found).resolves.toHaveProperty('page');
    await expect(play(['그대로']).found).resolves.toEqual({ stopped: 'timeout' });
    const { watch, found } = play(['그대로']);
    watch.stop();
    await expect(found).resolves.toEqual({ stopped: 'cancelled' });
  });
});

describe('가져온 화면으로 쓰기', () => {
  const deps = { research: vi.fn(async (source: any) => source), comparison: vi.fn(async () => ''), canSearch: false };
  it('찾은 글이 없어도 멈추지 않고, 화면에 있던 것을 자료로 준다', async () => {
    const { source, warnings } = await buildCoupangSource({ url: LINK, name: NAME, copied: { page, at: new Date(2026, 11, 30).getTime() } }, deps);
    expect(source.rawText).toContain('가격: 4,890원 (2026년 12월 30일 화면)');
    expect(source.rawText).toContain('곰팡이 제거제는 아닌 점');
    expect(source.rawText).not.toContain('상품 페이지는 읽지 않았다');
    expect(source).toMatchObject({ productPrice: '4,890원' });
    expect(warnings[0]).toContain('가져온 상품 화면');
  });
  it('링크마다 하루 동안 기억하고, 이름을 적지 않아도 그 상품으로 쓴다', async () => {
    rememberCoupangPage(` ${LINK} `, page, 1000);
    expect(findCoupangPage(LINK, 2000)?.page).toBe(page);
    expect(findCoupangPage('https://link.coupang.com/a/other', 2000)).toBeNull();
    expect(findCoupangPage(LINK, 1000 + 25 * 60 * 60 * 1000)).toBeNull();
    expect(productIdOf(LINK)).toBe('');
    rememberCoupangPage(LINK, page);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
    const { source } = await assembleContentSource({ rssUrl: LINK, keywords: [] } as any);
    vi.unstubAllGlobals();
    expect(source.title).toBe(NAME);
    expect(source.rawText).toContain('스프레이형');
  });
  it('앱이 쿠팡을 열어 읽는 길은 없다: 사람의 브라우저로 열기만 한다', () => {
    const read = (file: string): string => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const handler = read('main/ipc/coupangPageHandlers.ts');
    expect(handler).toContain('shell.openExternal(link)');
    for (const file of ['main/ipc/coupangPageHandlers.ts', 'main/services/coupangPageWatch.ts', 'crawler/coupangPage.ts']) expect(read(file)).not.toMatch(/fetch\(|axios|puppeteer|playwright|BrowserWindow\(/);
    expect(read('main.ts')).toContain('registerCoupangPageHandlers();');
    expect(read('../scripts/copy-static.mjs')).toContain("'coupangGrab.js'");
    expect(read('../public/index.html')).toContain('coupang-grab.css');
  });
});
