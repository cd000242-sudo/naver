/** A body scene below 70 cannot end the search for a better article photo. Keep the inspection budget and cover policy. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ judge: vi.fn(), fetch: vi.fn() }));

vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: mocks.judge }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', async (importActual) => ({
  ...(await importActual<typeof import('../crawler/issueHarness/candidateFetcher.js')>()),
  toVisionJpegBase64: async () => 'AA', fetchAndValidateCandidate: mocks.fetch,
}));
vi.mock('../crawler/issueHarness/watermarkCheck.js', () => ({ detectWatermark: async () => ({ suspected: false, region: null, score: 0 }) }));

const { runVisionGate, createVisionBudget } = await import('../crawler/issueHarness/visionGate.js');
const { refineHeadingCandidates, createPhashRegistry } = await import('../crawler/issueHarness/funnel.js');
const { ENTITY_KEEP_LOOKING_BELOW_SCORE, keepsLookingAfterPass } = await import('../crawler/issueHarness/entitySubject.js');

const route = { vendor: 'agent-claude', model: 'agent-claude', apiKey: '', label: 'Claude 구독', free: true, fellBack: false } as const;
const ctx = { mainSubject: '무안군', heading: '같은 가족이라도 주소가 금액을 가릅니다', headingBody: '12월 3일 기준 무안군에 주소를 둔 군민만 받는다.', contextSummary: '무안군 민생지원금' };
/** Five hashes 16 or 32 bits apart: the first two scenes and three article photos are five different pictures. */
const HASHES = [0n, 0xFFFFn, 0xFFFF0000n, 0xFFFF00000000n, 0xFFFF000000000000n];
const photo = (name: string, sourceName: string, index: number) => ({
  candidate: { url: `https://img.example.com/${name}.jpg`, sourceName, query: 'q', caption: '무안군 민생지원금' },
  buffer: Buffer.alloc(0), width: 1280, height: 720, dhash: HASHES[index % HASHES.length],
});
const scenes = (count: number) => Array.from({ length: count }, (_, i) => photo(`scene-${i}`, 'youtube-scene', i + 1));
const articles = (count: number) => Array.from({ length: count }, (_, i) => photo(`article-${i}`, 'news-og', 3 + i));
/** Each judge call answers with the next list of scores; a score of 0 means "not clean". */
const answerWith = (...scoresPerCall: number[][]): void => {
  for (const scores of scoresPerCall) {
    mocks.judge.mockResolvedValueOnce(JSON.stringify(scores.map((score, i) => ({
      index: i + 1, relevant: score > 0, sectionRelevant: score > 0, isPhoto: true, clean: score > 0,
      relevanceScore: score, qualityScore: 80, verifiedRoles: [], evidenceLevel: 'context',
    }))));
  }
};
const urls = (items: ReadonlyArray<{ candidate: { url: string } }>): string[] => items.map((item) => item.candidate.url.replace(/^.*\/|\.jpg$/g, ''));

