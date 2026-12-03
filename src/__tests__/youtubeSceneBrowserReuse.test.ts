/**
 * 2026-12-02 measurements on the owner's 대학로 post:
 *   - a fresh browser per heading lost a shot to an ad in every heading; one browser kept for the post lost 0 of 9.
 *     So one browser serves the whole collection and dispose() (called by the collector at the end) closes it.
 *   - even-grid moments were mostly studio talk; the storyboard pick (one subscription picture check per clip) finds
 *     the moments where the heading's content is on screen. Picked moments go first, the grid stays the fallback.
 * Browser, search, storyboard pick and disk are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import { createYoutubeSceneSource, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import type { ScenePlayerState } from '../crawler/issueHarness/sources/youtubeSceneFrame';
import type { IssueVisionRoute } from '../crawler/issueHarness/visionRoute';

const clip = (videoId: string, title: string, durationSec = 600): YoutubeSearchVideo =>
  ({ videoId, title, channelName: 'SBS 공식', verified: true, durationSec });
const playing: ScenePlayerState = { currentTime: 1, duration: 600, readyState: 4, paused: true, error: false, adShowing: false, adUi: false };
const subscription: IssueVisionRoute = { vendor: 'agent-claude', model: 'agent-claude', apiKey: '', label: 'Claude 구독', free: true, fellBack: false };
const paidKey: IssueVisionRoute = { ...subscription, vendor: 'claude', apiKey: 'k', label: 'claude · haiku', free: false };
const headings = [{ heading: '발견된 곳', query: '백골 발견' }, { heading: '감식 근거', query: '백골 감식' }];

function fake(videos: YoutubeSearchVideo[], picks: number[][] | null | Error = null) {
  const captured: Array<[string, number]> = [];
  let opened = 0;
  let closed = 0;
  let shot = 0;
  const deps: SceneSourceDeps = {
    search: vi.fn(async () => videos),
    openBrowser: vi.fn(async () => {
      opened += 1;
      return {
        async capture(videoId: string, second: number) {
          captured.push([videoId, second]);
          shot += 1;
          return { status: 'ok' as const, buffer: Buffer.from(`shot-${shot}`), state: playing };
        },
        async close() { closed += 1; },
      };
    }),
    measure: vi.fn(async (buffer: Buffer) => {
      const n = BigInt(Number(buffer.toString().slice(5)) % 4);
      return { width: 1112, height: 626, mean: 100, stdev: 50, dhash: 0xFFFFn << (n * 16n) };
    }),
    save: vi.fn(async (_b: Buffer, videoId: string, second: number) => `file:///C:/tmp/bln-youtube-scenes/yt-${videoId}-${second}-1.jpg`),
    log: vi.fn(),
    now: () => 0,
    pickMoments: vi.fn(async () => { if (picks instanceof Error) throw picks; return picks; }),
  };
  return { deps, captured, opened: () => opened, closed: () => closed };
}

const episode = clip('episode0001', '백골 28구 당신이 혹하는 사이', 1106);

describe('one browser for the whole collection', () => {
  it('keeps the browser between headings and closes it once on dispose', async () => {
    const f = fake([episode]);
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: f.deps });
    await source.search('백골 발견', 2);
    await source.search('백골 감식', 2);
    expect(f.captured).toHaveLength(4);
    expect(f.opened()).toBe(1);
    expect(f.closed()).toBe(0);
    await source.dispose?.();
    await source.dispose?.();
    expect(f.closed()).toBe(1);
  });

  it('closes the browser as soon as the post-wide shot budget is spent', async () => {
    const f = fake([episode]);
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: f.deps, maxShots: 3 });
    await source.search('백골 발견', 3);
    expect(f.closed()).toBe(1);
    expect(await source.search('백골 감식', 3)).toEqual([]);
    expect(f.opened()).toBe(1);
  });

  it('opens a new browser for the next heading after a capture throws', async () => {
    const f = fake([episode]);
    const open = f.deps.openBrowser;
    let first = true;
    f.deps.openBrowser = vi.fn(async () => {
      const browser = await open();
      if (!first) return browser;
      first = false;
      return { ...browser, capture: async () => { throw new Error('Target closed'); } };
    });
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: f.deps });
    expect(await source.search('백골 발견', 2)).toEqual([]);
    expect(await source.search('백골 감식', 2)).toHaveLength(2);
    expect(f.deps.openBrowser).toHaveBeenCalledTimes(2);
    await source.dispose?.();
    expect(f.closed()).toBe(2);
  });
});

describe('moments picked from the storyboard', () => {
  it('captures the picked moments of the heading first, once per clip, and nothing from the grid', async () => {
    const f = fake([episode], [[250, 50], [640]]);
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: f.deps, headings, visionRoute: subscription });
    const first = await source.search('백골 발견', 3);
    await source.search('백골 감식', 3);
    expect(f.deps.pickMoments).toHaveBeenCalledTimes(1);
    expect(f.captured).toEqual([['episode0001', 250], ['episode0001', 50], ['episode0001', 640]]);
    expect(first[0].pageUrl).toBe('https://www.youtube.com/watch?v=episode0001&t=250s');
  });

  it('skips a heading explicitly rejected by storyboard inspection', async () => {
    const none = fake([episode], [[], [640]]);
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: none.deps, headings, visionRoute: subscription });
    await source.search('백골 발견', 2);
    expect(none.captured).toEqual([]);
    expect(none.opened()).toBe(0);
    expect(none.deps.log).toHaveBeenCalledWith(expect.stringContaining('맞는 미리보기 장면 없음'));
  });

  it('retains the grid fallback when inspection failed or the query was unknown', async () => {
    const broken = fake([episode], new Error('engine down'));
    await createYoutubeSceneSource({ mainSubject: '백골', deps: broken.deps, headings, visionRoute: subscription }).search('백골 발견', 2);
    expect(broken.captured).toHaveLength(2);

    const nulled = fake([episode], null);
    await createYoutubeSceneSource({ mainSubject: '백골', deps: nulled.deps, headings, visionRoute: subscription }).search('다른 검색어', 2);
    expect(nulled.captured).toHaveLength(2);
  });

  it('asks the picture check only on a subscription route and with the headings known', async () => {
    const paid = fake([episode], [[250], [640]]);
    await createYoutubeSceneSource({ mainSubject: '백골', deps: paid.deps, headings, visionRoute: paidKey }).search('백골 발견', 2);
    expect(paid.deps.pickMoments).not.toHaveBeenCalled();
    const noHeadings = fake([episode], [[250], [640]]);
    await createYoutubeSceneSource({ mainSubject: '백골', deps: noHeadings.deps, visionRoute: subscription }).search('백골 발견', 2);
    expect(noHeadings.deps.pickMoments).not.toHaveBeenCalled();
  });

  it('asks for at most two clips per post', async () => {
    const clips = [clip('clipAAAAAA1', '백골 하나', 900), clip('clipBBBBBB2', '백골 둘', 900), clip('clipCCCCCC3', '백골 셋', 900)];
    const f = fake(clips, [[100], [200]]);
    const source = createYoutubeSceneSource({ mainSubject: '백골', deps: f.deps, headings, visionRoute: subscription });
    f.deps.search = vi.fn(async (query: string) => (query === '백골 발견' ? clips.slice(0, 2) : clips.slice(1, 3)));
    await source.search('백골 발견', 2);
    await source.search('백골 감식', 2);
    expect(f.deps.pickMoments).toHaveBeenCalledTimes(2);
  });
});
