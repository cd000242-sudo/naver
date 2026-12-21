import { describe, expect, it } from 'vitest';
import {
  isStaleSource, mergeRecentFirst, orderNewsWithinKstDay, parseNaverPubDate,
  parseNaverPublishedAt, resolveSourceDate, isFuturePublication, parseNaverPostDate,
} from '../content/sourceFreshness';
import { orderFullTextCandidates } from '../content/fullTextCandidateOrder';
import { computeSourceRanking } from '../content/sourceRelevanceRanking';
import type { SourceDocument } from '../content/sourceDocument';

describe('parseNaverPubDate', () => {
  it('rejects impossible dates before Date.parse can roll them into another month', () => {
    expect(parseNaverPostDate('20260229')).toBe('');
    expect(parseNaverPostDate('20240229')).toBe('2024-02-29');
    expect(parseNaverPubDate('2026-04-31T15:01:00Z')).toBe('');
    expect(parseNaverPublishedAt('Tue, 31 Feb 2026 09:00:00 +0900')).toBeUndefined();
  });

  it('rejects future publication metadata without treating upcoming events as future publications', () => {
    const now = new Date('2026-05-10T15:02:00Z');
    expect(isFuturePublication({ postdate: '20260511' }, now)).toBe(false);
    expect(isFuturePublication({ postdate: '20260512' }, now)).toBe(true);
    expect(isFuturePublication({ pubDate: '2026-05-12' }, now)).toBe(true);
    expect(isFuturePublication({ pubDate: 'Mon, 11 May 2026 00:02:00 +0900' }, now)).toBe(false);
    expect(isFuturePublication({ pubDate: 'Mon, 11 May 2026 00:02:01 +0900' }, now)).toBe(true);
    const preview = { title: '2027년 경기 일정 발표', pubDate: '2026-05-10T15:01:59Z' };
    expect(isFuturePublication(preview, now)).toBe(false);
    expect(isFuturePublication({}, now)).toBe(false);
  });
  it('parses the news API RFC 822 shape', () => {
    expect(parseNaverPubDate('Mon, 23 Jun 2026 09:00:00 +0900')).toBe('2026-06-23');
  });

  it('keeps the Korean day at the year boundary across time zones', () => {
    expect(parseNaverPubDate('Thu, 01 Jan 2026 00:00:01 +0900')).toBe('2026-01-01');
    expect(parseNaverPubDate('2025-12-31T15:00:01Z')).toBe('2026-01-01');
    expect(parseNaverPubDate('2025-12-31T14:59:59Z')).toBe('2025-12-31');
    expect(isStaleSource('2025-01-01', new Date('2025-12-31T15:00:01Z'))).toBe(true);
  });

  it('retains an exact instant separately, without making up times for date-only input', () => {
    expect(parseNaverPublishedAt('Thu, 01 Jan 2026 00:00:01 +0900')).toBe('2025-12-31T15:00:01.000Z');
    expect(parseNaverPublishedAt('2026-01-01')).toBeUndefined();
    expect(parseNaverPublishedAt('어제')).toBeUndefined();
    expect(parseNaverPublishedAt('2026-01-01T01:02:03')).toBeUndefined();
    expect(parseNaverPublishedAt('nonsense 01:02:03 +0900')).toBeUndefined();
    expect(parseNaverPublishedAt('1985-01-01T00:00:00Z')).toBeUndefined();
    expect(parseNaverPubDate('2026-01-01')).toBe('2026-01-01');
  });

  it('returns empty for junk rather than inventing a date', () => {
    expect(parseNaverPubDate('')).toBe('');
    expect(parseNaverPubDate('어제')).toBe('');
    expect(parseNaverPubDate(null)).toBe('');
  });
});

describe('orderNewsWithinKstDay', () => {
  it('prefers the latest relevant copy when scores tie and still rejects newer unrelated news', () => {
    const items = [
      { id: 'old', pubDate: '2026-01-01T00:15:00+09:00' },
      { id: 'update', pubDate: '2026-01-01T00:16:00+09:00' },
      { id: 'offTopic', pubDate: '2026-01-01T00:17:00+09:00' },
    ];
    const docs = orderNewsWithinKstDay(items).map(({ id, pubDate }): SourceDocument => ({
      id, sourceType: 'news', sourceTier: 'NEWS', url: 'https://example.org/' + id,
      title: id === 'offTopic' ? '프로야구 개막전' : '청약통장 금리 인상 발표',
      body: id === 'offTopic' ? '프로야구 개막전이 열렸다.' : '국토교통부는 청약통장 금리를 인상한다고 밝혔다.',
      pubDate: parseNaverPubDate(pubDate), publishedAt: parseNaverPublishedAt(pubDate), dateStatus: 'KNOWN',
    }));
    const { ranked } = computeSourceRanking(docs, '청약통장 금리', {
      now: new Date('2026-01-01T00:18:00+09:00'), forceTopicType: 'NEWS_ISSUE',
    });
    expect(ranked.filter(doc => doc.relevance?.accepted).map(doc => doc.id)).toEqual(['update']);
    expect(ranked[0].publishedAt).toBe('2025-12-31T15:16:00.000Z');
  });

  it('keeps each day, missing timestamps, tied articles and blog slots stable after mixing search results', () => {
    const item = (id: string, pubDate?: string) => ({ link: 'https://example.org/' + id, pubDate });
    const early = item('early', 'Thu, 01 Jan 2026 00:01:00 +0900');
    const previous = item('previous', 'Wed, 31 Dec 2025 23:59:00 +0900');
    const unknown = item('unknown');
    const late = item('late', 'Thu, 01 Jan 2026 00:02:00 +0900');
    const tied = item('tie', '2025-12-31T15:02:00Z');
    const mixed = mergeRecentFirst([early, previous, unknown], [late, tied, early], 5, r => r.link);
    const news = orderNewsWithinKstDay(mixed);
    const blog = { link: 'https://blog.naver.com/example', postdate: '20260101' };
    const pool = orderFullTextCandidates({ news, blogs: [blog] });
    expect(pool.map(r => r.link)).toEqual([late, previous, unknown, tied, early, blog].map(r => r.link));
    expect(parseNaverPublishedAt(pool[0].pubDate)).toBe('2025-12-31T15:02:00.000Z');
    expect(mixed).toEqual([early, previous, unknown, late, tied]);
  });
});

describe('resolveSourceDate', () => {
  it('prefers the blog postdate when present', () => {
    expect(resolveSourceDate({ postdate: '20260623' })).toBe('2026-06-23');
  });

  it('falls back to the news pubDate', () => {
    expect(resolveSourceDate({ pubDate: 'Mon, 23 Jun 2026 09:00:00 +0900' })).toBe('2026-06-23');
  });

  it('returns empty when neither field is usable', () => {
    expect(resolveSourceDate({})).toBe('');
  });
});
