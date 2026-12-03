/**
 * 이미지 탭 "AI 자동수집" IPC: the narrow run first, then only the empty headings widened — wired through the real handler.
 * Network-free: electron, config, license and the collector are mocked (the plan stage runs on its free heading-text plan).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ handlers: new Map<string, (...args: unknown[]) => Promise<unknown>>(), collect: vi.fn(), login: vi.fn() }));
const electronMock = vi.hoisted(() => ({
  ipcMain: { handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { mocks.handlers.set(channel, fn); } },
}));

vi.mock('electron', () => electronMock);
vi.mock('./mocks/electron', () => electronMock);
vi.mock('../configManager.js', () => ({ loadConfig: async () => ({}), applyConfigToEnv: () => {} }));
vi.mock('../main/utils/authUtils.js', () => ({ ensureLicenseValid: async () => true, enforceFreeTier: async () => ({ allowed: true }) }));
vi.mock('../main/ipc/paraphraseAnalysisHandlers.js', () => ({ resolveSelectedEngineRoute: () => null }));
vi.mock('../main/services/issueCollectSources.js', () => ({ buildIssueCollectSources: async () => ({}) }));
vi.mock('../crawler/issueHarness/harness.js', () => ({ collectIssueImages: mocks.collect }));
vi.mock('../social/instagram/instagramSession.js', () => ({ openInstagramLoginWindow: mocks.login }));

const { registerIssueCollectHandlers } = await import('../main/ipc/issueCollectHandlers.js');
const { COLLECT_PHOTOS_SCOPE } = await import('../main/services/collectPhotosEngine.js');
const { VisionEngineUnavailableError } = await import('../crawler/issueHarness/visionEngineError.js');
const { widenNoticeLine } = await import('../main/services/issueCollectWiden.js');

const basePayload = { title: '김연아 은퇴', headings: [{ title: '가', body: '가 본문' }, { title: '나', body: '나 본문' }, { title: '다' }] };
const stats = { totalCandidates: 3, afterFilter: 3, perSource: {} };
const done = (images: Record<string, string[]>) => ({ images, candidates: {}, stats });

async function invoke(extra: Record<string, unknown> = {}) {
  const handler = mocks.handlers.get('issue:collectImages')!;
  const send = vi.fn();
  const result = await handler({ sender: { send } }, { ...basePayload, ...extra }) as Record<string, any>;
  return { result, send };
}
const callArgs = (index: number) => mocks.collect.mock.calls[index] as [{ headings: Array<{ title: string }> }, Record<string, any>];

beforeEach(() => {
  mocks.handlers.clear();
  mocks.collect.mockReset();
  mocks.login.mockReset().mockResolvedValue({ state: 'connected', message: 'ok' });
  registerIssueCollectHandlers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('issue:collectImages — 먼저 좁게, 빈 소제목만 넓게', () => {
  it('keeps the current progress while a repair pass requests Instagram login', async () => {
    mocks.collect.mockImplementation(async (_payload, options) => {
      if (options.scope === COLLECT_PHOTOS_SCOPE) return done({ 가: ['a'], 나: [], 다: [] });
      options.onProgress({ percent: 60, message: 'repair checkpoint' });
      await options.onInstagramLoginRequired();
      return done({ 나: ['b'], 다: ['c'] });
    });
    const { result, send } = await invoke();
    expect(result.success).toBe(true);
    const messages = send.mock.calls.map(([, info]) => info);
    const checkpoint = messages.find(info => info.message === 'repair checkpoint');
    const loginMessages = messages.filter(info => info.message.includes('인스타그램 로그인'));
    expect(loginMessages).toHaveLength(2);
    expect(checkpoint.percent).toBeGreaterThan(60);
    expect(loginMessages.map(info => info.percent)).toEqual([checkpoint.percent, checkpoint.percent]);
  });
  it('shares one optional login recovery between the direct and widened runs', async () => {
    mocks.collect.mockImplementation(async (_payload, options) => {
      expect(await options.onInstagramLoginRequired()).toBe(true);
      return options.scope === COLLECT_PHOTOS_SCOPE ? done({ 가: ['a'], 나: [], 다: [] }) : done({ 나: ['b'], 다: ['c'] });
    });
    expect((await invoke()).result.success).toBe(true);
    expect(mocks.login).toHaveBeenCalledTimes(1);
    expect(callArgs(0)[1].onInstagramLoginRequired).toBe(callArgs(1)[1].onInstagramLoginRequired);
  });
  it('다 채워지면 한 번만 돌고 넓힌 줄이 없다', async () => {
    mocks.collect.mockResolvedValue(done({ 가: ['a'], 나: ['b'], 다: ['c'] }));
    const { result, send } = await invoke();
    expect(mocks.collect).toHaveBeenCalledTimes(1);
    expect(callArgs(0)[1].scope).toBe(COLLECT_PHOTOS_SCOPE);
    expect(result.success).toBe(true);
    expect(result.widen).toBeUndefined();
    expect(send.mock.calls.some(([, info]) => String(info?.message).includes('넓혀 찾습니다'))).toBe(false);
  });

  it('빈 소제목이 있으면 그 소제목만 전체 출처로 한 번 더 — 같은 검사 방식, 진행 기록에 안내 한 줄', async () => {
    mocks.collect.mockImplementation(async (_payload, options) => (options.scope === COLLECT_PHOTOS_SCOPE ? done({ 가: ['a'], 나: [], 다: [] }) : done({ 나: ['b'], 다: [] })));
    const { result, send } = await invoke({ breadth: 'wide' });
    expect(mocks.collect).toHaveBeenCalledTimes(4);
    expect(callArgs(1)[0].headings.map((h) => h.title)).toEqual(['나', '다']);
    expect(callArgs(1)[1].scope.allowedSources).toBeUndefined();
    expect(callArgs(1)[1].visionRoute).toBe(callArgs(0)[1].visionRoute);
    expect(callArgs(1)[1].plan.mainSubject).toBe(callArgs(0)[1].plan.mainSubject);
    expect(callArgs(1)[1].phashRegistry).toBe(callArgs(0)[1].phashRegistry);
    expect(callArgs(0)[1].plan.querySets).toHaveLength(3);
    expect(callArgs(1)[1].plan.querySets.map((q: { heading: string }) => q.heading)).toEqual(['나', '다']);
    expect(result.success).toBe(true);
    expect(result.images).toEqual({ 가: ['a'], 나: ['b'], 다: [] });
    expect(result.widen.lines[0]).toBe(widenNoticeLine(2));
    expect(send.mock.calls.filter(([, info]) => info?.message === widenNoticeLine(2))).toHaveLength(1);
  });

  it('넓힌 실행이 검사 엔진 한도로 멈춰도 앞서 찾은 사진을 돌려준다(실패로 바꾸지 않는다)', async () => {
    const stop = new VisionEngineUnavailableError('rate_limit', { vendor: 'agent-claude', label: 'Claude 구독' }, '사용 한도 소진');
    mocks.collect.mockImplementation(async (_payload, options) => {
      if (options.scope === COLLECT_PHOTOS_SCOPE) return done({ 가: ['a'], 나: [], 다: ['c'] });
      throw stop;
    });
    const { result } = await invoke();
    expect(result.success).toBe(true);
    expect(result.images).toEqual({ 가: ['a'], 나: [], 다: ['c'] });
    expect(result.widen.filledCount).toBe(0);
    expect(result.widen.lines.at(-1)).toContain('사용 한도 소진');
  });

  it('첫 실행이 검사 엔진 한도로 멈추면 예전처럼 구조화된 실패로 답한다', async () => {
    mocks.collect.mockRejectedValue(new VisionEngineUnavailableError('rate_limit', { vendor: 'agent-claude', label: 'Claude 구독' }, '사용 한도 소진'));
    const { result } = await invoke();
    expect(result).toMatchObject({ success: false, code: 'VISION_ENGINE_UNAVAILABLE', message: '사용 한도 소진' });
    expect(mocks.collect).toHaveBeenCalledTimes(1);
  });
});
