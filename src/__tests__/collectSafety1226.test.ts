/** Collection safety: no stranger's picture, no wrong page, and no unbounded wait. Network- and browser-free. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const browser = vi.hoisted(() => ({ layout: undefined as unknown, landed: '' as string, shots: [] as Array<{ clip: { y: number } }> }));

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
import { fillLastResort } from '../main/services/issueLastResort';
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
const fill = (p: IssueQueryPlan, titles: string[], sink = createCreditedFallbackSink()) =>
  fillLastResort(payload(...titles), p, nothing(), sink, { hashes: [] }, {});

beforeEach(() => { browser.layout = undefined; browser.landed = ''; browser.shots = []; });

describe('마지막 채우기는 남의 사진을 쓰지 않는다', () => {
  it('자기 주인공이 있는 소제목은 차점 자료를 빌리지도, 빌려주지도 않는다', () => {
    const entry = (url: string) => ({ candidate: { url, sourceName: 'page-capture', query: '', pageUrl: 'https://claude.com/pricing' }, width: 900, height: 700, dhash: 0x0n, relevanceScore: 50, qualityScore: 60, evidenceLevel: 'context' }) as never;
    const p = plan('entity', '클로드', [set('챗GPT 요금', '챗GPT 요금', { sectionSubject: '챗GPT' }), set('클로드 요금', '클로드 요금')]);
    const main = createCreditedFallbackSink();
    addOverlayOnly(main, '공식 화면', entry('claude-screen'), true);
    expect(fill(p, ['챗GPT 요금'], main).images).toEqual({});
    const other = createCreditedFallbackSink();
    addOverlayOnly(other, '챗GPT 요금', entry('gpt-screen'), true);
    expect(fill(p, ['클로드 요금'], other).images).toEqual({});
  });
});

const layoutOf = (lines: PageLayout['lines'], title = '기사'): PageLayout => ({ title, height: 4000, anchors: [0], lines });

describe('화면 캡처', () => {
  it('이동한 곳이 내부 주소나 막는 주소면 버린다', async () => {
    browser.layout = layoutOf([{ y: 80, text: '본문 '.repeat(100) }]);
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

  it('시간이 끝난 뒤의 진행 문구는 내보내지 않는다', async () => {
    const lines: string[] = [];
    const search: CompleteDeps['search'] = async (_p, options) => {
      options.onProgress?.({ percent: 1, message: '찾는 중' });
      await wait(120);
      options.onProgress?.({ percent: 2, message: '늦은 문구' });
      return nothing();
    };
    await collectComplete(payload('요금'), { onProgress: p => lines.push(p.message) },
      complete({ search, time: { person: { softMs: 5, hardMs: 20 }, entity: { softMs: 5, hardMs: 20 } } as never, graceMs: 5 }, crowd));
    await wait(150);
    expect(lines).toEqual(['찾는 중']);
  });

  it('한 번도 검색되지 못한 소제목도 본 사진이 있으면 채운다', async () => {
    const sink = createCreditedFallbackSink();
    addOverlayOnly(sink, '소제목1', { candidate: { url: 'near', sourceName: 'naver', query: '', pageUrl: 'https://a.com/1' }, width: 900, height: 700, dhash: 0x0n, relevanceScore: 60, qualityScore: 60, evidenceLevel: 'context' } as never, true);
    const out = await collectComplete(payload('소제목1', '소제목2'), { creditedFallbackSink: sink }, complete({
      search: () => new Promise(() => undefined), time: { person: { softMs: 5, hardMs: 20 }, entity: { softMs: 5, hardMs: 20 } } as never, graceMs: 5 }, crowd));
    expect(out.images).toEqual({ '소제목1': ['near'] });
  });
});
