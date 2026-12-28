/**
 * [2026-12-28] A party post got a three-year-old wedding portrait as its cover: the pictures from the posts about that
 * very party were looked at after everything else.
 */
import { describe, expect, it } from 'vitest';
import { orderSectionPhotos } from '../crawler/issueHarness/sceneResearch';
import { participantEvent, tellsThisEvent } from '../crawler/issueHarness/storyQuery';
import type { IssueCandidateImage } from '../crawler/issueHarness/types';

const TOPIC = '나솔 9기 영숙';
const plan = { mainSubject: '영숙', subjectType: 'celebrity' as const, storyQuery: '나는 솔로 9기 영숙 딸 돌잔치' };
const article = { title: '나솔 9기 영숙 딸 돌잔치 올림머리', mainKeyword: TOPIC };
const photo = (id: string, title: string, near = '', sourceName: IssueCandidateImage['sourceName'] = 'naver'): IssueCandidateImage =>
  ({ url: `https://postfiles.pstatic.net/${id}.jpg`, pageUrl: `https://blog.naver.com/a/${id}`, caption: title, photoCaption: near, sourceName, query: '' });
const context = { originalTopic: TOPIC, mainSubject: '영숙', ...participantEvent(plan, article) };
const order = (pool: IssueCandidateImage[], scene: string, inspected = new Set<string>()) =>
  orderSectionPhotos(pool, scene, inspected, '', TOPIC, item => tellsThisEvent(item, context)).map(item => item.url.match(/(\w+)\.jpg/)?.[1]);

describe('이 소식을 다룬 글의 사진부터 본다', () => {
  it('제목에 기수와 이름과 그 행사가 함께 있는 글만 같은 소식이다', () => {
    expect(context.storyEvent).toBe('돌잔치');
    expect(tellsThisEvent(photo('a', '돌잔치인데 화보 찍었네 나는솔로 9기 영숙'), context)).toBe(true);
    expect(tellsThisEvent(photo('b', "'나는 솔로' 9기 영숙, 결혼 앞두고 웨딩화보 공개"), context)).toBe(false);
    expect(tellsThisEvent(photo('c', '나는솔로 25기 영숙 돌잔치'), context)).toBe(false);
    expect(tellsThisEvent(photo('d', '우리 아기 돌잔치 스냅 후기'), context)).toBe(false);
  });

  it('돌잔치 사진이 옛 웨딩 화보와 남의 돌잔치보다 먼저다. 방송 장면만 그 앞에 선다', () => {
    const pool = [photo('wedding', "'나는 솔로' 9기 영숙 웨딩화보 공개", '영숙 드레스 올림머리 화이트'), photo('stranger', '아기 돌잔치 돌상 스냅', '화이트 돌상 앞 엄마 아빠'),
      photo('party', '나는솔로 9기 영숙 돌잔치', '정말 예쁘네요'), photo('scene', '9기 영숙 방송', '', 'youtube-scene')];
    expect(order(pool, '화이트 돌상 앞에 선 영숙 올림머리')).toEqual(['scene', 'party', expect.any(String), expect.any(String)]);
  });

  it('같은 소식 안에서는 그 칸의 말이 적힌 사진, 아직 안 본 사진이 먼저다', () => {
    const [cake, hanbok, seen] = [photo('cake', '나솔 9기 영숙 돌잔치', '케이크 앞에서'), photo('hanbok', '나솔 9기 영숙 돌잔치', '색동 한복을 입은 아기'), photo('seen', '나솔 9기 영숙 돌잔치', '케이크 앞에서')];
    expect(order([seen, cake, hanbok], '색동 한복을 입은 아기', new Set([seen.url]))).toEqual(['hanbok', 'cake', 'seen']);
  });

  it('유명인 글과 행사가 없는 글은 순서를 바꾸지 않는다', () => {
    expect(participantEvent({ mainSubject: '장원영', subjectType: 'celebrity', storyQuery: '장원영 공항패션' }, { title: '장원영 공항패션', mainKeyword: '장원영' })).toEqual({});
    expect(participantEvent({ ...plan, storyQuery: '' }, article)).toEqual({});
    expect(participantEvent({ ...plan, storyQuery: '나는 솔로 9기 영숙 근황' }, article)).toEqual({});
    expect(tellsThisEvent(photo('a', '나솔 9기 영숙 돌잔치'), { originalTopic: TOPIC, mainSubject: '영숙' })).toBe(false);
  });
});
