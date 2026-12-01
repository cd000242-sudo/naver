/**
 * The widened second run of the image tab's "AI 자동 수집" reuses the first run's search plan (the model is asked once)
 * and its placed-photo list (no photo is placed twice). Without those options the collector behaves as before.
 * Network-free: plan stage, funnel and sources are fakes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  planCalls: 0,
  queries: [] as string[],
  registries: [] as unknown[],
}));

vi.mock('../crawler/issueHarness/planStage.js', () => ({
  runPlanStage: async () => {
    mocks.planCalls += 1;
    return {
      mainSubject: '모델 주체', romanizedSubject: '', contextSummary: '', programName: '', aiGenerated: true,
      querySets: [{ heading: '가', koreanQuery: '모델 가', englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '' }],
    };
  },
}));
vi.mock('../crawler/issueHarness/funnel.js', async (importActual) => ({
  ...(await importActual<typeof import('../crawler/issueHarness/funnel.js')>()),
  refineHeadingCandidates: async (pool: Array<{ url: string }>, options: { phashRegistry: unknown }) => {
    mocks.registries.push(options.phashRegistry);
    return {
      clean: pool.slice(0, 1).map((candidate) => ({ candidate, buffer: Buffer.alloc(0), width: 800, height: 450, dhash: 7n })),
      fetched: pool.length, duplicates: 0, visionUsed: false, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
    };
  },
}));
const fakeSource = (name: string) => ({
  name,
  search: async (query: string) => {
    mocks.queries.push(query);
    return [{ url: `https://img.example.com/${name}-${encodeURIComponent(query)}.jpg`, sourceName: name, query }];
  },
});
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: fakeSource('naver'), naverApiDateSource: fakeSource('naver-date') }));

const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
const { createPhashRegistry } = await import('../crawler/issueHarness/funnel.js');
const payload = { title: '제목', headings: [{ title: '나' }] };
const givenPlan = {
  mainSubject: '받은 주체', romanizedSubject: '', contextSummary: '', programName: '', aiGenerated: true,
  querySets: [{ heading: '나', koreanQuery: '받은 나', englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '' }],
};

beforeEach(() => {
  mocks.planCalls = 0;
  mocks.queries.length = 0;
  mocks.registries.length = 0;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('collectIssueImages — options.plan / options.phashRegistry', () => {
  it('플랜을 받으면 모델에게 다시 묻지 않고 그 플랜의 검색어로 찾는다', async () => {
    const result = await collectIssueImages(payload, { plan: givenPlan });
    expect(mocks.planCalls).toBe(0);
    expect(mocks.queries).toContain('받은 나');
    expect(mocks.queries).not.toContain('모델 가');
    expect(Object.keys(result.images)).toEqual(['나']);
  });

  it('플랜을 안 주면 예전처럼 플랜 단계를 돈다', async () => {
    await collectIssueImages({ title: '제목', headings: [{ title: '가' }] }, {});
    expect(mocks.planCalls).toBe(1);
    expect(mocks.queries).toContain('모델 가');
  });

  it('받은 배치 사진 목록을 깔때기에 그대로 넘기고, 배치한 사진을 거기에 적는다', async () => {
    const shared = createPhashRegistry();
    await collectIssueImages(payload, { plan: givenPlan, phashRegistry: shared });
    expect(mocks.registries.every((registry) => registry === shared)).toBe(true);
    expect(shared.hashes).toEqual([7n]);
  });

  it('목록을 안 주면 실행마다 새로 만든다', async () => {
    await collectIssueImages(payload, { plan: givenPlan });
    await collectIssueImages(payload, { plan: givenPlan });
    expect(new Set(mocks.registries).size).toBe(2);
  });
});
