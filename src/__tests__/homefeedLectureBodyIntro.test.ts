/**
 * [2026-12-01] Homefeed body rules aligned with the lecture videos (1탄), part 1: the opening.
 * P3 첫 세 문장 · P2 가린 대상 밝히기 · B11 도입 규칙 한 가지. Reference: C:\vc\lecture_gap\gap.md section 3.
 *
 * Lecture 1탄 84~86: "AI한테 맡기면 첫 문장이 꼭 '최근 무엇이 화제입니다' 하고 시작하잖아요 …
 * 첫 세 문장 안에 독자가 겪는 상황, 곧 나올 답, 계속 읽을 이유."
 * Lecture 1탄 35·70~71: 가린 대상은 본문 앞에서 한 문장으로 끊어 밝힌다("바로 누구입니다").
 * Lecture 1탄 91: "첫 문단에서 답을 전부 쏟아 버리지는 마세요."
 * Warn-only: nothing here blocks publishing or regenerates by length.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { findIntroOpeningIssues } from '../content/homefeedIntroOpening';
import { buildSubjectRevealIssue, checkSubjectReveal, describeSubjectReveal } from '../content/subjectReveal';
import { computeHomefeedIntroCriticalIssues } from '../contentTitleValidators';
import { validateHomefeedContent } from '../contentHomefeedValidator';

const read = (relative: string): string => readFileSync(resolve(__dirname, '..', relative), 'utf8');

describe('P3 첫 문장 — "최근 ○○가 화제입니다"로 열지 않는다', () => {
  it.each([
    '최근 배우 한가인이 화제입니다. 어떤 일인지 짚어 봅니다.',
    '요즘 손흥민 이적설이 논란이에요. 왜 갈렸는지 봅니다.',
    '최근 한 선수의 계약 소식이 전해졌습니다. 내용을 정리합니다.',
    '배우 한가인이 화제입니다. 이유를 봅니다.',
  ])('뉴스 리드로 시작하면 결함으로 잡는다: %s', (intro) => {
    expect(findIntroOpeningIssues(intro).some((issue) => issue.includes('뉴스 리드'))).toBe(true);
    expect(computeHomefeedIntroCriticalIssues(intro).some((issue) => issue.includes('뉴스 리드'))).toBe(true);
  });

  it('"알아볼게요" 류 진행 안내 예고도 첫 세 문장 안이면 결함이다', () => {
    const intro = '장면이 둘로 갈렸어요. 말이 바뀐 시점 하나가 핵심입니다. 왜 그런지 알아볼게요.';
    expect(findIntroOpeningIssues(intro).some((issue) => issue.includes('진행 안내'))).toBe(true);
  });

  // [2026-12-09 R16] The old fixture opened on "…헷갈리기 쉽습니다" and was expected to pass ("독자 상황 + 곧 나올 답 + 읽을 이유").
  //   That is the reader-state opening R16 forbids, so it is a defect now; an intro that opens on the scene passes.
  it('독자의 기분으로 연 도입은 결함이고, 제목의 장면으로 연 도입은 통과한다', () => {
    const mood = '처음 이 장면을 보면 누가 먼저 말을 바꿨는지 헷갈리기 쉽습니다. 이 글은 말이 바뀐 시점 하나만 짚습니다. 읽고 나면 두 발언이 갈린 이유가 보입니다.';
    expect(findIntroOpeningIssues(mood).some((issue) => issue.includes('독자의 상태'))).toBe(true);
    expect(computeHomefeedIntroCriticalIssues(mood).some((issue) => issue.includes('독자의 상태'))).toBe(true);
    const scene = '지난 3일 방송에서 두 사람은 같은 장면을 서로 다르게 기억한다고 말했습니다. 먼저 말을 바꾼 쪽은 누구였을까요? 두 발언이 갈린 시점이 하나 있습니다.';
    expect(findIntroOpeningIssues(scene)).toEqual([]);
    expect(computeHomefeedIntroCriticalIssues(scene)).toEqual([]);
  });

  it('"끝까지 읽으면 …"처럼 읽을 이유를 주는 문장은 결함이 아니다 (금지는 "끝까지 보세요" 명령형)', () => {
    expect(findIntroOpeningIssues('두 발언은 처음부터 달랐습니다. 끝까지 읽으면 두 발언이 갈린 이유가 보입니다.')).toEqual([]);
    expect(findIntroOpeningIssues('두 발언은 처음부터 달랐습니다. 끝까지 보세요.').length).toBeGreaterThan(0);
  });

  it('시간 표지만 있고 화제 · 소식이 아닌 도입은 건드리지 않는다', () => {
    expect(findIntroOpeningIssues('최근 한 달 사이 같은 장면에서 판정이 두 번 달라졌습니다. 처음엔 헷갈렸어요.')).toEqual([]);
    expect(findIntroOpeningIssues('')).toEqual([]);
    expect(findIntroOpeningIssues(undefined)).toEqual([]);
  });
});

describe('P2 제목이 범주로 가린 대상은 앞부분에서 밝힌다', () => {
  const title = '몸통이 마동석 팔뚝만 하네.. 호불호 갈린 여배우 호피 원피스';
  const sourceText = '한가인이 호피 원피스를 입고 나타났다. 한가인의 팔뚝이 화제가 됐다. 한가인 측은 별도 입장을 내지 않았다.';
  const names = ['한가인 호피 원피스'];
  const filler = (n: number) => `${n}번째 문단은 사진 속 코디가 어떻게 갈렸는지 풀어서 설명하는 문장을 길게 이어 붙인 것입니다.`;
  const headingsLate = [
    { title: '코디', content: [1, 2, 3].map(filler).join('\n') },
    { title: '반응', content: [4, 5, 6].map(filler).join('\n') },
    { title: '입장', content: '이 사진의 주인공은 한가인이다.' },
  ];

  it('대상 이름이 앞부분에 없고 뒤에서야 나오면 미공개로 판정한다', () => {
    const result = checkSubjectReveal({
      title, introduction: '호피 원피스 하나가 호불호로 갈렸습니다.', headings: headingsLate, conclusion: '여러분은 어느 쪽이세요?', names, sourceText,
    });
    expect(result.checked).toBe(true);
    expect(result.revealed).toBe(false);
    expect(result.subject).toBe('한가인');
    expect(result.firstAtPercent).toBeGreaterThan(50);
    expect(describeSubjectReveal(result)).toContain('한가인');
    expect(buildSubjectRevealIssue(result)).toContain('한가인');
  });

  it('도입에서 "바로 한가인입니다"로 밝히면 통과한다', () => {
    const result = checkSubjectReveal({
      title, introduction: '호피 원피스 하나가 호불호로 갈렸습니다. 바로 한가인입니다.', headings: headingsLate, conclusion: '', names, sourceText,
    });
    expect(result.checked).toBe(true);
    expect(result.revealed).toBe(true);
    expect(buildSubjectRevealIssue(result)).toBeNull();
  });

  it('제목에 이름이 이미 있으면 판정하지 않는다', () => {
    const result = checkSubjectReveal({
      title: '여배우 한가인 호피 원피스, 팔뚝 논쟁', introduction: '호피 원피스가 갈렸다.', headings: headingsLate, names, sourceText,
    });
    expect(result.checked).toBe(false);
  });

  it('범주어로 가리지 않은 제목은 판정하지 않는다', () => {
    const result = checkSubjectReveal({ title: '호피 원피스 코디가 갈린 이유', introduction: '갈렸다.', headings: headingsLate, names, sourceText });
    expect(result.checked).toBe(false);
  });

  it('대상 이름을 자료에서 알 수 없으면 판정하지 않는다 (추측 금지)', () => {
    expect(checkSubjectReveal({ title, introduction: '갈렸다.', headings: headingsLate, names: [], sourceText }).checked).toBe(false);
    expect(checkSubjectReveal({ title, introduction: '갈렸다.', headings: headingsLate, names, sourceText: '' }).checked).toBe(false);
    expect(checkSubjectReveal({ title, introduction: '갈렸다.', headings: headingsLate, names, sourceText: '자료에는 다른 이야기만 있다.' }).checked).toBe(false);
  });

  it('도입 결함 검사에 얹힌다 — 도입 패치 대상 표시', () => {
    const issues = computeHomefeedIntroCriticalIssues('호피 원피스 하나가 호불호로 갈렸는데 처음 보면 헷갈립니다. 이유를 기준으로 짚습니다.', {
      title, headings: headingsLate, conclusion: '', names, sourceText,
    });
    expect(issues.some((issue) => issue.includes('한가인'))).toBe(true);
  });

  it('홈판 검증기는 경고로만 남긴다 (발행을 막지 않는다)', () => {
    const content = {
      selectedTitle: title,
      introduction: '최근 호피 원피스 사진이 화제입니다. 호불호로 갈렸습니다.',
      headings: headingsLate.map((h) => ({ ...h, summary: '', keywords: [], imagePrompt: '' })),
      conclusion: '',
    };
    const result = validateHomefeedContent(content as never, { contentMode: 'homefeed', rawText: sourceText, metadata: { keywords: names } } as never);
    const warnings = (content as { quality?: { warnings: string[] } }).quality?.warnings ?? [];
    expect(warnings.some((w) => w.includes('한가인'))).toBe(true);
    expect(warnings.some((w) => w.includes('뉴스 리드'))).toBe(true);
    expect(result.hasCritical).toBe(false);
  });
});

describe('P3 · B11 프롬프트 — 도입 규칙은 한 가지다', () => {
  const base = read('prompts/homefeed/base.prompt');
  const issue = read('prompts/homefeed/issue-story.prompt');

  // [2026-12-09 R16] 도입은 "독자 상황 + 곧 나올 답의 예고 + 읽을 이유"가 아니라 "제목의 장면 + 도입 끝에서 숨긴 것 하나 풀기 + 다음 궁금증"이다.
  it('base 는 제목의 장면으로 열고 숨긴 것 하나를 도입 끝에서 풀며 답은 갚는 자리에 둔다 (도입 vs 8~20% 충돌 해소)', () => {
    expect(base).toContain('첫 문장은 제목이 앞세운 장면');
    expect(base).toContain('도입 끝에서 풀고');
    expect(base).not.toContain('곧 나올 답의 예고');
    expect(base).not.toContain('이 글에서 바로 얻을 답 또는 판단 기준');
    expect(base).toMatch(/답을 전부 쏟지 않는다/);
    expect(base).toContain('8~20%');
    expect(base).toContain('10~36%');
  });

  it('base 와 issue-story 모두 "최근 ○○가 화제입니다" 뉴스 리드 시작을 금지한다', () => {
    expect(base).toMatch(/"최근 ○○가 화제입니다"/);
    expect(issue).toMatch(/"최근 ○○가 화제입니다"/);
  });

  it('issue-story 는 뉴스 리드형 도입과 "알아볼게요" 예고 허용을 더는 두지 않는다', () => {
    expect(issue).not.toContain('A. 뉴스 리드형');
    expect(issue).not.toContain('C. 요약+증폭형');
    expect(issue).not.toContain('base의 진행 안내 금지를 해제한다');
    expect(issue).toMatch(/알아볼게요/); // still named — as a ban
    expect(issue).toMatch(/진행 안내[^\n]*(열지 않는다|금지)/);
  });

  it('JSON 계약의 홈판 도입 줄이 "답부터 준다"로 base 를 거스르지 않는다', () => {
    const json = read('contentJsonPromptFormat.ts');
    expect(json).not.toContain('정본대로 답부터 준다');
    expect(json).toMatch(/introduction: 2~3개의 짧은 문장 — \[GAMMA-7\] 정본대로 첫 문장은 제목의 장면/);
  });

  it('도입 패치 · 검사 배선 — 검증기와 도입 이슈에 연결되어 있다', () => {
    expect(read('contentGenerator.ts')).toMatch(/computeHomefeedIntroCriticalIssues\(parsed\.introduction,\s*introCheckContext\)/);
    expect(read('contentTitleValidators.ts')).toContain('findIntroOpeningIssues');
    expect(read('contentHomefeedValidator.ts')).toContain('findIntroOpeningIssues');
    expect(read('contentHomefeedValidator.ts')).toContain('checkSubjectReveal');
  });
});
