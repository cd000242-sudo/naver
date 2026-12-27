import { describe, expect, it, vi } from 'vitest';
import { createYoutubeSceneSourceSession, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';

function fake() {
  let time = 0; let captures = 0;
  const capture = vi.fn(async () => { captures++; return { status: 'ok' as const, buffer: Buffer.from(String(captures)) }; });
  const close = vi.fn(async () => undefined);
  const deps: SceneSourceDeps = {
    search: vi.fn(async () => ['episode0001', 'episode0002'].map(videoId => ({ videoId, title: '백골 발견 감식 공식 자료', channelName: 'SBS 공식', verified: true, durationSec: 1106 }))),
    openBrowser: vi.fn(async () => ({ capture, close })),
    measure: vi.fn(async buffer => ({ width: 1100, height: 700, mean: 100, stdev: 50, dhash: 0xffffn << (BigInt(Number(buffer.toString()) % 4) * 16n) })),
    save: vi.fn(async (_buffer, videoId, second) => `file:///C:/scenes/${videoId}-${second}.jpg`),
    log: vi.fn(), now: () => time, pickMoments: vi.fn(async () => [[10], [20]]),
  };
  return { deps, capture, close, setTime: (value: number) => { time = value; } };
}

describe('post-wide YouTube capture session', () => {
  it('releases a late browser after the opening deadline', async () => {
    vi.useFakeTimers();
    try {
      const f = fake();
      const session = createYoutubeSceneSourceSession();
      const deps = { ...f.deps, openBrowser: async () => {
        await new Promise(resolve => setTimeout(resolve, 5000));
        return f.deps.openBrowser();
      } };
      const results: number[] = [];
      const pending = session.get({ mainSubject: '백골', deps, maxMs: 800 }).search('백골 발견', 2).then(items => results.push(items.length));
      await vi.advanceTimersByTimeAsync(1000);
      expect(results).toEqual([0]);
      await vi.advanceTimersByTimeAsync(5000);
      await pending;
      await session.dispose();
      expect(f.close).toHaveBeenCalledTimes(1);
      expect(f.capture).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it('returns the earlier frame when a later shot and browser cleanup stall', async () => {
    vi.useFakeTimers();
    try {
      const f = fake();
      f.capture.mockResolvedValueOnce({ status: 'ok', buffer: Buffer.from('1') }).mockImplementationOnce(() => new Promise(() => {}));
      f.close.mockImplementationOnce(() => new Promise(() => {}));
      const session = createYoutubeSceneSourceSession();
      const source = session.get({ mainSubject: '백골', deps: f.deps, maxMs: 800 });
      const results: number[] = [];
      const pending = source.search('백골 발견', 3).then(items => results.push(items.length));
      await vi.advanceTimersByTimeAsync(6500);
      expect(results).toEqual([1]);
      expect(f.close).toHaveBeenCalledTimes(1);
      await pending;
      await session.dispose();
    } finally { vi.useRealTimers(); }
  });
  it('shares one query search but keeps each explicit heading storyboard selection separate', async () => {
    const f = fake(); const session = createYoutubeSceneSourceSession();
    const options = { mainSubject: '백골', deps: f.deps, visionRoute: { free: true } as any,
      headings: [{ heading: '발견', query: '백골 자료' }, { heading: '감식', query: '백골 자료' }] };
    const source = session.get(options);
    await source.search('백골 자료', 1, { heading: '발견' });
    await source.search('백골 자료', 1, { heading: '감식' });
    expect(await source.search('백골 자료', 1, { heading: '발견' })).toEqual([]);
    expect(f.capture.mock.calls.map(call => call[1])).toEqual([10, 20]);
    expect(f.deps.search).toHaveBeenCalledTimes(1);
    expect(f.deps.pickMoments).toHaveBeenCalledTimes(2);
    await session.dispose();
  });

  it('does not borrow another heading decision when a legacy query is ambiguous', async () => {
    const f = fake(); const session = createYoutubeSceneSourceSession();
    const source = session.get({ mainSubject: '백골', deps: f.deps, visionRoute: { free: true } as any,
      headings: [{ heading: '발견', query: '백골 자료' }, { heading: '감식', query: '백골 자료' }] });
    expect(await source.search('백골 자료', 1)).toEqual([]);
    expect(await source.search('백골 자료', 1, { heading: '없는 소제목' })).toEqual([]);
    expect(f.capture).not.toHaveBeenCalled();
    await session.dispose();
  });

  it('uses the explicit heading when a focused repair query collides with another heading query', async () => {
    const f = fake(); const session = createYoutubeSceneSourceSession();
    const options = { mainSubject: '백골', deps: f.deps, visionRoute: { free: true } as any,
      headings: [{ heading: '발견', query: '백골 발견' }, { heading: '감식', query: '백골 감식' }] };
    session.get(options);
    const source = session.get({ ...options, headings: [{ heading: '발견', query: '백골 감식' }] });
    await source.search('백골 감식', 1, { heading: '발견' });
    await source.search('백골 감식', 1, { heading: '감식' });
    expect(f.capture.mock.calls.map(call => call[1])).toEqual([10, 20]);
    expect(f.deps.search).toHaveBeenCalledTimes(1);
    await session.dispose();
  });
  it('keeps one adapter, browser and 12-shot budget across focused repair rounds', async () => {
    const f = fake(); const session = createYoutubeSceneSourceSession();
    const options = { mainSubject: '백골', deps: f.deps };
    const first = session.get(options);
    await first.search('백골 발견', 5);
    const second = session.get(options); expect(second).toBe(first);
    await second.search('백골 감식', 5);
    await session.get(options).search('백골 원문 자료', 5);
    expect(f.capture).toHaveBeenCalledTimes(12);
    expect(f.deps.openBrowser).toHaveBeenCalledTimes(1);
    expect(new Set(f.capture.mock.calls.map(call => `${call[0]}@${call[1]}`)).size).toBe(12);
    await session.dispose(); await session.dispose(); expect(f.close).toHaveBeenCalledTimes(1);
    expect(() => session.get(options)).toThrow();
    expect(await first.search('백골 다음', 1)).toEqual([]);
  });

  // [2026-12-27] A cover and five headings: three shots each used up 12 after the fourth, so the last two never saw the clip.
  it('leaves shots for the last headings of a long post, up to 18', async () => {
    const run = async (count: number, want: number) => {
      const f = fake(); const session = createYoutubeSceneSourceSession();
      f.deps.measure = vi.fn(async (buffer: Buffer) => ({ width: 1100, height: 700, mean: 100, stdev: 50, dhash: 0x3fffn << BigInt(Number(buffer.toString()) * 14) }));
      f.deps.search = vi.fn(async () => ['episode0001', 'episode0002'].map(videoId => ({ videoId, title: '백골 발견 감식 공식 자료', channelName: 'SBS 공식', verified: true, durationSec: 4000 })));
      const headings = Array.from({ length: count }, (_, i) => ({ heading: `소제목${i}`, query: `백골 자료${i}` }));
      const source = session.get({ mainSubject: '백골', deps: f.deps, headings });
      const perHeading: number[] = [];
      for (const { heading, query } of headings) {
        const before = f.capture.mock.calls.length;
        await source.search(query, want, { heading });
        perHeading.push(f.capture.mock.calls.length - before);
      }
      await session.dispose();
      return perHeading;
    };
    expect(await run(6, 3)).toEqual([3, 3, 3, 3, 3, 3]);
    expect((await run(9, 3)).reduce((sum, shots) => sum + shots, 0)).toBe(18);
    expect((await run(2, 9)).reduce((sum, shots) => sum + shots, 0)).toBe(12);
  });

  it('does not recapture an identical normalized heading query', async () => {
    const f = fake(); const session = createYoutubeSceneSourceSession();
    const source = session.get({ mainSubject: '백골', deps: f.deps });
    await Promise.all([source.search(' 백골  발견 ', 2), source.search('백골 발견', 2)]);
    expect(f.capture).toHaveBeenCalledTimes(2);
    expect(f.deps.search).toHaveBeenCalledTimes(1);
    await session.dispose();
  });

  it('maps a repair query to the original heading without resetting storyboard decisions or moments', async () => {
    const f = fake(); const session = createYoutubeSceneSourceSession();
    const options = { mainSubject: '백골', deps: f.deps,
      headings: [{ heading: '발견', query: '백골 발견' }, { heading: '감식', query: '백골 감식' }],
      visionRoute: { free: true } as any };
    await session.get(options).search('백골 발견', 1);
    const found = await session.get({ ...options, headings: [{ heading: '감식', query: '백골 원문 감식 자료' }] }).search('백골 원문 감식 자료', 1);
    expect(f.capture.mock.calls.map(call => call[1])).toEqual([10, 20]);
    expect(f.deps.pickMoments).toHaveBeenCalledTimes(2); // two clips, once each for the whole post
    expect(found[0]).toMatchObject({ pageUrl: 'https://www.youtube.com/watch?v=episode0001&t=20s',
      sceneOrigin: { videoId: 'episode0001', second: 20, channelName: 'SBS 공식', videoTitle: '백골 발견 감식 공식 자료' } });
    await session.dispose();
  });

  it('includes source searches in the shared three-minute deadline', async () => {
    const f = fake(); const search = f.deps.search;
    f.deps.search = vi.fn(async (...args) => { const result = await search(...args); f.setTime(180000); return result; });
    const session = createYoutubeSceneSourceSession();
    expect(await session.get({ mainSubject: '백골', deps: f.deps }).search('백골 발견', 3)).toEqual([]);
    expect(await session.get({ mainSubject: '백골', deps: f.deps }).search('백골 원문', 3)).toEqual([]);
    expect(f.deps.openBrowser).not.toHaveBeenCalled();
    await session.dispose();
  });

  it('counts only active source work across repair rounds, excluding login and other source waits', async () => {
    const f = fake(); const capture = f.capture;
    f.deps.openBrowser = vi.fn(async () => ({ close: f.close, capture: async (...args: any[]) => {
      f.setTime(f.deps.now() + 60000); return capture(...args);
    } }));
    const session = createYoutubeSceneSourceSession();
    const options = { mainSubject: '백골', deps: f.deps };
    await session.get(options).search('백골 발견', 1);
    f.setTime(f.deps.now() + 600000); // Instagram login/model wait outside this source
    await session.get(options).search('백골 감식', 1);
    f.setTime(f.deps.now() + 600000);
    await session.get(options).search('백골 원문', 1);
    await session.get(options).search('백골 후속', 1);
    expect(f.capture).toHaveBeenCalledTimes(3);
    expect(f.close).toHaveBeenCalledTimes(1);
    await session.dispose();
  });

  it('honors abort arriving while the shared browser is opening', async () => {
    const f = fake(); const abort = new AbortController(); const open = f.deps.openBrowser;
    f.deps.openBrowser = vi.fn(async () => { const browser = await open(); abort.abort(); return browser; });
    const session = createYoutubeSceneSourceSession();
    expect(await session.get({ mainSubject: '백골', deps: f.deps, signal: abort.signal }).search('백골 발견', 2)).toEqual([]);
    expect(f.capture).not.toHaveBeenCalled();
    expect(f.close).toHaveBeenCalledTimes(1);
    await session.dispose();
  });
});
