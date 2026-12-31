/** Three faults seen in the live check of 2026-12-31: cut screens, another blogger's number card as the cover, empty source lines. */
import { describe, expect, it, vi } from 'vitest';
import { clipSpan, pageWidthFor, type PageLayout } from '../crawler/pageCapture/clipPlan';
import { articleAmounts, coverRefusal, wonAmounts } from '../crawler/issueHarness/coverFigures';
import { buildEntityVisionPrompt } from '../crawler/issueHarness/entityVisionPrompt';
import { parseVerdicts } from '../crawler/issueHarness/visionGate';
import { addOverlayOnly, createCreditedFallbackSink } from '../crawler/issueHarness/creditedFallback';
import { fillFromSeen } from '../main/services/issueLastResort';
import { extractOgSiteName } from '../main/services/collectPhotosSiteName';
import { buildIssueCollectSources } from '../main/services/issueCollectSources';
import { findPhotoOrigin, hostingSite, type PhotoOriginDeps } from '../main/services/issuePhotoOrigin';

describe('공식 화면의 폭', () => {
  const page = (over: Partial<PageLayout>): PageLayout => ({ title: '안내', height: 2000, anchors: [], lines: [], ...over });
  it('누리집이 말한 폭과 오른쪽 끝에 걸친 글줄 가운데 넓은 쪽으로 연다', () => {
    expect(pageWidthFor(page({}))).toBe(1000);
    expect(pageWidthFor(page({ width: 1100 }))).toBe(1100);
    expect(pageWidthFor(page({ width: 1000, lines: [{ y: 1, text: '표', x: 200, right: 1244 }] }))).toBe(1272);
    expect(pageWidthFor(page({ width: 5000 }))).toBe(1400);
  });
  it('화면 밖에 통째로 있는 글(넘기는 그림판)은 폭을 넓히지 않는다', () => {
    expect(pageWidthFor(page({ width: 1000, lines: [{ y: 1, text: '다음 장', x: 1300, right: 1900 }] }))).toBe(1000);
  });
  it('넓게 연 화면에서는 오른쪽 글이 잘리지 않는다', () => {
    const lines = [{ y: 10, text: 'a', x: 230, right: 1080 }];
    const span = clipSpan(lines, 0, 750, 1100);
    expect(span.x + span.width).toBe(1100);
    expect(clipSpan(lines, 0, 750).width + clipSpan(lines, 0, 750).x).toBe(1000);
  });
});

