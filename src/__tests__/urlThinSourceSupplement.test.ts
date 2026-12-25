/**
 * [v2.11.136] supplemented a URL source only when it was thin (500-1500 chars).
 * [v2.11.450] the owner asked for related material behind every link. What must not change is
 * the intent behind the old locks: the original stays first and no different story slips in.
 * Blog links (formerly excluded) now take news only, sharing two proper nouns with the original.
 */
import { describe, expect, it, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

import { isCommerceLink, supplementLinkSource } from '../crawler/textResearch/linkSupplement';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf-8');
const ORIGINAL = '개그맨 허경환이 결혼 소식을 알렸다. 허경환의 소속사는 결혼 준비 중이라고 했다. '
  .repeat(45);
const doc = (title: string, body: string) => ({
  id: 'S01', title, sourceType: 'news' as const, url: `https://n/${title}`, dateStatus: 'UNKNOWN_DATE' as const, body, sourceTier: 'NEWS' as const,
});
const bundle = (items: ReadonlyArray<[string, string]>) => ({
  text: `=== 사실 자료 ===\n${items.map(([t, b], i) => `[자료 ${i + 1} — ${t}]\n${b}`).join('\n\n')}`,
  count: items.length,
  urls: items.map(([t]) => `https://n/${t}`),
  documents: items.map(([t, b]) => doc(t, b)),
});
const RELATED: [string, string] = ['허경환 결혼', '허경환이 결혼 상대를 직접 소개했다. 예식은 가을이라고 했다.'];
const OTHER: [string, string] = ['박민수 결혼', '박민수가 결혼을 발표했다. 소속사도 인정했다.'];
const silent = (): void => {};

function run(url: string, articles = bundle([RELATED, OTHER]), videos = [doc('허경환 영상', '허경환이 결혼 이야기를 했다.')]) {
  const collectArticles = vi.fn(async () => articles);
  const collectTranscripts = vi.fn(async () => videos);
  const result = supplementLinkSource({
    title: '허경환, 결혼 발표', body: ORIGINAL, urls: [url], keywords: [], collectArticles, collectTranscripts, logger: silent,
  });
  return { result, collectArticles, collectTranscripts };
}

describe('link supplement', () => {
  it('adds related news and videos to a news link of any length, without the other story', async () => {
    const { result, collectArticles } = run('https://news.example.com/a');
    const { text, count } = await result;
    expect(ORIGINAL.length).toBeGreaterThan(1500);
    expect(text).toContain('--- 참고 자료 (관련 글 2건) ---');
    expect(text).toContain('[자료 2 — 허경환 영상]');
    expect(text).not.toContain('박민수');
    expect(count).toBe(2);
    expect(collectArticles.mock.calls[0]).toMatchObject(['허경환 결혼 발표', { newsOnly: false, excludeUrls: ['https://news.example.com/a'] }]);
  });

  it('takes the subject from the search words, not from the quoted headline phrase', async () => {
    const result = await supplementLinkSource({
      title: '“이제는 혼자가 아니다” 허경환, 결혼 발표', body: `${ORIGINAL} 혼자 지내던 때와 다르다. 혼자가 아니다.`,
      urls: ['https://x.com/a'], keywords: [], logger: silent,
      collectArticles: async () => bundle([RELATED]), collectTranscripts: async () => [],
    });
    expect(result.count).toBe(1);
  });

  it('a Naver blog link takes news only', async () => {
    const { result, collectArticles, collectTranscripts } = run('https://blog.naver.com/me/1');
    expect((await result).count).toBe(1);
    expect(collectArticles.mock.calls[0]).toMatchObject(['허경환 결혼 발표', { newsOnly: true }]);
    expect(collectTranscripts).not.toHaveBeenCalled();
  });

  it('drops material sharing only one proper noun', async () => {
    const one: [string, string] = ['허경환 근황', '허경환이 새 예능에 나온다.'];
    expect((await run('https://blog.naver.com/me/1', bundle([one])).result).text).toBe('');
  });

  it('stays within three times the original or 12,000 characters', async () => {
    const many = Array.from({ length: 12 }, (_, i): [string, string] => [`허경환 ${i}`, `허경환 결혼 ${'가'.repeat(3000)}`]);
    const { result } = run('https://news.example.com/a', bundle(many));
    expect((await result).text.length).toBeLessThanOrEqual(Math.max(ORIGINAL.length * 3, 24000) + 300);
  });

  it('survives a failing search', async () => {
    const result = await supplementLinkSource({
      title: '허경환, 결혼 발표', body: ORIGINAL, urls: ['https://x.com/a'], keywords: [], logger: silent,
      collectArticles: async () => { throw new Error('down'); }, collectTranscripts: async () => { throw new Error('down'); },
    });
    expect(result).toEqual({ text: '', count: 0 });
  });

  it('knows commerce links', () => {
    expect(isCommerceLink('https://www.coupang.com/vp/1')).toBe(true);
    expect(isCommerceLink('https://news.example.com/a')).toBe(false);
  });
});

describe('wiring', () => {
  const src = read('sourceAssembler.ts');

  it('excludes business, custom, store and commerce links', () => {
    expect(src).toMatch(/contentModeForSupplement !== 'business' && contentModeForSupplement !== 'custom'/);
    expect(src).toMatch(/hasSupplementableUrl = mayResearch && !shoppingEvidence && !isNaverStoreUrl && !urlPatterns\.some\(isCommerceLink\)/);
  });

  it('puts the original first and continues with it when the supplement fails', () => {
    expect(src).toContain('baseBody = `${originalBody}\\n\\n${supplement.text}`');
    expect(src).toMatch(/링크 보강\] 실패[\s\S]{0,40}원본으로 진행/);
  });

  it('both store paths add same-product material', () => {
    expect((src.match(/await withProductResearch\(retrySource/g) || []).length).toBe(2);
    expect(src).toContain('await withProductResearch(source,');
  });
});
