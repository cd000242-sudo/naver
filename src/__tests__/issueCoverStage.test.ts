/**
 * [2026-12-16 사장님] Step 3 of "AI 자동 수집": right after the search plan, other blogs' covers are looked at once
 * with the picture-check engine the owner chose, and the cover slot gets the scene to find.
 * Any reason not to (no engine, no AI plan, too few covers, a failed answer) leaves the plan exactly as it was.
 * Network-free and model-free: the cover reader, the encoder and the judge are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { createCoverBriefPlan, type CoverStageDeps } from '../main/services/issueCoverStage';
import { collectWithAutoWiden } from '../main/services/issueCollectWiden';
import { createIssueCollectLive, type IssueCollectLiveInfo } from '../main/services/issueCollectLive';
import type { CoverReferenceShot } from '../crawler/issueHarness/coverReference';
import type { HeadingQuerySet, IssueHarnessOptions, IssueQueryPlan } from '../crawler/issueHarness/types';
import type { IssueVisionRoute } from '../crawler/issueHarness/visionRoute';

const set = (heading: string, koreanQuery: string): HeadingQuerySet => ({ heading, koreanQuery, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '한다감' });
const makePlan = (over: Partial<IssueQueryPlan> = {}): IssueQueryPlan => ({
  mainSubject: '한다감', romanizedSubject: '', contextSummary: '한다감이 임신 소식을 전했다', programName: '미운 우리 새끼',
  querySets: [set('🖼️ 썸네일', '한다감 임신'), set('남편의 눈물', '한다감 남편 눈물')], aiGenerated: true, ...over,
});
const route: IssueVisionRoute = { vendor: 'agent-claude', model: 'subscription', apiKey: '', label: 'Claude 구독', free: true, fellBack: false };
const scene = '한다감이 미운 우리 새끼 스튜디오에서 임신 소식을 전하는 장면';
const answer = JSON.stringify({ patterns: ['얼굴 클로즈업 4', '방송 장면 2'], insight: '표정', coverScene: scene });
const shots = (count: number): CoverReferenceShot[] => Array.from({ length: count }, (_, i) => ({
  ref: { postUrl: `https://blog.naver.com/b${i}/100${i}`, blogName: `블로그 ${i}`, title: `한다감 임신 ${i}`, imageUrl: `https://blogthumb.pstatic.net/b${i}/c.jpg` },
  buffer: Buffer.from(`picture-${i}`),
}));
const payload = { title: '한다감 46세 임신', headings: [{ title: '🖼️ 썸네일' }, { title: '남편의 눈물', body: '본문' }] };
const SKIP = /^ℹ️ 표지 조사 건너뜀 — .+ · 기존 방식으로 고릅니다$/;

function setup(over: { plan?: IssueQueryPlan; shotCount?: number; deps?: Partial<CoverStageDeps>; options?: Partial<IssueHarnessOptions> } = {}) {
  const plan = over.plan ?? makePlan();
  const basePlan = vi.fn(async () => plan);
  const deps = {
    fetchReferences: vi.fn(async () => shots(over.shotCount ?? 6)),
    toJpegBase64: vi.fn(async (buffer: Buffer) => buffer.toString('base64')),
    judge: vi.fn(async () => answer),
    ...over.deps,
  } satisfies CoverStageDeps;
  const onReference = vi.fn();
  const log = vi.fn();
  const emit = vi.fn();
  const options: IssueHarnessOptions = { visionRoute: route, log, ...over.options };
  const stage = createCoverBriefPlan(basePlan, { onReference, deps });
  const lines = (): string[] => log.mock.calls.map(([line]) => String(line));
  return { plan, basePlan, deps, onReference, log, emit, options, lines, run: () => stage(payload, options, emit) };
}

describe('createCoverBriefPlan — 건너뛰는 조건', () => {
  it('returns the plan untouched and silent when there is no cover slot', async () => {
    const t = setup({ plan: makePlan({ querySets: [set('남편의 눈물', '한다감 남편 눈물'), set('📝 마무리', '한다감')] }) });
    expect(await t.run()).toBe(t.plan);
    expect(t.lines()).toEqual([]);
    expect(t.deps.fetchReferences).not.toHaveBeenCalled();
    expect(t.deps.judge).not.toHaveBeenCalled();
  });

  it.each([
    ['no picture-check engine', { options: { visionRoute: null } }],
    ['a plan the model did not write', { plan: makePlan({ aiGenerated: false }) }],
    ['a cancelled run', { options: { signal: AbortSignal.abort() } }],
  ])('skips before any search with %s', async (_name, over) => {
    const t = setup(over as Parameters<typeof setup>[0]);
    expect(await t.run()).toBe(t.plan);
    expect(t.deps.fetchReferences).not.toHaveBeenCalled();
    expect(t.deps.judge).not.toHaveBeenCalled();
    expect(t.lines()).toHaveLength(1);
    expect(t.lines()[0]).toMatch(SKIP);
  });

  it('skips the judge with fewer than three usable covers', async () => {
    const t = setup({ shotCount: 2 });
    expect(await t.run()).toBe(t.plan);
    expect(t.deps.judge).not.toHaveBeenCalled();
    expect(t.lines().at(-1)).toMatch(SKIP);
    expect(t.onReference).toHaveBeenCalledTimes(2);
  });

  it('does not count a cover that cannot be encoded', async () => {
    const t = setup({ shotCount: 4, deps: { toJpegBase64: vi.fn(async (buffer: Buffer) => { if (/[01]$/.test(buffer.toString())) throw new Error('not a picture'); return 'AAAA'; }) } });
    expect(await t.run()).toBe(t.plan);
    expect(t.deps.judge).not.toHaveBeenCalled();
    expect(t.onReference).toHaveBeenCalledTimes(2);
  });
});

describe('createCoverBriefPlan — 정상 흐름', () => {
  it('asks the chosen engine exactly once and sets the cover scene', async () => {
    const t = setup();
    const result = await t.run();
    expect(t.basePlan).toHaveBeenCalledTimes(1);
    expect(t.basePlan).toHaveBeenCalledWith(payload, t.options, t.emit);
    expect(t.deps.fetchReferences).toHaveBeenCalledTimes(1);
    expect(t.deps.fetchReferences.mock.calls[0][0]).toBe('한다감 임신');
    expect(t.deps.judge).toHaveBeenCalledTimes(1);
    const [images, prompt, usedRoute] = t.deps.judge.mock.calls[0] as unknown as [Array<{ base64: string }>, string, IssueVisionRoute];
    expect(images).toHaveLength(6);
    expect(images[0].base64).toBe(Buffer.from('picture-0').toString('base64'));
    expect(prompt).toContain('한다감 46세 임신');
    expect(usedRoute).toBe(route);
    expect(result.querySets[0].sceneNeed).toBe(scene);
    expect(result.querySets[1]).toBe(t.plan.querySets[1]);
    expect(t.plan.querySets[0].sceneNeed).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('blogthumb');
  });

  it('tells the owner what it searched, what it saw and which scene it looks for', async () => {
    const t = setup();
    await t.run();
    expect(t.lines()).toEqual(['🔎 다른 블로그 표지 조사: "한다감 임신"', '💡 눌리는 표지: 얼굴 클로즈업 4 · 방송 장면 2', `🖼️ 표지로 찾는 장면: ${scene}`]);
    expect(t.onReference).toHaveBeenCalledTimes(6);
    expect(t.onReference.mock.calls[0]).toEqual([shots(1)[0].ref, shots(1)[0].buffer]);
  });

  it('uses the plan stage\'s own progress line when the caller gave no log', async () => {
    const t = setup({ options: { log: undefined } });
    await t.run();
    expect(t.emit.mock.calls.map(([, line]) => line)).toContain(`🖼️ 표지로 찾는 장면: ${scene}`);
  });

  it('passes the cancel signal to the cover reader', async () => {
    const controller = new AbortController();
    const t = setup({ options: { signal: controller.signal } });
    await t.run();
    expect((t.deps.fetchReferences.mock.calls[0] as unknown as [string, { signal?: AbortSignal; max: number }])[1]).toMatchObject({ signal: controller.signal, max: 6 });
  });
});

describe('createCoverBriefPlan — 실패해도 수집은 그대로', () => {
  it.each([
    ['the judge throws', { judge: vi.fn(async () => { throw new Error('usage limit'); }) }],
    ['the answer is not the answer', { judge: vi.fn(async () => '죄송합니다, 볼 수 없습니다') }],
    ['the scene does not name our subject', { judge: vi.fn(async () => JSON.stringify({ coverScene: '아이언맨 코스프레 장면' })) }],
    ['the cover reader throws', { fetchReferences: vi.fn(async () => { throw new Error('network'); }) }],
  ])('keeps the plan when %s', async (_name, deps) => {
    const t = setup({ deps });
    expect(await t.run()).toBe(t.plan);
    expect(t.lines().at(-1)).toMatch(SKIP);
    // One engine, one try: no retry and no other engine.
    expect(t.deps.judge.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('is not disturbed by a display callback that throws', async () => {
    const t = setup({ options: { log: () => { throw new Error('window gone'); } } });
    t.onReference.mockImplementation(() => { throw new Error('window gone'); });
    expect((await t.run()).querySets[0].sceneNeed).toBe(scene);
  });

  it('lets a failure of the plan itself surface as before', async () => {
    const stage = createCoverBriefPlan(vi.fn(async () => { throw new Error('plan failed'); }), {});
    await expect(stage(payload, { visionRoute: route }, vi.fn())).rejects.toThrow('plan failed');
  });
});

describe('넓혀 찾기와 함께', () => {
  it('runs once for the whole collection: later rounds reuse the plan and never ask again', async () => {
    const t = setup();
    const plan = vi.fn(createCoverBriefPlan(t.basePlan, { deps: t.deps }));
    const empty = { images: {}, candidates: {}, stats: { totalCandidates: 0, afterFilter: 0, perSource: {}, aiPlanUsed: true } };
    const collect = vi.fn(async () => empty);
    const session = { dispose: async () => {} } as unknown as NonNullable<IssueHarnessOptions['youtubeSceneSession']>;
    await collectWithAutoWiden(payload, { ...t.options, youtubeSceneSession: session, instagramSourceSession: {} as never },
      { collect, plan, newRegistry: () => ({ hashes: [] }) as never });
    expect(collect.mock.calls.length).toBeGreaterThan(1);
    expect(plan).toHaveBeenCalledTimes(1);
    expect(t.basePlan).toHaveBeenCalledTimes(1);
    expect(t.deps.judge).toHaveBeenCalledTimes(1);
    const firstOptions = (collect.mock.calls[0] as unknown as [unknown, IssueHarnessOptions])[1];
    expect(firstOptions.plan?.querySets[0].sceneNeed).toBe(scene);
  });
});

describe('진행 창으로 가는 참고 표지', () => {
  it('sends a reference preview that is never a placed photo', async () => {
    const sent: IssueCollectLiveInfo[] = [];
    const live = createIssueCollectLive(info => sent.push(info), { thumbnail: async () => 'data:image/jpeg;base64,AAAA', siteName: async () => undefined });
    live.onProgress({ percent: 4, message: 'plan' });
    const shot = shots(1)[0];
    live.onReference(shot.ref, shot.buffer);
    await live.settle();
    const preview = sent.find(info => info.preview)!.preview!;
    expect(preview).toEqual({ id: shot.ref.imageUrl, kind: 'reference', label: '참고 표지 · 블로그 0', thumb: 'data:image/jpeg;base64,AAAA', sourceUrl: shot.ref.postUrl });
    expect(preview.placed).toBeUndefined();
    expect(preview.heading).toBeUndefined();
    expect(sent.find(info => info.preview)!.percent).toBe(4);
  });
});
