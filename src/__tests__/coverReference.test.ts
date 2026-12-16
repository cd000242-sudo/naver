/**
 * [2026-12-16 사장님] "다른 블로그의 표지를 보고, 눌릴 표지를 판단한 뒤 그 장면을 찾는다."
 * Reading other blogs' covers for the same topic: which heading is the cover slot, what to search, which search
 * results are NAVER blog posts, and the og:image of each post. Network-free: search / page / picture are fakes.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  coverImageFromHtml, coverSearchQuery, fetchCoverReferences, isCoverHeading, parseBlogPosts, type CoverReferenceDeps,
} from '../crawler/issueHarness/coverReference';
import type { HeadingQuerySet, IssueQueryPlan } from '../crawler/issueHarness/types';

const set = (heading: string, koreanQuery = ''): HeadingQuerySet => ({ heading, koreanQuery, englishQuery: '', fandomQuery: '', eventQuery: '', broaderQuery: '' });
const plan = (over: Partial<IssueQueryPlan> = {}): IssueQueryPlan => ({
  mainSubject: '한다감', romanizedSubject: '', contextSummary: '한다감이 임신 소식을 전했다', programName: '미운 우리 새끼',
  querySets: [set('🖼️ 썸네일', '한다감 임신'), set('남편의 눈물', '한다감 남편 눈물')], aiGenerated: true, ...over,
});
const og = (url: string): string => `<html><head><meta property="og:image" content="${url}"/></head><body></body></html>`;
const item = (blogId: string, logNo: string, title = `${blogId} 글`) => ({ title, link: `https://blog.naver.com/${blogId}/${logNo}`, bloggername: `${blogId} 블로그` });

describe('isCoverHeading', () => {
  it('is true only for the cover slot', () => {
    for (const title of ['🖼️ 썸네일', '썸네일', '대표이미지', '대표 이미지']) expect(isCoverHeading(title), title).toBe(true);
  });
  it('is false for the other image-slot headings and for real headings', () => {
    for (const title of ['📝 마무리', '서론', '도입부', '남편의 눈물', '']) expect(isCoverHeading(title), title).toBe(false);
  });
});

describe('coverSearchQuery', () => {
  it('uses the cover slot query first', () => {
    expect(coverSearchQuery(plan())).toBe('한다감 임신');
  });
  it('falls back to subject + programme, then the subject alone', () => {
    expect(coverSearchQuery(plan({ querySets: [set('🖼️ 썸네일', '  ')] }))).toBe('한다감 미운 우리 새끼');
    expect(coverSearchQuery(plan({ querySets: [set('🖼️ 썸네일')], programName: '' }))).toBe('한다감');
  });
  it('is empty when nothing names the topic', () => {
    expect(coverSearchQuery(plan({ querySets: [set('🖼️ 썸네일')], mainSubject: ' ', programName: '' }))).toBe('');
  });
});

describe('parseBlogPosts', () => {
  const items = [
    { title: '<b>한다감</b> 임신 &quot;소식&quot;', link: 'https://blog.naver.com/alpha/223000000001', bloggername: '알파 일상' },
    { title: '같은 글', link: 'https://blog.naver.com/alpha/223000000001?fromRss=true', bloggername: '알파 일상' },
    { title: '모바일 주소', link: 'https://m.blog.naver.com/PostView.naver?blogId=beta&logNo=223000000002', bloggername: '베타' },
    { title: '티스토리', link: 'https://someone.tistory.com/12', bloggername: '남' },
    { title: '내 글', link: 'https://blog.naver.com/MyBlog/223000000003', bloggername: '나' },
    { title: '글 번호 없음', link: 'https://blog.naver.com/gamma', bloggername: '감마' },
    { title: '주소 아님', link: 'not a url' },
    null,
  ];
  it('keeps NAVER blog posts only, once each, without the owner\'s blog', () => {
    expect(parseBlogPosts(items, 'myblog')).toEqual([
      { blogId: 'alpha', logNo: '223000000001', postUrl: 'https://blog.naver.com/alpha/223000000001', blogName: '알파 일상', title: '한다감 임신 "소식"' },
      { blogId: 'beta', logNo: '223000000002', postUrl: 'https://blog.naver.com/beta/223000000002', blogName: '베타', title: '모바일 주소' },
    ]);
  });
  it('keeps the owner\'s post when no blog id is given, and survives a non-list', () => {
    expect(parseBlogPosts(items).map(post => post.blogId)).toEqual(['alpha', 'beta', 'MyBlog']);
    expect(parseBlogPosts(undefined)).toEqual([]);
  });
});

describe('coverImageFromHtml', () => {
  it('reads og:image and restores &amp;', () => {
    expect(coverImageFromHtml(og('https://blogthumb.pstatic.net/MjAy/a.jpg?v=1&amp;type=w2'))).toBe('https://blogthumb.pstatic.net/MjAy/a.jpg?v=1&type=w2');
    expect(coverImageFromHtml(og('https://blogthumb.pstatic.net/MjAy/a.jpg?v=1&amp;amp;type=w2'))).toBe('https://blogthumb.pstatic.net/MjAy/a.jpg?v=1&type=w2');
  });
  it('refuses profile pictures, default pictures and anything that is not a web address', () => {
    expect(coverImageFromHtml(og('https://blogpfthumb-phinf.pstatic.net/MjAy/me.jpg?type=s1'))).toBeNull();
    expect(coverImageFromHtml(og('https://ssl.pstatic.net/static/blog/og_default.png'))).toBeNull();
    expect(coverImageFromHtml(og('https://blogimgs.pstatic.net/nblog/mylog/post/og_default_image_160610.png'))).toBeNull();
    expect(coverImageFromHtml(og('data:image/png;base64,AAAA'))).toBeNull();
    expect(coverImageFromHtml('<html><head></head></html>')).toBeNull();
    expect(coverImageFromHtml('')).toBeNull();
  });
});

describe('fetchCoverReferences', () => {
  const imageOf = (blogId: string): string => `https://blogthumb.pstatic.net/${blogId}/cover.jpg?type=w2`;
  const blogIdOf = (url: string): string => new URL(url).searchParams.get('blogId') || '';
  const fakeDeps = (ids: string[], over: Partial<CoverReferenceDeps> = {}): CoverReferenceDeps => ({
    search: vi.fn(async () => ids.map((id, i) => item(id, String(1000 + i)))),
    fetchText: vi.fn(async (url: string) => og(imageOf(blogIdOf(url)))),
    fetchBuffer: vi.fn(async (url: string) => Buffer.from(url)),
    ...over,
  });
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  it('searches once and returns at most six covers, in search order', async () => {
    const deps = fakeDeps(ids);
    const shots = await fetchCoverReferences('한다감 임신', deps);
    expect(deps.search).toHaveBeenCalledTimes(1);
    expect(shots.map(shot => shot.ref.postUrl)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => `https://blog.naver.com/${id}/${1000 + i}`));
    expect(shots[0].ref).toEqual({ postUrl: 'https://blog.naver.com/a/1000', blogName: 'a 블로그', title: 'a 글', imageUrl: imageOf('a') });
    expect(shots[0].buffer.toString()).toBe(imageOf('a'));
    expect(vi.mocked(deps.fetchText).mock.calls[0][0]).toBe('https://m.blog.naver.com/PostView.naver?blogId=a&logNo=1000');
  });

  it('honours a smaller limit', async () => {
    expect(await fetchCoverReferences('q', fakeDeps(ids), { max: 2 })).toHaveLength(2);
  });

  it('drops a post whose page, cover or picture fails and keeps the rest', async () => {
    const deps = fakeDeps(['a', 'b', 'c', 'd'], {
      fetchText: vi.fn(async (url: string) => {
        if (blogIdOf(url) === 'a') throw new Error('page 500');
        return blogIdOf(url) === 'b' ? '<html></html>' : og(imageOf(blogIdOf(url)));
      }),
      fetchBuffer: vi.fn(async (url: string) => { if (url.includes('/c/')) throw new Error('picture 403'); return Buffer.from('ok'); }),
    });
    expect((await fetchCoverReferences('q', deps)).map(shot => shot.ref.blogName)).toEqual(['d 블로그']);
  });

  it('uses a cover shared by two posts once', async () => {
    const deps = fakeDeps(['a', 'b'], { fetchText: vi.fn(async () => og(imageOf('same'))) });
    expect(await fetchCoverReferences('q', deps)).toHaveLength(1);
  });

  it('gives up on a request that passes its time limit without holding the others', async () => {
    const deps = fakeDeps(['a', 'b'], {
      timeoutMs: 20,
      fetchText: vi.fn((url: string) => (blogIdOf(url) === 'a' ? new Promise<string>(() => {}) : Promise.resolve(og(imageOf('b'))))),
    });
    expect((await fetchCoverReferences('q', deps)).map(shot => shot.ref.blogName)).toEqual(['b 블로그']);
  });

  it('never throws: a failed search or an empty query is an empty list', async () => {
    await expect(fetchCoverReferences('q', fakeDeps(ids, { search: vi.fn(async () => { throw new Error('quota'); }) }))).resolves.toEqual([]);
    const deps = fakeDeps(ids);
    await expect(fetchCoverReferences('  ', deps)).resolves.toEqual([]);
    expect(deps.search).not.toHaveBeenCalled();
  });

  it('returns nothing once cancelled, before and during the run', async () => {
    const before = new AbortController();
    before.abort();
    const idle = fakeDeps(ids);
    expect(await fetchCoverReferences('q', idle, { signal: before.signal })).toEqual([]);
    expect(idle.search).not.toHaveBeenCalled();

    const during = new AbortController();
    const deps = fakeDeps(ids, { fetchText: vi.fn(async (url: string) => { during.abort(); return og(imageOf(blogIdOf(url))); }) });
    expect(await fetchCoverReferences('q', deps, { signal: during.signal })).toEqual([]);
    expect(deps.fetchBuffer).not.toHaveBeenCalled();
  });
});
