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
  contexts: [] as Array<{ heading?: string; headingBody?: string }>,
  scoreBySource: {} as Record<string, number>,
  hashBySource: {} as Record<string, bigint>,
  budgets: [] as unknown[],
  ceilings: [] as Array<number | undefined>,
  targets: [] as number[],
  inspectedPerCall: 0,
  verifiedRoles: undefined as string[] | undefined,
  rolesBySource: {} as Record<string, string[]>,
  extraCandidate: false,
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
  refineHeadingCandidates: async (pool: Array<{ url: string; sourceName: string }>, options: { phashRegistry: unknown; cleanTarget: number; visionInspectionCeiling?: number; visionBudget: { inspected: number }; subjectContext: { heading?: string; headingBody?: string } }) => {
    mocks.registries.push(options.phashRegistry);
    mocks.contexts.push(options.subjectContext);
    mocks.budgets.push(options.visionBudget);
    mocks.ceilings.push(options.visionInspectionCeiling);
    mocks.targets.push(options.cleanTarget);
    options.visionBudget.inspected += mocks.inspectedPerCall;
    return {
      clean: pool.slice(0, 1).map((candidate) => ({ candidate, buffer: Buffer.alloc(0), width: 800, height: 450,
        dhash: mocks.hashBySource[candidate.sourceName] ?? 7n,
        relevanceScore: mocks.scoreBySource[candidate.sourceName] ?? 92, qualityScore: 85,
        verifiedRoles: mocks.rolesBySource[candidate.sourceName] || mocks.verifiedRoles,
        evidenceLevel: mocks.rolesBySource[candidate.sourceName] || mocks.verifiedRoles ? 'direct' : undefined })),
      fetched: pool.length, duplicates: 0, visionUsed: false, watermarkRejected: 0, attemptedUrls: pool.map((c) => c.url),
    };
  },
}));
const fakeSource = (name: string) => ({
  name,
  search: async (query: string) => {
    mocks.queries.push(query);
    const candidate = { url: `https://img.example.com/${name}-${encodeURIComponent(query)}.jpg`, sourceName: name, query };
    return mocks.extraCandidate ? [candidate, { ...candidate, url: candidate.url.replace('.jpg', '-fresh.jpg') }] : [candidate];
  },
});
vi.mock('../crawler/issueHarness/sources/naverApiSource.js', () => ({ naverApiSource: fakeSource('naver'), naverApiDateSource: fakeSource('naver-date') }));
vi.mock('../crawler/issueHarness/sources/daumImageSource.js', () => ({ daumImageSource: fakeSource('daum') }));
vi.mock('../crawler/issueHarness/sources/dcinsideSource.js', () => ({ dcinsideSource: fakeSource('dcinside') }));

const { collectIssueImages } = await import('../crawler/issueHarness/harness.js');
const { createPhashRegistry } = await import('../crawler/issueHarness/funnel.js');
const payload = { title: '제목', headings: [{ title: '나' }] };
const scope = { allowedSources: ['naver'] };
const givenPlan = {
  mainSubject: '받은 주체', romanizedSubject: '', contextSummary: '', programName: '', aiGenerated: true,
  querySets: [{ heading: '나', koreanQuery: '받은 나', englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '' }],
};

