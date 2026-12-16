/**
 * 2026-12-16 사장님: "글 주제와 맞으면 허용" — a clip on a channel without the broadcaster mark is captured when it is
 * recent, widely watched and its title matches the post ("topical" clip). The post's own video (the group's self-made
 * show) sat on such a channel and was missed. Rows below are copied from the 2026-12-16 search pages.
 */
import { describe, expect, it } from 'vitest';
import { isOfficialBroadcastVideo } from '../crawler/issueHarness/sources/youtubeSceneOfficial';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import {
  isTopicalSceneVideo, parseAgeDays, parseViewCount, TOPICAL_MAX_AGE_DAYS, TOPICAL_MIN_VIEWS,
} from '../crawler/issueHarness/sources/youtubeSceneTopical';

type Row = readonly [channel: string, verified: boolean, published: string | undefined, views: string, durationSec: number, title: string];

const toVideo = ([channelName, verified, publishedText, viewText, durationSec, title]: Row, index = 0): YoutubeSearchVideo => ({
  videoId: `video${String(index).padStart(6, '0')}`, title, channelName, verified, durationSec,
  ...(publishedText ? { publishedText } : {}), viewText,
});

const CAMPING = { subject: '가인', query: '브아걸 캠핑 가인 제아' };
const RERECORD = { subject: '가인', query: '가인 조권 우리 사랑하게 됐어요' };

describe('parseAgeDays', () => {
  it.each([
    ['2주 전', 14], ['13일 전', 13], ['11개월 전', 330], ['7년 전', 2555], ['1년 전', 365],
    ['2 weeks ago', 14], ['1 day ago', 1], ['11 months ago', 330], ['7 years ago', 2555],
    ['Streamed 3 days ago', 3], ['스트리밍 시간: 3일 전', 3], ['최초 공개: 2주 전', 14],
  ] as const)('%s → %i days', (text, days) => {
    expect(parseAgeDays(text)).toBe(days);
  });
  it.each([['3시간 전'], ['45분 전'], ['10초 전'], ['5 hours ago'], ['1 minute ago'], ['30 seconds ago']] as const)('%s → 0 (today)', (text) => {
    expect(parseAgeDays(text)).toBe(0);
  });
  it.each([[undefined], [''], ['조회수 1,295,952회'], ['전'], ['two weeks ago'], ['2주'], ['LIVE']] as const)('%s → null', (text) => {
    expect(parseAgeDays(text)).toBeNull();
  });
});

describe('parseViewCount', () => {
  it.each([
    ['조회수 1,295,952회', 1_295_952], ['1,295,952 views', 1_295_952], ['조회수 5,842회', 5842], ['1 view', 1],
    ['조회수 129만회', 1_290_000], ['조회수 1.2만회', 12_000], ['조회수 3.4천회', 3400], ['조회수 1.1억회', 110_000_000],
    ['1.2M views', 1_200_000], ['12K views', 12_000], ['1.1B views', 1_100_000_000], ['850 views', 850],
  ] as const)('%s → %i', (text, count) => {
    expect(parseViewCount(text)).toBe(count);
  });
  it.each([[undefined], [''], ['조회수 없음'], ['No views'], ['1,234명 시청 중'], ['1,234 watching'], ['2주 전'], ['abc']] as const)('%s → null', (text) => {
    expect(parseViewCount(text)).toBeNull();
  });
});

