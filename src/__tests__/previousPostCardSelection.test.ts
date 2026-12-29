import { describe, expect, it } from 'vitest';
import { popularityScore, selectPreviousPostCards } from '../shared/previousPostCardSelection.js';
import { relevanceScore, sharedTopicWord, tokenizeForRelevance, topicTokens, topicWeights } from '../shared/previousPostTopic.js';
import { pickPreviousPostHook } from '../automation/previousPostHookPhrases.js';
import type { PreviousPostCandidate } from '../shared/previousPostPolicy.js';

const now = Date.parse('2026-11-24T00:00:00Z');
const scope = { blogId: 'my_blog', categoryId: '7' };

function post(no: number, title: string, extra: Partial<PreviousPostCandidate> & { daysAgo?: number } = {}): PreviousPostCandidate {
  const { daysAgo = no, ...rest } = extra;
  return {
    id: `naver:my_blog:${no}`,
    title,
    publishedUrl: `https://blog.naver.com/my_blog/${no}`,
    publishedBlogId: 'my_blog',
    publishedCategoryId: '7',
    publishedAt: new Date(now - daysAgo * 86400000).toISOString(),
    publishMode: 'publish',
    isPublished: true,
    ...rest,
  };
}

const urlOf = (no: number) => `https://blog.naver.com/my_blog/${no}`;

describe('relevance and popularity scores', () => {
  it('tokenizes Korean, English and digits with at least two characters', () => {
    expect(tokenizeForRelevance('아이폰 17 프로 후기, a iOS26!')).toEqual(['아이폰', '17', '프로', '후기', 'ios26']);
  });
  const score = (title: string, nouns: string[], other: string, rest: string[] = []) => {
    const titles = [other, ...rest].map(topicTokens);
    return relevanceScore(topicWeights(title, nouns, titles), titles[0]);
  };
  it('counts shared subjects and absorbs short particle differences', () => {
    expect(score('아이폰 배터리 교체', [], '아이폰을 배터리까지 바꿔 봤다')).toBeCloseTo(2);
    expect(score('아이폰 배터리 교체', [], '갤럭시 충전기 비교')).toBe(0);
    // A long suffix is a different word, not a particle.
    expect(score('서울', [], '서울대학교병원 주차')).toBe(0);
  });
  it('gives no weight to the words every title is glued together with', () => {
    expect(topicTokens('170억 받는 류현진이 정작 자랑한 건 공짜표였다')).toEqual(['류현진이', '자랑한']);
    expect(score('정작 하필 가른 건 성적이 아니었다', [], '정작 본인은 하필 그날 아니었다')).toBe(0);
  });
  it('a rare subject counts, a word half the blog uses does not, and a title-only word is not enough beside real keywords', () => {
    const rest = ['드레스 하나', '드레스 둘', '드레스 셋', '송혜교 안경', '날씨'];
    expect(score('송혜교 드레스', ['송혜교'], '송혜교 결혼식', rest)).toBeGreaterThan(0.4);
    expect(score('백지영 드레스', ['백지영', '드레스'], '드레스 넷', rest)).toBeLessThan(0.4);
    expect(score('류현진 공짜 표', ['류현진'], '공짜 이적', rest)).toBeLessThan(0.4);
  });
  it('one subject written twice (title and keyword) counts once', () => {
    expect(score('김도영이 받은 상', ['김도영'], '김도영 유격수', ['날씨'])).toBeCloseTo(score('받은 상', ['김도영'], '김도영 유격수', ['날씨']));
  });
  it('adds public likes and comments, treating missing values as zero', () => {
    expect(popularityScore({ sympathyCount: 4, commentCount: 3 })).toBe(7);
    expect(popularityScore({})).toBe(0);
  });
});

