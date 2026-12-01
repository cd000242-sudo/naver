import { describe, expect, it } from 'vitest';

import { computeHomefeedIntroCriticalIssues } from '../contentTitleValidators';

/**
 * [2026-09-04] 홈판 게이트의 "독자 상황 결여"를 도입부 패치 사유로 삼았었다(낱말 단서가 없으면 결함).
 * [2026-12-01 v2.11.414] 뒤집는다. 최근 7일 홈판 글 360편의 첫 세 문장을 재 보니 62%에 "상황" 단서 낱말이 없고 82%에
 * "가치" 단서 낱말이 없었다. 단서 낱말이 없다는 것만으로는 도입부를 다시 쓰지 않는다.
 */
describe('홈판 도입부 — 단서 낱말이 없다는 것은 고쳐 쓸 사유가 아니다', () => {
  it('분석형 · 사실형 도입부는 그대로 둔다', () => {
    const issues = computeHomefeedIntroCriticalIssues(
      '인사청문회를 앞둔 이번 공방의 핵심은 후보자의 직접 활동이 확정됐느냐가 아니라 조직문화 문제를 알았거나 묵인했는지입니다. 사안마다 제기된 근거와 해명이 다릅니다.',
    );
    expect(issues).toEqual([]);
  });

  it('독자 상황과 얻을 것이 첫 화면에 있는 도입부도 통과', () => {
    const issues = computeHomefeedIntroCriticalIssues(
      '청문회 기사만 보면 언더조직·보조금·겸직이 한 덩어리로 보여서 헷갈리기 쉬워요. 이 글은 세 쟁점을 따로 떼어 어디서 갈리는지 기준을 잡아 드립니다.',
    );
    expect(issues).toEqual([]);
  });

  it('길이 초과는 여전히 잡는다', () => {
    const long = '처음 보면 헷갈려요. 기준을 드릴게요. 하나. 둘. 셋. 넷. 다섯. 여섯.';
    expect(computeHomefeedIntroCriticalIssues(long)).toContain('도입부가 너무 김');
    expect(computeHomefeedIntroCriticalIssues('')).toEqual([]);
  });
});
