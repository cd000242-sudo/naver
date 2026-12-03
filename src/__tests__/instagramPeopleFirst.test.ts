/**
 * v2.11.425 — measured 2026-12-02 with the real collector on a person post ("김도영"): Instagram did bring two
 * pictures, but they were the two newest posts whatever they showed — a pile of cleats and a street shot with the face
 * turned away. The picture text of the profile grid says what is in a post (texts below are copied from that day's
 * read of three verified accounts), so posts that show a person go first and posts that only list things go last.
 */
import { describe, expect, it } from 'vitest';
import { instagramPeopleSignal, pickInstagramPost, type InstagramPostLink } from '../social/instagram/instagramPick';

const NOW = Date.UTC(2026, 11, 2);
const post = (code: string, alt: string, postedAt?: number): InstagramPostLink =>
  (postedAt === undefined ? { code, handle: 'someone', alt } : { code, handle: 'someone', alt, postedAt });

const CLEATS = post('cleats', 'Photo by 김도영(KimDoYeong) on November 01, 2026. 여행 가방, 공구 가방, 운동화, 여행용 가방, 텍스트의 이미지일 수 있음.', Date.UTC(2026, 10, 1));
const STREET = post('street', 'Photo by 김도영(KimDoYeong) on October 23, 2026. 흡연, 운동복 하의, 거리, 벽돌 담, 연석, 텍스트의 이미지일 수 있음.', Date.UTC(2026, 9, 23));
const PLAIN = post('plain', 'Photo by 김도영(KimDoYeong) on March 27, 2026.', Date.UTC(2026, 2, 27));
const PERSON = post('person', 'Photo by Leedahae on October 24, 2026. 사람 1명 이상, 땋은 머리, 드레스, 텍스트의 이미지일 수 있음.', Date.UTC(2026, 9, 24));
const KISS = post('kiss', 'Photo shared by Leedahae on November 03, 2026 tagging @se7enofficial. 키스하는 사람, 바다, 결혼식, 텍스트의 이미지일 수 있음.', Date.UTC(2026, 10, 3));
const CAPTION = post('caption', '매트 시공으로 뒤집어진 우리 집보다 더 놀라운 내 부은 손..왕만두세요?🥟 출산 D-2🗓️ #말도안돼');

describe('그림 설명에서 사람이 나왔는지 읽는다', () => {
  it('사람이 나온 글 1 · 물건만 적힌 글 -1 · 설명이 없는 글 0', () => {
    expect(instagramPeopleSignal(PERSON.alt)).toBe(1);
    expect(instagramPeopleSignal(KISS.alt)).toBe(1);
    expect(instagramPeopleSignal(CLEATS.alt)).toBe(-1);
    expect(instagramPeopleSignal(STREET.alt)).toBe(-1);
    expect(instagramPeopleSignal(PLAIN.alt)).toBe(0);
    expect(instagramPeopleSignal(CAPTION.alt)).toBe(0);
    expect(instagramPeopleSignal('Photo by someone on May 01, 2026. May be an image of 2 people and text.')).toBe(1);
  });
});

describe('사람이 나온 글을 먼저 고른다', () => {
  it('사장님 사례: 가장 최근의 신발 사진 대신 물건만 적히지 않은 글을 고른다', () => {
    expect(pickInstagramPost([CLEATS, STREET, PLAIN], '🖼️ 썸네일', new Set(), NOW)?.code).toBe('plain');
  });

  it('사람이 나온 글이 있으면 더 오래됐어도 그 글이 먼저다', () => {
    expect(pickInstagramPost([CLEATS, PLAIN, PERSON], '가장 만족한 상은', new Set(), NOW)?.code).toBe('person');
  });

  it('소제목 낱말과 맞는 글이 여전히 가장 먼저다', () => {
    expect(pickInstagramPost([PERSON, CAPTION], '첫 딸 출산 소식', new Set(), NOW)?.code).toBe('caption');
  });

  it('물건만 적힌 글밖에 없으면 그 글이라도 고른다(사진 검사가 가린다)', () => {
    expect(pickInstagramPost([CLEATS, STREET], '🖼️ 썸네일', new Set(), NOW)?.code).toBe('cleats');
  });

  it('이미 쓴 글은 다시 고르지 않는다', () => {
    expect(pickInstagramPost([PERSON, KISS], '근황', new Set(['kiss']), NOW)?.code).toBe('person');
  });
});
