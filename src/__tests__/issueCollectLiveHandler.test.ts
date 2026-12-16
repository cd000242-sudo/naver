/**
 * [2026-12-16 사장님] 이미지 탭 "AI 자동 수집" through the real IPC handler:
 *   - the capture browser is asked to open as a window (off only with config.sceneCaptureWindowVisible === false),
 *   - the collector's log lines and every captured / placed picture reach the progress window,
 *   - issue:cancelCollect aborts the running collection, and what was already found comes back as a normal,
 *     cancelled result instead of being thrown away.
 * Network-free: electron, config, license and the collector are mocked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => Promise<unknown>>(), collect: vi.fn(), config: {} as Record<string, unknown>,
}));
const electronMock = vi.hoisted(() => ({
  ipcMain: { handle: (channel: string, fn: (...args: unknown[]) => Promise<unknown>) => { mocks.handlers.set(channel, fn); } },
}));

vi.mock('electron', () => electronMock);
vi.mock('./mocks/electron', () => electronMock);
vi.mock('../configManager.js', () => ({ loadConfig: async () => mocks.config, applyConfigToEnv: () => {} }));
vi.mock('../main/utils/authUtils.js', () => ({ ensureLicenseValid: async () => true, enforceFreeTier: async () => ({ allowed: true }) }));
vi.mock('../main/ipc/paraphraseAnalysisHandlers.js', () => ({ resolveSelectedEngineRoute: () => null }));
vi.mock('../main/services/collectPhotosSiteName.js', () => ({ createSiteNameResolver: () => async () => '연합뉴스' }));
vi.mock('../crawler/issueHarness/harness.js', () => ({ collectIssueImages: mocks.collect }));

const { registerIssueCollectHandlers } = await import('../main/ipc/issueCollectHandlers.js');

const payload = { title: '김병만 골절', headings: [{ title: '가', body: '가 본문' }, { title: '나' }] };
const stats = { totalCandidates: 2, afterFilter: 2, perSource: {} };
const origin = { videoId: 'good0000001', videoUrl: 'https://www.youtube.com/watch?v=good0000001&t=133s', second: 133, channelName: 'JTBC', videoTitle: '아는 형님' };
const sceneUrl = 'file:///C:/tmp/bln-youtube-scenes/yt-good0000001-133-1.jpg';
const scene = { url: sceneUrl, sourceName: 'youtube-scene', query: 'q', pageUrl: origin.videoUrl, credit: '사진 : JTBC 아는 형님', sceneOrigin: origin };

interface Sent { percent: number; message: string; preview?: Record<string, unknown> }
function start(sender: { send: ReturnType<typeof vi.fn> } = { send: vi.fn() }) {
  const result = mocks.handlers.get('issue:collectImages')!({ sender }, payload) as Promise<Record<string, any>>;
  const sent = (): Sent[] => sender.send.mock.calls.map(([, info]) => info as Sent);
  return { sender, result, sent };
}
const cancel = (sender: unknown) => mocks.handlers.get('issue:cancelCollect')!({ sender }) as Promise<{ cancelled: boolean }>;
const optionsOf = (index = 0) => mocks.collect.mock.calls[index][1] as Record<string, any>;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
/** Waits until the mocked collector has been entered. */
async function entered(): Promise<void> { for (let i = 0; i < 50 && mocks.collect.mock.calls.length === 0; i++) await tick(); }

