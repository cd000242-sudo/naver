/**
 * [2026-12-16 사장님] The scene capture browser opens as a window the owner can watch (AI 자동 수집 only).
 *   - visible: a real window, small, at the right edge; the page layout (and so the captured frame) is the hidden one's.
 *   - the captured tab stays until the next moment's tab is open, so the window never blinks shut between moments.
 *   - a window that cannot open is never swapped for the hidden browser in silence: the owner is told first.
 *   - cancelling closes the window at once, even when no capture is running.
 * The browser is a fake (no Chromium, no network).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScenePlayerState } from '../crawler/issueHarness/sources/youtubeSceneFrame';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';

const mocks = vi.hoisted(() => ({ launch: vi.fn() }));
vi.mock('../automation/browserAdapter.js', () => ({ launchAdaptedBrowser: mocks.launch }));

const { openSceneBrowser } = await import('../crawler/issueHarness/sources/youtubeSceneCapture');
const { createYoutubeSceneSource } = await import('../crawler/issueHarness/sources/youtubeSceneSource');
const { SCENE_WINDOW_FALLBACK_NOTICE } = await import('../crawler/issueHarness/sceneCaptureView');

const screen = { x: 0, y: 0, width: 1920, height: 1032 };
const playing = (second: number): ScenePlayerState =>
  ({ currentTime: second + 2, duration: 600, readyState: 4, paused: false, error: false, adShowing: false, adUi: false });

function fakeBrowser() {
  const pages: Array<{ url: string; closed: boolean }> = [];
  const contexts: Array<Record<string, unknown>> = [];
  const context = {
    async newPage() {
      const record = { url: '', closed: false };
      pages.push(record);
      let second = 0;
      return {
        async goto(url: string) { record.url = url; second = Number(/[?&]t=(\d+)s/.exec(url)?.[1] || 0); },
        async evaluate(fn: { name: string }) { return fn.name === 'readPlayerState' ? playing(second) : undefined; },
        async waitForTimeout() { /* no real waiting */ },
        async $() { return { screenshot: async () => Buffer.from(`frame-${pages.length}`) }; },
        async close() { record.closed = true; },
      };
    },
    close: vi.fn(async () => { pages.forEach((page) => { page.closed = true; }); }),
  };
  const adapted = { raw: { newContext: async (options: Record<string, unknown>) => { contexts.push(options); return context; } }, close: vi.fn(async () => undefined) };
  return { adapted, pages, contexts, context };
}

beforeEach(() => { mocks.launch.mockReset(); });

describe('openSceneBrowser', () => {
  it('stays hidden unless a view asks for a window (daily and unattended runs open nothing)', async () => {
    const fake = fakeBrowser();
    mocks.launch.mockResolvedValue(fake.adapted);
    await (await openSceneBrowser()).close();
    await (await openSceneBrowser({ visible: false, screen })).close();
    expect(mocks.launch.mock.calls.map(([options]) => options)).toEqual([{ headless: true }, { headless: true }]);
  });

  it('opens a small window at the right edge and keeps the hidden browser\'s page layout', async () => {
    const fake = fakeBrowser();
    mocks.launch.mockResolvedValue(fake.adapted);
    const browser = await openSceneBrowser({ visible: true, screen });
    const options = mocks.launch.mock.calls[0][0] as { headless: boolean; args: string[] };
    expect(options.headless).toBe(false);
    expect(options.args.some(arg => /^--force-device-scale-factor=0\.\d+$/.test(arg))).toBe(true);
    expect(options.args.some(arg => /^--window-position=\d+,\d+$/.test(arg))).toBe(true);
    // Same layout as the hidden capture: the frame keeps its size (measured 1104x621 against 1112x626).
    expect(fake.contexts[0]).toMatchObject({ viewport: { width: 1600, height: 1000 }, locale: 'ko-KR' });
    await browser.close();
  });

  it('tells the owner before it falls back to the hidden browser', async () => {
    const fake = fakeBrowser();
    mocks.launch.mockRejectedValueOnce(new Error('no display')).mockResolvedValueOnce(fake.adapted);
    const notify = vi.fn();
    const browser = await openSceneBrowser({ visible: true, screen, notify });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(SCENE_WINDOW_FALLBACK_NOTICE);
    expect(mocks.launch.mock.calls[1][0]).toEqual({ headless: true });
    const shot = await browser.capture('good0000001', 40, 600);
    expect(shot.status).toBe('ok');
    // Hidden after the fallback: nothing lingers.
    expect(fake.pages[0].closed).toBe(true);
    await browser.close();
  });

  it('fails the capture when neither browser can start', async () => {
    mocks.launch.mockRejectedValue(new Error('no browser'));
    await expect(openSceneBrowser({ visible: true, screen, notify: vi.fn() })).rejects.toThrow('no browser');
  });
});

