/**
 * [2026-12-02 live measurement] Daum image search now hands out only 320px previews
 * (search2.kakaocdn.net/argon/320x0_85_wr/<id>), so every Daum candidate failed the resolution check. The page's own
 * viewer asks for the same id at 656x0_80_wr (measured: 9 of 14 answers were 600px wide or more), and each result
 * links to the article page whose og:image is the full-size photo (wrapped in img1.daumcdn.net/thumb/...?fname=).
 * These are the pure parts of that fix.
 */
import { describe, expect, it } from 'vitest';
import {
  buildDaumCandidates,
  canReadOgFrom,
  decodeDaumTitle,
  readOgPages,
  toViewerUrl,
  unwrapDaumCdnUrl,
  type RawDaumResult,
} from '../crawler/issueHarness/sources/daumResultMap.js';

const THUMB = (id: string) => `https://search2.kakaocdn.net/argon/320x0_85_wr/${id}`;
const VIEWER = (id: string) => `https://search2.kakaocdn.net/argon/656x0_80_wr/${id}`;
const raw = (id: string, href: string, caption = `제목 ${id}`): RawDaumResult => ({ thumb: THUMB(id), href, caption });

describe('toViewerUrl', () => {
  it('turns a 320px preview address into the viewer-size address of the same picture', () => {
    expect(toViewerUrl(THUMB('IO0MAukknmD'))).toBe(VIEWER('IO0MAukknmD'));
    expect(toViewerUrl('https://search1.kakaocdn.net/argon/656x0_80_wr/abc')).toBe('https://search1.kakaocdn.net/argon/656x0_80_wr/abc');
  });

  it('returns null for anything that is not a kakaocdn argon address', () => {
    expect(toViewerUrl('https://img.example.com/a.jpg')).toBeNull();
    expect(toViewerUrl('')).toBeNull();
    expect(toViewerUrl('data:image/png;base64,AAAA')).toBeNull();
  });
});

describe('unwrapDaumCdnUrl', () => {
  it('takes the original out of a plain fname (news thumbnails)', () => {
    const wrapped = 'https://img1.daumcdn.net/thumb/S1200x630/?fname=https://t1.daumcdn.net/news/202611/20/Hockey/2026112013.jpg';
    expect(unwrapDaumCdnUrl(wrapped)).toBe('https://t1.daumcdn.net/news/202611/20/Hockey/2026112013.jpg');
  });

  it('takes the original out of an encoded fname and keeps its own query (tistory thumbnails)', () => {
    const inner = 'https://blog.kakaocdn.net/dna/cpaAWC/btsKX/img.jpg?credential=abc&expires=1&signature=xyz';
    const wrapped = `https://img1.daumcdn.net/thumb/R800x0/?scode=mtistory2&fname=${encodeURIComponent(inner)}`;
    expect(unwrapDaumCdnUrl(wrapped)).toBe(inner);
  });

  it('leaves other addresses and broken input alone', () => {
    expect(unwrapDaumCdnUrl('https://cdn.newsq.co.kr/news/photo/a.jpg')).toBe('https://cdn.newsq.co.kr/news/photo/a.jpg');
    expect(unwrapDaumCdnUrl('not a url')).toBe('not a url');
    expect(unwrapDaumCdnUrl('https://img1.daumcdn.net/thumb/S1200x630/?fname=notanaddress')).toBe('https://img1.daumcdn.net/thumb/S1200x630/?fname=notanaddress');
  });
});

describe('canReadOgFrom', () => {
  it('skips pages whose og:image is not the photo (Naver blog/cafe frames) and non-http addresses', () => {
    expect(canReadOgFrom('http://blog.naver.com/9204hyun/224488109041')).toBe(false);
    expect(canReadOgFrom('https://m.blog.naver.com/a/1')).toBe(false);
    expect(canReadOgFrom('https://cafe.naver.com/x/1')).toBe(false);
    expect(canReadOgFrom('javascript:void(0)')).toBe(false);
    expect(canReadOgFrom('')).toBe(false);
  });

  it('reads Daum news, Tistory and other publishers', () => {
    expect(canReadOgFrom('https://v.daum.net/v/20261120135647971')).toBe(true);
    expect(canReadOgFrom('https://ensoft.tistory.com/1')).toBe(true);
    expect(canReadOgFrom('https://www.yna.co.kr/view/AKR1')).toBe(true);
  });
});

describe('decodeDaumTitle', () => {
  it('undoes the double-escaped entities Daum leaves in link titles', () => {
    expect(decodeDaumTitle('[2024 KBO 시상식] MVP 김도영 &amp; 신인상')).toBe('[2024 KBO 시상식] MVP 김도영 & 신인상');
    expect(decodeDaumTitle('&apos;백마 탄 왕자&apos; &quot;김도영&quot;')).toBe('\'백마 탄 왕자\' "김도영"');
    expect(decodeDaumTitle('  plain  ')).toBe('plain');
  });
});