describe('대표 사진에 남의 숫자 카드를 쓰지 않는다', () => {
  const answer = (over: object) => JSON.stringify([{ index: 1, relevant: true, sectionRelevant: true, captionConflict: false, relevanceScore: 90, qualityScore: 90, isPhoto: false,
    isPrimaryMaterial: true, clean: true, watermark: false, textOverlay: false, lowQuality: false, soloSubject: true, evidenceLevel: 'direct', verifiedRoles: [], reason: '', ...over }]);
  const judge = (over: object, cover: boolean) => parseVerdicts(answer(over), 1, { requireSectionMatch: true, requireScores: true, allowPrimaryMaterial: true, entity: true, cover, articleAmounts: [19980] })[0];

  it('금액을 숫자로 읽는다', () => {
    expect(wonAmounts('한 달 1만 9,980원, 최대 330만원, 2조 3,000억원, 3천만 원, 380kWh')).toEqual([19980, 3300000, 2300000000000, 30000000]);
    expect(articleAmounts({ title: '전기요금', intro: '', articleBody: '추가 요금은 19,980원', headings: [{ title: '1인용', body: '6,660원' }] })).toEqual([19980, 6660]);
  });
  it('다른 글쓴이가 만든 카드와 글에 없는 금액은 대표에서 빠지고, 같은 금액의 안내와 사진은 그대로다', () => {
    expect(judge({ selfMade: true, amounts: [] }, true)).toMatchObject({ clean: false, reason: '다른 글쓴이가 만든 카드' });
    expect(judge({ amounts: ['13,065원'] }, true)).toMatchObject({ clean: false, reason: '글에 없는 금액이 적힌 자료' });
    expect(judge({ amounts: ['19,980원', '13,065원'] }, true).clean).toBe(true);
    expect(judge({ amounts: [] }, true).clean).toBe(true);
    expect(judge({ isPhoto: true, amounts: ['13,065원'] }, true).clean).toBe(true);
    expect(coverRefusal({ isPhoto: false, amounts: ['13,065원'] }, [])).toBeUndefined();
  });
  it('거절된 카드는 예비로도 남지 않고, 다른 칸에서 본 카드는 대표 칸을 메우지 않는다', () => {
    expect(judge({ selfMade: true }, true)).not.toHaveProperty('near');
    expect(judge({ selfMade: true }, false)).toMatchObject({ clean: true, coverUnfit: true });
    const sink = createCreditedFallbackSink();
    const photo = (url: string, coverUnfit?: boolean) => ({ candidate: { url, sourceName: 'naver', query: '', pageUrl: 'https://a.com/1' }, buffer: Buffer.alloc(0), width: 900, height: 600, dhash: BigInt(url.length) << 20n, relevanceScore: coverUnfit ? 95 : 50, qualityScore: 80, coverUnfit });
    addOverlayOnly(sink, '요금 비교', photo('https://a.com/card.jpg', true), true);
    addOverlayOnly(sink, '요금 비교', photo('https://a.com/mat-photo-0001.jpg'), true);
    expect(fillFromSeen(['🖼️ 썸네일'], sink, new Set(), [], true).map(item => item.candidate.url)).toEqual(['https://a.com/mat-photo-0001.jpg']);
    expect(fillFromSeen(['요금 비교'], sink, new Set(), [], true).map(item => item.candidate.url)).toEqual(['https://a.com/card.jpg']);
  });
  it('검사 AI 에게 금액과 만든 사람을 적게 한다', () => {
    const prompt = buildEntityVisionPrompt({ mainSubject: '전기장판', heading: '🖼️ 썸네일', subjectType: 'entity' }, ['x']);
    expect(prompt).toContain('- amounts:');
    expect(prompt).toContain('- selfMade:');
    expect(prompt).toContain('"amounts":[],"selfMade":false');
  });
});

