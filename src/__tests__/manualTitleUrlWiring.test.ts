// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readManualTitleOverrideForContent } from '../renderer/modules/contentGeneration';
import { readManualTitleOverrideForPublish } from '../renderer/modules/publishingHandlers';
import { fullAutoStopResumeStart } from '../renderer/modules/fullAutoStopResume';
import { applyManualTitleOverride, normalizeManualTitleOverride } from '../contentManualTitlePolicy';
import { generateWithHomefeedReview } from '../content/homefeedTitleReview';
import { generateReviewedDailyHomefeedArticle } from '../main/services/dailyEditorialPipeline';

/**
 * [2026-12-08 사용자 신고] "URL로 생성할 때 원하는 제목을 넣어도 적용이 안 됩니다."
 *
 * 뿌리: URL 탭의 「원하는 제목으로 사용」 칸(#shopping-connect-manual-title)을 읽는 함수가 쇼핑커넥트
 * 모드일 때만 그 칸을 읽었다. 다른 id(#unified-manual-title)는 화면에 없는 죽은 id 라 홈판 · SEO 등에서는
 * 늘 undefined → IPC 에 제목이 실리지 않았다.
 *
 * 조건을 그냥 풀면 안 된다: 칸 값은 화면에 남아서 키워드 생성 · 연속 발행의 모든 글에 같은 제목이 붙는다.
 * 그래서 "URL 탭에서 누른 생성"만 fromUrlTab=true 로 읽는다. 이 파일은 그 경계를 잠근다.
 */
const read = (path: string): string => readFileSync(resolve(__dirname, '..', path), 'utf8');
const contentGeneration = read('renderer/modules/contentGeneration.ts');
const handlers = read('renderer/modules/publishingHandlers.ts');
const stopResume = read('renderer/modules/fullAutoStopResume.ts');
const mainSource = read('main.ts');

/** Boolean match so a failing source assertion prints a short message, not a whole multi-thousand-line file. */
const has = (source: string, pattern: RegExp): boolean => pattern.test(source);

/** Arguments (top-level split) of every call to `name(`; declarations (`function name(`) are skipped. */
function callArgs(source: string, name: string): string[][] {
  const calls: string[][] = [];
  const pattern = new RegExp(`\\b${name}\\(`, 'g');
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    if (/function\s*$/.test(source.slice(Math.max(0, match.index - 12), match.index))) continue;
    const args: string[] = [];
    let depth = 1;
    let current = '';
    let quote = '';
    for (let i = match.index + match[0].length; i < source.length; i++) {
      const ch = source[i];
      if (quote) {
        current += ch;
        if (ch === quote && source[i - 1] !== '\\') quote = '';
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') { quote = ch; current += ch; continue; }
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) { depth--; if (depth === 0) break; }
      if (ch === ',' && depth === 1) { args.push(current.trim()); current = ''; continue; }
      current += ch;
    }
    if (current.trim()) args.push(current.trim());
    calls.push(args);
  }
  return calls;
}

/** Text of one top-level function: from its header to the next top-level function declaration. */
function functionBody(source: string, header: string): string {
  const start = source.indexOf(header);
  expect(start, `${header} not found`).toBeGreaterThan(-1);
  const rest = source.slice(start + header.length);
  const next = rest.search(/\r?\n(?:export\s+)?(?:async\s+)?function\s/);
  return source.slice(start, next === -1 ? undefined : start + header.length + next);
}

function rendererSourceFiles(): string[] {
  return (readdirSync(resolve(__dirname, '../renderer'), { recursive: true }) as string[])
    .map((file) => file.replace(/\\/g, '/'))
    .filter((file) => file.endsWith('.ts') && !file.includes('.bak'))
    .map((file) => `renderer/${file}`);
}

const USER_TITLE = '  내가 정한 제목 그대로  ';
type Reader = (contentMode?: string, fromUrlTab?: boolean) => string | undefined;

