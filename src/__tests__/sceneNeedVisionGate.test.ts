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

describe('public broadcast evidence for a private participant', () => {
  const episode = {
    mainSubject: '영수', subjectType: 'private' as const, programName: '나는 솔로',
    originalTopic: '정숙에게 직진한 나솔 35기 영수', heading: '정숙의 질문',
    headingBody: '정숙이 영수에게 이상형을 물었다.',
  };
  const request = async (overrides: Partial<typeof episode> = {}) => {
    mocks.judge.mockResolvedValue(verdicts(['portrait']));
    await runVisionGate(items(1) as never, route, createVisionBudget(), { ...episode, ...overrides });
    return promptOf(0);
  };

  it('requires source evidence for the exact cast, with supporting portraits only for named section participants', async () => {
    const prompt = await request();
    expect(prompt).toContain('나는 솔로 35기');
    expect(prompt).toContain('사진 설명이나 화면 자막');
    expect(prompt).toContain('다른 기수');
    expect(prompt).toContain('명백한 탈락만');
    expect(prompt).toContain('출처 표시 후보는 모든 필드');
    expect(prompt).toContain('"index":2,"relevant":false,"reason"');
    expect(prompt).toContain('본문이 직접 다루는 상대 출연자');
    expect(prompt).toContain('인터뷰 자막');
    expect(prompt).toContain('같은 문단의 다른 핵심 발언');
    expect(prompt).toContain('soloSubject=false');
    expect(prompt).not.toContain('얼굴이 공개된 인물이 아니므로');
    expect(prompt).toContain('watermark·textOverlay·lowQuality가 모두 아니오');
  });

  it.each(['🖼️ 썸네일', '대표 이미지'])('does not suggest another participant for %s', async heading => {
    expect(await request({ heading })).not.toContain('본문이 직접 다루는 상대 출연자');
  });

  it.each(['영수 정숙', '나솔 10기와 35기 영수', '나솔사계 35기 영수', ''])('keeps private safeguards without a single original cohort: %s', async originalTopic => {
    expect(await request({ originalTopic })).toContain('얼굴이 공개된 인물이 아니므로');
  });

  it('puts photo evidence ahead of long article titles and keeps overlay-only photos out of clean results', async () => {
    const [item] = items(1);
    const photoCaption = '나는 솔로 35기 정숙의 질문';
    const title = '기사제목'.repeat(60);
    const candidate = { ...item.candidate, sourceName: 'news-og', caption: title + ' · ' + photoCaption, photoCaption };
    mocks.judge.mockResolvedValue(JSON.stringify([{ ...JSON.parse(verdicts(['portrait']))[0], textOverlay: true }]));
    const clean = await runVisionGate([{ ...item, candidate }] as never, route, createVisionBudget(), episode);
    expect(clean).toEqual([]);
    const prompt = promptOf(0);
    expect(prompt).toContain(photoCaption);
    expect(prompt.indexOf(photoCaption)).toBeLessThan(prompt.indexOf('기사제목'));
    expect(prompt.split(photoCaption)).toHaveLength(2);
  });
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
