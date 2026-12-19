/**
 * Credited fallback, stage 2 — the pure logic: which publishers are off limits, which one photo may fill a heading that
 * stayed empty, and that the placed photo gets a source line from buildIssueCollectSources.
 */
import { describe, expect, it } from 'vitest';
import {
  addOverlayOnly,
  applyCreditedFallback,
  createCreditedFallbackSink,
  isRiskyPressUrl,
  overlayOnlyCollector,
  RISKY_PRESS_GROUPS,
  type OverlayOnlyEntry,
} from '../crawler/issueHarness/creditedFallback';
import { buildIssueCollectSources } from '../main/services/issueCollectSources';
import type { IssueHarnessResult } from '../crawler/issueHarness/types';

const stats = { totalCandidates: 10, afterFilter: 8, perSource: { naver: 2 }, aiPlanUsed: true, cleanTotal: 1 };
const result = (images: Record<string, string[]>): IssueHarnessResult => ({
  images,
  candidates: Object.fromEntries(Object.entries(images).map(([h, urls]) => [h, urls.map((url) => ({ url, sourceName: 'naver', query: 'q' }))])),
  stats,
});
const entry = (name: string, over: Partial<OverlayOnlyEntry> & { pageUrl?: string | null; url?: string } = {}): OverlayOnlyEntry => {
  const { pageUrl, url, ...rest } = over;
  return {
    candidate: { url: url ?? `https://img.example/${name}.jpg`, sourceName: 'naver', query: 'q', width: 900, height: 700,
      ...(pageUrl === null ? {} : { pageUrl: pageUrl ?? `https://news.example/${name}` }) },
    relevanceScore: 80, qualityScore: 70, ...rest,
  };
};
const sinkOf = (map: Record<string, OverlayOnlyEntry[]>) => new Map(Object.entries(map));
const HEADINGS = ['가', '나', '다'];

describe('credited scenes in keyword posts', () => {
  it('reserves a shared interview for its actual section and shows the lead over a cast grid on the cover', () => {
    const sink = createCreditedFallbackSink();
    const push = (h: string, name: string, evidenceLevel: 'portrait' | 'context' | 'direct', soloSubject: boolean, relevanceScore: number) =>
      addOverlayOnly(sink, h, { ...entry(name), dhash: name === 'study' ? 0xffffn : name === 'handprint' ? 0xffff0000n : 0n, evidenceLevel, soloSubject, relevanceScore, width: 900, height: 700, buffer: Buffer.alloc(0) });
    const cover = '🖼️ 썸네일';
    push(cover, 'grid', 'portrait', false, 82);
    push(cover, 'lead', 'portrait', true, 79);
    push('선택', 'study', 'portrait', true, 90);
    push('선택', 'handprint', 'context', false, 76);
    push('수험', 'study', 'direct', true, 93);
    const { result: out } = applyCreditedFallback(result({}), sink, [cover, '선택', '수험']);
    expect(out.images[cover]).toEqual([entry('lead').candidate.url]);
    expect(out.images['선택']).toEqual([entry('handprint').candidate.url]);
    expect(out.candidates['수험'][0]).toMatchObject({ url: entry('study').candidate.url, evidenceLevel: 'direct' });
  });

  it('does not spend the only direct shot on an earlier generic slot when there is a distinct alternative', () => {
    const sink = sinkOf({
      가: [entry('shared', { evidenceLevel: 'portrait' }), entry('alternate', { evidenceLevel: 'portrait', relevanceScore: 74 })],
      나: [entry('shared', { evidenceLevel: 'direct' })],
    });
    const out = applyCreditedFallback(result({}), sink, HEADINGS);
    expect(out.result.images['나']).toEqual([entry('shared').candidate.url]);
    expect(out.result.images['가']).toEqual([entry('alternate').candidate.url]);
    expect(out.headings).toEqual(['가', '나']);
  });
});

