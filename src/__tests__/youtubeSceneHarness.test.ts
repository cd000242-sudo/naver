/**
 * The collector runs the youtube-scene source before every other tier-1 source, only when the owner's switch is on,
 * with one source object (one capture budget) per post, and never outside a scope that leaves it out.
 * Network-free: plan, funnel and sources are fakes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  headingContexts: [] as Array<string | undefined>,
  created: [] as Array<Record<string, unknown>>,
  disposed: 0,
  funnelThrows: false,
}));

vi.mock('../crawler/issueHarness/planStage.js', () => ({
  runPlanStage: async () => ({
    mainSubject: '김병만', romanizedSubject: 'Kim', contextSummary: '', programName: '아는 형님', aiGenerated: true,
    querySets: ['골절', '근황'].map((heading) => ({
      heading, koreanQuery: `김병만 ${heading}`, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '',
    })),
  }),
}));
vi.mock('../crawler/issueHarness/funnel.js', async (importActual) => ({
  ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
  // Every round finds one clean photo, so no later tier or broad fallback runs.
  refineHeadingCandidates: async (pool: Array<{ url: string }>) => {
    if (mocks.funnelThrows) throw new Error('검사 엔진 사용 불가');
    return {
    clean: pool.slice(0, 1).map((candidate) => ({ candidate, buffer: Buffer.alloc(0), width: 800, height: 450, dhash: 0n })),
    fetched: pool.length, duplicates: 0, visionUsed: false, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
    };
  },
}));
const fakeSource = (name: string) => ({
  name,
  search: async (query: string, max: number, context?: { heading?: string }) => {
    mocks.calls.push(`${name}:${query}:${max}`);
    if (name === 'youtube-scene') mocks.headingContexts.push(context?.heading);
    return [{ url: `https://img.example.com/${name}-${encodeURIComponent(query)}.jpg`, sourceName: name, query }];
  },
});
vi.mock('../crawler/issueHarness/sources/youtubeSceneSource.js', () => ({
  createYoutubeSceneSource: (options: Record<string, unknown>) => {
    mocks.created.push(options);
    return { ...fakeSource('youtube-scene'), dispose: async () => { mocks.disposed += 1; } };
  },
}));
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: fakeSource('naver'), naverApiDateSource: fakeSource('naver-date') }));

const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
const payload = { title: '제목', headings: [{ title: '골절' }, { title: '근황' }] };
const scope = { allowedSources: ['youtube-scene', 'naver'] };

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.headingContexts.length = 0;
  mocks.created.length = 0;
  mocks.disposed = 0;
  mocks.funnelThrows = false;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('youtube-scene in the collector', () => {
  it('runs first in every heading, from one source object that knows the subject, program and cancel signal', async () => {
    const abort = new AbortController();
    const notify = vi.fn();
    await collectIssueImages(payload, { youtubeSceneCapture: true, scope, signal: abort.signal, log: notify });
    expect(mocks.created).toHaveLength(1);
    expect(mocks.created[0]).toMatchObject({ mainSubject: '김병만', programName: '아는 형님', signal: abort.signal, notify });
    expect(mocks.calls).toEqual(['youtube-scene:김병만 골절:3', 'naver:김병만 골절:30', 'youtube-scene:김병만 근황:3', 'naver:김병만 근황:30']);
    expect(mocks.disposed).toBe(1);
    expect(mocks.headingContexts).toEqual(['골절', '근황']);
  });

  it('hands the source the headings and the picture-check route, and closes it when the run fails', async () => {
    const visionRoute = { vendor: 'agent-claude', model: 'agent-claude', apiKey: '', label: 'Claude 구독', free: true, fellBack: false } as const;
    const withBodies = { title: '제목', headings: [{ title: '골절', body: '골절 본문' }, { title: '근황' }] };
    mocks.funnelThrows = true;
    await expect(collectIssueImages(withBodies, { youtubeSceneCapture: true, scope, visionRoute })).rejects.toThrow('검사 엔진');
    expect(mocks.disposed).toBe(1);
    expect(mocks.created[0]).toMatchObject({
      visionRoute,
      headings: [{ heading: '골절', query: '김병만 골절', body: '골절 본문' }, { heading: '근황', query: '김병만 근황' }],
    });
  });

  it('stays off when the switch is off or not passed', async () => {
    await collectIssueImages(payload, { youtubeSceneCapture: false, scope });
    await collectIssueImages(payload, { scope });
    expect(mocks.created).toHaveLength(0);
    expect(mocks.calls.every((call) => !call.startsWith('youtube-scene'))).toBe(true);
  });

  it('is left out by a scope that does not name it', async () => {
    await collectIssueImages(payload, { youtubeSceneCapture: true, scope: { allowedSources: ['naver'] } });
    expect(mocks.calls.every((call) => !call.startsWith('youtube-scene'))).toBe(true);
  });
});