describe('what the owner sees in the window', () => {
  it('opens each moment at its own time and keeps the captured tab until the next one is open', async () => {
    const fake = fakeBrowser();
    mocks.launch.mockResolvedValue(fake.adapted);
    const browser = await openSceneBrowser({ visible: true, screen });
    expect((await browser.capture('good0000001', 40, 600)).status).toBe('ok');
    expect(fake.pages[0]).toEqual({ url: 'https://www.youtube.com/watch?v=good0000001&t=40s', closed: false });
    expect((await browser.capture('good0000001', 133, 600)).status).toBe('ok');
    expect(fake.pages[0].closed).toBe(true);
    expect(fake.pages[1]).toEqual({ url: 'https://www.youtube.com/watch?v=good0000001&t=133s', closed: false });
    await browser.close();
    expect(fake.context.close).toHaveBeenCalledTimes(1);
    expect(fake.adapted.close).toHaveBeenCalledTimes(1);
  });

  it('closes every tab right away when hidden, as before', async () => {
    const fake = fakeBrowser();
    mocks.launch.mockResolvedValue(fake.adapted);
    const browser = await openSceneBrowser();
    await browser.capture('good0000001', 40, 600);
    expect(fake.pages[0].closed).toBe(true);
    await browser.close();
  });
});

describe('scene source with a view', () => {
  const clip: YoutubeSearchVideo = { videoId: 'episode0001', title: '백골 28구 당신이 혹하는 사이', channelName: 'SBS 공식', verified: true, durationSec: 600 };
  const deps = () => ({
    search: vi.fn(async () => [clip]),
    measure: vi.fn(async (buffer: Buffer) => ({ width: 1104, height: 621, mean: 100, stdev: 50, dhash: 0xFFFFn << (BigInt(buffer.toString().length % 4) * 16n) })),
    save: vi.fn(async (_buffer: Buffer, videoId: string, second: number) => `file:///C:/tmp/bln-youtube-scenes/yt-${videoId}-${second}-1.jpg`),
    log: vi.fn(), now: () => 0, pickMoments: vi.fn(async () => null),
  });

  it('opens the window the view asked for and reports each kept scene with its moment', async () => {
    const fake = fakeBrowser();
    mocks.launch.mockResolvedValue(fake.adapted);
    const onScene = vi.fn();
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: deps(), view: { visible: true, screen, onScene } });
    const found = await source.search('백골 발견', 1);
    expect(mocks.launch.mock.calls[0][0]).toMatchObject({ headless: false });
    expect(found).toHaveLength(1);
    expect(onScene).toHaveBeenCalledTimes(1);
    const [candidate, buffer] = onScene.mock.calls[0];
    expect(candidate).toBe(found[0]);
    expect(candidate.sceneOrigin).toMatchObject({ videoId: 'episode0001', channelName: 'SBS 공식', videoTitle: '백골 28구 당신이 혹하는 사이' });
    expect(Buffer.isBuffer(buffer)).toBe(true);
    await source.dispose?.();
  });

  it('closes the window as soon as the run is cancelled, without waiting for the end of the collection', async () => {
    const fake = fakeBrowser();
    mocks.launch.mockResolvedValue(fake.adapted);
    const abort = new AbortController();
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: deps(), signal: abort.signal, view: { visible: true, screen } });
    await source.search('백골 발견', 1);
    expect(fake.adapted.close).not.toHaveBeenCalled();
    abort.abort();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(fake.adapted.close).toHaveBeenCalledTimes(1);
    expect(await source.search('백골 감식', 1)).toEqual([]);
    await source.dispose?.();
    expect(fake.adapted.close).toHaveBeenCalledTimes(1);
  });
});
