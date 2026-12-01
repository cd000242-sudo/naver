/**
 * [2026-12-01] Homefeed title rules aligned with the lecture videos (1탄 · 4탄), part 1:
 * T1 인용 · T1·T2 장치 검출 · T11 질문형 · T13 알고 보니. Reference: C:\vc\lecture_gap\gap.md section 2.
 *
 * Each block locks one lecture sentence with a title taken from, or modelled on, the lecture.
 * Homefeed-only rules are also checked to leave the other modes untouched.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanupColonQuotePattern } from '../contentTitleHelpers';
import { evaluateTitleQuality } from '../contentTitleEvaluator';
import { computeHomefeedTitleCriticalIssues, computeHomefeedTitleHookFloorIssues } from '../contentTitleValidators';
import { countHomefeedTitleHookSignals } from '../content/homefeedTitleHookFloor';
import { scoreTitleForHomefeed } from '../content/ctrCombat';
import { evaluateHomefeed } from '../content/evaluators/homefeedEval';
import { NEO_CLICHE_BLACKLIST, scoreNeoHookTitle } from '../content/neoHookTitles';
import { resolveTitleQuoteKeep } from '../content/titleQuoteKeep';

const read = (relative: string): string => readFileSync(resolve(__dirname, '..', relative), 'utf8');

describe('T1 인용 — 근거 있는 따옴표는 지우지 않는다', () => {
  const source = '그는 인터뷰에서 "아버지가 백화점 운영하는 집안이었다"고 말했다.';
  const quoted = '"아버지가 백화점 운영하는 집안이었다" 외고 시절 반 4등 했던 의외의 연예인';

  it('자료에 있는 발언을 감싼 따옴표는 그대로 둔다', () => {
    expect(cleanupColonQuotePattern(quoted, { groundingText: source })).toBe(quoted);
  });

  it('자료에 없는 따옴표 문구는 예전처럼 따옴표를 걷어 낸다', () => {
    const invented = '"완전히 지어낸 대사가 여기에 들어갑니다" 배우 근황';
    expect(cleanupColonQuotePattern(invented, { groundingText: source })).toBe('완전히 지어낸 대사가 여기에 들어갑니다 배우 근황');
  });

  it('자료 없이 부르면(다른 모드 · 자료 없는 생성) 예전 동작 그대로 전부 걷어 낸다', () => {
    expect(cleanupColonQuotePattern(quoted)).toBe('아버지가 백화점 운영하는 집안이었다 외고 시절 반 4등 했던 의외의 연예인');
  });

  it('콜론 뒤에 붙은 근거 있는 인용은 콜론만 걷고 따옴표는 남긴다', () => {
    const out = cleanupColonQuotePattern('배우 A: "아버지가 백화점 운영하는 집안이었다" 근황', { groundingText: source });
    expect(out).toBe('배우 A "아버지가 백화점 운영하는 집안이었다" 근황');
  });

  it('한 제목에 근거 있는 인용과 없는 인용이 섞이면 있는 것만 남긴다', () => {
    const out = cleanupColonQuotePattern('"아버지가 백화점 운영하는 집안이었다" 그리고 "전혀 없던 이야기가 이어진다" 근황', { groundingText: source });
    expect(out).toBe('"아버지가 백화점 운영하는 집안이었다" 그리고 전혀 없던 이야기가 이어진다 근황');
  });

  it('홈판이고 자료가 있을 때만 보존 옵션이 만들어진다', () => {
    expect(resolveTitleQuoteKeep('homefeed', source)).toEqual({ groundingText: source });
    expect(resolveTitleQuoteKeep('seo', source)).toBeUndefined();
    expect(resolveTitleQuoteKeep('affiliate', source)).toBeUndefined();
    expect(resolveTitleQuoteKeep('homefeed', '   ')).toBeUndefined();
    expect(resolveTitleQuoteKeep('homefeed', undefined)).toBeUndefined();
  });

  it('따옴표 제목 −20 감점은 홈판에서 없고, SEO · 쇼핑에서는 그대로다', () => {
    const title = '"정말 좋았어요" 후기가 반복된 사료의 조건과 확인 지점';
    const issues = (mode: string) => evaluateTitleQuality(title, '사료', mode as never, '반려동물').issues;
    expect(issues('homefeed')).not.toContain('제목에 따옴표 포함');
    expect(issues('seo')).toContain('제목에 따옴표 포함');
    expect(issues('affiliate')).toContain('제목에 따옴표 포함');
  });
});

describe('T1·T2 장치 검출 — 강의의 다섯 가지(예상 뒤집기 · 결론 차단 · 시간 간격 · 대조 · 인용)', () => {
  it('"8년 만에" 는 시간 간격 장치로 잡힌다', () => {
    expect(countHomefeedTitleHookSignals('8년 만에 복귀한 소식이 알려졌다')).toBe(1);
  });

  it('인용 + 시간 간격 두 장치면 바닥을 넘는다 (인용은 혼자 두지 않는다)', () => {
    expect(countHomefeedTitleHookSignals('"다시 서겠다" 8년 만에 돌아온 선수')).toBe(2);
    expect(computeHomefeedTitleHookFloorIssues('"다시 서겠다" 8년 만에 돌아온 선수')).toEqual([]);
    expect(computeHomefeedTitleHookFloorIssues('"다시 서겠다" 라며 돌아온 선수').length).toBeGreaterThan(0);
  });

  it('예상 뒤집기("~인 줄 알았는데") 는 시간 간격과 별개의 장치다', () => {
    expect(countHomefeedTitleHookSignals('건강식인 줄 알았는데 콜레스테롤 폭탄이었다')).toBe(1);
    expect(countHomefeedTitleHookSignals('건강식인 줄 알았는데 8년 만에 밝혀진 사실')).toBe(2);
  });

  it('범주로 가린 결론 차단("40대 배우") 은 장치로 남는다', () => {
    expect(countHomefeedTitleHookSignals('8년 만에 복귀한 40대 배우')).toBe(2);
    expect(computeHomefeedTitleHookFloorIssues('8년 만에 복귀한 40대 배우')).toEqual([]);
  });

  it('강의에 없는 말줄임은 장치로 세지 않는다', () => {
    expect(countHomefeedTitleHookSignals('심권호 근황…')).toBe(0);
    expect(countHomefeedTitleHookSignals('수술 아니고 시술… 심권호 근황')).toBe(1);
    expect(computeHomefeedTitleHookFloorIssues('수술 아니고 시술… 심권호 근황').length).toBeGreaterThan(0);
  });

  it('장치 검출 자체는 홈판 제목 함수에만 걸려 있다 (다른 모드 평가기는 그대로)', () => {
    const seoIssues = evaluateTitleQuality('여권 재발급 방법과 준비물 순서', '여권 재발급', 'seo').issues;
    expect(seoIssues.join(' ')).not.toContain('후킹');
  });
});

describe('T11 질문형 — 왜 · 누구의 · 정체는 으로 묻는 제목은 장치도 가점도 아니다', () => {
  it('이유·정체·누구·왜·뭘까 는 결론 차단 장치로 세지 않는다', () => {
    expect(countHomefeedTitleHookSignals('왜 그랬을까 정체는 누구일까')).toBe(0);
    expect(countHomefeedTitleHookSignals('권민아 재산 피해 주장, 차용증 한 장이 남은 배경은 무엇일까')).toBe(0);
    expect(countHomefeedTitleHookSignals('부모 반응이 이게맞나 뭘까')).toBe(0);
  });

  it('범주로 가린 결론 차단은 질문 낱말이 붙어도 장치로 센다 — 질문 낱말이 장치가 아니라 범주어가 장치다', () => {
    expect(countHomefeedTitleHookSignals('왜 그 배우는 돌아왔을까')).toBe(1);
  });

  it('ctrCombat: ? · 이유 · 왜 는 호기심 가점 +10 을 받지 못한다', () => {
    expect(scoreTitleForHomefeed('왜 그 선수는 돌아왔을까?').breakdown['호기심 유발']).toBeUndefined();
    expect(scoreTitleForHomefeed('그 선수가 돌아온 이유').breakdown['호기심 유발']).toBeUndefined();
    // 질문형이 아닌 차이·방법 계열 가점은 그대로다.
    expect(scoreTitleForHomefeed('두 모델의 차이가 갈린 지점').breakdown['호기심 유발']).toBe(10);
  });

  it('homefeedEval: 물음표만으로는 제목의 가치 신호가 되지 않는다', () => {
    const body = '첫 문단입니다. 두 번째 문장입니다.\n\n둘째 문단입니다.';
    const withQ = evaluateHomefeed({ body, title: '그 선수가 돌아온 날 남긴 한마디는?', mode: 'homefeed' } as never);
    const without = evaluateHomefeed({ body, title: '그 선수가 돌아온 날 남긴 한마디는', mode: 'homefeed' } as never);
    expect(withQ.details.titleHook).toBe(without.details.titleHook);
  });

  it('issue-story 골격에서 추측 질문형 제목 공식을 뺐다', () => {
    const prompt = read('prompts/homefeed/issue-story.prompt');
    expect(prompt).not.toContain('추측 질문형');
    expect(prompt).toContain('인용 훅형');
    expect(prompt).toContain('정체 숨김형');
  });
});

describe('T13 "알고 보니" — 사장님이 스무 번 넘게 쓴 틀은 결함 · 감점 · 금지가 아니다', () => {
  const lectureTitle = '알고보니 전설의 기록이 코앞.. 안세영 야마구치 코리아오픈 우승 뒤';

  it('결함 목록(과장·클릭베이트)에 걸리지 않는다', () => {
    for (const title of [lectureTitle, lectureTitle.replace('알고보니', '알고 보니')]) {
      const issues = computeHomefeedTitleCriticalIssues(title, '안세영');
      expect(issues.some((issue) => issue.includes('클릭베이트'))).toBe(false);
    }
    // 같은 목록의 다른 낱말은 그대로 걸린다.
    expect(computeHomefeedTitleCriticalIssues('충격 소름 안세영 야마구치 코리아오픈 우승 뒤 기록이 코앞', '안세영')
      .some((issue) => issue.includes('클릭베이트'))).toBe(true);
  });

  it('비이슈 홈판에서 뻔한 AI티 −40 에 걸리지 않는다', () => {
    const issues = evaluateTitleQuality('알고보니 고양이 사료 기준이 달랐다', '고양이 사료', 'homefeed', '반려동물').issues;
    expect(issues).not.toContain('홈판: 뻔한 AI티 표현');
    const hard = evaluateTitleQuality('충격 고양이 사료 기준이 달랐다', '고양이 사료', 'homefeed', '반려동물').issues;
    expect(hard).toContain('홈판: 뻔한 AI티 표현');
  });

  it('B급 훅 금지 목록에서 빠졌다', () => {
    expect(NEO_CLICHE_BLACKLIST).not.toContain('알고보니');
    expect(NEO_CLICHE_BLACKLIST).not.toContain('알고 보니');
    expect(scoreNeoHookTitle('알고 보니 전설의 기록이 코앞.. 안세영 우승 뒤').clicheHits).toEqual([]);
    expect(NEO_CLICHE_BLACKLIST).toContain('꿀팁');
  });
});

