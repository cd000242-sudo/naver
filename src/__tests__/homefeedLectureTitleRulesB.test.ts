/**
 * [2026-12-01] Homefeed title rules aligned with the lecture videos (1탄 · 4탄), part 2:
 * T10 기간 숫자 · T5 약속 재생성 · T8 배치 · T9 근황 · T12 whyClick · T6 길이 숫자 · 배선 핀. Reference: C:\vc\lecture_gap\gap.md section 2.
 *
 * Each block locks one lecture sentence with a title taken from, or modelled on, the lecture.
 * Homefeed-only rules are also checked to leave the other modes untouched.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { scoreTitleForHomefeed } from '../content/ctrCombat';
import { evaluateHomefeed } from '../content/evaluators/homefeedEval';
import { computeHomefeedTitleHookFloorIssues } from '../contentTitleValidators';
import { buildTitleAnswerRetryInstruction } from '../content/titleAnswerRetry';
import { selectBestTitleCandidate } from '../content/titleCandidateSelection';
import { buildSituationTitleContract } from '../content/situationTitleContract';
import {
  LEGACY_TITLE_PERIOD_RULE,
  buildTitlePeriodRule,
  extractSourcePeriodTokens,
} from '../content/titlePeriodGrounding';

const read = (relative: string): string => readFileSync(resolve(__dirname, '..', relative), 'utf8');

describe('T10 기간 숫자 — 자료 원문에 있는 기간만 제목에 허용한다', () => {
  const source = '그는 8년 만에 복귀했고 3개월 전 계약했다. 2주택자 이야기는 아니다. 2026년 시즌.';

  it('원문의 N년 · N개월 만 뽑는다 (2주택 · 2026년 은 제외)', () => {
    expect(extractSourcePeriodTokens(source)).toEqual(['8년', '3개월']);
    expect(extractSourcePeriodTokens('기간 이야기 없음')).toEqual([]);
  });

  it('홈판 + 원문에 기간이 있으면 그 기간만 허용하고 나머지는 막는다', () => {
    const rule = buildTitlePeriodRule('homefeed', source);
    expect(rule).toContain('자료 원문에 적힌 것만');
    expect(rule).toContain('"8년"');
    expect(rule).toContain('"3개월"');
    expect(rule).toContain('원문에 없는 기간은 절대 사용 금지');
    expect(rule).not.toBe(LEGACY_TITLE_PERIOD_RULE);
  });

  it('원문에 기간이 없으면 예전처럼 전면 금지다', () => {
    expect(buildTitlePeriodRule('homefeed', '기간 이야기 없음')).toBe(LEGACY_TITLE_PERIOD_RULE);
    expect(buildTitlePeriodRule('homefeed', undefined)).toBe(LEGACY_TITLE_PERIOD_RULE);
  });

  it('SEO · 쇼핑은 원문에 기간이 있어도 예전 전면 금지 그대로다', () => {
    expect(buildTitlePeriodRule('seo', source)).toBe(LEGACY_TITLE_PERIOD_RULE);
    expect(buildTitlePeriodRule('affiliate', source)).toBe(LEGACY_TITLE_PERIOD_RULE);
    expect(LEGACY_TITLE_PERIOD_RULE).toContain('절대 사용 금지');
  });
});

describe('T5 약속 미이행 재생성 — 자료에 답이 없으면 그 약속은 제목에 걸지 않는다', () => {
  const result = { promised: ['도시가스', '현금', '캐시백'], echoedOnly: [], answerRate: 0.33 };
  const title = '겨울 난방비 절약 방법, 도시가스 캐시백과 현금 지원';

  it('홈판 지시문은 답 없는 약속을 제목에서 빼라고 한다', () => {
    const text = buildTitleAnswerRetryInstruction(title, result, ['도시가스', '현금'], 'homefeed');
    expect(text.startsWith('[제목 약속 미이행 — 반드시 고칠 것]')).toBe(true);
    expect(text).toContain('도시가스, 현금 (본문 응답 33%)');
    expect(text).toContain('제목에 걸지 않는다');
    expect(text).not.toContain('제목은 그대로 두고');
    expect(text).not.toContain('본문에 밝힌다');
    expect(text).toContain('지어내지 않는다');
  });

  it('홈판이 아닌 모드는 예전 지시문 그대로다', () => {
    for (const mode of [undefined, 'seo', 'affiliate']) {
      const text = buildTitleAnswerRetryInstruction(title, result, ['도시가스', '현금'], mode);
      expect(text).toContain('제목은 그대로 두고 본문을 채운다');
      expect(text).toContain('"자료에서 확인되지 않는다"고 본문에 밝힌다');
    }
  });
});

// [2026-12-08] Owner: "titles are still bad". The 12-01 order "name and event first, story last" was replaced by
//   "strongest material first, name and event after" (homefeedTitleHookRules.ts rule 1). Same two files, same checks.
describe('T8 배치 — 가장 센 재료가 맨 앞, 이름과 사건은 그 뒤', () => {
  it('base.prompt 에서 "맨 앞에 강제로 옮기지 않는다" 를 강의 문장으로 바꿨다', () => {
    const base = read('prompts/homefeed/base.prompt');
    expect(base).not.toContain('맨 앞에 강제로 옮기지 않는다');
    expect(base).not.toContain('앞쪽에 이름과 사건, 뒤쪽에 이야기');
    expect(base).toContain('가장 센 재료(숫자·당사자 발언·뒤집힌 결과)가 맨 앞이고 이름과 사건은 그 뒤다');
  });

  it('홈판 제목 계약에서 "억지로 앞으로 끌어오지 마라" 를 강의 문장으로 바꿨다', () => {
    const contract = buildSituationTitleContract('homefeed', {});
    expect(contract).not.toContain('키워드를 억지로 앞으로 끌어오지 마라');
    expect(contract).not.toContain('앞쪽에 이름과 사건, 뒤쪽에 이야기');
    expect(contract).toContain('가장 센 재료(숫자·당사자 발언·뒤집힌 결과)가 맨 앞이고 이름과 사건은 그 뒤다');
    expect(contract).toContain('홈판용·검색용 제목을 따로 짓지 않는다');
    // SEO 계약은 건드리지 않는다.
    expect(buildSituationTitleContract('seo', {})).toContain('키워드를 뒤로 밀어내면서까지 상황을 앞세우지 마라');
  });
});

describe('T9 닫는 낱말 — 근황 도 요약형 종결이다', () => {
  it('"근황" 으로 끝나는 제목은 요약형 종결로 걸린다', () => {
    const issues = computeHomefeedTitleHookFloorIssues('수술 아니고 시술, 심권호가 40대 배우처럼 전한 근황');
    expect(issues.some((issue) => issue.startsWith('요약형 종결'))).toBe(true);
    // 근황이 중간에 있으면 닫는 낱말이 아니다.
    const middle = computeHomefeedTitleHookFloorIssues('수술 아니고 시술, 근황을 전한 40대 배우');
    expect(middle.some((issue) => issue.startsWith('요약형 종결'))).toBe(false);
  });
});

describe('T12 누를 이유 — whyClick 이 빈 후보는 고를 때 제외한다', () => {
  const scores: Record<string, number> = { 선택된제목입니다: 50, 높은점수후보입니다: 90, 이유있는후보입니다: 70 };
  const scoreTitle = (title: string): number => scores[title.replace(/\s+/g, '')] ?? 0;
  const candidates = [
    { text: '높은 점수 후보입니다', whyClick: '   ' },
    { text: '이유 있는 후보입니다', whyClick: '독자가 이미 아는 숫자 옆에 낯선 값이 놓여 있다' },
  ];

  it('홈판: 점수가 가장 높아도 whyClick 이 비었으면 건너뛰고 이유가 있는 후보를 고른다', () => {
    const pick = selectBestTitleCandidate({ selectedTitle: '선택된 제목입니다', candidates, scoreTitle, mode: 'homefeed' });
    expect(pick.title).toBe('이유 있는 후보입니다');
    expect(pick.changed).toBe(true);
  });

  it('후보가 전부 비어 있으면 예전처럼 점수대로 고른다 (빈 결과가 되지 않는다)', () => {
    const allBlank = candidates.map((c) => ({ ...c, whyClick: '' }));
    const pick = selectBestTitleCandidate({ selectedTitle: '선택된 제목입니다', candidates: allBlank, scoreTitle, mode: 'homefeed' });
    expect(pick.title).toBe('높은 점수 후보입니다');
  });

  it('whyClick 칸이 아예 없는 후보 묶음(다른 스키마)도 예전 그대로 점수대로 고른다', () => {
    const noField = candidates.map(({ text }) => ({ text }));
    const pick = selectBestTitleCandidate({ selectedTitle: '선택된 제목입니다', candidates: noField, scoreTitle, mode: 'homefeed' });
    expect(pick.title).toBe('높은 점수 후보입니다');
  });

  it('홈판이 아닌 모드는 whyClick 으로 거르지 않는다', () => {
    const pick = selectBestTitleCandidate({ selectedTitle: '선택된 제목입니다', candidates, scoreTitle, mode: 'seo' });
    expect(pick.title).toBe('높은 점수 후보입니다');
  });
});

describe('T6 길이 숫자 — 주변 기준문과 평가기도 25~40 폭이다', () => {
  const hangul = (n: number) => '가나다라마바사아자차'.repeat(5).slice(0, n);

  it('ctrCombat: 폭 25~40 이면 길이 가점을 다 받고, 짧거나 길면 25~40 을 안내한다', () => {
    expect(Object.keys(scoreTitleForHomefeed(hangul(26)).breakdown).some((key) => key.startsWith('길이 적정'))).toBe(true);
    expect(Object.keys(scoreTitleForHomefeed(hangul(40)).breakdown).some((key) => key.startsWith('길이 적정'))).toBe(true);
    const short = scoreTitleForHomefeed(hangul(20));
    expect(short.breakdown['길이 부족']).toBe(5);
    expect(short.suggestions.join(' ')).toContain('25~40');
    expect(short.suggestions.join(' ')).not.toContain('28~35');
    expect(scoreTitleForHomefeed(hangul(45)).breakdown['길이 초과']).toBe(3);
  });

  it('ctrCombat: 폭을 센다 — 숫자·공백이 섞인 제목은 글자 수보다 짧게 잰다', () => {
    // 글자 수 45(예전 기준으로는 "길이 초과"), 폭 36.5(정책 25~40 안).
    const mixed = `${hangul(28)} 1234567890 12345`;
    expect(mixed.length).toBe(45);
    const { breakdown } = scoreTitleForHomefeed(mixed);
    expect(Object.keys(breakdown).some((key) => key.startsWith('길이 적정'))).toBe(true);
    expect(breakdown['길이 초과']).toBeUndefined();
  });

  it('homefeedEval: 폭 25 미만 제목은 길이가 맞지 않는다고 본다', () => {
    const body = '첫 문단입니다. 두 번째 문장입니다.\n\n둘째 문단입니다.';
    const short = evaluateHomefeed({ body, title: hangul(22), mode: 'homefeed' } as never);
    const fit = evaluateHomefeed({ body, title: hangul(30), mode: 'homefeed' } as never);
    expect(Number(fit.details.titleHook) - Number(short.details.titleHook)).toBe(3);
  });

  it('매일 발행 제목 심사 기준문이 같은 숫자를 쓴다', () => {
    const review = read('main/services/dailyPublishingTitleReview.ts');
    expect(review).not.toContain('30~48자');
    expect(review).not.toContain('가급적 60자');
    expect(review).toMatch(/resolveTitleLengthRange\('homefeed'\)/);
    expect(review).toContain('폭 ${titleRange.min}~${titleRange.max}');
  });
});

describe('배선 핀 — contentGenerator 가 새 규칙을 실제로 부른다', () => {
  const gen = read('contentGenerator.ts');

  it('T1: 제목 정제 호출은 홈판일 때 자료 원문을 넘겨 근거 있는 따옴표를 지키게 한다', () => {
    expect(gen).toContain("import { resolveTitleQuoteKeep } from './content/titleQuoteKeep.js';");
    expect(gen).toContain("resolveTitleQuoteKeep(mode, source?.rawText)");
    expect(gen).toContain("resolveTitleQuoteKeep(source.contentMode, source.rawText)");
    // 쇼핑 구제 경로(2곳)는 자료를 넘기지 않는다 — 그대로 따옴표를 걷는다.
    expect(gen).toMatch(/cleanupColonQuotePattern\(cleanupTrailingTitleTokens\(\s*cleanupStartingTitleTokens\(stripOptionCombo/);
  });

  it('T10: 재작성 경로의 기간 규칙은 buildTitlePeriodRule 에서 온다', () => {
    expect(gen).toContain("import { buildTitlePeriodRule } from './content/titlePeriodGrounding.js';");
    expect(gen).toContain('buildTitlePeriodRule(mode, source.rawText)');
    expect(gen).not.toContain("'1. 제목에 숫자+기간 단위(N주/N개월/N년/한 달/반년) 절대 사용 금지");
  });

  it('T5: 약속 재생성 지시문에 모드를 넘긴다', () => {
    expect(gen).toContain('_unpaid.length > 0 ? _unpaid : _ta.echoedOnly, source.contentMode)');
  });
});