describe('원하는 제목 칸 읽기: URL 탭에서 누른 생성에만 모든 모드에서 읽는다', () => {
  let shoppingActive = false;
  beforeEach(() => {
    shoppingActive = false;
    vi.stubGlobal('isShoppingConnectModeActive', () => shoppingActive);
    document.body.innerHTML = '<input id="shopping-connect-manual-title">';
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });
  const type = (value: string) => { (document.getElementById('shopping-connect-manual-title') as HTMLInputElement).value = value; };

  describe.each([
    ['contentGeneration.readManualTitleOverrideForContent', readManualTitleOverrideForContent as Reader],
    ['publishingHandlers.readManualTitleOverrideForPublish', readManualTitleOverrideForPublish as Reader],
  ])('%s', (_label, read) => {
    it.each(['homefeed', 'seo', 'custom', 'business', 'mate', undefined])('URL 탭(fromUrlTab=true) + 모드 %s → 입력한 제목(앞뒤 공백만 제거)', (mode) => {
      type(USER_TITLE);
      expect(read(mode, true)).toBe('내가 정한 제목 그대로');
    });

    it.each(['homefeed', 'seo', 'custom', 'business', 'mate', undefined])('URL 탭이 아니면(키워드 · 연속 발행 · 다중 계정) 모드 %s 에서 칸 값이 새지 않는다', (mode) => {
      type(USER_TITLE);
      expect(read(mode)).toBeUndefined();
      expect(read(mode, false)).toBeUndefined();
    });

    it('쇼핑커넥트(affiliate) 모드는 지금처럼 URL 탭이 아니어도 읽는다', () => {
      type(USER_TITLE);
      expect(read('affiliate', false)).toBe('내가 정한 제목 그대로');
      shoppingActive = true;
      expect(read('seo', false)).toBe('내가 정한 제목 그대로');
    });

    it('칸이 비었거나 공백뿐이면 URL 탭이어도 undefined', () => {
      type('   ');
      expect(read('homefeed', true)).toBeUndefined();
      type('');
      expect(read('homefeed', true)).toBeUndefined();
    });

    it('120자를 넘으면 120자까지만 쓰고 그 안의 글자는 바꾸지 않는다', () => {
      type(`${'가'.repeat(100)}  ${'나'.repeat(40)}`);
      const value = read('homefeed', true) as string;
      expect(value).toHaveLength(120);
      expect(value.startsWith(`${'가'.repeat(100)}  `)).toBe(true);
    });
  });
});

describe('URL 탭 호출부가 true 를 넘기고, 다른 입구는 넘기지 않는다', () => {
  it('URL 생성 버튼(renderer.ts)이 7번째 인자 true 를 넘긴다', () => {
    const calls = callArgs(read('renderer/renderer.ts'), 'generateContentFromUrl');
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('urls[0]');
    expect(calls[0]).toHaveLength(7);
    expect(calls[0][6]).toBe('true');
  });

  it('풀오토 발행(publishingHandlers.ts)의 URL 호출이 true 를 넘기고 suppressModal 은 그대로 true', () => {
    const calls = callArgs(handlers, 'generateContentFromUrl');
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('urls[0]');
    expect(calls[0][3]).toBe('true');
    expect(calls[0]).toHaveLength(7);
    expect(calls[0][6]).toBe('true');
    // The declared signature must accept the new argument (bundle-scope declare).
    expect(has(handlers, /declare function generateContentFromUrl\([^)]*useUrlTabTitle\?: boolean\)/), 'declare signature').toBe(true);
  });

  it('URL 탭 말고는 어떤 렌더러 파일도 generateContentFromUrl 에 7번째 인자를 넘기지 않는다 (연속 발행 포함)', () => {
    const flagged = rendererSourceFiles()
      .filter((file) => callArgs(read(file), 'generateContentFromUrl').some((args) => args.length >= 7))
      .sort();
    expect(flagged).toEqual(['renderer/modules/publishingHandlers.ts', 'renderer/renderer.ts']);
  });

  it('generateContentFromUrl 이 새 인자를 받아 읽기 함수에 넘긴다', () => {
    expect(has(contentGeneration, /export async function generateContentFromUrl\([\s\S]{0,400}useUrlTabTitle\?: boolean/), 'parameter').toBe(true);
    const body = functionBody(contentGeneration, 'export async function generateContentFromUrl(');
    expect(callArgs(body, 'readManualTitleOverrideForContent')).toEqual([['contentMode', 'useUrlTabTitle']]);
  });

  it('키워드 생성(generateContentFromKeywords)은 읽기 함수에 URL 탭 표시를 넘기지 않는다', () => {
    const body = functionBody(contentGeneration, 'export async function generateContentFromKeywords(');
    expect(callArgs(body, 'readManualTitleOverrideForContent')).toEqual([['contentMode']]);
    expect(has(body, /useUrlTabTitle/), 'keyword path must not know the URL-tab flag').toBe(false);
  });

  it('풀오토 발행 단추의 제목 읽기는 URL 이 있을 때만 URL 탭으로 본다', () => {
    expect(callArgs(handlers, 'readManualTitleOverrideForPublish'))
      .toEqual([['resolvedContentModeForPublish', 'urls.length > 0']]);
  });

  it('읽기 함수 두 곳이 옛 한 인자 시그니처와 옛 조건식으로 돌아가지 않는다', () => {
    for (const [source, name] of [[contentGeneration, 'readManualTitleOverrideForContent'], [handlers, 'readManualTitleOverrideForPublish']] as const) {
      expect(has(source, new RegExp(`function ${name}\\(contentMode\\?: string\\)`)), `${name}: old one-argument signature`).toBe(false);
      expect(has(source, /const isAffiliate = String\(contentMode \|\| ''\)\.trim\(\) === 'affiliate' \|\| isShoppingConnectModeActive\(\);/), `${name}: old condition`).toBe(false);
      expect(functionBody(source, `export function ${name}(`)).toMatch(/fromUrlTab \|\| String\(contentMode \|\| ''\)\.trim\(\) === 'affiliate' \|\| isShoppingConnectModeActive\(\)/);
    }
  });
});

