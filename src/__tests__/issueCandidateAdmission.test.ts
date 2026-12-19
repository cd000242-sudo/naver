import { describe, expect, it } from 'vitest';
import { admitSourceDiverseCandidates, reserveArticleBodyCandidates, prioritizeEpisodePhotos } from '../crawler/issueHarness/candidateAdmission.js';
import type { IssueCandidateImage } from '../crawler/issueHarness/types.js';

const photo = (id: string, sourceName = 'naver', extra: Partial<IssueCandidateImage> = {}): IssueCandidateImage => ({
  url: `https://photos.example/${id}.jpg`, sourceName, query: '가인 자필편지', ...extra,
});
const legacy = Array.from({ length: 65 }, (_, index) => photo(`legacy-${index}`));
const body = (id: string, page = id) => photo(id, 'news-og', { articlePhotoKind: 'body', photoCaption: '가인 자필편지 원문', pageUrl: `https://news.example/${page}` });

describe('source admission before the pool cap', () => {
  it('uses the requested cohort and caption, never the retrieval query, before spending vision checks', () => {
    const wrong = photo('other', 'naver', { caption: '나는 SOLO 135기 영수', query: '나솔 35기 영수' });
    const vague = photo('uncertain', 'naver', { caption: '영수', query: '영수 나는솔로 35기 정숙' });
    const group = photo('group', 'naver', { caption: '나는 솔로 35기 첫인상 선택' });
    const same = photo('match', 'news-og', { caption: '나솔35기 영수와 정숙의 첫 대화' });
    const spin = photo('spin', 'naver', { caption: '나솔사계 35기 영수' });
    const pool = [wrong, vague, group, spin, same];
    expect(prioritizeEpisodePhotos(pool, '나솔 35기 영수', '영수')).toEqual([same, group, vague]);
    expect(prioritizeEpisodePhotos(pool, '나는 SOLO 35기와 135기', '영수')).toEqual(pool);
    expect(prioritizeEpisodePhotos(pool, '35기 입학식', '영수')).toEqual(pool);
    expect(pool[0]).toBe(wrong);
  });
  it('keeps late news after 65 earlier images while retaining original order and cap', () => {
    const news = body('letter');
    const pool = [...legacy, news];
    expect(admitSourceDiverseCandidates(pool, 60)).toEqual([...legacy.slice(0, 59), news]);
    expect(pool).toEqual([...legacy, news]);
  });
  it('filters blocked URLs and normalized duplicates before reserving a source', () => {
    const news = body('letter');
    expect(admitSourceDiverseCandidates([
      ...legacy, photo('bad.svg', 'news-og', { url: 'https://news.example/logo.svg' }),
      { ...legacy[0], sourceName: 'news-og' }, news,
    ], 3)).toEqual([legacy[0], legacy[1], news]);
  });
  it('keeps actual body photos through a saturated pool even when the first news photo is OG-only', () => {
    const og = photo('og', 'news-og', { articlePhotoKind: 'og' });
    const a = body('letter', 'first'); const b = body('group', 'second'); const c = body('third');
    const admitted = admitSourceDiverseCandidates([...legacy, og, a, b, c], 60, true);
    expect(admitted).toEqual([...legacy.slice(0, 57), og, a, b]);
    expect(reserveArticleBodyCandidates(admitted, 8).slice(6, 8)).toEqual([a, b]);
  });
  it('preserves the actual news-body record for a normalized duplicate that appeared late in Naver', () => {
    const article = body('legacy-64');
    const news = { ...article, url: article.url + '?w=900' };
    const admitted = admitSourceDiverseCandidates([...legacy, news], 60, true);
    expect(admitted).toEqual([...legacy.slice(0, 59), news]);
    expect(admitted.at(-1)).toBe(news);
    expect(admitted.at(-1)?.verifiedRoles).toBeUndefined();
    expect(admitSourceDiverseCandidates([...legacy, news], 60)).toEqual(legacy.slice(0, 60));
  });
  it('handles empty, small and invalid caps without changing the original order', () => {
    const pool = [legacy[0], body('a'), photo('b', 'instagram')];
    expect(admitSourceDiverseCandidates(pool, 2)).toEqual(pool.slice(0, 2));
    expect(admitSourceDiverseCandidates(pool, 9)).toEqual(pool);
    for (const cap of [0, -1, NaN]) expect(admitSourceDiverseCandidates(pool, cap)).toEqual([]);
  });
});

describe('bounded article-body seats in the first inspection batch', () => {
  it('keeps six legacy picks and reserves at most two distinct article photos at the end of batch eight', () => {
    const a = body('a', 'article-a'); const duplicatePage = body('a2', 'article-a'); const b = body('b', 'article-b');
    const pool = [...legacy.slice(0, 12), a, duplicatePage, b];
    const ordered = reserveArticleBodyCandidates(pool, 8);
    expect(ordered.slice(0, 8)).toEqual([...legacy.slice(0, 6), a, b]);
    expect(ordered.slice(8)).toEqual([...legacy.slice(6, 12), duplicatePage]);
    expect(new Set(ordered.map(item => item.url)).size).toBe(pool.length);
    expect(pool[6]).toBe(legacy[6]);
  });
  it('does not promote OG, article titles without photo captions or another adapter', () => {
    const ineligible = [body('og'), body('no-caption'), body('other')].map((candidate, i) => ({
      ...candidate, ...(i === 0 ? { articlePhotoKind: 'og' as const } : i === 1 ? { photoCaption: ' ', caption: '기사 제목' } : { sourceName: 'naver' }),
    }));
    const pool = [...legacy.slice(0, 8), ...ineligible];
    expect(reserveArticleBodyCandidates(pool, 8)).toEqual(pool);
  });
  it('does not reserve duplicates or body photos already in the first window', () => {
    const a = body('a'); const b = body('b');
    const pool = [a, ...legacy.slice(0, 7), a, b];
    const ordered = reserveArticleBodyCandidates(pool, 8);
    expect(ordered.slice(0, 8)).toEqual([a, ...legacy.slice(0, 6), b]);
    expect(ordered.filter(item => item.url === a.url)).toHaveLength(1);
  });
  it('fills two seats from one article if distinct pages are unavailable, and handles exhausted allowance', () => {
    const a = body('a', 'same'); const b = body('b', 'same');
    expect(reserveArticleBodyCandidates([...legacy.slice(0, 8), a, b], 8).slice(6, 8)).toEqual([a, b]);
    expect(reserveArticleBodyCandidates([a], 0)).toEqual([a]);
    expect(reserveArticleBodyCandidates([a], 8)).toEqual([a]);
  });
});
