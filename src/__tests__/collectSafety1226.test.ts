/** Collection safety: no stranger's picture, no wrong page, and no unbounded wait. Network- and browser-free. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const browser = vi.hoisted(() => ({ layout: undefined as unknown, landed: '' as string, shots: [] as Array<{ clip: { y: number } }> }));
const search = vi.hoisted(() => ({ items: [] as unknown[] }));

vi.mock('../crawler/shared/naverApiCredentials', () => ({ fetchNaverSearch: async () => ({ items: search.items }) }));
vi.mock('../crawler/issueHarness/pageCaptureFiles', async importOriginal => ({
  ...(await importOriginal<object>()),
  pruneOldPageCaptures: async () => undefined,
  savePageCapture: async () => 'file:///shot.jpg',
}));
vi.mock('../automation/browserAdapter', () => ({
  launchAdaptedBrowser: async () => ({ raw: {
    newContext: async () => ({ newPage: async () => {
      let asked = '';
      return {
        goto: async (url: string) => { asked = url; return { status: () => 200 }; },
        waitForTimeout: async () => undefined,
        evaluate: async (fn: unknown) => (typeof fn === 'function' ? browser.layout : ''),
        url: () => browser.landed || asked,
        screenshot: async (options: { clip: { y: number } }) => { browser.shots.push(options); return Buffer.alloc(1); },
        close: async () => undefined,
      };
    } }),
    close: async () => undefined,
  } }),
}));

import { collectComplete, type CompleteDeps } from '../main/services/issueCollectComplete';
import { defaultLastResortDeps, fillLastResort, type LastResortDeps } from '../main/services/issueLastResort';
import { collectOfficialScreens, officialTargets, type OfficialPassDeps } from '../main/services/issueOfficialPass';
import { capturePages } from '../crawler/pageCapture/capturePages';
import { pageRefusal, type PageLayout } from '../crawler/pageCapture/clipPlan';
import { publicPageUrl } from '../crawler/issueHarness/officialPages';
import { addOverlayOnly, createCreditedFallbackSink } from '../crawler/issueHarness/creditedFallback';
import type { IssueCandidateImage, IssueHarnessResult, IssueQueryPlan } from '../crawler/issueHarness/types';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const set = (heading: string, koreanQuery: string, over = {}) => ({ heading, koreanQuery, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '', recommendedImages: 1, ...over });
const plan = (subjectType: string, mainSubject: string, querySets: unknown[], over = {}) => ({ mainSubject, romanizedSubject: '', contextSummary: '', programName: '', subjectType, aiGenerated: true, querySets, ...over }) as unknown as IssueQueryPlan;
const nothing = () => ({ images: {}, candidates: {}, stats: { totalCandidates: 0, afterFilter: 0, perSource: {}, aiPlanUsed: true } }) as unknown as IssueHarnessResult;
const payload = (...titles: string[]) => ({ title: 't', headings: titles.map(title => ({ title, body: '' })) });
const shots: LastResortDeps['capture'] = async targets => targets.map(t => ({ url: `shot-${t.url}`, sourceName: 'page-capture', query: t.headings?.[0] ?? '', pageUrl: t.url }) as IssueCandidateImage);
const newsOf = (...titles: string[]): LastResortDeps => ({ news: async () => titles.map((title, i) => ({ title, url: `https://n.example.com/${i}` })), capture: shots });
const fill = (p: IssueQueryPlan, titles: string[], deps: LastResortDeps, sink = createCreditedFallbackSink()) =>
  fillLastResort(payload(...titles), p, nothing(), sink, { hashes: [] }, {}, deps);

beforeEach(() => { browser.layout = undefined; browser.landed = ''; browser.shots = []; search.items = []; });

describe('기사 첫 화면은 남의 것을 쓰지 않는다', () => {
  it('일반인 글은 기사 단계를 건너뛴다', async () => {
    const news = vi.fn(async () => [{ title: '골퍼 양수진, 재판 화보', url: 'https://n.example.com/g' }]);
    const out = await fill(plan('private', '양수진', [set('사건의 시작', '이웃 갈등 재판')]), ['사건의 시작'], { news, capture: shots });
    expect(out.images).toEqual({});
    expect(news).not.toHaveBeenCalled();
  });

  it('주제어는 낱말 경계로 맞춘다', async () => {
    const p = plan('celebrity', '수지', [set('새 드라마', '수지 새 드라마')]);
    expect((await fill(p, ['새 드라마'], newsOf('용인 수지구 새 아파트 화재'))).images).toEqual({});
    for (const title of ['수지가 고른 새 드라마', '수지, 드라마 복귀', '배우 수지 드라마'])
      expect((await fill(p, ['새 드라마'], newsOf(title))).images['새 드라마'], title).toBeDefined();
  });

  it('주제어만 같고 소제목 낱말이 하나도 없는 기사는 쓰지 않는다', async () => {
    const p = plan('celebrity', '양수진', [set('결혼 발표', '양수진 결혼')]);
    expect((await fill(p, ['결혼 발표'], newsOf('골퍼 양수진 필드 복귀'))).images).toEqual({});
  });

  it('1년이 넘은 기사는 쓰지 않고, 날짜를 모르면 쓴다', async () => {
    const p = plan('entity', '클로드', [set('해지 방법', '클로드 해지')]);
    const dated = (pubDate?: string): LastResortDeps => ({ news: async () => [{ title: '클로드 해지 안내', url: 'https://n.example.com/y', pubDate }], capture: shots });
    expect((await fill(p, ['해지 방법'], dated('Mon, 02 Mar 2020 09:00:00 +0900'))).images).toEqual({});
    expect((await fill(p, ['해지 방법'], dated(new Date().toUTCString()))).images['해지 방법']).toBeDefined();
    expect((await fill(p, ['해지 방법'], dated())).images['해지 방법']).toBeDefined();
  });

  it('뉴스 검색 결과의 pubDate 를 싣는다', async () => {
    search.items = [{ title: '<b>클로드</b> 소식', link: 'https://n.news.naver.com/a/1', pubDate: 'Mon, 02 Mar 2020 09:00:00 +0900' }];
    expect(await defaultLastResortDeps.news('클로드')).toEqual([{ title: '클로드 소식', url: 'https://n.news.naver.com/a/1', pubDate: 'Mon, 02 Mar 2020 09:00:00 +0900' }]);
  });

  it('기사 제목을 캡처에 넘긴다', async () => {
    const capture = vi.fn(shots);
    await fill(plan('entity', '클로드', [set('해지 방법', '클로드 해지')]), ['해지 방법'], { ...newsOf('클로드 해지 늘었다'), capture });
    expect(capture.mock.calls[0][0][0]).toMatchObject({ mode: 'headline', title: '클로드 해지 늘었다' });
  });

  it('자기 주인공이 있는 소제목은 차점 자료를 빌리지도, 빌려주지도 않는다', async () => {
    const entry = (url: string) => ({ candidate: { url, sourceName: 'page-capture', query: '', pageUrl: 'https://claude.com/pricing' }, width: 900, height: 700, dhash: 0x0n, relevanceScore: 50, qualityScore: 60, evidenceLevel: 'context' }) as never;
    const p = plan('entity', '클로드', [set('챗GPT 요금', '챗GPT 요금', { sectionSubject: '챗GPT' }), set('클로드 요금', '클로드 요금')]);
    const main = createCreditedFallbackSink();
    addOverlayOnly(main, '공식 화면', entry('claude-screen'), true);
    expect((await fill(p, ['챗GPT 요금'], newsOf(), main)).images).toEqual({});
    const other = createCreditedFallbackSink();
    addOverlayOnly(other, '챗GPT 요금', entry('gpt-screen'), true);
    expect((await fill(p, ['클로드 요금'], newsOf(), other)).images).toEqual({});
  });
});

const layoutOf = (lines: PageLayout['lines'], title = '기사'): PageLayout => ({ title, height: 4000, anchors: [0], lines });

describe('화면 캡처', () => {
  const page = layoutOf([{ y: 10, text: 'OO일보' }, { y: 80, text: '광고 '.repeat(60) }, { y: 900, text: '[단독] 클로드 해지 늘었다, 석 달 새 두 배' }, { y: 960, text: '본문 '.repeat(100) }]);
  const target = (title?: string) => [{ url: 'https://news.example.com/a', mode: 'headline' as const, title }];

  it('기사 제목이 있는 줄에서 자른다', async () => {
    browser.layout = page;
    const out = await capturePages(target('클로드 해지 늘었다… 석 달 새 두 배'), [{ heading: '해지' }]);
    expect(out).toHaveLength(1);
    expect(browser.shots[0].clip.y).toBe(872);
  });

  it('화면에서 제목을 못 찾으면 버린다', async () => {
    browser.layout = page;
    expect(await capturePages(target('전혀 다른 기사의 긴 제목입니다'), [{ heading: '해지' }])).toEqual([]);
  });

  it('이동한 곳이 내부 주소나 막는 주소면 버린다', async () => {
    browser.layout = page;
    for (const landed of ['http://127.0.0.1/admin', 'http://192.168.0.1/', 'http://router.lan/', 'http://[::1]/', 'https://www.instagram.com/p/a', 'https://a.com/login']) {
      browser.landed = landed;
      expect(await capturePages([{ url: 'https://news.example.com/a' }], [{ heading: '해지' }]), landed).toEqual([]);
    }
  });

  it('멀쩡한 제목은 버리지 않고, 오류 · 차단 화면은 버린다', () => {
    const long = [{ y: 1, text: '가'.repeat(300) }];
    for (const title of ['로보락 S9 MaxV Ultra | Robot Vacuum', '스팸 문자 차단 방법 - 고객센터', '카카오톡 로그인 안 될 때 - 고객센터 도움말', '자주 하는 오류 안내 | 국세청', 'Terror attack timeline'])
      expect(pageRefusal(200, layoutOf(long, title)), title).toBeUndefined();
    for (const title of ['404 Not Found', 'Access Denied', 'Just a moment...', '로그인 : 네이버', '페이지를 찾을 수 없습니다', 'Attention Required! | Cloudflare'])
      expect(pageRefusal(200, layoutOf(long, title)), title).toBeDefined();
    expect(pageRefusal(200, layoutOf([{ y: 1, text: '가'.repeat(150) }], '서비스 오류 안내'))).toBeDefined();
  });
});

describe('공식 페이지 주소', () => {
  const targets = async (named: string, found: string[]) =>
    (await officialTargets(plan('entity', 'x', [], { officialPages: [named], officialQueries: ['q'] }), async () => found)).map(t => t.url);

  it('여럿이 쓰는 도메인은 호스트 전체가 같아야 같은 주인이다', async () => {
    expect(await targets('https://help.naver.com/service/1', ['https://blog.naver.com/a/1', 'https://cafe.naver.com/b', 'https://help.naver.com/service/2']))
      .toEqual(['https://help.naver.com/service/1', 'https://help.naver.com/service/2']);
    expect(await targets('https://brandnews.tistory.com/', ['https://stranger.tistory.com/1'])).toEqual(['https://brandnews.tistory.com/']);
    expect(await targets('https://a.github.io/', ['https://b.github.io/x'])).toEqual(['https://a.github.io/']);
    expect(await targets('https://claude.com/p', ['https://support.claude.com/a'])).toHaveLength(2);
  });

  it('SNS 와 nate 는 열지 않는다', () => {
    for (const url of ['https://www.instagram.com/x/', 'https://threads.net/@a', 'https://www.threads.com/@a', 'https://m.facebook.com/a', 'https://news.nate.com/view/1'])
      expect(publicPageUrl(url), url).toBeUndefined();
    expect(publicPageUrl('https://donate.com/a')).toBeDefined();
  });
});

const officialDeps = (over: Partial<OfficialPassDeps>): OfficialPassDeps => ({
  search: async () => [], capture: async () => [{ url: 'cap1', sourceName: 'page-capture', query: '', pageUrl: 'https://claude.com/pricing' } as IssueCandidateImage],
  load: async candidate => ({ candidate, buffer: Buffer.alloc(0), width: 9, height: 9, dhash: 0x0n }) as never,
  match: async () => ({ placed: [], spare: [] }), ...over,
});
const entityPlan = plan('entity', '클로드', [set('요금', '클로드 요금')], { officialPages: ['https://claude.com/pricing'] });

describe('취소와 시간 상한', () => {
  it('화면 판정 중에 취소하면 바로 돌아온다', async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 20);
    const match = async () => { await wait(1500); throw new Error('late'); };
    const started = Date.now();
    expect(await collectOfficialScreens(payload('요금'), entityPlan, { signal: stop.signal }, { hashes: [] }, officialDeps({ match }))).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(800);
  });

  const complete = (over: Partial<CompleteDeps>, p: IssueQueryPlan): CompleteDeps => ({ plan: async () => p, newRegistry: () => ({ hashes: [] }), search: async () => nothing(), ...over });
  const eight = Array.from({ length: 8 }, (_, i) => `소제목${i + 1}`);
  const crowd = plan('celebrity', '아이유', eight.map(h => set(h, `아이유 ${h}`)));

  it('뉴스 검색은 3개씩 함께 돌린다', async () => {
    let running = 0;
    let peak = 0;
    const news = async () => { running += 1; peak = Math.max(peak, running); await wait(20); running -= 1; return []; };
    await collectComplete(payload(...eight), {}, complete({ lastResort: { news, capture: shots } }, crowd));
    expect(peak).toBe(3);
  });

  it('마지막 채우기가 상한을 넘기면 그때까지 채운 것만 돌려준다', async () => {
    const sink = createCreditedFallbackSink();
    addOverlayOnly(sink, '소제목1', { candidate: { url: 'near', sourceName: 'naver', query: '', pageUrl: 'https://a.com/1' }, width: 900, height: 700, dhash: 0x0n, relevanceScore: 60, qualityScore: 60, evidenceLevel: 'context' } as never, true);
    const started = Date.now();
    const out = await collectComplete(payload('소제목1', '소제목2'), { creditedFallbackSink: sink },
      complete({ lastResort: { news: () => new Promise(() => undefined), capture: shots }, lastResortMs: 50 }, crowd));
    expect(out.images).toEqual({ '소제목1': ['near'] });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('시간이 끝난 뒤의 진행 문구는 내보내지 않는다', async () => {
    const lines: string[] = [];
    const search: CompleteDeps['search'] = async (_p, options) => {
      options.onProgress?.({ percent: 1, message: '찾는 중' });
      await wait(120);
      options.onProgress?.({ percent: 2, message: '늦은 문구' });
      return nothing();
    };
    await collectComplete(payload('요금'), { onProgress: p => lines.push(p.message) },
      complete({ search, time: { person: { softMs: 5, hardMs: 20 }, entity: { softMs: 5, hardMs: 20 } } as never, graceMs: 5, lastResort: newsOf() }, crowd));
    await wait(150);
    expect(lines).toEqual(['찾는 중']);
  });

  it('한 번도 검색되지 못한 소제목도 마지막 채우기에 들어간다', async () => {
    const out = await collectComplete(payload(...eight), {}, complete({
      search: () => new Promise(() => undefined), time: { person: { softMs: 5, hardMs: 20 }, entity: { softMs: 5, hardMs: 20 } } as never, graceMs: 5,
      lastResort: { news: async query => [{ title: `${query} 소식`, url: `https://n.example.com/${encodeURIComponent(query)}` }], capture: shots },
    }, crowd));
    expect(Object.keys(out.images)).toHaveLength(8);
  });
});
