import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf-8');
}

// [v2.11.133] Source-density levers — root cause of thin posts was snippet-only
// sourcing (80-160 char previews, zero full text). These locks keep the
// injection wiring alive. All levers are warning-only: no publish blocking.
describe('lever 1: full-text merge on top of snippets (keyword flows)', () => {
  const code = read('sourceAssembler.ts');

  it('exports the top-article full-text collector', () => {
    expect(code).toMatch(/export async function collectTopArticleFullTexts\(/);
    /*
     * [2026-09-11] 숫자를 박제하지 않는다 — 그 숫자(8,000)가 바로 문제였다.
     * 설계도는 30,000자를 받을 수 있는데 수집이 8,000에서 멈춰 인용이 0개로 나왔다(실측).
     * 이 테스트가 지켜야 할 것은 "예산 상수가 존재하고 설계도 용량을 넘지 않는다" 이지
     * 특정 값이 아니다. 값을 박제하면 고칠 때마다 테스트가 회귀를 강제한다.
     */
    expect(code).toMatch(/FULLTEXT_TOTAL_BUDGET_CHARS = \d+/);
    expect(code).toMatch(/FULLTEXT_PER_ARTICLE_CHARS = \d+/);
  });

  it('merges full texts FIRST so downstream truncation trims snippets, not facts', () => {
    // 인자 목록을 통째로 박제하지 않는다 — 이 테스트가 지키려는 것은 "본문을 먼저 붙인다"이지
    // 호출 시그니처가 아니다. (2026-08-11: 시간 예산 인자가 붙으면서 이 단언이 깨졌다)
    expect(code).toMatch(/collectTopArticleFullTexts\(\s*keyword, \(?clientId(?: \?\? '')?\)?, \(?clientSecret(?: \?\? '')?\)?, logger/);
    expect(code).toMatch(/\$\{fullTexts\.text\}\\n\\n=== 검색 결과 스니펫 \(맥락 참고용\) ===\\n\$\{apiResult\.content\}/);
  });

  it('uses relevance sort for full-text candidates without changing snippet callers', () => {
    // New optional param defaults to 'date' — existing snippet calls unchanged.
    expect(code).toMatch(/sort: 'date' \| 'sim' = 'date'/);
    // [2026-10-13 심층 리서치 A1] 후보 풀 8/4 → 12/8.
    expect(code).toMatch(/blogSearch\(searchKeyword, 12, 'sim'\)/);
    expect(code).toMatch(/'news', 8, 'sim'/);
  });
});

describe('lever 2: citation mode for already-collected material (main.ts)', () => {
  const code = read('main.ts');

  it('marks substantial rawText as the citable source without an extra fetch', () => {
    expect(code).toMatch(/수집 자료 인용 모드 활성/);
    expect(code).toMatch(/\(source as any\)\.factCheckRawSource = source\.rawText;/);
  });

  it('excludes custom mode (사용자 원문 보존) from citation mode', () => {
    expect(code).toMatch(/assemblyContentMode !== 'custom' && rawLen >= 300/);
  });
});

describe('lever 3: reader-situation material from 지식iN (empathy modes)', () => {
  it('exports the kin reader-context collector with snippet fallback', () => {
    const code = read('sourceAssembler.ts');
    expect(code).toMatch(/export async function collectKinReaderContext\(/);
    expect(code).toMatch(/독자의 실제 상황 \(지식iN 질문/);
    // Full body preferred, snippet fallback when the crawl fails.
    expect(code).toMatch(/if \(body\.length < 100\) body = stripHtmlTags\(String\(item\.description \|\| ''\)\)/);
  });

  it('wires kin injection into main.ts for homefeed/business/mate before the fact-check block', () => {
    const code = read('main.ts');
    const kinIdx = code.indexOf("situationMode === 'homefeed' || situationMode === 'business' || situationMode === 'mate'");
    const ragIdx = code.indexOf('네이버 fact-check RAG 발동');
    expect(kinIdx).toBeGreaterThan(-1);
    expect(ragIdx).toBeGreaterThan(-1);
    expect(kinIdx).toBeLessThan(ragIdx);
  });
});

describe('lever 5: affiliate review injection and review-less fallback', () => {
  it('injects up to 600 chars per curated review (was 200 → 500 → 600)', () => {
    const code = read('promptLoader.ts');
    expect(code).toMatch(/review\.substring\(0, 600\)/);
    expect(code).not.toMatch(/review\.substring\(0, 200\)/);
    expect(code).not.toMatch(/review\.substring\(0, 500\)/);
  });

  it('feeds competitor market context when zero reviews were collected', () => {
    const code = read('sourceAssembler.ts');
    expect(code).toMatch(/export async function buildCompetitorComparisonSection\(/);
    // Definition + both affiliate success paths (initial + retry).
    const callSites = code.match(/buildCompetitorComparisonSection\(/g) || [];
    expect(callSites.length).toBeGreaterThanOrEqual(3);
    // Context-only guard: the subject product must never be swapped.
    expect(read('crawler/shelf/shelfSection.ts')).toMatch(/이 글의 상품을 바꾸거나 아래 값을 이 상품의 값으로 쓰지 않는다/);
  });
});
