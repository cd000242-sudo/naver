// The words the first page is looked up with (2027-01-01): a title in the keyword's place has no first page.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import type { SerpProbeReport } from '../analytics/serpProbe';
import type { StructuredContent } from '../contentGenerator';
import { runRivalRewrite } from '../content/rivalRewrite/runRivalRewrite';
import { subjectPhrases, wordsForFirstPage } from '../content/rivalRewrite/rivalWords';

const title = '작은 모터만 바꿨는데 윗급보다 비싸진 한빛카, 3,120만원이라고?';
const text = '한빛카 가격표가 나왔습니다. 한빛카는 모터를 바꾼 대신 값이 올랐습니다. 모터 차이를 빼면 한빛카 윗급과 장비가 같습니다. 한빛카를 살 사람은 이 값부터 봅니다.';
const head = '작은 모터만 바꿨는데 윗급보다 비싸진 한빛카';
/** Naver as it answered that day: nothing for the sentence, a full page for the subject. */
const naver = (pages: Record<string, number>) => vi.fn(async (words: string) => Array.from({ length: pages[words] ?? 0 }, (_v, i) => `${words} ${i}`));

describe('첫 화면을 찾는 말', () => {
  it('제목에서 본문이 되풀이하는 낱말을 제목 순서대로 고른다', () => {
    expect(subjectPhrases({ title, text })).toEqual(['모터 한빛카', '한빛카']);
  });

  it('제목 문장에 글이 없으면 글의 주인공으로 다시 찾는다', async () => {
    const titlesFor = naver({ '모터 한빛카': 10 });
    expect(await wordsForFirstPage(head, { title, text }, titlesFor)).toBe('모터 한빛카');
    expect(titlesFor.mock.calls.map(([words]) => words)).toEqual([head, '모터 한빛카']);
  });

  it('한두 편뿐이면 첫 화면으로 치지 않고, 두 낱말도 모자라면 하나로 찾는다', async () => {
    expect(await wordsForFirstPage(head, { title, text }, naver({ [head]: 2, '모터 한빛카': 1, 한빛카: 10 }))).toBe('한빛카');
  });

  it('넣은 키워드로 글이 나오면 그대로 쓰고 더 찾지 않는다', async () => {
    const titlesFor = naver({ '한빛카 가격': 10 });
    expect(await wordsForFirstPage(' 한빛카 가격 ', { title, text }, titlesFor)).toBe('한빛카 가격');
    expect(titlesFor).toHaveBeenCalledTimes(1);
  });

  it('키워드가 없으면 주인공으로 찾고, 어디에도 글이 없으면 넣은 말을 돌려준다', async () => {
    expect(await wordsForFirstPage('', { title, text }, naver({ '모터 한빛카': 10 }))).toBe('모터 한빛카');
    expect(await wordsForFirstPage(head, { title, text }, naver({}))).toBe(head);
  });
});

describe('견줄 글이 없을 때의 말', () => {
  const content = { selectedTitle: title, introduction: text, headings: [{ title: '값', content: text }], conclusion: text, bodyPlain: text, hashtags: [] } as unknown as StructuredContent;
  const report = (posts: SerpProbeReport['posts']): SerpProbeReport => ({ keyword: head, mode: 'homefeed', probedAt: '', itemCount: posts.length, successCount: 0, posts, baseline: null });
  const run = (posts: SerpProbeReport['posts']) => runRivalRewrite({
    content, mode: 'homefeed', keyword: head, report: report(posts), source: null, today: '2027년 1월 1일', subscription: true, ask: async () => '', log: () => undefined,
  });
  const closed = { item: { title: '한빛카', link: '', description: '', bloggername: '', bloggerlink: '', postdate: '' }, body: '', bodyLength: 0, evaluation: null, fetchError: 'timeout' };

  it('글이 없는 것과 글을 못 연 것을 나눠서 말한다', async () => {
    await expect(run([])).rejects.toThrow(`찾아본 말은 「${head}」입니다`);
    await expect(run([closed])).rejects.toThrow('첫 화면의 글을 열지 못했습니다');
  });
});

describe('짧은 질문은 짧게 묻는다', () => {
  const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
  const main = read('../main.ts');
  const handler = main.slice(main.indexOf("ipcMain.handle('automation:generateContent'"), main.indexOf("ipcMain.handle('apiKey:validate'"));
  const generator = read('../contentGenerator.ts');

  it('키워드 한 줄을 묻는 길이 글 한 편을 쓰지 않는다', () => {
    expect(handler).toContain("resolveSelectedEngineRoute(provider, config, { tier: 'utility' })");
    expect(handler).not.toMatch(/generateBlogContent\(|generateStructuredContent\w*\(/);
  });

  /** The function as it stands in the screen's code, with the engine and the check box played. */
  function pickKeyword(raw: string, asTitle: boolean) {
    const screen = read('../renderer/modules/contentGeneration.ts');
    const from = screen.indexOf('export async function normalizeKeywordsForGeneration');
    const code = ts.transpile(screen.slice(from, screen.indexOf('export async function generateContentFromKeywords')).replace('export ', ''), { target: ts.ScriptTarget.ES2022 });
    const generateContent = vi.fn(async (_prompt: string) => ({ success: true, content: '{"primary":"한빛카 모터 가격","keywords":["한빛카 가격표"]}' }));
    const screenWindow = { api: { generateContent }, _keywordTitleOptions: asTitle ? { keyword: raw, useKeywordAsTitle: true } : null };
    const run = new Function('window', 'matchesTypedKeyword', `${code}; return normalizeKeywordsForGeneration('', ${JSON.stringify(raw)});`);
    return { generateContent, result: run(screenWindow, (primary: string, typed: string[]) => typed.includes(primary)) as Promise<{ primaryKeyword: string; keywordList: string[]; primaryFromInput: boolean }> };
  }

  it('제목을 키워드 칸에 넣으면 쉼표가 없어도 검색할 말을 따로 묻는다', async () => {
    for (const raw of [title, '남의 가게 앞에 세운 한빛카가 하루 만에 사라진 까닭']) {
      const { generateContent, result } = pickKeyword(raw, true);
      expect((await result).primaryKeyword).toBe('한빛카 모터 가격');
      expect((await result).primaryFromInput).toBe(false);
      expect(generateContent.mock.calls[0]![0]).toContain('ONE finished article title');
    }
  });

  it('직접 넣은 낱말 목록은 묻지 않고 그대로 쓴다', async () => {
    const { generateContent, result } = pickKeyword('하수구막힘, 싱크대막힘, 변기막힘, 배수구냄새', false);
    expect((await result).keywordList).toEqual(['하수구막힘', '싱크대막힘', '변기막힘', '배수구냄새']);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it('견줄 글이 없으면 평균 0점 카드를 붙이지 않는다', () => {
    expect(generator).toContain('if (_gateResult && _serpReport.baseline)');
    expect(generator).toMatch(/_autoKw = await wordsForFirstPage\(getPrimaryKeywordFromSource\(source\)/);
  });
});
