/**
 * v2.11.424 — measured 2026-12-02 on the owner's post with the real collector (C:/vc/fix_rate/live_issue_collect.cjs):
 * the one official clip of the episode (1107 s) gave shots to the first three headings, then the other three headings
 * logged "방송사 공식 영상 없음". The clip was there — its nine capture moments were used up (3 headings x 3 shots).
 * A long clip now has seventeen moments, and the log says what really happened.
 */
import { describe, expect, it, vi } from 'vitest';
import { sceneMomentsAt, SCENE_GRID_SIZE, SCENE_LONG_CLIP_MOMENTS } from '../crawler/issueHarness/sources/youtubeScenePick';
import { createYoutubeSceneSource, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import type { MeasuredFrame, ScenePlayerState } from '../crawler/issueHarness/sources/youtubeSceneFrame';

const LONG = 1107;

describe('긴 영상은 뜰 순간이 더 많다', () => {
  it('15분이 넘는 영상은 17개 순간 — 서로 겹치지 않고 30초 이상 떨어져 있다', () => {
    const all = sceneMomentsAt(LONG, 0, 99);
    expect(all).toHaveLength(SCENE_LONG_CLIP_MOMENTS);
    expect(new Set(all).size).toBe(SCENE_LONG_CLIP_MOMENTS);
    const sorted = [...all].sort((a, b) => a - b);
    expect(sorted[0]).toBeGreaterThanOrEqual(5);
    expect(sorted[sorted.length - 1]).toBeLessThanOrEqual(LONG - 10);
    for (let i = 1; i < sorted.length; i += 1) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(30);
  });

  it('처음 아홉 순간은 지금까지와 같고, 그 뒤가 이어진다', () => {
    expect(sceneMomentsAt(LONG, 0, SCENE_GRID_SIZE)).toEqual(sceneMomentsAt(LONG, 0, 99).slice(0, SCENE_GRID_SIZE));
    expect(sceneMomentsAt(LONG, SCENE_GRID_SIZE, 3)).toHaveLength(3);
    expect(sceneMomentsAt(LONG, SCENE_LONG_CLIP_MOMENTS, 3)).toEqual([]);
  });

  it('짧은 영상은 지금처럼 아홉 순간이다', () => {
    expect(sceneMomentsAt(600, 0, 99)).toHaveLength(SCENE_GRID_SIZE);
    expect(sceneMomentsAt(600, SCENE_GRID_SIZE, 3)).toEqual([]);
  });
});

const playing: ScenePlayerState = { currentTime: 1, duration: LONG, readyState: 4, paused: true, error: false, adShowing: false, adUi: false };
const EPISODE: YoutubeSearchVideo = {
  videoId: 'episode0001', title: '서울에서 발견된 28구의 백골 사체, 생체실험 희생자들이다? | 당신이 혹하는 사이 (SBS방송)',
  channelName: '달리 [SBS DALI] - SBS 공식 교양 채널', verified: true, durationSec: LONG,
};

function fakeDeps(videos: YoutubeSearchVideo[]): { deps: SceneSourceDeps; lines: string[] } {
  const lines: string[] = [];
  let shot = 0;
  const deps: SceneSourceDeps = {
    search: vi.fn(async () => videos),
    openBrowser: vi.fn(async () => ({
      async capture() { shot += 1; return { status: 'ok' as const, buffer: Buffer.from(String(shot)), state: playing }; },
      async close() { /* nothing to release */ },
    })),
    // Every frame differs from the ones kept before it: five bits of its own, ten bits away from any other.
    measure: vi.fn(async (buffer: Buffer): Promise<MeasuredFrame> => ({
      width: 1112, height: 626, mean: 100, stdev: 50, dhash: 0x1Fn << BigInt((Number(buffer.toString()) % 12) * 5),
    })),
    save: vi.fn(async (_buffer: Buffer, videoId: string, second: number) => `file:///C:/tmp/bln-youtube-scenes/yt-${videoId}-${second}-1.jpg`),
    log: (message: string) => { lines.push(message); },
    now: () => 0,
  };
  return { deps, lines };
}

describe('영상 한 개로 소제목 네 칸째도 장면을 뜬다', () => {
  it('사장님 사례: 네 번째 소제목에서도 그 영상의 새 순간을 뜬다', async () => {
    const f = fakeDeps([EPISODE]);
    const source = createYoutubeSceneSource({ mainSubject: '대학로 백골 28구', deps: f.deps });
    const seconds = new Set<string>();
    for (const query of ['대학로 백골 28구 발견', '대학로 백골 28구 발굴', '대학로 백골 28구 국과수', '대학로 백골 28구 화장']) {
      const found = await source.search(query, 3);
      expect(found.length).toBeGreaterThan(0);
      for (const candidate of found) seconds.add(String(candidate.pageUrl));
    }
    expect(seconds.size).toBe(12);
    expect(f.lines.join('\n')).not.toMatch(/공식 영상 없음/);
  });

  it('순간을 다 쓰면 "영상 없음"이 아니라 다 썼다고 적는다', async () => {
    const f = fakeDeps([{ ...EPISODE, durationSec: 600 }]);
    const source = createYoutubeSceneSource({ mainSubject: '대학로 백골 28구', deps: f.deps, maxShots: 99 });
    for (let i = 0; i < 3; i += 1) await source.search(`대학로 백골 28구 ${i}`, 3);
    expect(await source.search('대학로 백골 28구 화장', 3)).toEqual([]);
    const last = f.lines[f.lines.length - 1];
    expect(last).toMatch(/뜰 순간을 다 썼/);
    expect(last).not.toMatch(/공식 영상 없음/);
  });

  it('영상이 정말 없으면 지금처럼 "공식 영상 없음"이다', async () => {
    const f = fakeDeps([]);
    const source = createYoutubeSceneSource({ mainSubject: '대학로 백골 28구', deps: f.deps });
    expect(await source.search('대학로 백골 28구 화장', 3)).toEqual([]);
    expect(f.lines[f.lines.length - 1]).toMatch(/공식 영상 없음/);
  });
});