describe('제목이 쓰였을 때 화면 기록에 한 줄 남긴다', () => {
  it('generateContentFromUrl 이 입력한 제목을 쓸 때만 appendLog 로 알린다', () => {
    const body = functionBody(contentGeneration, 'export async function generateContentFromUrl(');
    expect(has(body, /if \(manualTitleOverride\) appendLog\(`📌 입력한 제목으로 고정합니다: \$\{manualTitleOverride\}`\);/), 'log line').toBe(true);
  });
});

describe('풀오토 이어하기: 캐시 키의 제목이 발행 단추와 같은 규칙으로 읽힌다', () => {
  const saved: Array<Record<string, unknown>> = [];
  beforeEach(() => {
    saved.length = 0;
    vi.stubGlobal('saveFullAutoContentRetryCache', (formData: Record<string, unknown>) => { saved.push(formData); });
    vi.stubGlobal('getUnifiedUrls', () => Array.from(document.querySelectorAll('.unified-url-input'))
      .map((field) => (field as HTMLInputElement).value.trim()).filter(Boolean));
    vi.stubGlobal('UnifiedDOMCache', { getGenerator: () => 'gemini', getToneStyle: () => 'friendly', getRealCategoryName: () => '생활' });
    vi.stubGlobal('isShoppingConnectModeActive', () => false);
    vi.stubGlobal('readManualTitleOverrideForPublish', readManualTitleOverrideForPublish);
    vi.stubGlobal('appendLog', () => undefined);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const screen = (url: string) => {
    document.body.innerHTML = `<input id="unified-content-mode" value="homefeed"><input id="unified-keywords"><input id="unified-title">
      <input id="shopping-connect-manual-title" value="내가 정한 제목 그대로">
      <div id="unified-url-fields-container"><input class="unified-url-input" value="${url}"></div>
      <button id="full-auto-publish-btn"></button>`;
    const button = document.getElementById('full-auto-publish-btn') as HTMLButtonElement;
    button.addEventListener('click', () => button.setAttribute('disabled', ''));
  };
  const record = (urls: string[], keywords: string) => ({
    kind: 'full-auto', id: 'run-1', ledger: [],
    resumeData: { urls, keywords, title: '', manualTitleOverride: '', contentMode: 'homefeed', toneStyle: '', categoryName: '', affiliateLink: '' },
    article: { selectedTitle: '써 둔 글', headings: [{ title: '소제목' }], bodyPlain: '본문' },
  });

  it('홈판 + URL 이 있으면 제목이 캐시 키에 실린다 (빠지면 이어하기에서 글을 다시 쓴다)', async () => {
    screen('https://news.example.com/a');
    expect(await fullAutoStopResumeStart(record(['https://news.example.com/a'], ''))).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0].contentMode).toBe('homefeed');
    expect(saved[0].manualTitleOverride).toBe('내가 정한 제목 그대로');
  });

  it('홈판 + URL 이 없으면(키워드 글) 칸에 남은 제목이 캐시 키에 새지 않는다', async () => {
    screen('');
    expect(await fullAutoStopResumeStart(record([], '겨울 난방비'))).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0].manualTitleOverride).toBeUndefined();
  });

  it('declare 시그니처와 호출이 URL 유무를 넘긴다', () => {
    expect(has(stopResume, /declare function readManualTitleOverrideForPublish\(contentMode\?: string, fromUrlTab\?: boolean\)/), 'declare signature').toBe(true);
    expect(callArgs(stopResume, 'readManualTitleOverrideForPublish')).toEqual([['contentMode', 'urls.length > 0']]);
  });
});