describe('isTopicalSceneVideo — 2026-12-16 search pages', () => {
  const camping: ReadonlyArray<readonly [Row, boolean]> = [
    [['가족같은 브아걸', false, '2주 전', '조회수 1,295,952회', 2237, '7년만에 해동된 브아걸 완전체, 제아네에서 모이다.'], true],
    [['가족같은 브아걸', false, '13일 전', '조회수 732,537회', 1792, '싸우다가 화해하다 끝난 대환장 우정여행 (ft. 브아걸 재결합 심경발표)'], true],
    [['JTBC Entertainment', true, '7년 전', '조회수 32,794회', 103, '′팔베개로 재워주기′ 제아(JeA)가 업어 키운 막내 가인(Gain)♥ 아는 형님(Knowing bros) 202회'], false],
    [['여의도 육퇴클럽', false, '10일 전', '조회수 5,842회', 1735, '👑 사랑받는 막내는 다르다?! 막내 온 탑 가인이와 …'], false],
    [['법규', false, '9년 전', '조회수 47,564회', 27, 'BG | 브아걸 - 신세계 - 제아 파트 나눠 부르는 가인과 제아 …'], false],
    [['연', false, '9일 전', '조회수 12,357회', 4454, '261205 가인 인스타라이브'], false],
  ];
  const rerecord: ReadonlyArray<readonly [Row, boolean]> = [
    [['TOON STUDIO', false, '11개월 전', '조회수 2,996,329회', 214, '[Official] 가인, 조권 - 우리 사랑하게 됐어요(2025) Special Clip'], true],
    [['TOON STUDIO', false, '11개월 전', '조회수 231,974회', 248, '[🎥Recording Sketch Film] 가인, 조권 - 우리 사랑하게 됐어요 (2025)…'], true],
    [['Gain - Topic', false, undefined, '조회수 11,227,727회', 221, 'I happen to Love You (우리 사랑하게 됐어요.)'], false],
    [['웅키', true, '4년 전', '조회수 414,949회', 221, '가인, 조권 - 우리 사랑하게 됐어요 [가사/Lyrics]'], false],
    [['렢앤롸잇', false, '11개월 전', '조회수 28,719회', 191, '가인 & 조권 - "우리 사랑하게 됐어요" (2010 X 2025) FULL ver.'], false],
    [['SJdance OFFICIAL', false, '11년 전', '조회수 7,818회', 149, '… 안무 DANCE'], false],
    [['MBCkpop', true, '14년 전', '조회수 1,088,292회', 200, 'Jo Kwon & Gain - We fell in love, 조권 & 가인 - 우리 사랑하게 됐어요, Music Core …'], false],
  ];
  it.each(camping.map(([row, allowed]) => [row[0], row[5], allowed, row] as const))('캠핑: %s "%s" → %s', (_channel, _title, allowed, row) => {
    expect(isTopicalSceneVideo(toVideo(row), CAMPING)).toBe(allowed);
  });
  it.each(rerecord.map(([row, allowed]) => [row[0], row[5], allowed, row] as const))('재녹음: %s "%s" → %s', (_channel, _title, allowed, row) => {
    expect(isTopicalSceneVideo(toVideo(row), RERECORD)).toBe(allowed);
  });
  it('the two broadcaster clips still pass as official, not as topical', () => {
    expect(isOfficialBroadcastVideo(toVideo(camping[2][0]))).toBe(true);
    expect(isOfficialBroadcastVideo(toVideo(rerecord[6][0]))).toBe(true);
    // The four accepted clips are exactly the ones the official rule refuses.
    for (const [row] of [camping[0], camping[1], rerecord[0], rerecord[1]]) expect(isOfficialBroadcastVideo(toVideo(row))).toBe(false);
  });
});

