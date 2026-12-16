/**
 * 2026-12-16 사장님: "글 주제와 맞으면 허용". Choosing clips with topical clips allowed, the source line of such a clip
 * ("사진 : 채널명 유튜브"), the two search-page fields it needs and the wiring that keeps it off for a private person.
 * Rows are copied from the 2026-12-16 search pages, in page order.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IssueQueryPlan } from '../crawler/issueHarness/types';
import { buildSceneCredit } from '../crawler/issueHarness/sources/youtubeSceneOfficial';
import { pickSceneVideos } from '../crawler/issueHarness/sources/youtubeScenePick';
import { sceneSourcePlan } from '../crawler/issueHarness/sources/youtubeScenePlan';
import { parseYoutubeSearchVideos, type YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';

type Row = readonly [id: string, channel: string, verified: boolean, published: string | undefined, views: string, durationSec: number, title: string];

const toVideo = ([videoId, channelName, verified, publishedText, viewText, durationSec, title]: Row): YoutubeSearchVideo => ({
  videoId, title, channelName, verified, durationSec, ...(publishedText ? { publishedText } : {}), viewText,
});

const CAMPING_ROWS: readonly Row[] = [
  ['camp0000001', '가족같은 브아걸', false, '2주 전', '조회수 1,295,952회', 2237, '7년만에 해동된 브아걸 완전체, 제아네에서 모이다.'],
  ['camp0000002', '가족같은 브아걸', false, '13일 전', '조회수 732,537회', 1792, '싸우다가 화해하다 끝난 대환장 우정여행 (ft. 브아걸 재결합 심경발표)'],
  ['camp0000003', 'JTBC Entertainment', true, '7년 전', '조회수 32,794회', 103, '′팔베개로 재워주기′ 제아(JeA)가 업어 키운 막내 가인(Gain)♥ 아는 형님(Knowing bros) 202회'],
  ['camp0000004', '여의도 육퇴클럽', false, '10일 전', '조회수 5,842회', 1735, '👑 사랑받는 막내는 다르다?! 막내 온 탑 가인이와 …'],
  ['camp0000005', '법규', false, '9년 전', '조회수 47,564회', 27, 'BG | 브아걸 - 신세계 - 제아 파트 나눠 부르는 가인과 제아 …'],
  ['camp0000006', '연', false, '9일 전', '조회수 12,357회', 4454, '261205 가인 인스타라이브'],
];
const CAMPING = CAMPING_ROWS.map((row) => toVideo(row));

const RERECORD_ROWS: readonly Row[] = [
  ['song0000001', 'TOON STUDIO', false, '11개월 전', '조회수 2,996,329회', 214, '[Official] 가인, 조권 - 우리 사랑하게 됐어요(2025) Special Clip'],
  ['song0000002', 'TOON STUDIO', false, '11개월 전', '조회수 231,974회', 248, '[🎥Recording Sketch Film] 가인, 조권 - 우리 사랑하게 됐어요 (2025)…'],
  ['song0000003', 'Gain - Topic', false, undefined, '조회수 11,227,727회', 221, 'I happen to Love You (우리 사랑하게 됐어요.)'],
  ['song0000004', '웅키', true, '4년 전', '조회수 414,949회', 221, '가인, 조권 - 우리 사랑하게 됐어요 [가사/Lyrics]'],
  ['song0000005', '렢앤롸잇', false, '11개월 전', '조회수 28,719회', 191, '가인 & 조권 - "우리 사랑하게 됐어요" (2010 X 2025) FULL ver.'],
  ['song0000006', 'SJdance OFFICIAL', false, '11년 전', '조회수 7,818회', 149, '… 안무 DANCE'],
  ['song0000007', 'MBCkpop', true, '14년 전', '조회수 1,088,292회', 200, 'Jo Kwon & Gain - We fell in love, 조권 & 가인 - 우리 사랑하게 됐어요, Music Core …'],
];
const RERECORD = RERECORD_ROWS.map((row) => toVideo(row));

const CAMPING_QUERY = { subject: '가인', query: '브아걸 캠핑 가인 제아' };
const RERECORD_QUERY = { subject: '가인', query: '가인 조권 우리 사랑하게 됐어요' };
const ids = (videos: readonly YoutubeSearchVideo[]): string[] => videos.map((video) => video.videoId);

describe('pickSceneVideos with topical clips', () => {
  it('stays official-only unless topical clips are allowed', () => {
    expect(ids(pickSceneVideos(CAMPING, { ...CAMPING_QUERY, limit: 9 }))).toEqual(['camp0000003']);
    expect(ids(pickSceneVideos(CAMPING, { ...CAMPING_QUERY, limit: 9, allowTopical: false }))).toEqual(['camp0000003']);
    expect(ids(pickSceneVideos(RERECORD, { ...RERECORD_QUERY, limit: 9 }))).toEqual(['song0000007']);
  });
  it('camping post: the group\'s own two episodes come first', () => {
    expect(ids(pickSceneVideos(CAMPING, { ...CAMPING_QUERY, limit: 2, allowTopical: true }))).toEqual(['camp0000001', 'camp0000002']);
    // The old broadcast clip is still usable, after them.
    expect(ids(pickSceneVideos(CAMPING, { ...CAMPING_QUERY, limit: 9, allowTopical: true }))).toEqual(['camp0000001', 'camp0000002', 'camp0000003']);
  });
  it('re-recording post: all three hold the subject and four query words, so page order decides', () => {
    expect(ids(pickSceneVideos(RERECORD, { ...RERECORD_QUERY, limit: 2, allowTopical: true }))).toEqual(['song0000001', 'song0000002']);
    expect(ids(pickSceneVideos(RERECORD, { ...RERECORD_QUERY, limit: 9, allowTopical: true }))).toEqual(['song0000001', 'song0000002', 'song0000007']);
  });
  it('a topical clip without the subject in its title is not ranked behind a clip that names it', () => {
    const picked = pickSceneVideos([CAMPING[2], CAMPING[0]], { ...CAMPING_QUERY, limit: 2, allowTopical: true });
    expect(ids(picked)).toEqual(['camp0000001', 'camp0000003']);
  });
  it('keeps the length rule for topical clips: no live streams, nothing under 30 seconds', () => {
    const short = { ...CAMPING[0], videoId: 'short000001', durationSec: 29 };
    const live = { ...CAMPING[0], videoId: 'live0000001', durationSec: null };
    expect(pickSceneVideos([short, live], { ...CAMPING_QUERY, limit: 9, allowTopical: true })).toEqual([]);
  });
});

describe('source line of a topical clip', () => {
  it('names the channel and YouTube', () => {
    expect(buildSceneCredit(CAMPING[0])).toBe('사진 : 가족같은 브아걸 유튜브');
    expect(buildSceneCredit(RERECORD[0], '우리 사랑하게 됐어요')).toBe('사진 : TOON STUDIO 유튜브');
  });
  it('leaves the broadcasters\' lines as they were', () => {
    expect(buildSceneCredit(CAMPING[2])).toBe('사진 : JTBC Entertainment');
    expect(buildSceneCredit(RERECORD[6])).toBe('사진 : MBCkpop');
  });
});

describe('search page fields for topical clips', () => {
  const page = (renderers: unknown[]): string => `<script>var ytInitialData = ${JSON.stringify({ contents: renderers.map((videoRenderer) => ({ videoRenderer })) })};</script>`;
  const renderer = { videoId: 'camp0000001', title: { runs: [{ text: '브아걸 완전체' }] }, ownerText: { runs: [{ text: '가족같은 브아걸' }] }, lengthText: { simpleText: '37:17' } };

  it('reads the upload time and the view count when the page has them', () => {
    const html = page([{ ...renderer, publishedTimeText: { simpleText: '2주 전' }, viewCountText: { simpleText: '조회수 1,295,952회' } }]);
    expect(parseYoutubeSearchVideos(html)).toEqual([{
      videoId: 'camp0000001', title: '브아걸 완전체', channelName: '가족같은 브아걸', verified: false, durationSec: 2237,
      publishedText: '2주 전', viewText: '조회수 1,295,952회',
    }]);
  });
  it('adds neither field when the page has none (auto-generated "- Topic" clips carry no upload time)', () => {
    const [video] = parseYoutubeSearchVideos(page([renderer]));
    expect(video).toEqual({ videoId: 'camp0000001', title: '브아걸 완전체', channelName: '가족같은 브아걸', verified: false, durationSec: 2237 });
    expect('publishedText' in video).toBe(false);
    expect('viewText' in video).toBe(false);
  });
  it('reads a live view count written as runs', () => {
    const [video] = parseYoutubeSearchVideos(page([{ ...renderer, viewCountText: { runs: [{ text: '1,234' }, { text: '명 시청 중' }] } }]));
    expect(video.viewText).toBe('1,234명 시청 중');
  });
});

describe('wiring: topical clips are off for a private person', () => {
  const plan = (subjectType?: IssueQueryPlan['subjectType']): IssueQueryPlan => ({
    mainSubject: '가인', romanizedSubject: '', contextSummary: '', programName: '', querySets: [], aiGenerated: true,
    ...(subjectType ? { subjectType } : {}),
  });
  const read = (file: string): string => readFileSync(resolve(__dirname, '../crawler/issueHarness', file), 'utf8');

  it('the plan allows them for everyone but a private person', () => {
    expect(sceneSourcePlan(plan('private'), []).allowTopical).toBe(false);
    expect(sceneSourcePlan(plan('celebrity'), []).allowTopical).toBe(true);
    expect(sceneSourcePlan(plan('public-figure'), []).allowTopical).toBe(true);
    expect(sceneSourcePlan(plan('unknown'), []).allowTopical).toBe(true);
    expect(sceneSourcePlan(plan(), []).allowTopical).toBe(true);
  });
  it('the collector hands the plan\'s decision to the scene source, which hands it to the picker', () => {
    expect(read('harness.ts')).toMatch(/sceneOptions = \{ \.\.\.sceneSourcePlan\(plan, payload\.headings, payload\)/);
    const source = read('sources/youtubeSceneSource.ts');
    expect(source).toMatch(/allowTopical\?: boolean/);
    expect(source).toMatch(/pickSceneVideos\(\[\.\.\.own, \.\.\.extra\], \{[^}]*allowTopical: options\.allowTopical === true[^}]*\}\)/);
  });
  it('the scene source file stays within its line budget', () => {
    expect(read('sources/youtubeSceneSource.ts').split('\n').length - 1).toBeLessThanOrEqual(317);
  });
});