describe('selectPreviousPostCards', () => {
  const candidates = [
    post(1, '오늘 점심 메뉴', { sympathyCount: 1 }),
    post(2, '아이폰 배터리 교체 후기', { sympathyCount: 0 }),
    post(3, '아이폰 케이스 추천', { sympathyCount: 2 }),
    post(4, '주말 등산 코스', { sympathyCount: 40, commentCount: 10 }),
    post(5, '김치찌개 끓이는 법', { sympathyCount: 3 }),
  ];

  it('assigns two related posts and one popular post without repeating a post', () => {
    const picks = selectPreviousPostCards({ candidates, scope, title: '아이폰 배터리 성능 확인법', now });
    expect(picks.map(p => p.url)).toEqual([urlOf(2), urlOf(3), urlOf(4)]);
    expect(picks.map(p => p.reason)).toEqual(['related', 'related', 'popular']);
    expect(new Set(picks.map(p => p.url)).size).toBe(3);
  });

  it('fills a related slot with the latest post when nothing overlaps', () => {
    const picks = selectPreviousPostCards({ candidates, scope, title: '전혀 다른 주제', now });
    expect(picks[0]).toMatchObject({ url: urlOf(1), reason: 'latest' });
    expect(picks[1]).toMatchObject({ url: urlOf(2), reason: 'latest' });
    expect(picks[2]).toMatchObject({ url: urlOf(4), reason: 'popular' });
  });

  it('is deterministic for the same input', () => {
    const input = { candidates, scope, title: '아이폰', keywords: ['배터리'], now };
    expect(selectPreviousPostCards(input)).toEqual(selectPreviousPostCards(input));
  });

  it('uses keywords as part of relevance', () => {
    const picks = selectPreviousPostCards({ candidates, scope, title: '하루 기록', keywords: ['김치찌개'], now });
    expect(picks[0].url).toBe(urlOf(5));
  });

  it('pushes recently attached cards back while enough fresh candidates exist', () => {
    const picks = selectPreviousPostCards({
      candidates, scope, title: '아이폰 배터리 성능 확인법', now,
      recentUrls: [urlOf(2), urlOf(4)],
    });
    expect(picks.map(p => p.url)).not.toContain(urlOf(2));
    expect(picks.map(p => p.url)).not.toContain(urlOf(4));
    expect(picks.map(p => p.url)).toEqual([urlOf(3), urlOf(1), urlOf(5)]);
  });

  it('reuses the least recently attached cards first when candidates run short', () => {
    const few = [post(1, '하나'), post(2, '둘'), post(3, '셋'), post(4, '넷')];
    // Most recent first: 1 was used last, 3 the longest ago.
    const picks = selectPreviousPostCards({ candidates: few, scope, title: '없음', now, recentUrls: [urlOf(1), urlOf(2), urlOf(3)] });
    expect(picks.map(p => p.url)).toEqual([urlOf(4), urlOf(3), urlOf(2)]);
  });

  it('prefers the same category and fills from other categories of the same blog', () => {
    const mixed = [
      post(1, '아이폰 배터리', { publishedCategoryId: '9' }),
      post(2, '여행 준비물'),
      post(3, '아이폰 충전', { publishedCategoryId: '9', sympathyCount: 50 }),
    ];
    const picks = selectPreviousPostCards({ candidates: mixed, scope, title: '아이폰 배터리', now });
    expect(picks[0].url).toBe(urlOf(2));
    expect(picks[0].categoryId).toBe('7');
    expect(picks.map(p => p.url).sort()).toEqual([urlOf(1), urlOf(2), urlOf(3)].sort());
    expect(picks.find(p => p.url === urlOf(1))?.categoryId).toBe('9');
  });

  it('returns only what exists when fewer candidates are available', () => {
    expect(selectPreviousPostCards({ candidates: [post(1, '하나')], scope, now })).toHaveLength(1);
    expect(selectPreviousPostCards({ candidates: [], scope, now })).toEqual([]);
  });

  it('never selects another blog, private, scheduled, future or self posts', () => {
    const unsafe = [
      post(1, '다른 블로그', { publishedUrl: 'https://blog.naver.com/other/1', publishedBlogId: 'other' }),
      post(2, '비공개', { isPublished: false }),
      post(3, '예약', { publishMode: 'schedule' }),
      post(4, '미래', { daysAgo: -1 }),
      post(5, '자기 자신'),
      post(6, '정상'),
    ];
    const picks = selectPreviousPostCards({ candidates: unsafe, scope, now, excludePostId: 'naver:my_blog:5' });
    expect(picks.map(p => p.url)).toEqual([urlOf(6)]);
  });

  it('deduplicates the same post coming from both lookups', () => {
    const dup = [post(1, '하나'), { ...post(1, '하나'), publishedUrl: 'https://m.blog.naver.com/PostView.naver?blogId=my_blog&logNo=1' }];
    expect(selectPreviousPostCards({ candidates: dup, scope, now })).toHaveLength(1);
  });

  it('keeps a manually chosen post as the first card and picks two more', () => {
    const pinned = post(5, '김치찌개 끓이는 법');
    const picks = selectPreviousPostCards({ candidates, scope, title: '아이폰 배터리', now, pinned, recentUrls: [urlOf(5)] });
    expect(picks[0]).toMatchObject({ url: urlOf(5), reason: 'pinned' });
    expect(picks.map(p => p.reason)).toEqual(['pinned', 'related', 'popular']);
    expect(picks.slice(1).map(p => p.url)).not.toContain(urlOf(5));
  });

  it('keeps the first card in the same category even when only other categories are fresh', () => {
    const mixed = [post(1, '같은 카테고리'), post(2, '다른 카테고리', { publishedCategoryId: '9' })];
    const picks = selectPreviousPostCards({ candidates: mixed, scope, now, recentUrls: [urlOf(1)] });
    expect(picks[0].url).toBe(urlOf(1));
  });

  // Replayed on three real blogs (54 posts): the post about the same player lost to an unrelated newer one, 18 posts carried nothing related.
  it('takes a related post from another category over an unrelated fresh one', () => {
    const mixed = [
      post(1, '날씨 이야기'), post(2, '등산 코스', { sympathyCount: 9 }), post(3, '점심 메뉴'),
      post(4, '김도영 유격수 도전', { publishedCategoryId: '9' }), post(5, '김도영 코뼈 부상', { publishedCategoryId: '9' }),
    ];
    const picks = selectPreviousPostCards({ candidates: mixed, scope, title: '김도영 두 번째 MVP', keywords: ['김도영'], now });
    // The first card stays in the category (legacy previous-post link), so it is that category's best-liked post.
    expect(picks.map(p => [p.url, p.reason])).toEqual([[urlOf(2), 'popular'], [urlOf(4), 'related'], [urlOf(5), 'related']]);
  });
  it('brings a related card back once it was not on the very last post', () => {
    const list = [post(1, '날씨'), post(2, '김도영 유격수 도전'), post(3, '점심'), post(4, '등산'), post(5, '여행')];
    const pick = (recentUrls: string[]) => selectPreviousPostCards({ candidates: list, scope, title: '김도영 MVP', now, recentUrls })[0];
    expect(pick([urlOf(2), urlOf(3), urlOf(4)]).url).not.toBe(urlOf(2));
    expect(pick([urlOf(3), urlOf(4), urlOf(5), urlOf(2)])).toMatchObject({ url: urlOf(2), reason: 'related' });
  });
  it('honors a smaller card count', () => {
    expect(selectPreviousPostCards({ candidates, scope, now, count: 1 })).toHaveLength(1);
  });
});