beforeEach(() => {
  mocks.judge.mockReset();
  mocks.fetch.mockReset();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('keepsLookingAfterPass', () => {
  it('is on only for an entity whose best pass is under the line', () => {
    expect(ENTITY_KEEP_LOOKING_BELOW_SCORE).toBe(70);
    expect(keepsLookingAfterPass('entity', [{ relevanceScore: 55 }, { relevanceScore: 40 }])).toBe(true);
    expect(keepsLookingAfterPass('entity', [{ relevanceScore: 55 }, { relevanceScore: 70 }])).toBe(false);
    expect(keepsLookingAfterPass('entity', [{}])).toBe(true);
    for (const type of ['celebrity', 'public-figure', 'private', 'unknown', undefined]) {
      expect(keepsLookingAfterPass(type, [{ relevanceScore: 10 }]), String(type)).toBe(false);
    }
  });
});

describe('picture check early exit', () => {
  it('entity: a low-scored scene does not end the check, the article photos are judged too', async () => {
    answerWith([55, 40], [0, 85, 60]);
    const budget = createVisionBudget(120);
    const passed = await runVisionGate([...scenes(2), ...articles(3)] as never, route, budget, { ...ctx, subjectType: 'entity' }, 1);
    expect(mocks.judge).toHaveBeenCalledTimes(2);
    expect(budget.inspected).toBe(5);
    expect(urls(passed)).toEqual(['scene-0', 'scene-1', 'article-1', 'article-2']);
  });
  it('entity: a scene at or above the line ends the check as before', async () => {
    answerWith([55, 70], [90, 90, 90]);
    const budget = createVisionBudget(120);
    const passed = await runVisionGate([...scenes(2), ...articles(3)] as never, route, budget, { ...ctx, subjectType: 'entity' }, 1);
    expect(mocks.judge).toHaveBeenCalledTimes(1);
    expect(budget.inspected).toBe(2);
    expect(urls(passed)).toEqual(['scene-0', 'scene-1']);
  });
  it('entity: stops as soon as a later batch reaches the line', async () => {
    answerWith([55], Array.from({ length: 8 }, () => 75), Array.from({ length: 8 }, () => 95));
    const budget = createVisionBudget(120);
    await runVisionGate([...scenes(1), ...articles(16)] as never, route, budget, { ...ctx, subjectType: 'entity' }, 1);
    expect(mocks.judge).toHaveBeenCalledTimes(2);
    expect(budget.inspected).toBe(9);
  });
  it('entity: never inspects past the budget or the phase ceiling', async () => {
    answerWith([55, 40], [45, 30, 20]);
    const budget = createVisionBudget(4);
    await runVisionGate([...scenes(2), ...articles(6)] as never, route, budget, { ...ctx, subjectType: 'entity' }, 1);
    expect(budget.inspected).toBe(4);
    mocks.judge.mockReset();
    answerWith([55, 40], [45]);
    const phase = createVisionBudget(120);
    await runVisionGate([...scenes(2), ...articles(6)] as never, route, phase, { ...ctx, subjectType: 'entity' }, 1, 3);
    expect(phase.inspected).toBe(3);
    expect(mocks.judge).toHaveBeenCalledTimes(2);
  });
  it('entity: with nothing passed yet it goes on exactly as before', async () => {
    answerWith([0, 0], [0, 0, 0]);
    const budget = createVisionBudget(120);
    const passed = await runVisionGate([...scenes(2), ...articles(3)] as never, route, budget, { ...ctx, subjectType: 'entity' }, 1);
    expect(passed).toEqual([]);
    expect(budget.inspected).toBe(5);
  });
  it.each(['celebrity', 'public-figure', 'private', 'unknown', undefined] as const)('%s: a weak scene keeps article photos in the running', async (subjectType) => {
    answerWith([55, 40], [0, 85, 60]);
    const budget = createVisionBudget(120);
    const passed = await runVisionGate([...scenes(2), ...articles(3)] as never, route, budget, { ...ctx, ...(subjectType ? { subjectType } : {}) }, 1);
    expect(mocks.judge).toHaveBeenCalledTimes(2);
    expect(budget.inspected).toBe(5);
    expect(urls(passed)).toEqual(['scene-0', 'scene-1', 'article-1', 'article-2']);
  });
  it.each([
    { heading: ctx.heading, score: 70 },
    { heading: '🖼️ 썸네일', score: 55 },
  ])('stops after a qualifying first batch for $heading', async ({ heading, score }) => {
    answerWith([score, 40], [0, 85, 60]);
    const budget = createVisionBudget(120);
    await runVisionGate([...scenes(2), ...articles(3)] as never, route, budget, { ...ctx, heading, subjectType: 'celebrity' }, 1);
    expect(mocks.judge).toHaveBeenCalledTimes(1);
    expect(budget.inspected).toBe(2);
  });
});

describe('the funnel places the best-scored photo of what the check let through', () => {
  const refine = async (subjectType: 'entity' | 'celebrity') => {
    const pool = [...scenes(2), ...articles(3)];
    mocks.fetch.mockImplementation(async (candidate: { url: string }) => pool.find((item) => item.candidate.url === candidate.url) ?? null);
    answerWith([55, 40], [0, 85, 60]);
    return refineHeadingCandidates(pool.map((item) => item.candidate), {
      visionRoute: route as never, visionBudget: createVisionBudget(120), phashRegistry: createPhashRegistry(),
      cleanTarget: 1, subjectContext: { ...ctx, subjectType },
    });
  };

  it('entity: the 85-point article photo takes the slot from the 55-point scene', async () => {
    const result = await refine('entity');
    expect(urls(result.clean)).toEqual(['article-1']);
    expect(result.clean[0].relevanceScore).toBe(85);
  });
  it('a person: the verified article photo replaces a weak scene', async () => {
    const result = await refine('celebrity');
    expect(urls(result.clean)).toEqual(['article-1']);
    expect(result.clean[0].relevanceScore).toBe(85);
  });
});