describe('buildDaumCandidates', () => {
  it('gives each result a viewer-size candidate carrying the link title and the article address', () => {
    const out = buildDaumCandidates([raw('A1', 'https://blog.naver.com/x/1', '블로그 &amp; 후기')], new Map(), '김도영', 15);
    expect(out).toEqual([{ url: VIEWER('A1'), sourceName: 'daum', query: '김도영', caption: '블로그 & 후기', pageUrl: 'https://blog.naver.com/x/1' }]);
  });

  it('never hands the 320px preview on as a fallback address (the fetcher would download it and reject it)', () => {
    const og = new Map([['https://v.daum.net/v/1', 'https://t1.daumcdn.net/news/a.jpg']]);
    const out = buildDaumCandidates([raw('A1', 'https://v.daum.net/v/1')], og, 'q', 15);
    expect(out.every((c) => c.thumbnailUrl === undefined)).toBe(true);
  });

  it('puts the unwrapped article photo right before the viewer candidate of the same result', () => {
    const og = new Map([['https://v.daum.net/v/1', 'https://img1.daumcdn.net/thumb/S1200x630/?fname=https://t1.daumcdn.net/news/a.jpg']]);
    const out = buildDaumCandidates([raw('A1', 'https://v.daum.net/v/1'), raw('A2', 'https://blog.naver.com/x/2')], og, 'q', 15);
    expect(out.map((c) => c.url)).toEqual(['https://t1.daumcdn.net/news/a.jpg', VIEWER('A1'), VIEWER('A2')]);
    expect(out[0].pageUrl).toBe('https://v.daum.net/v/1');
    expect(out[0].caption).toBe('제목 A1');
    expect(out.every((c) => c.sourceName === 'daum')).toBe(true);
  });

  it('never emits the same address twice (two results from one article)', () => {
    const og = new Map([['https://v.daum.net/v/1', 'https://t1.daumcdn.net/news/a.jpg']]);
    const out = buildDaumCandidates([raw('A1', 'https://v.daum.net/v/1'), raw('A2', 'https://v.daum.net/v/1'), raw('A1', 'https://v.daum.net/v/9')], og, 'q', 15);
    expect(out.map((c) => c.url)).toEqual(['https://t1.daumcdn.net/news/a.jpg', VIEWER('A1'), VIEWER('A2')]);
  });

  it('stops at maxImages and drops results whose preview is not a kakaocdn address', () => {
    const items = [raw('A1', 'https://x.com/1'), { thumb: 'https://img.example.com/z.jpg', href: 'https://x.com/z', caption: '' }, raw('A3', 'https://x.com/3'), raw('A4', 'https://x.com/4')];
    expect(buildDaumCandidates(items, new Map(), 'q', 2).map((c) => c.url)).toEqual([VIEWER('A1'), VIEWER('A3')]);
    expect(buildDaumCandidates(items, new Map(), 'q', 0)).toEqual([]);
  });

  it('leaves caption and pageUrl out when the link had none', () => {
    const [only] = buildDaumCandidates([{ thumb: THUMB('B1'), href: '', caption: '  ' }], new Map(), 'q', 5);
    expect(only.caption).toBeUndefined();
    expect(only.pageUrl).toBeUndefined();
  });
});

describe('readOgPages', () => {
  const hit = (page: string) => ({ image: `${page}/og.jpg`, title: 't' });

  it('collects what answers, drops failures and misses silently', async () => {
    const read = async (page: string) => {
      if (page.endsWith('/boom')) throw new Error('HTTP 500');
      if (page.endsWith('/none')) return null;
      return hit(page);
    };
    const found = await readOgPages(['https://a/1', 'https://a/boom', 'https://a/none', 'https://a/2'], read, { concurrency: 2, deadlineMs: 1000 });
    expect([...found.keys()].sort()).toEqual(['https://a/1', 'https://a/2']);
  });

  it('never runs more than `concurrency` reads at once', async () => {
    let live = 0;
    let peak = 0;
    const read = async (page: string) => {
      live += 1;
      peak = Math.max(peak, live);
      await new Promise((resolve) => setTimeout(resolve, 5));
      live -= 1;
      return hit(page);
    };
    const found = await readOgPages(Array.from({ length: 9 }, (_, i) => `https://a/${i}`), read, { concurrency: 3, deadlineMs: 1000 });
    expect(found.size).toBe(9);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it('returns what it has when the deadline passes instead of waiting for slow pages', async () => {
    const read = (page: string) => (page.endsWith('/slow') ? new Promise<null>(() => undefined) : Promise.resolve(hit(page)));
    const started = Date.now();
    const found = await readOgPages(['https://a/1', 'https://a/slow'], read, { concurrency: 2, deadlineMs: 60 });
    expect(Date.now() - started).toBeLessThan(500);
    expect([...found.keys()]).toEqual(['https://a/1']);
  });
});