describe('the line above the cards', () => {
  const hook = (context: object) => pickPreviousPostHook({ contentMode: 'homefeed', ...context }, ['legacy'], () => 0);
  it('names the subject the post and a card share', () => {
    expect(sharedTopicWord(['KBO', '#김도영'], ['김도영이 코뼈 다친 날', '날씨'])).toBe('김도영');
    expect(hook({ nouns: ['KBO', '김도영'], cardTitles: ['김도영이 코뼈 다친 날', '날씨'] })).toBe('김도영 이야기, 여기 더 있어요');
    expect(hook({ register: 'plain', nouns: ['김도영'], cardTitles: ['김도영 유격수'] })).toBe('김도영 이야기, 여기 더 있다');
  });
  it('stays general when nothing is shared, and shopping names the shared thing like homefeed does', () => {
    expect(sharedTopicWord(['김도영'], ['날씨', '등산'])).toBe('');
    expect(hook({ nouns: ['김도영'], cardTitles: ['날씨'] })).toBe('이어서 읽으면 좋은 글이에요');
    expect(pickPreviousPostHook({ contentMode: 'affiliate', nouns: ['잠옷'], cardTitles: ['잠옷'] }, ['legacy'], () => 0)).toBe('잠옷 이야기, 여기 더 있어요');
    expect(pickPreviousPostHook({ contentMode: 'seo', nouns: ['잠옷'], cardTitles: ['잠옷'] }, ['legacy'], () => 0)).toBe('legacy');
  });
  it('never glues a phrase or a glue word into the line', () => {
    expect(sharedTopicWord(['정작', '커플 잠옷', '2026'], ['정작 커플 잠옷 2026'])).toBe('');
  });
});

describe('이름이 "나"로 끝나도 이름이다', () => {
  it('키워드와 해시태그에 적힌 카리나, 바나나는 동사로 보지 않는다', () => {
    const titles = ['카리나 공항 패션', '바나나 우유 만들기', '맞나 싶은 하루', '전기요금 할인'].map(tokenizeForRelevance);
    const weights = topicWeights('무대에서 웃은 이유', ['카리나'], titles);
    expect(relevanceScore(weights, titles[0])).toBeGreaterThan(0.4);
    expect(relevanceScore(weights, titles[2])).toBe(0);
    expect(sharedTopicWord(['#카리나', '#무대'], ['카리나 공항 패션', '카리나가 부른 노래'])).toBe('카리나');
    expect(topicTokens('카리나 맞나 하나')).toEqual(['카리나']);
  });
});