describe('isTopicalSceneVideo — limits and rules', () => {
  const base: Row = ['가족같은 브아걸', false, '2주 전', '조회수 1,295,952회', 2237, '7년만에 해동된 브아걸 완전체, 제아네에서 모이다.'];
  const withRow = (over: Partial<{ channel: string; published: string | undefined; views: string; title: string }>): YoutubeSearchVideo =>
    toVideo([over.channel ?? base[0], false, 'published' in over ? over.published : base[2], over.views ?? base[3], base[4], over.title ?? base[5]]);

  it('names its limits', () => {
    expect(TOPICAL_MAX_AGE_DAYS).toBe(360);
    expect(TOPICAL_MIN_VIEWS).toBe(100_000);
  });
  it('accepts 360 days and refuses 361 and "1년 전"; an unreadable upload time is refused', () => {
    expect(isTopicalSceneVideo(withRow({ published: '360일 전' }), CAMPING)).toBe(true);
    expect(isTopicalSceneVideo(withRow({ published: '361일 전' }), CAMPING)).toBe(false);
    expect(isTopicalSceneVideo(withRow({ published: '1년 전' }), CAMPING)).toBe(false);
    expect(isTopicalSceneVideo(withRow({ published: undefined }), CAMPING)).toBe(false);
    expect(isTopicalSceneVideo(withRow({ published: '얼마 전' }), CAMPING)).toBe(false);
  });
  it('accepts 100,000 views and refuses 99,999; an unreadable count is refused', () => {
    expect(isTopicalSceneVideo(withRow({ views: '조회수 100,000회' }), CAMPING)).toBe(true);
    expect(isTopicalSceneVideo(withRow({ views: '조회수 99,999회' }), CAMPING)).toBe(false);
    expect(isTopicalSceneVideo(withRow({ views: '조회수 없음' }), CAMPING)).toBe(false);
    expect(isTopicalSceneVideo({ ...withRow({}), viewText: undefined }, CAMPING)).toBe(false);
  });
  it.each([['가사'], ['Lyrics'], ['커버'], ['COVER'], ['리액션'], ['Reaction'], ['직캠'], ['FanCam']] as const)('refuses a title with "%s"', (word) => {
    expect(isTopicalSceneVideo(withRow({ title: `${base[5]} ${word}` }), CAMPING)).toBe(false);
  });
  it('does not read "Discover" as a cover', () => {
    expect(isTopicalSceneVideo(withRow({ title: `${base[5]} Discover` }), CAMPING)).toBe(true);
  });
  it('refuses auto-generated "- Topic" channels', () => {
    expect(isTopicalSceneVideo(withRow({ channel: '브아걸 - Topic' }), CAMPING)).toBe(false);
    expect(isTopicalSceneVideo(withRow({ channel: '브아걸 - topic ' }), CAMPING)).toBe(false);
  });
  it('(a) subject in the title plus one other query word', () => {
    expect(isTopicalSceneVideo(withRow({ channel: '아무 채널', title: '가인 캠핑 브이로그' }), CAMPING)).toBe(true);
    expect(isTopicalSceneVideo(withRow({ channel: '아무 채널', title: '가인 근황 브이로그' }), CAMPING)).toBe(false);
  });
  it('(b) two query words in the title without the subject; one is not enough', () => {
    expect(isTopicalSceneVideo(withRow({ channel: '아무 채널', title: '브아걸, 캠핑 가다' }), CAMPING)).toBe(true);
    expect(isTopicalSceneVideo(withRow({ channel: '아무 채널', title: '브아걸 완전체' }), CAMPING)).toBe(false);
  });
  it('(c) the channel names the subject or a query word and the title holds one query word', () => {
    expect(isTopicalSceneVideo(withRow({ channel: '가인 GAIN', title: '제아네 놀러 간 날' }), CAMPING)).toBe(true);
    expect(isTopicalSceneVideo(withRow({ channel: '가족같은 브아걸', title: '오늘의 브이로그' }), CAMPING)).toBe(false);
  });
  it('matches words ignoring spaces, marks and letter case', () => {
    expect(isTopicalSceneVideo(withRow({ channel: '아무 채널', title: 'IVE(아이브) - "After LIKE" 비하인드' }), { subject: '아이브', query: '아이브 after like 비하인드' })).toBe(true);
  });
  it('without a subject two query words are still needed', () => {
    expect(isTopicalSceneVideo(withRow({ channel: '아무 채널', title: '브아걸 완전체' }), { subject: '', query: '브아걸 캠핑 제아' })).toBe(false);
    expect(isTopicalSceneVideo(withRow({ channel: '아무 채널', title: '브아걸 제아 완전체' }), { query: '브아걸 캠핑 제아' })).toBe(true);
  });
});
