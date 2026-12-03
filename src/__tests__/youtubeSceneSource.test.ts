/**
 * The youtube-scene source session: official clips only, a post-wide capture budget, cancel, and frames that are
 * ads / blank / near-duplicates never become candidates. Browser, search and disk are replaced by fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { createYoutubeSceneSource, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import type { MeasuredFrame, ScenePlayerState } from '../crawler/issueHarness/sources/youtubeSceneFrame';

const clip = (videoId: string, title: string, channelName = 'JTBC Voyage', durationSec = 600): YoutubeSearchVideo =>
  ({ videoId, title, channelName, verified: false, durationSec });
const playing: ScenePlayerState = { currentTime: 1, duration: 600, readyState: 4, paused: true, error: false, adShowing: false, adUi: false };
const frame = (dhash: bigint, over: Partial<MeasuredFrame> = {}): MeasuredFrame => ({ width: 1112, height: 626, mean: 100, stdev: 50, dhash, ...over });

interface Fake { deps: SceneSourceDeps; captured: Array<[string, number]>; closed: () => number; clock: { t: number } }
function fake(videos: YoutubeSearchVideo[], frames: Array<MeasuredFrame | 'ad' | 'error'> = []): Fake {
  const captured: Array<[string, number]> = [];
  let closed = 0;
  let shot = 0;
  const clock = { t: 0 };
  const frameOf = new Map<string, MeasuredFrame>();
  const deps: SceneSourceDeps = {
    search: vi.fn(async () => videos),
    openBrowser: vi.fn(async () => ({
      async capture(videoId: string, second: number) {
        captured.push([videoId, second]);
        clock.t += 10_000;
        shot += 1;
        // Default frames differ by 32 bits from each other (distinct photos).
        const next = frames[shot - 1] ?? frame(0xFFFFn << BigInt((shot % 4) * 16));
        if (next === 'ad') return { status: 'ad' as const, state: { ...playing, adShowing: true } };
        if (next === 'error') return { status: 'error' as const };
        frameOf.set(`shot-${shot}`, next);
        return { status: 'ok' as const, buffer: Buffer.from(`shot-${shot}`), state: playing };
      },
      async close() { closed++; },
    })),
    measure: vi.fn(async (buffer: Buffer) => frameOf.get(buffer.toString()) ?? frame(0n)),
    save: vi.fn(async (_buffer: Buffer, videoId: string, second: number) => `file:///C:/tmp/bln-youtube-scenes/yt-${videoId}-${second}-1.jpg`),
    log: vi.fn(),
    now: () => clock.t,
  };
  return { deps, captured, closed: () => closed, clock };
}

const H1 = '김병만 스카이다이빙 골절';
const distinct = [frame(0n), frame(0xFFFFFFFFn), frame(0xFFFFFFFF00000000n)];

describe('createYoutubeSceneSource', () => {
  it('captures official clips and returns candidates carrying the scene address and the source line', async () => {
    const f = fake([clip('good0000001', '김병만 스카이다이빙 골절 | 아는 형님 553회 | JTBC 261128 방송', '아는형님 Knowingbros')], distinct);
    const source = createYoutubeSceneSource({ mainSubject: '김병만', programName: '아는 형님', deps: f.deps });
    const found = await source.search(H1, 2);
    expect(source.name).toBe('youtube-scene');
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({
      sourceName: 'youtube-scene', query: H1, width: 1112, height: 626,
      credit: '사진 : JTBC 아는 형님',
      pageUrl: `https://www.youtube.com/watch?v=good0000001&t=${f.captured[0][1]}s`,
    });
    expect(found[0].url).toMatch(/^file:\/\//);
    expect(found[0].caption).toContain('김병만 스카이다이빙 골절');
    // The browser serves the whole post; the collector's dispose() closes it.
    expect(f.closed()).toBe(0);
    await source.dispose?.();
    expect(f.closed()).toBe(1);
  });

  it('returns nothing and opens no browser when only personal channels match', async () => {
    const f = fake([clip('personal001', '김병만 골절 근황', '1분컷영상')]);
    const found = await createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps }).search(H1, 3);
    expect(found).toEqual([]);
    expect(f.deps.openBrowser).not.toHaveBeenCalled();
  });

  it('drops ads, failed loads, blank frames and near-duplicates', async () => {
    const f = fake([clip('good0000001', '김병만 골절'), clip('good0000002', '김병만 스카이다이빙')],
      ['ad', 'error', frame(1n, { mean: 4, stdev: 2 }), frame(0n), frame(1n)]);
    const found = await createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps }).search(H1, 5);
    expect(f.captured).toHaveLength(5);
    expect(found).toHaveLength(1);
  });

  it('spreads shots over the picked clips and never repeats a moment across headings', async () => {
    const f = fake([clip('good0000001', '김병만 골절'), clip('good0000002', '김병만 스카이다이빙')]);
    const source = createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps });
    await source.search(H1, 2);
    await source.search(`${H1} 관련 증거`, 2);
    expect(f.captured.map(([id]) => id)).toEqual(['good0000001', 'good0000002', 'good0000001', 'good0000002']);
    expect(new Set(f.captured.map(([id, s]) => `${id}@${s}`)).size).toBe(4);
  });

  it('stops at the post-wide shot budget', async () => {
    const f = fake([clip('good0000001', '김병만 골절')]);
    const source = createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps, maxShots: 4 });
    await source.search(H1, 3);
    await source.search(`${H1} 원문`, 3);
    await source.search(`${H1} 후속`, 3);
    expect(f.captured).toHaveLength(4);
  });

  it('stops at the post-wide time budget', async () => {
    const f = fake([clip('good0000001', '김병만 골절')]);
    const source = createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps, maxMs: 25_000 });
    await source.search(H1, 3);
    await source.search(H1, 3);
    // 10 s per shot: shots start at 0 s, 10 s and 20 s; the next would start at 30 s > 25 s.
    expect(f.captured).toHaveLength(3);
  });

  it('respects cancel: nothing starts after abort and the browser is closed', async () => {
    const abort = new AbortController();
    const f = fake([clip('good0000001', '김병만 골절')]);
    const realOpen = f.deps.openBrowser;
    f.deps.openBrowser = vi.fn(async () => {
      const browser = await realOpen();
      return { ...browser, capture: async (...args: Parameters<typeof browser.capture>) => { abort.abort(); return browser.capture(...args); } };
    });
    const found = await createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps, signal: abort.signal }).search(H1, 3);
    expect(f.captured).toHaveLength(1);
    expect(found).toEqual([]);
    expect(f.closed()).toBe(1);
    expect(await createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps, signal: abort.signal }).search(H1, 3)).toEqual([]);
  });

  it('survives a search failure and a browser that cannot start', async () => {
    const f = fake([clip('good0000001', '김병만 골절')]);
    f.deps.search = vi.fn(async () => { throw new Error('HTTP 429'); });
    expect(await createYoutubeSceneSource({ mainSubject: '김병만', deps: f.deps }).search(H1, 2)).toEqual([]);
    const g = fake([clip('good0000001', '김병만 골절')]);
    g.deps.openBrowser = vi.fn(async () => { throw new Error('no chrome'); });
    expect(await createYoutubeSceneSource({ mainSubject: '김병만', deps: g.deps }).search(H1, 2)).toEqual([]);
  });
});
