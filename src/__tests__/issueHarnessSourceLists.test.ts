/**
 * [2026-12-02 live measurement] google (reCAPTCHA wall, HTTP 429), yandex (SmartCaptcha redirect) and reddit (HTTP 403
 * "blocked by network security") refuse automated access, so the harness no longer asks them (their adapter files stay).
 * DuckDuckGo is asked with the Korean query: the English plan query brought stock photos of forensic anthropology for a
 * Korean incident, the Korean one brought 25 pictures from Korean press and broadcasters.
 * Network-free: every source adapter and the funnel are mocked; nothing here opens a browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IssueCandidateImage } from '../crawler/issueHarness/types.js';

const calls: Array<{ source: string; query: string; maxImages: number }> = [];
let sourceResults: Record<string, IssueCandidateImage[]> = {};
const refinedPools: IssueCandidateImage[][] = [];
const recorder = (name: string) => ({ name, search: async (query: string, maxImages: number) => { calls.push({ source: name, query, maxImages }); return sourceResults[name] || []; } });

const PLAN = {
  mainSubject: '대학로 백골', romanizedSubject: 'Daehangno', contextSummary: '', programName: '', aiGenerated: false,
  querySets: [{
    heading: '소제목', koreanQuery: 'KOR', englishQuery: 'ENG', fandomQuery: 'FAN', eventQuery: 'EVT', broaderQuery: '',
  }],
};

async function runAllTiers(sameQuery = false) {
  vi.resetModules();
  vi.doMock('../crawler/issueHarness/funnel.js', async (importActual) => ({
    ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
    refineHeadingCandidates: async (pool: IssueCandidateImage[]) => { refinedPools.push(pool); return ({
      clean: [], fetched: 0, duplicates: 0, visionUsed: false, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
    }); },
  }));
  vi.doMock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: recorder('naver'), naverApiDateSource: recorder('naver-date') }));
  for (const [file, key, name] of [
    ['googleSource', 'googleSource', 'google'], ['duckduckgoSource', 'duckduckgoSource', 'duckduckgo'], ['redditSource', 'redditSource', 'reddit'],
    ['youtubeThumbSource', 'youtubeThumbSource', 'youtube'], ['newsOgImageSource', 'newsOgImageSource', 'news-og'],
    ['dcinsideSource', 'dcinsideSource', 'dcinside'], ['daumImageSource', 'daumImageSource', 'daum'], ['yandexImageSource', 'yandexImageSource', 'yandex'],
  ]) vi.doMock(`../crawler/issueHarness/sources/${file}.js`, () => ({ [key]: recorder(name) }));
  const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
  const plan = sameQuery ? { ...PLAN, querySets: [{ ...PLAN.querySets[0], fandomQuery: 'KOR', eventQuery: 'KOR' }] } : PLAN;
  await collectIssueImages({ title: '대학로 백골 28구', headings: [{ title: '소제목' }] }, { plan: plan as never });
}

beforeEach(() => {
  calls.length = 0;
  sourceResults = {}; refinedPools.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => { fn(); return 0; }) as never);
});
afterEach(() => {
  vi.doUnmock('../crawler/issueHarness/funnel.js');
  vi.restoreAllMocks();
});

describe('harness: 수집 단계에 올라 있는 출처', () => {
  it('앞 출처의 65장이 있어도 뒤 뉴스 출처를 60장 풀에 포함한다', async () => {
    sourceResults.naver = Array.from({ length: 65 }, (_, i) => ({ url: `https://photos.example/${i}.jpg`, sourceName: 'naver', query: 'KOR' }));
    const article = { url: 'https://news.example/letter.jpg', sourceName: 'news-og', query: 'KOR' };
    sourceResults['news-og'] = [article];
    await runAllTiers();
    expect(refinedPools[0]).toHaveLength(60);
    expect(refinedPools[0]).toEqual([...sourceResults.naver.slice(0, 59), article]);
  });
  it('기본 한글 검색은 정확도순 직후 최신순으로 20장 조회한다', async () => {
    await runAllTiers();
    expect(calls.slice(0, 2)).toEqual([
      { source: 'naver', query: 'KOR', maxImages: 30 },
      { source: 'naver-date', query: 'KOR', maxImages: 20 },
    ]);
  });

  it('기본·팬덤·이벤트 검색어가 같아도 최신순 호출은 한 번이다', async () => {
    await runAllTiers(true);
    expect(calls.filter(call => call.source === 'naver-date')).toEqual([{ source: 'naver-date', query: 'KOR', maxImages: 20 }]);
  });
  it('구글·얀덱스·레딧은 한 번도 부르지 않는다', async () => {
    await runAllTiers();
    const asked = new Set(calls.map((c) => c.source));
    for (const refused of ['google', 'yandex', 'reddit']) expect(asked.has(refused)).toBe(false);
  });

  it('나머지 출처는 모두 계속 부른다', async () => {
    await runAllTiers();
    const asked = new Set(calls.map((c) => c.source));
    for (const kept of ['naver', 'naver-date', 'news-og', 'duckduckgo', 'youtube', 'daum', 'dcinside']) expect(asked.has(kept)).toBe(true);
  });

  it('덕덕고와 다음은 한글 검색어로 부르고, 영어 검색어는 어느 출처에도 보내지 않는다', async () => {
    await runAllTiers();
    expect(calls.filter((c) => c.source === 'duckduckgo').map((c) => c.query)).toEqual(['KOR']);
    expect(calls.filter((c) => c.source === 'daum').map((c) => c.query)).toEqual(['KOR']);
    expect(calls.some((c) => c.query === 'ENG')).toBe(false);
  });
});
