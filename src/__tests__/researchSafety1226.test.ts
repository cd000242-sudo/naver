/** Writing material: the very same product, mall links, video age and block splitting. Network-free. */
import { describe, expect, it } from 'vitest';

import { buildProductIdentity, isSameProduct } from '../crawler/textResearch/productIdentity';
import { isCommerceLink } from '../crawler/textResearch/linkSupplement';
import { pickTranscriptVideos, toTranscriptDocument } from '../crawler/textResearch/youtubeTranscriptPick';
import { filterOnTopicSupplement } from '../content/supplementTopicGuard';

const same = (name: string, title: string): boolean => isSameProduct(title, '', buildProductIdentity(name)!);

describe('세대와 변형이 다른 제품은 같은 제품이 아니다', () => {
  const cases: Array<[string, string[], string[]]> = [
    ['애플 아이폰 17 프로 256GB 자급제', ['애플 아이폰 17 프로 자급제 후기', '애플 아이폰17 프로 후기', '애플 아이폰 17과 16 프로 비교'],
      ['애플 아이폰 16 프로 자급제 한 달 사용 후기', '애플 아이폰 프로 후기', '애플 아이폰 17 프로 맥스 후기', '애플 아이폰 17 후기']],
    ['애플 아이폰17 프로 자급제', ['애플 아이폰 17 프로 자급제 후기'], ['애플 아이폰 16 프로 자급제 후기']],
    ['애플 에어팟 프로 3세대 노이즈캔슬링 무선 이어폰', ['애플 에어팟 프로 3세대 노이즈캔슬링 후기', '애플 에어팟 프로 3rd 노이즈캔슬링 이어폰'],
      ['애플 에어팟 프로 2세대 노이즈캔슬링 이어폰 후기', '애플 에어팟 3세대 노이즈캔슬링 이어폰']],
    ['삼성전자 갤럭시 S25 자급제', ['삼성전자 갤럭시 s25 자급제 후기'], ['삼성전자 갤럭시 S25 울트라 후기', '삼성전자 갤럭시 S24 후기', '삼성전자 갤럭시 S25플러스 후기', '삼성전자 갤럭시 S25 FE 후기']],
    ['닌텐도 스위치 2 본체 마리오카트 에디션', ['닌텐도 스위치 2 마리오카트 에디션 본체 후기', '닌텐도 스위치2 마리오카트 본체'],
      ['닌텐도 스위치 마리오카트 에디션 본체 후기 (1세대)', '닌텐도 스위치 1 마리오카트 본체 2주 후기']],
  ];
  it.each(cases)('%s', (name, yes, no) => {
    for (const title of yes) expect(same(name, title), title).toBe(true);
    for (const title of no) expect(same(name, title), title).toBe(false);
  });

  it('용량 · 개수 · 크기 · 연식은 모델 숫자가 아니다', () => {
    expect(same('락앤락 스텐 진공 텀블러 500ml 2개 1+1', '락앤락 스텐 텀블러 후기')).toBe(true);
    expect(same('LG전자 그램 노트북 16인치 2026년형', 'LG전자 그램 노트북 후기')).toBe(true);
  });

  it('검색어에도 숫자를 지킨다', () => {
    expect(buildProductIdentity('애플 아이폰 17 프로 256GB 자급제')!.queries[0]).toContain('아이폰 17 프로');
    expect(buildProductIdentity('애플 에어팟 프로 (3세대) 노이즈캔슬링')!.queries[0]).toContain('3세대');
    expect(buildProductIdentity('닌텐도 스위치 2 본체', '닌텐도 스위치')!.queries.every(q => q.includes('2'))).toBe(true);
  });
});

describe('isCommerceLink', () => {
  it('knows the other malls and the usual product addresses', () => {
    for (const url of ['https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=A1', 'https://www.musinsa.com/products/1', 'https://ohou.se/productions/1',
      'https://www.ssg.com/item/1', 'https://www.lotteon.com/p/1', 'https://www.kurly.com/goods/1', 'https://www.29cm.co.kr/product/1', 'https://www.hmall.com/1',
      'https://www.cjonstyle.com/1', 'https://www.gsshop.com/prd/1', 'https://www.e-himart.co.kr/1', 'https://www.temu.com/a', 'https://mybrand.co.kr/product/detail.html?product_no=1',
      'https://store.kakao.com/x/products/1', 'https://mybrand.co.kr/goods/view?no=1', 'https://link.coupang.com/a/b'])
      expect(isCommerceLink(url), url).toBe(true);
  });
  it('does not take news articles for a shop', () => {
    for (const url of ['https://n.news.naver.com/mnews/article/001/1', 'https://www.yna.co.kr/view/AKR2026', 'https://www.etnews.com/20261201000001',
      'https://www.hankyung.com/article/2026122601', 'https://news.example.com/products/1', 'https://www.example.com/news/goods/1', 'https://classg.com/a'])
      expect(isCommerceLink(url), url).toBe(false);
  });
});

describe('old videos', () => {
  const video = (videoId: string, publishedText?: string) => ({ videoId, title: '소상공인 지원금 신청', channelName: 'KTV', verified: true, durationSec: 300, publishedText }) as never;
  const ids = (...videos: never[]) => pickTranscriptVideos(videos, '소상공인 지원금 신청').map(v => v.videoId);

  it('leaves out videos over a year old while newer or undated ones exist', () => {
    expect(ids(video('old', '4년 전'), video('new', '11개월 전'), video('unknown'), video('dated', '2020. 3. 5.'))).toEqual(['new', 'unknown']);
  });

  it('keeps one old video when nothing else is left, under a warning', () => {
    expect(ids(video('a', '6년 전'), video('b', '4년 전'))).toEqual(['a']);
    expect(toTranscriptDocument(video('a', '6년 전'), '말', 0).body.startsWith('⚠️ 오래된 자료입니다')).toBe(true);
    expect(toTranscriptDocument(video('n', '2주 전'), '말', 0).body).not.toContain('⚠️');
  });
});

describe('supplement blocks', () => {
  it('splits only at a label that starts a line', () => {
    const base = `허경환 임신 발표. ${'허경환의 소속사는 임신 소식을 전했다. 결혼 이후 첫 소식이다. '.repeat(8)}`;
    const block = '[자료 1 — 허경환 임신 정리]\n허경환 임신 소식 정리. 자세한 표는 [자료 2] 를 보세요. 소속사 결혼 이야기도 있습니다.';
    expect(filterOnTopicSupplement(base, block, { minShared: 2, anchor: '허경환' }).text).toBe(block);
  });
});
