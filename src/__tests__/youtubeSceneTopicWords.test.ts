/**
 * Measured 2026-12-16 on real search pages: the plan's query spelled the group out ("브라운아이드걸스 캠핑 가인") while
 * the group's own clips abbreviate it ("브아걸"), so both camping episodes failed the title match. The post's own title
 * and main keyword hold the words people actually use, so they count next to the query words. Rows are in page order.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IssueQueryPlan } from '../crawler/issueHarness/types';
import { pickSceneVideos } from '../crawler/issueHarness/sources/youtubeScenePick';
import { sceneSourcePlan } from '../crawler/issueHarness/sources/youtubeScenePlan';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import { isTopicalSceneVideo, postTopicWords } from '../crawler/issueHarness/sources/youtubeSceneTopical';

type Row = readonly [id: string, channel: string, verified: boolean, published: string, views: string, durationSec: number, title: string];
const toVideo = ([videoId, channelName, verified, publishedText, viewText, durationSec, title]: Row): YoutubeSearchVideo => ({
  videoId, title, channelName, verified, durationSec, publishedText, viewText,
});

const ROWS: readonly Row[] = [
  ['page0000001', '빵공장', false, '2주 전', '조회수 249,629회', 1993, '"아껴서 뭐 하니?" 나르샤 vs 가인의 서로 다른 섹시 추구미ㅋㅋ'],
  ['page0000002', 'Again 가요톱10 : KBS KPOP Classic', true, '2년 전', '조회수 723,086회', 203, '브라운아이드걸스(Brown Eyed Girls) - 어쩌다 [콘서트7080] | KBS 2008.10.18 방송'],
  ['page0000003', '가족같은 브아걸', false, '13일 전', '조회수 734,662회', 1792, '싸우다가 화해하다 끝난 대환장 우정여행 (ft. 브아걸 재결합 심경발표)'],
  ['page0000004', '가족같은 브아걸', false, '6일 전', '조회수 259,729회', 1735, '아브라카다브라 매시업을 본 브아걸의 실제 반응 (ft. A2O LITE)'],
  ['page0000005', '1theK (원더케이)', true, '11년 전', '조회수 3,288,452회', 202, '[MV] Brown Eyed Girls(브라운아이드걸스) _ Warm Hole(웜홀)'],
  ['page0000006', '가족같은 브아걸', false, '2주 전', '조회수 1,296,532회', 2237, '7년만에 해동된 브아걸 완전체, 제아네에서 모이다.'],
];
const VIDEOS = ROWS.map((row) => toVideo(row));
const POST = { title: '브아걸 가인 복귀, 7년 만에 함께한 완전체 영상과 캠핑장 고백', mainKeyword: '브아걸 가인 복귀' };
const QUERY = { subject: '가인', query: '브라운아이드걸스 캠핑 가인' };
const ids = (videos: readonly YoutubeSearchVideo[]): string[] => videos.map((video) => video.videoId);

describe('post topic words', () => {
  it('reads the words of the post title and main keyword, without the subject or one-letter words', () => {
    const words = postTopicWords(POST, '가인');
    expect(words).toEqual(expect.arrayContaining(['브아걸', '복귀', '완전체', '캠핑장', '7년']));
    expect(words).not.toContain('가인');
    expect(words.every((word) => word.length >= 2)).toBe(true);
    expect(new Set(words).size).toBe(words.length);
    expect(postTopicWords(undefined, '가인')).toEqual([]);
    expect(postTopicWords({ title: '', mainKeyword: '' }, '가인')).toEqual([]);
  });

  it('without them the group\'s own episodes fail the spelled-out query', () => {
    expect(ids(pickSceneVideos(VIDEOS, { ...QUERY, limit: 9, allowTopical: true }))).toEqual([]);
  });

  it('with them the two episodes that match the post come first, the best match on top', () => {
    const topicWords = postTopicWords(POST, '가인');
    expect(ids(pickSceneVideos(VIDEOS, { ...QUERY, limit: 2, allowTopical: true, topicWords }))).toEqual(['page0000006', 'page0000003']);
  });

  it('topic words never bring in a clip when topical clips are off, an old clip or a little-watched one', () => {
    const topicWords = postTopicWords(POST, '가인');
    expect(ids(pickSceneVideos(VIDEOS, { ...QUERY, limit: 9, topicWords }))).toEqual([]);
    const old = toVideo(['page0000007', '가족같은 브아걸', false, '2년 전', '조회수 1,296,532회', 2237, '7년만에 해동된 브아걸 완전체']);
    const unseen = toVideo(['page0000008', '가족같은 브아걸', false, '2주 전', '조회수 9,532회', 2237, '7년만에 해동된 브아걸 완전체']);
    expect(isTopicalSceneVideo(old, { ...QUERY, topicWords })).toBe(false);
    expect(isTopicalSceneVideo(unseen, { ...QUERY, topicWords })).toBe(false);
  });

  it('on an equal match the recent clip comes before an old broadcast clip', () => {
    const topicWords = postTopicWords(POST, '가인');
    const oldBroadcast = toVideo(['page0000009', 'JTBC Entertainment', true, '7년 전', '조회수 47,321회', 125, '가인(Gain) 피셜, 의느님 손끝으로 완성된 현(現) 브아걸']);
    const page = [VIDEOS[0], oldBroadcast, ...VIDEOS.slice(1)];
    expect(ids(pickSceneVideos(page, { ...QUERY, limit: 3, allowTopical: true, topicWords }))).toEqual(['page0000006', 'page0000003', 'page0000004']);
    // Without topical clips the order is the page order, as before.
    expect(ids(pickSceneVideos(page, { ...QUERY, limit: 3, topicWords }))).toEqual(['page0000009']);
  });

  it('a clip that only names the subject is still refused', () => {
    const topicWords = postTopicWords(POST, '가인');
    expect(isTopicalSceneVideo(VIDEOS[0], { ...QUERY, topicWords })).toBe(false);
  });
});

describe('topic words wiring', () => {
  const plan = { mainSubject: '가인', programName: '', subjectType: 'celebrity', querySets: [] } as unknown as IssueQueryPlan;

  it('the collector plan carries the post\'s topic words to the scene source', () => {
    expect(sceneSourcePlan(plan, [], POST).topicWords).toEqual(postTopicWords(POST, '가인'));
    expect(sceneSourcePlan(plan, []).topicWords).toEqual([]);
  });

  it('the harness hands the post over and the source passes the words to the picker', () => {
    const read = (file: string): string => readFileSync(resolve(__dirname, '..', 'crawler', 'issueHarness', file), 'utf8');
    expect(read('harness.ts')).toContain('sceneSourcePlan(plan, payload.headings, payload)');
    expect(read('sources/youtubeSceneSource.ts')).toContain('topicWords: options.topicWords');
    expect(read('sources/youtubeSceneSource.ts').split('\n').length).toBeLessThanOrEqual(318);
  });
});
