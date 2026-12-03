/**
 * [2026-12-02 live measurement] google (reCAPTCHA wall, HTTP 429), yandex (SmartCaptcha redirect) and reddit (HTTP 403
 * "blocked by network security") refuse automated access, so the harness no longer asks them (their adapter files stay).
 * DuckDuckGo is asked with the Korean query: the English plan query brought stock photos of forensic anthropology for a
 * Korean incident, the Korean one brought 25 pictures from Korean press and broadcasters.
 * Network-free: every source adapter and the funnel are mocked; nothing here opens a browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<{ source: string; query: string }> = [];
const recorder = (name: string) => ({ name, search: async (query: string) => { calls.push({ source: name, query }); return []; } });

const PLAN = {
  mainSubject: '대학로 백골', romanizedSubject: 'Daehangno', contextSummary: '', programName: '', aiGenerated: false,
  querySets: [{
    heading: '소제목', koreanQuery: 'KOR', englishQuery: 'ENG', fandomQuery: 'FAN', eventQuery: 'EVT', broaderQuery: '',
  }],
};

async function runAllTiers() {
  vi.resetModules();
  vi.doMock('../crawler/issueHarness/funnel.js', async (importActual) => ({
    ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
    refineHeadingCandidates: async (pool: Array<{ url: string }>) => ({
      clean: [], fetched: 0, duplicates: 0, visionUsed: false, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
    }),
  }));
  vi.doMock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: recorder('naver'), naverApiDateSource: recorder('naver-date') }));
  for (const [file, key, name] of [
    ['googleSource', 'googleSource', 'google'], ['duckduckgoSource', 'duckduckgoSource', 'duckduckgo'], ['redditSource', 'redditSource', 'reddit'],
    ['youtubeThumbSource', 'youtubeThumbSource', 'youtube'], ['newsOgImageSource', 'newsOgImageSource', 'news-og'],
    ['dcinsideSource', 'dcinsideSource', 'dcinside'], ['daumImageSource', 'daumImageSource', 'daum'], ['yandexImageSource', 'yandexImageSource', 'yandex'],
  ]) vi.doMock(`../crawler/issueHarness/sources/${file}.js`, () => ({ [key]: recorder(name) }));
  const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
  await collectIssueImages({ title: '대학로 백골 28구', headings: [{ title: '소제목' }] }, { plan: PLAN as never });
}

beforeEach(() => {
  calls.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => { fn(); return 0; }) as never);
});
afterEach(() => {
  vi.doUnmock('../crawler/issueHarness/funnel.js');
  vi.restoreAllMocks();
});

describe('harness: 수집 단계에 올라 있는 출처', () => {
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
