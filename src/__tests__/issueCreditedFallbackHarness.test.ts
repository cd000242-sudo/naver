/**
 * Credited fallback, stage 4 — collectIssueImages only passes the shared sink on: every heading's funnel call receives the
 * very object the caller supplied (a dropped field would silently turn the feature off), and a caller without one is unaffected.
 * Network-free: the funnel, the sources and the query plan are mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ refine: vi.fn() }));
const route = { label: 'test', free: true, vendor: 'agent-claude' } as never;

beforeEach(() => {
  vi.resetModules();
  mocks.refine.mockReset();
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => { fn(); return 0; }) as never);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.doUnmock('../crawler/issueHarness/funnel.js'); vi.restoreAllMocks(); });

async function run(headings: string[], extra: Record<string, unknown> = {}) {
  const empty = (name: string) => ({ name, search: async () => [] });
  vi.doMock('../crawler/issueHarness/funnel.js', async (importActual) => ({
    ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
    refineHeadingCandidates: mocks.refine,
  }));
  vi.doMock('../crawler/issueHarness/sources/naverApiSource.js', () => ({
    naverApiSource: { name: 'naver', search: async (q: string) => (q.startsWith('K:') ? [{ url: `https://img.example.com/${q.slice(2)}.jpg`, caption: '김연아', sourceName: 'naver', query: q }] : []) },
    naverApiDateSource: empty('naver-date'),
  }));
  for (const key of ['googleSource', 'duckduckgoSource', 'redditSource', 'youtubeThumbSource', 'newsOgImageSource', 'dcinsideSource', 'daumImageSource', 'yandexImageSource']) {
    vi.doMock(`../crawler/issueHarness/sources/${key}.js`, () => ({ [key]: empty(key) }));
  }
  vi.doMock('../crawler/issueHarness/queryFanout.js', () => ({
    buildIssueQueryPlan: async () => ({
      mainSubject: '김연아', romanizedSubject: '', contextSummary: '', programName: '', aiGenerated: false,
      querySets: headings.map((heading) => ({ heading, koreanQuery: `K:${heading}`, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '' })),
    }),
  }));
  const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
  return collectIssueImages({ title: '김연아 은퇴', headings: headings.map((title) => ({ title })) }, { visionRoute: route, ...extra });
}
const emptyRound = async (pool: Array<{ url: string }>) => ({ clean: [], fetched: 0, duplicates: 0, visionUsed: true, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url) });

describe('harness → funnel: the shared credited-fallback sink', () => {
  it('every heading\'s funnel call gets the caller\'s own sink object', async () => {
    mocks.refine.mockImplementation(emptyRound);
    const sink = new Map();
    await run(['H1', 'H2'], { creditedFallbackSink: sink });
    const received = mocks.refine.mock.calls.map(([, opts]) => (opts as { creditedFallbackSink?: unknown }).creditedFallbackSink);
    expect(received.length).toBeGreaterThanOrEqual(2);
    expect(received.every((s) => s === sink)).toBe(true);
  });

  it('a caller without a sink (daily post, other tabs) passes nothing on', async () => {
    mocks.refine.mockImplementation(emptyRound);
    const result = await run(['H1']);
    expect(mocks.refine.mock.calls.every(([, opts]) => (opts as { creditedFallbackSink?: unknown }).creditedFallbackSink === undefined)).toBe(true);
    expect(result.images).toEqual({ H1: [] });
  });

  it('the harness itself never places a credited photo: an empty heading stays empty in its own result', async () => {
    mocks.refine.mockImplementation(async (pool: Array<{ url: string }>, opts: { subjectContext: { heading: string }; creditedFallbackSink?: Map<string, unknown[]> }) => {
      opts.creditedFallbackSink?.set(opts.subjectContext.heading, [{ candidate: { url: 'https://img.example.com/marked.jpg', pageUrl: 'https://news.example/1' } }]);
      return emptyRound(pool);
    });
    const result = await run(['H1'], { creditedFallbackSink: new Map() });
    expect(result.images).toEqual({ H1: [] });
    expect(result.candidates).toEqual({ H1: [] });
  });
});
