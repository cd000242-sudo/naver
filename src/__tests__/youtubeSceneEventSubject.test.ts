/**
 * v2.11.423 — owner 2026-12-02: "인스타도 있는데 수집을 제대로 못 하는데? 사람보다 더 잘 찾아 줘야 된다니까."
 * The owner's post ("대학로 백골 28구", a 당신이 혹하는 사이 episode) got "방송사 공식 영상 없음" for all six
 * headings although SBS's own clips of that episode are on YouTube. Two causes, both measured on the real search
 * page (2026-12-02, C:/vc/fix_rate/yt_scene_probe.mts · yt_scene_rule.mts):
 *   1. a clip counted as "about the subject" only when its title held the whole subject string — right for a
 *      person's name, wrong for an event ("서울에서 발견된 28구의 백골 사체…" never contains "대학로백골28구");
 *   2. each heading searched with its own long query; the episode only comes up for "subject + program name".
 * Titles below are copied from that search page.
 */
import { describe, expect, it, vi } from 'vitest';
import { pickSceneVideos } from '../crawler/issueHarness/sources/youtubeScenePick';
import { createYoutubeSceneSource, type SceneSourceDeps } from '../crawler/issueHarness/sources/youtubeSceneSource';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import type { MeasuredFrame, ScenePlayerState } from '../crawler/issueHarness/sources/youtubeSceneFrame';

const clip = (videoId: string, title: string, channelName = '달리 [SBS DALI] - SBS 공식 교양 채널', durationSec = 1107): YoutubeSearchVideo =>
  ({ videoId, title, channelName, verified: true, durationSec });

const EPISODE = clip('episode0001', '서울에서 발견된 28구의 백골 사체, 생체실험 희생자들이다? | 당신이 혹하는 사이 (SBS방송)');
const OTHER_EPISODE = clip('other000001', "[당신이 혹하는 사이] 요약 '관광지에서 발견된 백골! 섬뜩한 저주 이야기가 시작된다 ' | SBS NOW", 'SBS', 1182);
const UNRELATED = clip('unrelated01', '[당혹사4 요약] 장국영의 죽음은 과연 타살인가 | 당신이 혹하는 사이 (SBS방송)');
const SUBJECT = '대학로 백골 28구';
const PROGRAM = '당신이 혹하는 사이';
const HEADING_QUERY = '대학로 백골 28구 대학로 유골 화장 산골 처리 구청 인계';

describe('주제가 사건일 때 — 제목에 주제 낱말이 대부분 있으면 그 주제의 영상이다', () => {
  it('사장님 사례: 그 편의 공식 영상을 고르고, 같은 프로그램의 다른 편은 고르지 않는다', () => {
    const picked = pickSceneVideos([OTHER_EPISODE, UNRELATED, EPISODE], { subject: SUBJECT, query: `${SUBJECT} ${PROGRAM}`, limit: 2 });
    expect(picked.map((video) => video.videoId)).toEqual(['episode0001']);
  });

  it('낱말이 셋이면 둘 이상, 둘이면 둘 다 있어야 한다', () => {
    const official = (id: string, title: string) => clip(id, title, 'SBS Entertainment', 600);
    expect(pickSceneVideos([official('a0000000001', '백골 28구 발굴 현장')], { subject: SUBJECT, query: SUBJECT, limit: 1 })).toHaveLength(1);
    expect(pickSceneVideos([official('a0000000001', '대학로 연극 축제')], { subject: SUBJECT, query: SUBJECT, limit: 1 })).toHaveLength(0);
    // Two names: both must be there, in any order.
    expect(pickSceneVideos([official('b0000000001', '세븐❤️이다해의 2세 모습 깜짝 공개')], { subject: '이다해 세븐', query: '이다해 세븐 출산', limit: 1 })).toHaveLength(1);
    expect(pickSceneVideos([official('c0000000001', '이다해 드라마 복귀 소감')], { subject: '이다해 세븐', query: '이다해 세븐 출산', limit: 1 })).toHaveLength(0);
  });

  it('사람 이름 하나짜리 주제는 지금처럼 이름이 제목에 있어야 한다', () => {
    const official = (id: string, title: string) => clip(id, title, 'JTBC News', 120);
    const picked = pickSceneVideos([official('a0000000001', '올해의 선수 김도영 3관왕'), official('b0000000001', '올해의 선수 시상식 현장')],
      { subject: '김도영', query: '김도영 시상식', limit: 2 });
    expect(picked.map((video) => video.videoId)).toEqual(['a0000000001']);
  });

  it('주제 낱말이 더 많이 맞는 영상이 앞에 온다', () => {
    const official = (id: string, title: string) => clip(id, title, 'SBS', 600);
    const picked = pickSceneVideos([official('two00000001', '백골 28구의 정체'), official('all00000001', '대학로 백골 28구, 그날의 기록')],
      { subject: SUBJECT, query: SUBJECT, limit: 2 });
    expect(picked.map((video) => video.videoId)).toEqual(['all00000001', 'two00000001']);
  });
});

