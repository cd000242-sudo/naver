/**
 * [2026-12-01] Homefeed body rules aligned with the lecture videos (1탄), part 2:
 * B1 분량·구조 힌트 · B10 문단 길이 · B4 숫자에 대상 · B8 명사형 종결 · E1 닫는 문구 · E4 끝 질문 · B9 이전 글 문구.
 * Reference: C:\vc\lecture_gap\gap.md sections 4 and 5. Homefeed only — shopping and SEO bodies are not touched.
 *
 * Length is guidance only (owner decision): nothing here regenerates or blocks by length.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildFullPrompt, buildStructureVariationDirective } from '../promptLoader';
import { buildHomefeedExposureSkeleton } from '../content/homefeedExposurePattern';
import { homefeedParagraphSentences } from '../contentBodyTransforms';
import { AI_CONCLUSION_PHRASES, checkHomefeedCriticalViolations } from '../contentQualityChecker';
import { PREV_POST_HOOKS_PLAIN, PREV_POST_HOOKS_POLITE, pickPreviousPostHook } from '../automation/previousPostHookPhrases';

const read = (relative: string): string => readFileSync(resolve(__dirname, '..', relative), 'utf8');
const quiet = <T>(fn: () => T): T => {
  const log = console.log;
  const warn = console.warn;
  console.log = (() => undefined) as never;
  console.warn = (() => undefined) as never;
  try { return fn(); } finally { console.log = log; console.warn = warn; }
};
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('B1 구조 힌트 — 분량 목표(1,200~1,500자)와 맞춘다', () => {
  it('소제목은 4~5개, 소제목당 문장 수는 5를 넘기지 않고 "더 써도 좋다"로 늘리지 않는다', () => {
    for (let i = 0; i < 60; i += 1) {
      const text = quiet(() => buildStructureVariationDirective(undefined, '건강'));
      const headingCount = Number(/소제목 개수: (\d+)개/.exec(text)?.[1]);
      const range = /각 소제목 본문: (\d)~(\d)문장 안팎/.exec(text);
      expect(headingCount).toBeGreaterThanOrEqual(4);
      expect(headingCount).toBeLessThanOrEqual(5);
      expect(range).not.toBeNull();
      expect(Number(range?.[2])).toBeLessThanOrEqual(5);
      expect(text).not.toContain('할 말이 더 있으면 더 써도 좋다');
      expect(text).toContain('억지로 채우지 않는다');
    }
  });

  it('패션 · 뷰티는 예전처럼 소제목 3~4개 안에 머문다', () => {
    for (let i = 0; i < 30; i += 1) {
      const text = quiet(() => buildStructureVariationDirective(undefined, '패션'));
      const headingCount = Number(/소제목 개수: (\d+)개/.exec(text)?.[1]);
      expect(headingCount).toBeGreaterThanOrEqual(3);
      expect(headingCount).toBeLessThanOrEqual(4);
    }
  });

  it('길이로 재생성하거나 막는 코드를 새로 만들지 않았다 (문장 수 힌트는 구조 지침으로만 남는다)', () => {
    expect(read('promptLoader.ts')).toMatch(/sentencesPerHeading/);
    expect(read('promptLoader.ts')).not.toMatch(/글자 수 미달|분량 미달[^\n]*재생성/);
  });
});

describe('B10 문단은 2문장 이하로 코드와 프롬프트가 같다', () => {
  it('코드는 홈판에서 문단당 2문장이다', () => {
    expect(homefeedParagraphSentences('homefeed')).toBe(2);
  });

  it('base · issue-story · 홈판 본문 원칙이 모두 "2문장 이하"를 말하고 "3문장이 기본"은 없다', () => {
    const base = read('prompts/homefeed/base.prompt');
    const issue = read('prompts/homefeed/issue-story.prompt');
    const skeleton = buildHomefeedExposureSkeleton();
    expect(base).toContain('문단은 2문장 이하');
    expect(issue).toContain('문단은 2문장 이하');
    expect(skeleton).toContain('2문장 이하');
    for (const text of [base, issue, skeleton]) {
      expect(text).not.toContain('3문장이 기본');
      expect(text).not.toContain('2~3문장(화면');
    }
  });
});

describe('B4 본문 숫자에도 무엇의 숫자인지 붙인다', () => {
  it('base.prompt 본문 규칙에 제목 규칙과 별개로 한 줄이 있다', () => {
    const base = read('prompts/homefeed/base.prompt');
    expect(base.match(/무엇의 숫자인지/g)?.length).toBeGreaterThanOrEqual(2);
    expect(base).toMatch(/본문의 숫자에도 무엇의 숫자인지 붙인다/);
  });
});

describe('B8 홈판은 명사형 종결을 금지하지 않는다', () => {
  it.each(['casual', 'community_fan', 'text_hip'])('%s 톤 + 홈판 — "명사형 종결" 금지 문구가 붙지 않는다', (tone) => {
    const homefeed = quiet(() => buildFullPrompt('homefeed', '건강', false, tone));
    for (const banned of ['~임/~함 명사형 종결', '"임/함/슴" 명사형 종결', '~함·~음 명사형 종결', '반말·명사형 종결로 끝내지']) {
      expect(homefeed).not.toContain(banned);
    }
  });

  it('다른 모드(SEO)에서는 톤 금지가 그대로 붙는다', () => {
    expect(quiet(() => buildFullPrompt('seo', '건강', false, 'casual'))).toContain('~임/~함 명사형 종결');
    expect(quiet(() => buildFullPrompt('seo', '건강', false, 'community_fan'))).toContain('명사형 종결');
    expect(quiet(() => buildFullPrompt('seo', '건강', false, 'text_hip'))).toContain('~함·~음 명사형 종결');
  });

  it('홈판 프롬프트는 문단 끝 명사형을 여전히 허용한다', () => {
    expect(quiet(() => buildFullPrompt('homefeed', '건강', false, 'casual'))).toContain('명사형으로 끊는 문단을 섞는다');
  });
});

describe('E1 닫는 문구 — "도움이 되셨길 바랍니다" 류', () => {
  it('금지 목록에 들어 있고 마무리에서 잡힌다', () => {
    expect(AI_CONCLUSION_PHRASES).toEqual(expect.arrayContaining(['도움이 되셨길', '도움이 되셨으면']));
    const result = quiet(() => checkHomefeedCriticalViolations({ conclusion: '오늘 글이 도움이 되셨길 바랍니다.', headings: [] }));
    expect(result.hasCritical).toBe(true);
    expect(result.violations.join(' ')).toContain('도움이 되셨길');
  });

  it('기존 여는말 자동 삭제(정리하면 등)는 그대로다 — 새 항목은 문단 첫머리를 건드리지 않는다', () => {
    const openers = AI_CONCLUSION_PHRASES.filter((phrase) => /(?:으로|하면|자면)$/u.test(phrase));
    expect(openers).toEqual(expect.arrayContaining(['정리하면', '요약하면', '종합하면']));
    expect(openers).not.toContain('도움이 되셨으면');
  });

  it('이슈형 예문에서 "…바라봅니다" 기원 마무리를 뺐다', () => {
    const issue = read('prompts/homefeed/issue-story.prompt');
    expect(issue).not.toContain('바라봅니다');
    expect(issue).not.toContain('기원형');
  });
});

describe('E4 글 끝은 장면이나 결과, 실제 선택지가 있을 때만 질문 하나', () => {
  it('base · issue-story 는 질문을 하나로, 댓글·공감·저장을 한꺼번에 조르지 않는다', () => {
    const base = read('prompts/homefeed/base.prompt');
    const issue = read('prompts/homefeed/issue-story.prompt');
    expect(base).not.toContain('질문 1~2문장');
    expect(issue).not.toContain('질문 1~2문장');
    expect(base).toContain('실제로 선택이 갈릴 때만');
    expect(issue).toContain('실제로 선택이 갈릴 때만 한 줄로 답할 수 있는 질문 하나');
    expect(base).toContain('한꺼번에 조르지 않는다');
  });

  it('JSON 필드 설명도 장면이나 결과로 마친다 (홈판 전용)', () => {
    const json = read('contentJsonPromptFormat.ts');
    expect(json).toContain('마무리 (요약·교훈 없이 마지막 장면이나 결과');
    expect(json).toMatch(/- conclusion: 요약·교훈·정리 없이,[^\n]*실제로 선택이 갈릴 때만/);
  });

  it('홈판에서 톤을 골라도 "요약 + 다음 행동(CTA)"이 끝 질문을 덮지 않는다', () => {
    const homefeed = quiet(() => buildFullPrompt('homefeed', '건강', false, 'friendly'));
    expect(homefeed).not.toContain('핵심 요약 + 다음 행동(CTA)');
    expect(homefeed).toContain('마무리 = 마지막 장면이나 결과');
    expect(quiet(() => buildFullPrompt('seo', '건강', false, 'friendly'))).toContain('핵심 요약 + 다음 행동(CTA)');
  });
});

describe('B9 이전 글 안내 문구 — 말투를 본문과 맞추고 이모지는 뺀다', () => {
  const nonEmpty = (list: readonly string[]) => list.length >= 3;

  it('평서체 · 존댓말 풀 모두 이모지가 없다', () => {
    expect(nonEmpty(PREV_POST_HOOKS_PLAIN)).toBe(true);
    expect(nonEmpty(PREV_POST_HOOKS_POLITE)).toBe(true);
    for (const hook of [...PREV_POST_HOOKS_PLAIN, ...PREV_POST_HOOKS_POLITE]) expect(hook).not.toMatch(EMOJI);
  });

  it('평서체 풀은 ~다로 끝나고, 존댓말 풀은 ~요 · ~니다로 끝난다', () => {
    for (const hook of PREV_POST_HOOKS_PLAIN) expect(hook).toMatch(/다$/);
    for (const hook of PREV_POST_HOOKS_POLITE) expect(hook).toMatch(/(요|니다)$/);
  });

  const legacy = ['✨ 이런 글도 많이 봤어요!'];
  it('홈판 + 평서체 글은 평서체 풀에서, 그 밖의 홈판 글은 존댓말 풀에서 고른다', () => {
    expect(PREV_POST_HOOKS_PLAIN).toContain(pickPreviousPostHook({ contentMode: 'homefeed', register: 'plain' }, legacy, () => 0));
    expect(PREV_POST_HOOKS_POLITE).toContain(pickPreviousPostHook({ contentMode: 'homefeed', register: 'polite' }, legacy, () => 0));
    expect(PREV_POST_HOOKS_POLITE).toContain(pickPreviousPostHook({ contentMode: 'homefeed' }, legacy, () => 0));
  });

  it('쇼핑 글도 이모지 없는 본문 말투로 고른다 — 광고 줄 같은 문구가 글 끝에 붙지 않게 (2026-12-29)', () => {
    expect(PREV_POST_HOOKS_POLITE).toContain(pickPreviousPostHook({ contentMode: 'affiliate' }, legacy, () => 0));
    expect(PREV_POST_HOOKS_PLAIN).toContain(pickPreviousPostHook({ contentMode: 'affiliate', register: 'plain' }, legacy, () => 0));
  });

  it('검색 글은 예전 문구 그대로다', () => {
    expect(pickPreviousPostHook({ contentMode: 'seo', register: 'plain' }, legacy, () => 0)).toBe(legacy[0]);
    expect(pickPreviousPostHook({}, legacy, () => 0)).toBe(legacy[0]);
  });

  it('배선 — 꼬리 삽입이 고른 문구를 쓰고, 생성 결과에 말투 표지가 실린다', () => {
    expect(read('automation/editorTailActions.ts')).toMatch(/pickPreviousPostHook\(/);
    expect(read('contentGenerator.ts')).toContain('previousPostHookRegister');
    expect(read('contentQualityV3/candidateRuntimeFingerprint.ts')).toContain("'src/automation/previousPostHookPhrases.ts'");
    for (const file of ['content/homefeedIntroOpening.ts', 'content/subjectReveal.ts']) {
      expect(read('contentQualityV3/candidateRuntimeFingerprint.ts')).toContain(`'src/${file}'`);
    }
  });
});
