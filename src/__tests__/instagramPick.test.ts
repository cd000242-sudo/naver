/**
 * Instagram photo picking (2026-12-01 실측 결과를 고정): the verified account is the person's own, posts of other
 * accounts (collaborations) and reels are left out, the post that matches the heading wins, recent ones first.
 */
import { describe, expect, it } from 'vitest';
import {
  instagramCredit, instagramPersonNames, parseInstagramAltDate, parseInstagramPostLinks, pickInstagramAccount, pickInstagramPost,
} from '../social/instagram/instagramPick';

const KWAK = [
  { href: '/siyang87k/', text: 'siyang87k | 곽시양 • 팔로워 47.9만명', verified: true },
  { href: '/siyang87_0/', text: 'siyang87_0 | 곽시양', verified: false },
];
const AHN = [
  { href: '/__seyoung_an/', text: '__seyoung_an | 안세영', verified: false },
  { href: '/a_sy_2225/', text: 'a_sy_2225 | anseyoung • 팔로워 48.7만명', verified: true },
];

describe('pickInstagramAccount', () => {
  it('takes the first verified account, with its display name', () => {
    expect(pickInstagramAccount(KWAK, '곽시양')).toEqual({ handle: 'siyang87k', displayName: '곽시양' });
    expect(pickInstagramAccount(AHN, '안세영')).toEqual({ handle: 'a_sy_2225', displayName: 'anseyoung' });
  });
  it('never takes a fan account without the badge', () => {
    expect(pickInstagramAccount([KWAK[1]], '곽시양')).toBeNull();
  });
  it('skips a verified account whose Korean name is someone else', () => {
    const other = [{ href: '/someone/', text: 'someone | 김다른 • 팔로워 10만명', verified: true }];
    expect(pickInstagramAccount(other, '곽시양')).toBeNull();
  });
  it('ignores links that are not profiles', () => {
    expect(pickInstagramAccount([{ href: '/explore/tags/x/', text: 'a | b', verified: true }], '곽시양')).toBeNull();
  });
});

describe('parseInstagramPostLinks', () => {
  const raw = [
    { href: '/a_sy_2225/p/Dd4KCiMEmoO/', alt: 'Photo shared by anseyoung on September 29, 2026 tagging @badmintonphot' },
    { href: '/etihad/reel/Df9i269APSq/', alt: 'The world’s best know the value of rest.' },
    { href: '/a_sy_2225/reel/DfjDvbPRBb8/', alt: 'All the moments at the Korea Open' },
    { href: '/a_sy_2225/p/DfgSfG3EpZi/', alt: 'Photo by anseyoung on November 08, 2026. 도쿄 타워, 밤' },
    { href: '/a_sy_2225/p/DfgSfG3EpZi/', alt: 'duplicate' },
  ];
  it('keeps only the account\'s own photo posts, once each', () => {
    const posts = parseInstagramPostLinks(raw, 'a_sy_2225');
    expect(posts.map((p) => p.code)).toEqual(['Dd4KCiMEmoO', 'DfgSfG3EpZi']);
    expect(posts[0].postedAt).toBe(Date.UTC(2026, 8, 29));
  });
  it('reads the date written in the picture text', () => {
    expect(parseInstagramAltDate('Photo by 곽시양 on November 23, 2026. 양털')).toBe(Date.UTC(2026, 10, 23));
    expect(parseInstagramAltDate('안녕하세요')).toBeUndefined();
  });
});

describe('pickInstagramPost', () => {
  const now = Date.UTC(2026, 11, 1);
  // Grid order (newest first) with an old pinned post on top.
  const posts = [
    { code: 'old', handle: 'h', alt: 'Photo by x on January 21, 2026.', postedAt: Date.UTC(2026, 0, 21) },
    { code: 'new', handle: 'h', alt: 'Photo by x on November 23, 2026.', postedAt: Date.UTC(2026, 10, 23) },
    { code: 'wed', handle: 'h', alt: '어제 결혼식을 잘 마쳤습니다', postedAt: undefined },
  ];
  it('prefers the post whose text matches the heading', () => {
    expect(pickInstagramPost(posts, '곽시양 결혼식 현장', new Set(), now)?.code).toBe('wed');
  });
  it('falls back to the most recent one and never repeats a used post', () => {
    expect(pickInstagramPost(posts, '근황 공개', new Set(), now)?.code).toBe('new');
    expect(pickInstagramPost(posts, '근황 공개', new Set(['new']), now)?.code).toBe('wed');
    expect(pickInstagramPost(posts, '근황', new Set(['new', 'wed', 'old']), now)).toBeNull();
  });
});

describe('credit and names', () => {
  it('uses the Korean display name, else the article\'s name', () => {
    expect(instagramCredit({ handle: 'siyang87k', displayName: '곽시양' }, '곽시양')).toBe('사진 : 곽시양 인스타그램');
    expect(instagramCredit({ handle: 'a_sy_2225', displayName: 'anseyoung' }, '안세영')).toBe('사진 : 안세영 인스타그램');
  });
  it('takes up to two people from the subject, else the main keyword, none for a private person', () => {
    expect(instagramPersonNames('곽시양', '곽시양 결혼')).toEqual(['곽시양']);
    expect(instagramPersonNames('손흥민 · 이강인, 김민재', '')).toEqual(['손흥민', '이강인']);
    expect(instagramPersonNames('', '안세영 우승')).toEqual(['안세영 우승']);
    expect(instagramPersonNames('양수진', '', 'private')).toEqual([]);
    expect(instagramPersonNames('', '')).toEqual([]);
  });
});