const playing: ScenePlayerState = { currentTime: 1, duration: 600, readyState: 4, paused: true, error: false, adShowing: false, adUi: false };
const frameAt = (index: number): MeasuredFrame => ({ width: 1112, height: 626, mean: 100, stdev: 50, dhash: 0xFFFFn << BigInt((index % 4) * 16) });

function fakeDeps(byQuery: (query: string) => YoutubeSearchVideo[]): { deps: SceneSourceDeps; captured: Array<[string, number]>; queries: string[] } {
  const captured: Array<[string, number]> = [];
  const queries: string[] = [];
  let shot = 0;
  const frames = new Map<string, MeasuredFrame>();
  const deps: SceneSourceDeps = {
    search: vi.fn(async (query: string) => { queries.push(query); return byQuery(query); }),
    openBrowser: vi.fn(async () => ({
      async capture(videoId: string, second: number) {
        captured.push([videoId, second]);
        shot += 1;
        frames.set(`shot-${shot}`, frameAt(shot));
        return { status: 'ok' as const, buffer: Buffer.from(`shot-${shot}`), state: playing };
      },
      async close() { /* nothing to release */ },
    })),
    measure: vi.fn(async (buffer: Buffer) => frames.get(buffer.toString()) ?? frameAt(0)),
    save: vi.fn(async (_buffer: Buffer, videoId: string, second: number) => `file:///C:/tmp/bln-youtube-scenes/yt-${videoId}-${second}-1.jpg`),
    log: vi.fn(),
    now: () => 0,
  };
  return { deps, captured, queries };
}

describe('프로그램 이름을 알면 "주제 + 프로그램"으로도 찾는다', () => {
  // The heading's own long query finds nothing about the episode; only the program search does (as measured).
  const byQuery = (query: string): YoutubeSearchVideo[] => (query === `${SUBJECT} ${PROGRAM}` ? [OTHER_EPISODE, EPISODE, UNRELATED] : [UNRELATED]);

  it('소제목 검색어로는 안 나오는 그 편의 영상을 프로그램 검색으로 찾아 장면을 뜬다', async () => {
    const f = fakeDeps(byQuery);
    const source = createYoutubeSceneSource({ mainSubject: SUBJECT, programName: PROGRAM, deps: f.deps });
    const found = await source.search(HEADING_QUERY, 2);
    expect(found).toHaveLength(2);
    expect(f.captured.every(([videoId]) => videoId === 'episode0001')).toBe(true);
    expect(found[0].credit).toContain('SBS');
    expect(f.queries).toContain(`${SUBJECT} ${PROGRAM}`);
  });

  it('프로그램 검색은 글 한 편에 한 번만 하고, 다음 소제목은 같은 영상의 다른 순간을 뜬다', async () => {
    const f = fakeDeps(byQuery);
    const source = createYoutubeSceneSource({ mainSubject: SUBJECT, programName: PROGRAM, deps: f.deps });
    await source.search(HEADING_QUERY, 1);
    await source.search('대학로 백골 28구 국과수 감식 두개골', 1);
    expect(f.queries.filter((query) => query === `${SUBJECT} ${PROGRAM}`)).toHaveLength(1);
    expect(f.captured).toHaveLength(2);
    expect(f.captured[0][1]).not.toBe(f.captured[1][1]);
  });

  it('프로그램 이름이 없으면 소제목 검색어로만 찾는다(지금까지와 같다)', async () => {
    const f = fakeDeps(() => [EPISODE]);
    const source = createYoutubeSceneSource({ mainSubject: SUBJECT, deps: f.deps });
    await source.search(HEADING_QUERY, 1);
    expect(f.queries).toEqual([HEADING_QUERY]);
  });

  it('프로그램 검색이 실패해도 소제목 검색 결과로 계속한다', async () => {
    const f = fakeDeps((query) => { if (query === `${SUBJECT} ${PROGRAM}`) throw new Error('search page blocked'); return [EPISODE]; });
    const source = createYoutubeSceneSource({ mainSubject: SUBJECT, programName: PROGRAM, deps: f.deps });
    expect(await source.search(HEADING_QUERY, 1)).toHaveLength(1);
  });
});
