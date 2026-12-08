/**
 * [2026-12-08] Homefeed body-call prompt carries the strong-hook title rules (one source: homefeedTitleHookRules.ts).
 *
 * Owner: "titles are still bad ... make people unable to help clicking". The body prompt used to say the opposite in a few
 * places ("name and event first, story last", "reveal the twist inside the title"), and the JSON instruction called the
 * base [TITLE] the single source. This locks: the rules reach every homefeed path AFTER the issue-story skeleton, other
 * modes never get them, the old opposite sentences are gone, and the homefeed body call asks for five candidates.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildFullPrompt } from '../promptLoader';
import { buildContentJsonOutputFormat } from '../contentJsonPromptFormat';
import { buildSituationTitleContract } from '../content/situationTitleContract';
import { HOMEFEED_TITLE_HOOK_RULES } from '../content/homefeedTitleHookRules';

const HEAD = '[홈판 제목 — 강후킹 규칙]';
const read = (relative: string): string => readFileSync(resolve(__dirname, '..', relative), 'utf8');
const quiet = <T>(fn: () => T): T => {
  const log = console.log;
  const warn = console.warn;
  console.log = (() => undefined) as never;
  console.warn = (() => undefined) as never;
  try { return fn(); } finally { console.log = log; console.warn = warn; }
};
const countOf = (text: string, needle: string): number => text.split(needle).length - 1;

const jsonFormat = (mode: 'homefeed' | 'seo' | 'affiliate', categoryHint: string): string => buildContentJsonOutputFormat({
  contentMode: mode,
  mode,
  source: { rawText: '원본 본문입니다.', title: '제목 참고', metadata: { keywords: ['테스트 키워드'] }, categoryHint } as never,
  title: '제목 참고',
  rawText: '테스트 원문 '.repeat(50),
  primaryKeyword: '테스트 키워드',
  subKeywords: '',
  minChars: 2000,
});

describe('홈판 시스템 프롬프트 — 강후킹 규칙이 모든 홈판 경로에 실린다', () => {
  it.each([['일상', false], ['연예', true], ['스포츠', true]])('%s: 규칙이 정확히 한 번 실린다', (category) => {
    const prompt = quiet(() => buildFullPrompt('homefeed', category, false, 'friendly'));
    expect(countOf(prompt, HEAD)).toBe(1);
    expect(prompt).toContain(HOMEFEED_TITLE_HOOK_RULES);
  });

  it.each(['연예', '스포츠'])('%s(이슈픽): 이슈픽 골격보다 뒤에 온다 — 나중에 읽힌다', (category) => {
    const prompt = quiet(() => buildFullPrompt('homefeed', category, false, 'friendly'));
    expect(prompt.lastIndexOf('[ISSUE-STORY]')).toBeGreaterThan(-1);
    expect(prompt.indexOf(HEAD)).toBeGreaterThan(prompt.lastIndexOf('[ISSUE-STORY]'));
  });

  it('일상: base [TITLE] 정본과 본문 골격 뒤에 온다', () => {
    const prompt = quiet(() => buildFullPrompt('homefeed', '일상', false, 'friendly'));
    expect(prompt.indexOf(HEAD)).toBeGreaterThan(prompt.indexOf('[TITLE] 제목 — 홈판 제목 정본'));
    expect(prompt.indexOf(HEAD)).toBeGreaterThan(prompt.indexOf('🏠 [홈판 상위노출 본문 원칙'));
  });

  it('seo · affiliate · mate · business 프롬프트에는 붙지 않는다', () => {
    for (const mode of ['seo', 'affiliate', 'mate', 'business'] as const) {
      const prompt = quiet(() => buildFullPrompt(mode, '연예', false, 'friendly'));
      expect(prompt, mode).not.toContain(HEAD);
      expect(prompt, mode).not.toContain('가장 센 재료를 맨 앞에');
    }
  });
});

describe('홈판 JSON 지시 — 정본 문장과 후보 5개', () => {
  it.each(['일상', '연예'])('%s: [TITLE] 과 강후킹 규칙을 따르고, 부딪히면 강후킹 규칙이 우선이다', (category) => {
    const format = jsonFormat('homefeed', category);
    expect(format).toContain('[홈판 제목 — 강후킹 규칙]');
    expect(format).toMatch(/강후킹 규칙[^\n]*우선/);
    expect(format).not.toContain('그곳만 따른다');
  });

  it('홈판이 아닌 모드의 제목 조건 문구는 그대로다', () => {
    const seo = jsonFormat('seo', '일상');
    expect(seo).not.toContain('강후킹');
    expect(seo).toContain('SEO 모드 제목 필수 조건');
  });

  it.each(['일상', '연예'])('%s: 홈판은 titleCandidates 5개를 요구한다', (category) => {
    const format = jsonFormat('homefeed', category);
    for (const n of [1, 2, 3, 4, 5]) expect(format).toContain(`"text": "제목 ${n} (`);
    expect(format).not.toContain('"text": "제목 6 (');
    expect(format).toContain('titleCandidates 5개');
    expect(format).not.toContain('titleCandidates 3개');
  });

  it.each(['seo', 'affiliate'] as const)('%s: 후보는 예전처럼 3개다', (mode) => {
    const format = jsonFormat(mode, '일상');
    for (const n of [1, 2, 3]) expect(format).toContain(`"text": "제목 ${n} (`);
    expect(format).not.toContain('"text": "제목 4 (');
    expect(format).toContain('titleCandidates 3개');
    expect(format).not.toContain('titleCandidates 5개');
  });
});

describe('옛 문장 — 새 규칙과 반대인 것은 남지 않는다', () => {
  const OLD_ORDER = '앞쪽에 이름과 사건, 뒤쪽에 이야기';

  it('base.prompt: 이름과 사건 먼저 · 정체를 제목에서 밝힌다는 문장이 없다', () => {
    const base = read('prompts/homefeed/base.prompt');
    expect(base).not.toContain(OLD_ORDER);
    expect(base).not.toContain('착각만 남기는 제목은 쓰지 않는다');
    expect(base).not.toContain('후보 3개');
    // The rule that stays: the strongest material leads the title.
    expect(base).toMatch(/가장 센 재료[^\n]*맨 앞/);
  });

  it('홈판 제목 계약(situationTitleContract)에도 없고, SEO 계약은 그대로다', () => {
    const homefeed = buildSituationTitleContract('homefeed', {});
    expect(homefeed).not.toContain(OLD_ORDER);
    expect(homefeed).toMatch(/가장 센 재료[^\n]*맨 앞/);
    expect(buildSituationTitleContract('seo', {})).toContain('키워드를 뒤로 밀어내면서까지 상황을 앞세우지 마라');
  });
});