beforeEach(() => {
  mocks.planCalls = 0;
  mocks.queries.length = 0;
  mocks.registries.length = 0;
  mocks.contexts.length = 0;
  mocks.scoreBySource = {};
  mocks.hashBySource = {};
  mocks.budgets.length = 0; mocks.inspectedPerCall = 0; mocks.verifiedRoles = undefined;
  mocks.ceilings.length = 0;
  mocks.targets.length = 0;
  mocks.extraCandidate = false;
  mocks.rolesBySource = {};
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('collectIssueImages — options.plan / options.phashRegistry', () => {
  it('shares the vision budget but reports only this invocation inspection delta', async () => {
    const budget = { inspected: 7, maxImages: 120 }; mocks.inspectedPerCall = 2;
    const first = await collectIssueImages(payload, { plan: givenPlan, scope, visionBudget: budget });
    const second = await collectIssueImages(payload, { plan: givenPlan, scope, visionBudget: budget });
    expect(mocks.budgets).toEqual([budget, budget]); expect(budget.inspected).toBe(11);
    expect(first.stats.visionInspected).toBe(2); expect(second.stats.visionInspected).toBe(2);
  });
  it('passes an invocation ceiling without overwriting the shared budget', async () => {
    const budget = { inspected: 7, maxImages: 120 };
    await collectIssueImages(payload, { plan: givenPlan, scope, visionBudget: budget, visionInspectionLimit: 25 });
    expect(mocks.ceilings[0]).toBe(32); expect(budget.maxImages).toBe(120);
  });
  it('does not reattempt a heading URL across runs, but permits it for another heading', async () => {
    const attempts = new Map<string, Set<string>>();
    await collectIssueImages(payload, { plan: givenPlan, scope, attemptedUrlsByHeading: attempts });
    await collectIssueImages(payload, { plan: givenPlan, scope, attemptedUrlsByHeading: attempts });
    expect(mocks.contexts).toHaveLength(1);
    expect(attempts.get('나')?.size).toBe(1);
    const otherPlan = { ...givenPlan, querySets: givenPlan.querySets.map(set => ({ ...set, heading: '다' })) };
    await collectIssueImages({ ...payload, headings: [{ title: '다' }] }, { plan: otherPlan, scope, attemptedUrlsByHeading: attempts });
    expect(mocks.contexts).toHaveLength(2);
  });
  it('applies the candidate cap after excluding already attempted URLs', async () => {
    mocks.extraCandidate = true;
    const attempted = new Map([['나', new Set([`https://img.example.com/naver-${encodeURIComponent('받은 나')}.jpg`])]]);
    const result = await collectIssueImages(payload, { plan: givenPlan, scope, attemptedUrlsByHeading: attempted, maxCandidatesPerHeading: 1 });
    expect(result.images['나']).toHaveLength(1);
    expect(result.images['나'][0]).toContain('-fresh.jpg');
  });
  it('passes requested roles to vision context and preserves only returned evidence on candidates', async () => {
    mocks.verifiedRoles = ['group'];
    const plan = { ...givenPlan, querySets: givenPlan.querySets.map(set => ({ ...set, requiredRoles: ['primary-material'] as const, preferredRoles: ['group'] as const })) };
    const result = await collectIssueImages(payload, { plan: plan as never, scope });
    expect(mocks.contexts[0]).toMatchObject({ requiredRoles: ['primary-material'], preferredRoles: ['group'] });
    expect(result.candidates['나'][0]).toMatchObject({ verifiedRoles: ['group'], evidenceLevel: 'direct' });
  });
  it('ranks verified candidates across tiers before placing the requested images', async () => {
    mocks.scoreBySource = { naver: 65, daum: 95 };
    mocks.hashBySource = { naver: 7n, daum: 0xffffffffn };
    const plan = { ...givenPlan, querySets: givenPlan.querySets.map((set) => ({ ...set, recommendedImages: 2 })) };
    const result = await collectIssueImages(payload, { plan, scope: { allowedSources: ['naver', 'daum'] } });
    expect(result.candidates['나'].map((candidate) => candidate.relevanceScore)).toEqual([95, 65]);
    expect(result.images['나']).toEqual(result.candidates['나'].map((candidate) => candidate.url));
    expect(mocks.contexts).toHaveLength(2);
    expect(mocks.queries).toHaveLength(2);
  });
  it('continues to the next tier for a required role and selects direct material over a better scored portrait', async () => {
    mocks.scoreBySource = { naver: 95, daum: 90 };
    mocks.hashBySource = { naver: 0n, daum: 0xffffffffffffffffn };
    mocks.rolesBySource = { naver: ['portrait'], daum: ['primary-material'] };
    const plan = { ...givenPlan, querySets: givenPlan.querySets.map(set => ({ ...set, requiredRoles: ['primary-material'] as const })) };
    const result = await collectIssueImages(payload, { plan: plan as never, scope: { allowedSources: ['naver', 'daum'] } });
    expect(mocks.contexts).toHaveLength(2);
    expect(result.images['나']).toEqual([result.candidates['나'][0].url]);
    expect(result.candidates['나'][0]).toMatchObject({ sourceName: 'daum', verifiedRoles: ['primary-material'] });
  });
  it('reserves enough candidate places for every missing role despite a previously collected portrait', async () => {
    mocks.rolesBySource = { naver: ['portrait'], daum: ['group'] };
    const plan = { ...givenPlan, querySets: givenPlan.querySets.map(set => ({ ...set, recommendedImages: 2, requiredRoles: ['group', 'primary-material'] as const })) };
    await collectIssueImages(payload, { plan: plan as never, scope: { allowedSources: ['naver', 'daum'] } });
    expect(mocks.targets).toEqual([2, 2]);
  });

  it('keeps only the highest scored photo when different tiers verify the same image', async () => {
    mocks.scoreBySource = { naver: 65, daum: 95 };
    const plan = { ...givenPlan, querySets: givenPlan.querySets.map((set) => ({ ...set, recommendedImages: 2 })) };
    const result = await collectIssueImages(payload, { plan, scope: { allowedSources: ['naver', 'daum'] } });
    expect(result.candidates['나']).toHaveLength(1);
    expect(result.candidates['나'][0]).toMatchObject({ sourceName: 'daum', relevanceScore: 95 });
    expect(result.images['나']).toEqual([result.candidates['나'][0].url]);
    expect(mocks.contexts).toHaveLength(2);
  });

  it('does not count a repeated photo toward the target before the next bounded tier', async () => {
    mocks.scoreBySource = { naver: 65, daum: 95, dcinside: 80 };
    mocks.hashBySource = { naver: 7n, daum: 7n, dcinside: 0xffffffffn };
    const plan = { ...givenPlan, querySets: givenPlan.querySets.map((set) => ({ ...set, recommendedImages: 2 })) };
    const result = await collectIssueImages(payload, { plan, scope: { allowedSources: ['naver', 'daum', 'dcinside'] } });
    expect(result.candidates['나'].map(candidate => candidate.sourceName)).toEqual(['daum', 'dcinside']);
    expect(mocks.contexts).toHaveLength(3);
    expect(mocks.queries).toHaveLength(3);
  });

  it('matches reused plan paragraphs by heading rather than reordered positions', async () => {
    await collectIssueImages({ title: '제목', headings: [{ title: '가', body: '다른 본문' }, { title: '나', body: '맞는 본문' }] }, { plan: givenPlan, scope });
    expect(mocks.contexts[0]).toMatchObject({ heading: '나', headingBody: '맞는 본문' });
  });

  it('does not borrow another paragraph when a reused heading is missing', async () => {
    await collectIssueImages({ title: '제목', headings: [{ title: '가', body: '다른 본문' }] }, { plan: givenPlan, scope });
    expect(mocks.contexts[0].headingBody).toBeUndefined();
  });

  it('플랜을 받으면 모델에게 다시 묻지 않고 그 플랜의 검색어로 찾는다', async () => {
    const result = await collectIssueImages(payload, { plan: givenPlan, scope });
    expect(mocks.planCalls).toBe(0);
    expect(mocks.queries).toContain('받은 나');
    expect(mocks.queries).not.toContain('모델 가');
    expect(Object.keys(result.images)).toEqual(['나']);
    expect(result.candidates['나'][0]).toMatchObject({ relevanceScore: 92, qualityScore: 85 });
  });

  it('플랜을 안 주면 예전처럼 플랜 단계를 돈다', async () => {
    await collectIssueImages({ title: '제목', headings: [{ title: '가' }] }, { scope });
    expect(mocks.planCalls).toBe(1);
    expect(mocks.queries).toContain('모델 가');
  });

  it('받은 배치 사진 목록을 깔때기에 그대로 넘기고, 배치한 사진을 거기에 적는다', async () => {
    const shared = createPhashRegistry();
    await collectIssueImages(payload, { plan: givenPlan, phashRegistry: shared, scope });
    expect(mocks.registries.every((registry) => registry === shared)).toBe(true);
    expect(shared.hashes).toEqual([7n]);
  });

  it('목록을 안 주면 실행마다 새로 만든다', async () => {
    await collectIssueImages(payload, { plan: givenPlan, scope });
    await collectIssueImages(payload, { plan: givenPlan, scope });
    expect(new Set(mocks.registries).size).toBe(2);
  });
});
