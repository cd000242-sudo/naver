/**
 * 2026-12-27: a post about what was said in yesterday's video on the subject's own channel got scenes of two other videos.
 * The right clip had 84,667 views (a topical clip needs 100,000) and the search page showed it under a second title that shares no
 * word with the post. Rows are copied from that day's search page for "백지영 정석원 유튜브 내기", in page order.
 */
import { describe, expect, it } from 'vitest';
import type { IssueQueryPlan } from '../crawler/issueHarness/types';
import { ownClipQuery, ownClipRank } from '../crawler/issueHarness/sources/youtubeSceneOwnClip';
import { pickSceneVideos } from '../crawler/issueHarness/sources/youtubeScenePick';
import { sceneSourcePlan } from '../crawler/issueHarness/sources/youtubeScenePlan';
import type { YoutubeSearchVideo } from '../crawler/issueHarness/sources/youtubeSceneSearch';
import { createYoutubeSceneSource } from '../crawler/issueHarness/sources/youtubeSceneSource';

const clip = (videoId: string, publishedText: string, viewText: string, title: string, channelName = '백지영 Baek Z Young', verified = true): YoutubeSearchVideo =>
  ({ videoId, title, channelName, verified, durationSec: 1442, publishedText, viewText: `조회수 ${viewText}회` });

const SEAFOOD = clip('TiYN2EvqjuU', '8일 전', '537,956', '제철맞은 대방어에 정석원과 한잔 걸치는 백지영의 노량진 투어');
const GOLF = clip('EavGZiJvXjo', '6개월 전', '141,418', '승부욕 센 백지영♥︎정석원이 골프치다 내기 걸면 벌어지는 일');
const OWN = clip('xB6fD9WPzp0', '1일 전', '84,667', '행사 여왕 백지영은 2026년도에 몇 번의 행사를 다녀왔을까? (정석원 300만원)');
const OWN_OTHER_TITLE = { ...OWN, title: '마지막으로 드리는 말씀.. 정말 감사했습니다' };
const FAN = clip('fan00000001', '1일 전', '900', '백지영 행사 여왕 직캠', '백지영 팬캠', false);

const TEXT = "12월 26일 백지영 유튜브 영상에서 남편 정석원이 한 말이에요. '행사 여왕 백지영은 2026년도에 몇 번의 행사를 다녀왔을까? (정석원 300만원)'이라는 영상 제목에도 들어갔고요.";
const OPTIONS = { subject: '백지영', query: '백지영 정석원 유튜브 내기', limit: 2, allowTopical: true };
const ids = (videos: readonly YoutubeSearchVideo[]): string[] => videos.map((video) => video.videoId);

describe('the clip the post is about', () => {
  it('goes first although it is new and little watched', () => {
    expect(ids(pickSceneVideos([SEAFOOD, OWN, GOLF], { ...OPTIONS, postText: TEXT }))[0]).toBe('xB6fD9WPzp0');
  });
  it('is recognised under the other title YouTube shows for it', () => {
    expect(ids(pickSceneVideos([SEAFOOD, GOLF, OWN_OTHER_TITLE], { ...OPTIONS, postText: TEXT }))[0]).toBe('xB6fD9WPzp0');
  });
  it('changes nothing for a post that does not talk about a video of the subject', () => {
    const videos = [SEAFOOD, OWN, GOLF];
    const talk = '백지영이 연말 콘서트를 마쳤다. 대구 공연장에는 관객이 가득했다.';
    expect(pickSceneVideos(videos, { ...OPTIONS, postText: talk })).toEqual(pickSceneVideos(videos, OPTIONS));
    expect(ids(pickSceneVideos(videos, OPTIONS))).not.toContain('xB6fD9WPzp0');
  });
  it('is never used when only broadcasters are allowed (a private person)', () => {
    expect(pickSceneVideos([OWN], { ...OPTIONS, allowTopical: false, postText: TEXT })).toEqual([]);
  });
  it('does not take an unmarked channel or an older video of the channel for it', () => {
    expect(ownClipRank(FAN, '백지영', TEXT)).toBe(0);
    expect(ownClipRank(SEAFOOD, '백지영', TEXT)).toBe(0);
    expect(ownClipRank(OWN, '백지영', TEXT)).toBeGreaterThan(ownClipRank(OWN_OTHER_TITLE, '백지영', TEXT));
  });
});

describe('finding it', () => {
  it('searches the subject\'s channel only when the post talks about it', () => {
    expect(ownClipQuery('백지영', TEXT)).toBe('백지영 유튜브');
    expect(ownClipQuery('백지영', '연말 콘서트를 마쳤다')).toBe('');
    expect(ownClipQuery('', TEXT)).toBe('');
  });
  it('one extra search serves every heading of the post', async () => {
    const asked: string[] = [];
    const shot: string[] = [];
    let hash = 0n;
    const plan = { mainSubject: '백지영', subjectType: 'celebrity', programName: '', contextSummary: '', aiGenerated: true,
      querySets: [{ heading: '첫 답', koreanQuery: '백지영 정석원 부부' }, { heading: '10월', koreanQuery: '백지영 행사 무대' }] } as unknown as IssueQueryPlan;
    const handed = sceneSourcePlan(plan, [{ title: '첫 답', body: TEXT }, { title: '10월', body: '10월에만 20개였어요.' }] as never, { title: '백지영 행사 60개' });
    expect(handed.postText).toContain('백지영 유튜브 영상');
    const source = createYoutubeSceneSource({ ...handed, deps: {
      search: async (query: string) => { asked.push(query); return query === '백지영 유튜브' ? [OWN_OTHER_TITLE] : [SEAFOOD, GOLF]; },
      openBrowser: async () => ({ capture: async (videoId: string) => { shot.push(videoId); return { status: 'ok', buffer: Buffer.from('x') }; }, close: async () => undefined }),
      measure: async () => ({ dhash: (hash += 0xffffn << 8n), width: 1280, height: 720, mean: 120, stdev: 60 }),
      save: async (_b: Buffer, id: string, second: number) => `file:///${id}-${second}.jpg`, log: () => undefined, now: () => 0, pickMoments: async () => null,
    } as never });
    await source.search('백지영 정석원 부부', 2, { heading: '첫 답' } as never);
    await source.search('백지영 행사 무대', 2, { heading: '10월' } as never);
    await source.dispose?.();
    expect(asked.filter((query) => query === '백지영 유튜브')).toHaveLength(1);
    expect(shot[0]).toBe('xB6fD9WPzp0');
    expect(shot.filter((id) => id === 'xB6fD9WPzp0').length).toBeGreaterThanOrEqual(2);
  });
});