beforeEach(() => {
  mocks.handlers.clear();
  mocks.collect.mockReset();
  mocks.config = {};
  registerIssueCollectHandlers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('캡처 창 보이기', () => {
  it('asks for a visible capture window by default', async () => {
    mocks.collect.mockResolvedValue({ images: { 가: ['a'], 나: ['b'] }, candidates: {}, stats });
    await start().result;
    expect(optionsOf().sceneCaptureView.visible).toBe(true);
  });

  it('keeps it hidden when the owner turned the window off', async () => {
    mocks.config = { sceneCaptureWindowVisible: false };
    mocks.collect.mockResolvedValue({ images: { 가: ['a'], 나: ['b'] }, candidates: {}, stats });
    await start().result;
    expect(optionsOf().sceneCaptureView.visible).toBe(false);
  });
});

describe('진행 창으로 가는 줄과 사진', () => {
  it('shows the collector\'s log lines at the current percent', async () => {
    mocks.collect.mockImplementation(async (_payload, options) => {
      options.onProgress({ percent: 50, message: 'checkpoint' });
      options.log('🎬 방송 장면 캡처 "김병만 골절": 3장 시도 → 2장 사용');
      return { images: { 가: ['a'], 나: ['b'] }, candidates: {}, stats };
    });
    const run = start();
    await run.result;
    const checkpoint = run.sent().find(info => info.message === 'checkpoint')!;
    const line = run.sent().find(info => info.message.startsWith('🎬 방송 장면 캡처'))!;
    expect(line).toBeDefined();
    expect(line.percent).toBe(checkpoint.percent);
  });

  it('sends a preview for a captured scene and for a photo placed under a heading', async () => {
    const { default: sharp } = await import('sharp');
    const jpeg = await sharp({ create: { width: 800, height: 450, channels: 3, background: { r: 90, g: 120, b: 150 } } }).jpeg().toBuffer();
    const news = { url: 'https://img.yna.co.kr/a.jpg', sourceName: 'news-og', query: 'q', pageUrl: 'https://www.yna.co.kr/view/1' };
    mocks.collect.mockImplementation(async (_payload, options) => {
      options.sceneCaptureView.onScene(scene, jpeg);
      options.onPhotosPlaced('나', [{ candidate: news, buffer: jpeg, width: 800, height: 450, dhash: 0n }]);
      return { images: { 가: [sceneUrl], 나: [news.url] }, candidates: { 가: [scene], 나: [news] }, stats };
    });
    const run = start();
    const result = await run.result;
    const previews = run.sent().filter(info => info.preview).map(info => info.preview!);
    expect(previews.map(preview => preview.id)).toEqual([sceneUrl, news.url]);
    expect(previews[0]).toMatchObject({ kind: 'scene', sourceUrl: origin.videoUrl });
    expect(String(previews[0].label)).toContain('2분 13초');
    expect(String(previews[0].thumb)).toMatch(/^data:image\/jpeg;base64,/);
    expect(previews[1]).toMatchObject({ kind: 'photo', heading: '나', placed: true, label: '기사 사진 · 연합뉴스' });
    // Every preview was sent before the handler answered: nothing arrives after the result.
    expect(result.success).toBe(true);
    // The published caption is untouched; the moment is a screen-only detail.
    expect(result.sources[sceneUrl].caption).toBe('사진 : JTBC 아는 형님');
    expect(result.sources[sceneUrl].detail).toContain('2분 13초');
  });
});

describe('issue:cancelCollect', () => {
  it('aborts the running collection and returns what was found as a cancelled, successful result', async () => {
    let release: (() => void) | undefined;
    mocks.collect.mockImplementation(async (_payload, options) => {
      await new Promise<void>((resolve) => { release = resolve; });
      // The real collector stops at the next heading; here it reports what it had.
      expect(options.signal.aborted).toBe(true);
      return { images: { 가: ['a'], 나: [] }, candidates: {}, stats };
    });
    const run = start();
    await entered();
    expect(optionsOf().signal.aborted).toBe(false);
    expect(await cancel(run.sender)).toEqual({ cancelled: true });
    expect(optionsOf().signal.aborted).toBe(true);
    release!();
    const result = await run.result;
    expect(result.success).toBe(true);
    expect(result.cancelled).toBe(true);
    expect(result.images).toEqual({ 가: ['a'], 나: [] });
    // No second, widened search after a cancel.
    expect(mocks.collect).toHaveBeenCalledTimes(1);
    expect(run.sent().some(info => info.message.includes('취소'))).toBe(true);
  });

  it('only stops the collection of the window that asked', async () => {
    let release: (() => void) | undefined;
    mocks.collect.mockImplementation(async () => { await new Promise<void>((resolve) => { release = resolve; }); return { images: { 가: ['a'], 나: ['b'] }, candidates: {}, stats }; });
    const run = start();
    await entered();
    expect(await cancel({ send: vi.fn() })).toEqual({ cancelled: false });
    expect(optionsOf().signal.aborted).toBe(false);
    release!();
    const result = await run.result;
    expect(result.cancelled).toBeUndefined();
  });

  it('answers "nothing to cancel" once the collection has ended', async () => {
    mocks.collect.mockResolvedValue({ images: { 가: ['a'], 나: ['b'] }, candidates: {}, stats });
    const run = start();
    await run.result;
    expect(await cancel(run.sender)).toEqual({ cancelled: false });
  });
});
