/**
 * 2026-11-29 사장님: "이미지를 유튜브나 공식 사이트 등에서 자동으로 캡처해 와야지 그게 자동화지."
 * Pure parts of the youtube-scene photo source: reading the search page, telling a broadcaster's own channel from
 * a personal one, choosing clips, spreading capture moments and writing the "사진 : …" line.
 * Channel and title samples are copied from the 2026-12-01 search pages (아는 형님 · 런닝맨 · 손흥민 · 터치미).
 */
import { describe, expect, it } from 'vitest';
import { parseDurationText, parseYoutubeSearchVideos, type YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import { buildSceneCredit, detectBroadcaster, extractProgramName, isOfficialBroadcastVideo } from '../crawler/issueHarness/sources/youtubeSceneOfficial';
import { pickSceneVideos, sceneMomentsAt, SCENE_GRID_SIZE } from '../crawler/issueHarness/sources/youtubeScenePick';

const video = (over: Partial<YoutubeSearchVideo>): YoutubeSearchVideo => ({
  videoId: 'AAAAAAAAAAA', title: '', channelName: '', verified: false, durationSec: 600, ...over,
});

const renderer = (id: string, title: string, owner: string, length?: string, verified = false) => ({
  videoRenderer: {
    videoId: id,
    title: { runs: [{ text: title }] },
    ownerText: { runs: [{ text: owner }] },
    ...(length ? { lengthText: { simpleText: length } } : {}),
    ...(verified ? { ownerBadges: [{ metadataBadgeRenderer: { style: 'BADGE_STYLE_TYPE_VERIFIED', tooltip: '인증됨' } }] } : {}),
  },
});

describe('parseDurationText', () => {
  it.each([['10:00', 600], ['4:50', 290], ['1:02:03', 3723], ['0:31', 31]] as const)('%s → %i', (text, sec) => {
    expect(parseDurationText(text)).toBe(sec);
  });
  it.each([[undefined], [''], ['LIVE'], ['1:2:3:4']] as const)('%s → null', (text) => {
    expect(parseDurationText(text)).toBeNull();
  });
});

describe('parseYoutubeSearchVideos', () => {
  it('reads id, title, channel, badge and length from ytInitialData', () => {
    const data = { contents: { sectionListRenderer: { contents: [{ itemSectionRenderer: { contents: [
      renderer('048sIAIDAlI', '「코어 김병만 선생 출동」 | 아는 형님 553회 | JTBC 261128 방송', '아는형님 Knowingbros', '10:00'),
      renderer('exyo3SHcToU', '갑자기이상한유재석', '런닝맨 - 스브스 공식 채널', '18:20', true),
      renderer('d8OvbUAxaec', '[LIVE] 런닝맨 몰아보기', '런닝맨 - 스브스 공식 채널', undefined, true),
      renderer('048sIAIDAlI', 'duplicate id', 'x', '1:00'),
    ] } }] } } };
    const html = `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;
    expect(parseYoutubeSearchVideos(html)).toEqual([
      { videoId: '048sIAIDAlI', title: '「코어 김병만 선생 출동」 | 아는 형님 553회 | JTBC 261128 방송', channelName: '아는형님 Knowingbros', verified: false, durationSec: 600 },
      { videoId: 'exyo3SHcToU', title: '갑자기이상한유재석', channelName: '런닝맨 - 스브스 공식 채널', verified: true, durationSec: 1100 },
      { videoId: 'd8OvbUAxaec', title: '[LIVE] 런닝맨 몰아보기', channelName: '런닝맨 - 스브스 공식 채널', verified: true, durationSec: null },
    ]);
  });
  it('returns [] when the page has no initial data or broken JSON', () => {
    expect(parseYoutubeSearchVideos('<html></html>')).toEqual([]);
    expect(parseYoutubeSearchVideos('<script>var ytInitialData = {broken;</script>')).toEqual([]);
  });
});

describe('official broadcaster channel', () => {
  it.each([
    ['JTBC Voyage', 'JTBC'], ['채널아하: 채널A Health & Asset', '채널A'], ['런닝맨 - 스브스 공식 채널', 'SBS'], ['SBS 옛날 예능 - 빽능', 'SBS'],
    ['MBCkpop', 'MBC'], ['KBS WORLD TV', 'KBS'], ['tvN D ENT', 'tvN'], ['TV CHOSUN 방송', 'TV CHOSUN'], ['ENA 이엔에이', 'ENA'], ['연합뉴스TV', '연합뉴스'],
    ['쿠팡플레이 스포츠', '쿠팡플레이'], ['SPOTV 오리지널', 'SPOTV'], ['엠뚜루마뚜루 : MBC 공식 종합 채널', 'MBC'],
  ] as const)('%s → %s', (name, broadcaster) => {
    expect(detectBroadcaster(name)).toBe(broadcaster);
  });
  it.each([['풀앤푸시(Pull&Push)'], ['1분컷영상'], ['월드티비'], ['Arena Highlights'], ['LA So Kyu  엘에이쏘큐']] as const)('%s → none', (name) => {
    expect(detectBroadcaster(name)).toBeNull();
  });

  it('accepts a broadcaster channel, a verified official channel and a program channel carrying the airing tag', () => {
    expect(isOfficialBroadcastVideo(video({ channelName: 'JTBC Voyage' }))).toBe(true);
    expect(isOfficialBroadcastVideo(video({ channelName: '놀라운 토요일 공식', verified: true }))).toBe(true);
    expect(isOfficialBroadcastVideo(video({ channelName: '아는형님 Knowingbros', title: '김병만 | 아는 형님 553회 | JTBC 261128 방송' }))).toBe(true);
  });
  it('refuses personal channels, even verified ones', () => {
    expect(isOfficialBroadcastVideo(video({ channelName: '풀앤푸시(Pull&Push)', verified: true, title: '손흥민 대폭발' }))).toBe(false);
    expect(isOfficialBroadcastVideo(video({ channelName: '1분컷영상', title: '손흥민 멀티골' }))).toBe(false);
    expect(isOfficialBroadcastVideo(video({ channelName: '팬채널 공식', verified: false }))).toBe(false);
  });
});

describe('program name and source line', () => {
  it.each([
    ['「코어 김병만 선생 출동」 | 아는 형님 553회 | JTBC 261128 방송', '아는 형님'],
    ['[#뷰티클리닉터치미] 피부 장벽 다 무너진 SES 슈 | 뷰티 클리닉 터치미 4회', '뷰티 클리닉 터치미'],
    ['“갑자기…” 김병만이 직접 밝힌 이수근과의 불화｜아는형님｜JTBC 261128 방송', '아는형님'],
    ['갑자기이상한유재석', null],
  ] as const)('%s → %s', (title, program) => {
    expect(extractProgramName(title)).toBe(program);
  });

  it('names broadcaster and program like the reference post', () => {
    expect(buildSceneCredit(video({ channelName: '아는형님 Knowingbros', title: '김병만 | 아는 형님 553회 | JTBC 261128 방송' }))).toBe('사진 : JTBC 아는 형님');
    expect(buildSceneCredit(video({ channelName: '채널아하: 채널A Health & Asset', title: '[#뷰티클리닉터치미] 슈 | 뷰티 클리닉 터치미 4회' })))
      .toBe('사진 : 채널A 뷰티 클리닉 터치미');
  });
  it('prefers the plan program name when the title carries it', () => {
    expect(buildSceneCredit(video({ channelName: 'JTBC Voyage', title: '김병만 하이라이트 아는형님 특집' }), '아는 형님')).toBe('사진 : JTBC 아는 형님');
  });
  it('keeps the channel name as it is when no program can be read', () => {
    expect(buildSceneCredit(video({ channelName: '런닝맨 - 스브스 공식 채널 ', title: '갑자기이상한유재석' }))).toBe('사진 : 런닝맨 - 스브스 공식 채널');
  });
  it('does not repeat the broadcaster already inside the program name', () => {
    expect(buildSceneCredit(video({ channelName: 'MBCentertainment', title: '하하 | MBC 놀면 뭐하니 300회' }))).toBe('사진 : MBC 놀면 뭐하니');
  });
});

describe('pickSceneVideos', () => {
  const official = (id: string, title: string, durationSec: number | null = 600) => video({ videoId: id, title, channelName: 'JTBC Voyage', durationSec });
  it('keeps only official clips about the subject, long enough and not live', () => {
    const picked = pickSceneVideos([
      video({ videoId: 'personal001', title: '김병만 근황', channelName: '1분컷영상' }),
      official('short000001', '김병만 예고', 20),
      official('live0000001', '김병만 라이브', null),
      official('other000001', '솔라 요리 먹방'),
      official('good0000001', '김병만 스카이다이빙 골절'),
    ], { subject: '김병만', query: '김병만 아는 형님 골절', limit: 2 });
    expect(picked.map(v => v.videoId)).toEqual(['good0000001']);
  });
  it('ranks clips matching more query words first and caps the count', () => {
    const picked = pickSceneVideos([
      official('a0000000001', '김병만 폴댄스'),
      official('b0000000001', '김병만 스카이다이빙 척추 골절'),
      official('c0000000001', '김병만 골절 고백'),
    ], { subject: '김병만', query: '김병만 스카이다이빙 골절', limit: 2 });
    expect(picked.map(v => v.videoId)).toEqual(['b0000000001', 'c0000000001']);
  });
  it('matches the subject ignoring spaces and falls back to query words without a subject', () => {
    expect(pickSceneVideos([official('a0000000001', '김 병만 출연')], { subject: '김병만', query: '김병만', limit: 1 })).toHaveLength(1);
    expect(pickSceneVideos([official('a0000000001', '아는 형님 553회')], { subject: '', query: '아는형님 김병만', limit: 1 })).toHaveLength(1);
    expect(pickSceneVideos([official('a0000000001', '솔라 먹방')], { subject: '', query: '아는형님 김병만', limit: 1 })).toHaveLength(0);
  });
});

describe('sceneMomentsAt', () => {
  it('spreads moments over the clip, skipping the first 5 and last 10 seconds', () => {
    const all = sceneMomentsAt(600, 0, SCENE_GRID_SIZE);
    expect(all).toHaveLength(SCENE_GRID_SIZE);
    expect(new Set(all).size).toBe(SCENE_GRID_SIZE);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...all)).toBeLessThanOrEqual(590);
    // Middle first, then far apart.
    expect(all[0]).toBeGreaterThan(280);
    expect(all[0]).toBeLessThan(320);
    expect(Math.abs(all[1] - all[2])).toBeGreaterThan(200);
  });
  it('continues from where the previous heading stopped', () => {
    expect(sceneMomentsAt(600, 2, 2)).toEqual(sceneMomentsAt(600, 0, 4).slice(2));
  });
  it('returns nothing past the grid or for a clip too short to skip head and tail', () => {
    expect(sceneMomentsAt(600, SCENE_GRID_SIZE, 3)).toEqual([]);
    expect(sceneMomentsAt(14, 0, 3)).toEqual([]);
  });
});
