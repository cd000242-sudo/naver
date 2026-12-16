/**
 * [2026-12-16] The picture check is told which scene the paragraph needs (sceneNeed) and grades each photo by
 * whether that scene is really visible. Without a scene the check must ask exactly what it asked before, and in
 * both cases the number of calls and inspected photos is the same. Network-free: the judge is a fake.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ judge: vi.fn() }));

vi.mock('../crawler/issueHarness/visionJudges.js', () => ({ judgeImagesWithRoute: mocks.judge }));
vi.mock('../crawler/issueHarness/candidateFetcher.js', async (importActual) => ({
  ...(await importActual<typeof import('../crawler/issueHarness/candidateFetcher.js')>()),
  toVisionJpegBase64: async () => 'AA',
}));

const { runVisionGate, createVisionBudget } = await import('../crawler/issueHarness/visionGate.js');
const { visionSceneNeedBlock } = await import('../crawler/issueHarness/sceneNeed.js');

const route = { vendor: 'agent-claude', model: 'agent-claude', apiKey: '', label: 'Claude 구독', free: true, fellBack: false } as const;
const NEED = '한다감 남편이 미운 우리 새끼 스튜디오에서 눈물을 닦는 장면';
const ctx = { mainSubject: '한다감', heading: '눈물의 스튜디오', headingBody: '한다감 남편이 스튜디오에서 눈물을 닦았다.', contextSummary: '임신 소식' };
const items = (count: number) => Array.from({ length: count }, (_, i) => ({
  candidate: { url: `https://img.example.com/${i}.jpg`, sourceName: 'naver', query: 'q', caption: '한다감 방송' },
  buffer: Buffer.alloc(0), width: 800, height: 600, dhash: BigInt(i),
}));
const verdicts = (levels: string[]) => JSON.stringify(levels.map((evidenceLevel, i) => ({
  index: i + 1, relevant: true, sectionRelevant: true, isPhoto: true, clean: true, relevanceScore: 90 - i * 10, qualityScore: 80,
  verifiedRoles: ['portrait'], evidenceLevel,
})));
const promptOf = (call: number): string => String(mocks.judge.mock.calls[call][1]);

beforeEach(() => {
  mocks.judge.mockReset();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('picture check with the needed scene', () => {
  it('tells the judge the scene and asks whether it is really visible', async () => {
    mocks.judge.mockResolvedValue(verdicts(['direct', 'context', 'portrait']));
    await runVisionGate(items(3) as never, route, createVisionBudget(120), { ...ctx, sceneNeed: NEED });
    expect(promptOf(0)).toContain(`찾는 장면: ${NEED}`);
    expect(promptOf(0)).toContain(visionSceneNeedBlock(NEED));
  });

  it('adds only that block: without a scene the question is the one asked before', async () => {
    mocks.judge.mockResolvedValue(verdicts(['direct', 'context', 'portrait']));
    await runVisionGate(items(3) as never, route, createVisionBudget(120), ctx);
    await runVisionGate(items(3) as never, route, createVisionBudget(120), { ...ctx, sceneNeed: NEED });
    await runVisionGate(items(3) as never, route, createVisionBudget(120), { ...ctx, sceneNeed: '   ' });
    await runVisionGate(items(3) as never, route, createVisionBudget(120), { ...ctx, sceneNeed: undefined });
    const [plain, withScene, blank, missing] = [0, 1, 2, 3].map(promptOf);
    expect(plain).not.toContain('찾는 장면');
    expect(visionSceneNeedBlock(NEED).length).toBeGreaterThan(0);
    expect(withScene.replace(visionSceneNeedBlock(NEED), '')).toBe(plain);
    expect(blank).toBe(plain);
    expect(missing).toBe(plain);
  });

  it('spends the same calls and inspections either way', async () => {
    mocks.judge.mockResolvedValue(verdicts(Array.from({ length: 8 }, () => 'portrait')));
    const plainBudget = createVisionBudget(120);
    await runVisionGate(items(20) as never, route, plainBudget, ctx);
    const plainCalls = mocks.judge.mock.calls.length;
    mocks.judge.mockClear();
    const sceneBudget = createVisionBudget(120);
    await runVisionGate(items(20) as never, route, sceneBudget, { ...ctx, sceneNeed: NEED });
    expect(mocks.judge.mock.calls.length).toBe(plainCalls);
    expect(sceneBudget.inspected).toBe(plainBudget.inspected);
  });

  it('still lets a portrait through and keeps the level the judge gave', async () => {
    mocks.judge.mockResolvedValue(verdicts(['portrait', 'direct']));
    const plain = await runVisionGate(items(2) as never, route, createVisionBudget(120), ctx);
    const withScene = await runVisionGate(items(2) as never, route, createVisionBudget(120), { ...ctx, sceneNeed: NEED });
    expect(withScene.map((item) => item.evidenceLevel)).toEqual(['portrait', 'direct']);
    expect(withScene.map((item) => [item.candidate.url, item.evidenceLevel, item.relevanceScore]))
      .toEqual(plain.map((item) => [item.candidate.url, item.evidenceLevel, item.relevanceScore]));
  });
});