describe('원문 주소가 없는 사진의 출처', () => {
  const deps = (over: Partial<PhotoOriginDeps> = {}): PhotoOriginDeps => ({ searchNews: vi.fn(async () => []), readPage: vi.fn(async () => ''), ...over });
  const news = 'http://imgnews.naver.net/image/5881/2026/12/17/0000032115_001_20261217081219867.jpg';
  const title = '전기장판 켜고 자도 될까, 온도와 시간은 이렇게';

  it('네이버 뉴스 사진은 같은 제목의 기사를 찾아 그 언론사를 적는다', async () => {
    const found = deps({ searchNews: async () => [{ title: '다른 기사 제목입니다 전혀 다릅니다', originallink: 'https://x.com/1' }, { title: `<b>전기장판</b> 켜고 자도 될까, 온도와 시간은 이렇게`, originallink: 'https://www.safety.example/2' }] });
    expect(await findPhotoOrigin({ url: news, title }, found)).toEqual({ pageUrl: 'https://www.safety.example/2' });
  });
  it('비슷하기만 한 제목이나 너무 짧은 제목은 쓰지 않는다', async () => {
    expect(await findPhotoOrigin({ url: news, title }, deps({ searchNews: async () => [{ title: '전기장판 켜고 자면 생기는 일', originallink: 'https://x.com/1' }] }))).toBeUndefined();
    const short = deps();
    expect(await findPhotoOrigin({ url: news, title: '전기장판' }, short)).toBeUndefined();
    expect(short.searchNews).not.toHaveBeenCalled();
  });
  it('기사를 못 찾으면 세 자리 번호의 언론사 이름을, 네 자리 번호는 비워 둔다', async () => {
    const page = deps({ readPage: async () => '<meta property="og:title" content="세계일보 언론사홈">' });
    expect(await findPhotoOrigin({ url: 'http://imgnews.naver.net/image/022/2026/12/16/a.jpg', title }, page)).toEqual({ pageUrl: 'https://media.naver.com/press/022', name: '세계일보' });
    expect(await findPhotoOrigin({ url: news, title }, page)).toBeUndefined();
  });
  it('사진이 놓인 누리집 이름을 적되, 여럿이 쓰는 그림 창고는 적지 않는다', async () => {
    expect(hostingSite('https://www.popco.net/zboard/a.jpg')).toBe('popco.net');
    expect(hostingSite('https://cdn.mhns.co.kr/news/a.jpg')).toBe('mhns.co.kr');
    for (const shared of ['https://t1.daumcdn.net/a.jpg', 'https://blogfiles.pstatic.net/a.jpg', 'https://img1.kakaocdn.net/a', 'https://cfile22.uf.tistory.com/a', 'https://cdn.mos.cms.futurecdn.net/a.jpg', 'https://cbimg.xyz/a.jpg', 'http://10.0.0.1/a.jpg', 'file:///C:/a.jpg', '이상한 주소'])
      expect(hostingSite(shared)).toBeUndefined();
    expect(await findPhotoOrigin({ url: 'https://sitem.ssgcdn.com/61/item/1.jpg' }, deps())).toEqual({ name: 'SSG.COM', pageUrl: 'https://www.ssg.com/' });
    expect(await findPhotoOrigin({ url: 'https://shop1.phinf.naver.net/1.jpg' }, deps())).toMatchObject({ name: '네이버 쇼핑' });
  });
  it('검색이 실패해도 수집 결과는 그대로다', async () => {
    const broken = deps({ searchNews: async () => { throw new Error('429'); } });
    expect(await findPhotoOrigin({ url: news, title }, broken)).toBeUndefined();
    await expect(buildIssueCollectSources({ 가: [news] }, { 가: [{ url: news, caption: title }] }, async () => undefined, async () => { throw new Error('x'); })).resolves.toEqual({});
  });
  it('놓인 사진에만 찾고, 아는 원문이 있으면 찾지 않는다', async () => {
    const find = vi.fn(async () => ({ pageUrl: 'https://news.example.com/7' }));
    const known = 'https://img.example.com/known.jpg';
    const sources = await buildIssueCollectSources({ 가: [news], 나: [known] },
      { 가: [{ url: news, caption: title }, { url: 'https://img.example.com/reserve.jpg' }], 나: [{ url: known, pageUrl: 'https://www.yna.co.kr/view/1' }] }, async page => (page?.includes('yna') ? '연합뉴스' : '예시신문'), find);
    expect(find.mock.calls).toEqual([[{ url: news, title }]]);
    expect(sources).toEqual({ [news]: { sourceUrl: 'https://news.example.com/7', caption: '출처: 예시신문' }, [known]: { sourceUrl: 'https://www.yna.co.kr/view/1', caption: '출처: 연합뉴스' } });
  });
  it('글자가 깨진 누리집 이름은 쓰지 않고, 이름 뒤의 홍보 문구는 뗀다', () => {
    expect(extractOgSiteName('<meta property="og:site_name" content="중부일보 - 경기·인천의 든든한 친구">')).toBe('중부일보');
    expect(extractOgSiteName('<meta property="og:site_name" content="CBC뉴스 | CBCNEWS">')).toBe('CBC뉴스');
    expect(extractOgSiteName('<meta property="og:site_name" content="\uFFFD\u0173\uFFFD\uFFFD">')).toBeUndefined();
    expect(extractOgSiteName('<meta property="og:site_name" content="연합뉴스">')).toBe('연합뉴스');
  });
});