describe('isRiskyPressUrl — the publishers the owner named', () => {
  it('keeps the list in named groups so it is easy to extend (owner 2026-12-05: + 디스패치 · 게티이미지)', () => {
    expect(RISKY_PRESS_GROUPS.map((g) => g.group)).toEqual(['조선', '중앙', 'MBC', '디스패치', '게티이미지']);
    expect(RISKY_PRESS_GROUPS.find((g) => g.group === '조선')?.domains).toEqual(['chosun.com', 'sportschosun.com', 'tvchosun.com']);
    expect(RISKY_PRESS_GROUPS.find((g) => g.group === '중앙')?.domains).toEqual(['joongang.co.kr', 'joins.com', 'isplus.com', 'jtbc.co.kr']);
    expect(RISKY_PRESS_GROUPS.find((g) => g.group === 'MBC')?.domains).toEqual(['imbc.com', 'mbc.co.kr']);
  });

  it.each([
    'https://www.chosun.com/a/1', 'https://biz.chosun.com/x', 'https://image.chosun.com/a.jpg', 'https://CHOSUN.com/x',
    'https://sports.chosun.com/a', 'https://sportschosun.com/a', 'https://www.sportschosun.com/a', 'https://news.tvchosun.com/a',
    'https://www.joongang.co.kr/article/1', 'https://pds.joins.com/a.jpg', 'https://isplus.com/a', 'https://news.jtbc.co.kr/a',
    'https://img.imbc.com/a.jpg', 'https://imnews.imbc.com/a', 'https://www.mbc.co.kr/a', 'http://mbc.co.kr',
  ])('treats %s as risky (the domain or any sub-domain)', (url) => {
    expect(isRiskyPressUrl(url)).toBe(true);
  });

  it.each([
    'https://notchosun.com/a', 'https://chosun.com.evil.example/a', 'https://example.com/chosun.com/a.jpg',
    'https://example.com/?u=https://www.imbc.com', 'https://www.yna.co.kr/a', 'https://news.naver.com/a', 'https://www.kbs.co.kr/a',
    'https://blog.naver.com/x/1', '', 'not a url', undefined,
  ])('does not treat %s as risky', (url) => {
    expect(isRiskyPressUrl(url)).toBe(false);
  });
  it.each([
    'https://www.dispatch.co.kr/2301234', 'https://img.dispatch.co.kr/a.jpg',
    'https://www.gettyimages.com/detail/1', 'https://media.gettyimages.com/id/1/photo.jpg', 'https://www.gettyimagesbank.com/view/1', 'https://www.gettyimageskorea.com/a',
  ])('treats %s as risky (디스패치 · 게티이미지)', (url) => {
    expect(isRiskyPressUrl(url)).toBe(true);
  });

  // A Naver copy of an article keeps Naver's host; only the press number in the address says whose photo it is.
  // Numbers read from media.naver.com/press/<number> on 2026-12-05: 023 조선일보 · 076 스포츠조선 · 448 TV조선 · 025 중앙일보 ·
  // 241 일간스포츠 · 437 JTBC · 214 MBC · 433 디스패치.
  it.each([
    'https://n.news.naver.com/mnews/article/023/0003912345', 'https://n.news.naver.com/article/025/0003456789?sid=106',
    'https://m.entertain.naver.com/article/076/0004212345', 'https://m.sports.naver.com/kbaseball/article/241/0003412345',
    'https://news.naver.com/main/read.naver?mode=LSD&oid=214&aid=0001412345', 'https://entertain.naver.com/read?oid=433&aid=0000112345',
    'https://imgnews.pstatic.net/image/448/2026/12/05/0000512345_001_20261205101501234.jpg?type=w800',
    'https://mimgnews.pstatic.net/image/origin/437/2026/12/05/412345.jpg', 'https://ssl.pstatic.net/mimgnews/image/023/2026/12/05/a.jpg',
  ])('treats the Naver copy %s as risky by its press number', (url) => {
    expect(isRiskyPressUrl(url)).toBe(true);
  });

  it.each([
    'https://n.news.naver.com/mnews/article/001/0015812345', 'https://imgnews.pstatic.net/image/421/2026/12/05/0008112345_001.jpg',
    'https://news.naver.com/main/read.naver?oid=003&aid=0012912345', 'https://blog.naver.com/someone/023',
    'https://example.com/article/023/0003912345', 'https://example.com/read?oid=023',
  ])('a Naver copy of another publisher, or the same number on a non-Naver host, is not risky: %s', (url) => {
    expect(isRiskyPressUrl(url)).toBe(false);
  });
});