describe('main.ts: 사용자가 쓴 제목은 뒤 단계(finalize)와 같은 규칙으로 정규화해서 고정한다', () => {
  const typed = '겨울  난방비\t아끼는 법';
  const rawText = '촬영하는 날이면 직접 집 앞으로 데리러 왔다고 말했습니다. 두 배우는 30년 우정을 이어왔습니다.';
  // Stand-in for finalizeStructuredContent: the real policy function applies the (normalized) manual title.
  const finalize = async (source: { manualTitleOverride?: string }) => {
    const content = applyManualTitleOverride({ selectedTitle: 'AI 제목' } as { selectedTitle: string }, source.manualTitleOverride);
    return { selectedTitle: content.selectedTitle, bodyPlain: `${content.selectedTitle} 본문입니다.` };
  };
  const stubs = { createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }), review: vi.fn(), validate: vi.fn(async () => ({})) };

  it('재현: 공백만 자른 제목(옛 main.ts)은 홈판 제목 고정 비교에서 DAILY_TITLE_LOCK_MISMATCH 로 실패한다', async () => {
    const oldMainValue = typed.trim().slice(0, 120);
    expect(normalizeManualTitleOverride(oldMainValue)).not.toBe(oldMainValue);
    await expect(generateReviewedDailyHomefeedArticle({ source: { rawText, manualTitleOverride: oldMainValue } }, {
      generate: finalize, review: vi.fn(), validate: async () => ({}),
    })).rejects.toThrow('DAILY_TITLE_LOCK_MISMATCH');
    await expect(generateWithHomefeedReview({
      contentMode: 'homefeed', source: { rawText, manualTitleOverride: oldMainValue }, generate: finalize, ...stubs,
    })).rejects.toThrow('DAILY_TITLE_LOCK_MISMATCH');
  });

  it('정규화한 제목을 넘기면 같은 경로가 통과하고 제목이 그대로 남는다', async () => {
    const result = await generateWithHomefeedReview({
      contentMode: 'homefeed', source: { rawText, manualTitleOverride: normalizeManualTitleOverride(typed) }, generate: finalize, ...stubs,
    });
    expect(result.article.selectedTitle).toBe('겨울 난방비 아끼는 법');
    expect(stubs.review).not.toHaveBeenCalled();
  });

  it('main.ts 의 generateStructuredContent 가 normalizeManualTitleOverride 로 고정하고 공백만 자르는 옛 코드로 돌아가지 않는다', () => {
    // Only the handler's own block is asserted (a failure must not dump the 11k-line file).
    const at = mainSource.indexOf('(payload.assembly as any).manualTitleOverride');
    expect(at).toBeGreaterThan(-1);
    const block = mainSource.slice(Math.max(0, at - 80), at + 420);
    expect(block).toMatch(/const manualTitleOverride = normalizeManualTitleOverride\(\(payload\.assembly as any\)\.manualTitleOverride\);/);
    expect(block).not.toMatch(/String\(\(payload\.assembly as any\)\.manualTitleOverride \|\| ''\)\.trim\(\)/);
    expect(block).not.toMatch(/source\.manualTitleOverride = manualTitleOverride\.slice\(0, 120\)/);
  });
});