describe('the shared sink', () => {
  const item = { candidate: { url: 'https://img.example/a.jpg', pageUrl: 'https://news.example/a', sourceName: 'naver', query: 'q' }, width: 640, height: 480, dhash: 7n, buffer: Buffer.alloc(8), relevanceScore: 91, qualityScore: 66 };

  it('keeps the candidate, size, scores and hash — never the image bytes — under the trimmed heading', () => {
    const sink = createCreditedFallbackSink();
    addOverlayOnly(sink, '  소제목 ', item as never);
    expect(sink.get('소제목')).toEqual([{ candidate: { ...item.candidate, width: 640, height: 480 }, relevanceScore: 91, qualityScore: 66, dhash: 7n }]);
    expect(JSON.stringify([...sink.values()], (_k, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain('buffer');
  });

  it('stores one entry per photo address, however often it is judged', () => {
    const sink = createCreditedFallbackSink();
    addOverlayOnly(sink, '가', item as never);
    addOverlayOnly(sink, '가', item as never);
    expect(sink.get('가')).toHaveLength(1);
  });

  it('collector: nothing to call without a sink, otherwise it fills the sink', () => {
    expect(overlayOnlyCollector(undefined, '가')).toBeUndefined();
    const sink = createCreditedFallbackSink();
    overlayOnlyCollector(sink, '가')?.(item as never);
    expect(sink.get('가')).toHaveLength(1);
  });
});

describe('applyCreditedFallback', () => {
  it('puts one credited photo into a heading that stayed empty, as a flagged candidate', () => {
    const first = result({ 가: ['https://img.example/clean.jpg'], 나: [], 다: [] });
    const before = JSON.stringify(first);
    const out = applyCreditedFallback(first, sinkOf({ 나: [entry('n1')] }), HEADINGS);
    expect(out.count).toBe(1);
    expect(out.headings).toEqual(['나']);
    expect(out.result.images).toEqual({ 가: ['https://img.example/clean.jpg'], 나: ['https://img.example/n1.jpg'], 다: [] });
    expect(out.result.candidates['나']).toEqual([expect.objectContaining({ url: 'https://img.example/n1.jpg', pageUrl: 'https://news.example/n1', creditedFallback: true, relevanceScore: 80, qualityScore: 70 })]);
    expect(out.result.candidates['가'][0]).not.toHaveProperty('creditedFallback');
    expect(out.result.stats).toMatchObject({ ...stats, creditedFallbacks: 1 });
    expect(JSON.stringify(first)).toBe(before);
  });

  it('also fills a heading that has no entry in the result at all, and keeps candidates already stored for it', () => {
    const first = result({ 가: ['https://img.example/c.jpg'] });
    const spare = { url: 'https://img.example/spare.jpg', sourceName: 'naver', query: 'q' };
    const out = applyCreditedFallback({ ...first, candidates: { ...first.candidates, 나: [spare] } }, sinkOf({ 나: [entry('n1')] }), ['가', '나']);
    expect(out.result.images['나']).toEqual(['https://img.example/n1.jpg']);
    expect(out.result.candidates['나'].map((c) => c.url)).toEqual(['https://img.example/spare.jpg', 'https://img.example/n1.jpg']);
  });

  it('never touches a heading that already has a clean photo', () => {
    const first = result({ 가: ['https://img.example/clean.jpg'] });
    const out = applyCreditedFallback(first, sinkOf({ 가: [entry('g1')] }), ['가']);
    expect(out.count).toBe(0);
    expect(out.result).toBe(first);
  });

  it('does nothing without a sink or with an empty one (the free caption route leaves it empty)', () => {
    const first = result({ 가: [] });
    expect(applyCreditedFallback(first, undefined, ['가']).result).toBe(first);
    expect(applyCreditedFallback(first, createCreditedFallbackSink(), ['가'])).toEqual({ result: first, count: 0, headings: [] });
    expect(first.stats).not.toHaveProperty('creditedFallbacks');
  });

  it('skips risky publishers (image host or source page) and takes the next best; all risky leaves the heading empty', () => {
    const risky = [
      entry('a', { url: 'https://image.chosun.com/a.jpg', relevanceScore: 99 }),
      entry('b', { pageUrl: 'https://www.joongang.co.kr/article/1', relevanceScore: 98 }),
      entry('c', { pageUrl: 'https://imnews.imbc.com/n/1', relevanceScore: 97 }),
    ];
    const ok = applyCreditedFallback(result({ 가: [] }), sinkOf({ 가: [...risky, entry('fine', { relevanceScore: 10 })] }), ['가']);
    expect(ok.result.images['가']).toEqual(['https://img.example/fine.jpg']);
    const none = applyCreditedFallback(result({ 가: [] }), sinkOf({ 가: risky }), ['가']);
    expect(none.count).toBe(0);
    expect(none.result.images['가']).toEqual([]);
  });

  it('needs an http(s) source page to credit', () => {
    const out = applyCreditedFallback(result({ 가: [] }), sinkOf({ 가: [
      entry('nopage', { pageUrl: null, relevanceScore: 99 }),
      entry('file', { pageUrl: 'file:///C:/x.html', relevanceScore: 98 }),
      entry('js', { pageUrl: 'javascript:alert(1)', relevanceScore: 97 }),
      entry('good', { relevanceScore: 5 }),
    ] }), ['가']);
    expect(out.result.images['가']).toEqual(['https://img.example/good.jpg']);
  });

  it('skips an address already placed anywhere in this result, including another heading', () => {
    const out = applyCreditedFallback(result({ 가: ['https://img.example/taken.jpg'], 나: [] }),
      sinkOf({ 나: [entry('taken', { relevanceScore: 99 }), entry('free', { relevanceScore: 1 })] }), ['가', '나']);
    expect(out.result.images['나']).toEqual(['https://img.example/free.jpg']);
  });

  it('picks by relevance first, then quality; a missing score ranks last; stable on ties', () => {
    const pick = (entries: OverlayOnlyEntry[]) => applyCreditedFallback(result({ 가: [] }), sinkOf({ 가: entries }), ['가']).result.images['가'][0];
    expect(pick([entry('low', { relevanceScore: 70, qualityScore: 99 }), entry('high', { relevanceScore: 90, qualityScore: 10 })])).toBe('https://img.example/high.jpg');
    expect(pick([entry('q1', { relevanceScore: 90, qualityScore: 40 }), entry('q2', { relevanceScore: 90, qualityScore: 60 })])).toBe('https://img.example/q2.jpg');
    expect(pick([entry('none', { relevanceScore: undefined, qualityScore: undefined }), entry('some', { relevanceScore: 0, qualityScore: 0 })])).toBe('https://img.example/some.jpg');
    expect(pick([entry('first'), entry('second')])).toBe('https://img.example/first.jpg');
  });

  it('gives each heading at most one photo and never the same address to two headings', () => {
    const shared = entry('shared', { relevanceScore: 95 });
    const out = applyCreditedFallback(result({ 가: [], 나: [] }), sinkOf({
      가: [shared, entry('g2', { relevanceScore: 50 })], 나: [shared, entry('n2', { relevanceScore: 40 })],
    }), ['가', '나']);
    expect(out.result.images).toEqual({ 가: ['https://img.example/shared.jpg'], 나: ['https://img.example/n2.jpg'] });
    expect(out.count).toBe(2);
    expect(out.result.stats).toMatchObject({ creditedFallbacks: 2 });
  });

  it('skips a re-posted copy (near-identical hash) of a placed photo or of another heading\'s pick; a missing hash blocks nothing', () => {
    const placedHash = 0b1010n;
    const out = applyCreditedFallback(result({ 가: ['https://img.example/c.jpg'], 나: [], 다: [] }), sinkOf({
      나: [entry('copy', { dhash: placedHash ^ 0b111n, relevanceScore: 99 }), entry('picked', { dhash: 0xffffffffffff0000n, relevanceScore: 50 })],
      다: [entry('repost', { dhash: 0xffffffffffff0001n, relevanceScore: 99 }), entry('nohash', { relevanceScore: 5 })],
    }), HEADINGS, [placedHash]);
    expect(out.result.images['나']).toEqual(['https://img.example/picked.jpg']);
    expect(out.result.images['다']).toEqual(['https://img.example/nohash.jpg']);
  });

  it('matches the sink key by the trimmed heading', () => {
    const out = applyCreditedFallback(result({ ' 나 ': [] }), sinkOf({ 나: [entry('n1')] }), [' 나 ']);
    expect(out.result.images[' 나 ']).toEqual(['https://img.example/n1.jpg']);
  });
});

describe('the placed photo gets a source line', () => {
  it('buildIssueCollectSources names the publisher of the credited photo (site name, else host)', async () => {
    const out = applyCreditedFallback(result({ 가: [] }), sinkOf({ 가: [entry('n1', { pageUrl: 'https://www.example-news.com/view/1' })] }), ['가']).result;
    expect(await buildIssueCollectSources(out.images, out.candidates, async () => '예시뉴스'))
      .toEqual({ 'https://img.example/n1.jpg': { sourceUrl: 'https://www.example-news.com/view/1', caption: '출처: 예시뉴스' } });
    expect(await buildIssueCollectSources(out.images, out.candidates, async () => undefined))
      .toEqual({ 'https://img.example/n1.jpg': { sourceUrl: 'https://www.example-news.com/view/1', caption: '출처: example-news.com' } });
  });
});
