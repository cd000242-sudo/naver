/** [2026-09-06] 제목 약속 미이행 재생성 — 바닥 0.6, 약속 2개 이상일 때만, 지시문은 미상환 항목을 그대로 적는다. */
import { describe, expect, it } from 'vitest';
import { TITLE_ANSWER_RETRY_FLOOR, TITLE_ANSWER_RETRY_FLOOR_HOMEFEED, buildTitleAnswerRetryInstruction, shouldRetryForTitleAnswer } from '../content/titleAnswerRetry';
import { checkTitleAnswer } from '../content/titleAnswerCheck';

describe('shouldRetryForTitleAnswer', () => {
  it('응답률이 바닥 아래이고 약속이 둘 이상일 때만 참', () => {
    expect(TITLE_ANSWER_RETRY_FLOOR).toBe(0.6);
    expect(shouldRetryForTitleAnswer({ checked: true, answerRate: 0.33, promised: ['도시가스', '현금'] })).toBe(true);
    expect(shouldRetryForTitleAnswer({ checked: true, answerRate: 0.6, promised: ['a', 'b'] })).toBe(false);
    expect(shouldRetryForTitleAnswer({ checked: true, answerRate: 0, promised: ['하나'] })).toBe(false);
    expect(shouldRetryForTitleAnswer({ checked: false, answerRate: 0, promised: ['a', 'b'] })).toBe(false);
    expect(shouldRetryForTitleAnswer(null)).toBe(false);
  });

  // [2026-12-09 R16] 홈판은 정확히 50% 를 통과시킨다 — 다른 모드는 그대로 0.6.
  it('홈판 바닥은 0.5 이고(정확히 절반은 통과), 다른 모드는 0.6 그대로다', () => {
    expect(TITLE_ANSWER_RETRY_FLOOR_HOMEFEED).toBe(0.5);
    const base = { title: '"이승엽보다 19일 빨랐던 MVP", 정작 가장 만족한 트로피는 따로 있었다', introduction: '이승엽 기록을 넘은 이야기입니다.', body: '이승엽과 트로피 이야기입니다. 수비상이 먼저였어요.' };
    const feed = checkTitleAnswer({ ...base, mode: 'homefeed' });
    const search = checkTitleAnswer({ ...base, mode: 'seo' });
    expect(feed.checked).toBe(true);
    expect(feed.retryFloor).toBe(TITLE_ANSWER_RETRY_FLOOR_HOMEFEED);
    expect(search.retryFloor).toBeUndefined();
    expect(shouldRetryForTitleAnswer({ checked: true, answerRate: 0.5, promised: ['a', 'b', 'c', 'd'], retryFloor: 0.5 })).toBe(false);
    expect(shouldRetryForTitleAnswer({ checked: true, answerRate: 0.5, promised: ['a', 'b', 'c', 'd'] })).toBe(true);
    expect(shouldRetryForTitleAnswer({ checked: true, answerRate: 0.33, promised: ['a', 'b', 'c'], retryFloor: 0.5 })).toBe(true);
  });
});

describe('buildTitleAnswerRetryInstruction', () => {
  it('제목·미상환 항목·응답률을 담고, 제목 변경으로 맞추는 길을 막는다', () => {
    const text = buildTitleAnswerRetryInstruction('겨울 난방비 절약 방법, 도시가스 캐시백과 현금 지원', { promised: ['도시가스', '현금', '캐시백'], echoedOnly: [], answerRate: 0.33 }, ['도시가스', '현금']);
    expect(text.startsWith('[제목 약속 미이행 — 반드시 고칠 것]')).toBe(true);
    expect(text).toContain('도시가스, 현금 (본문 응답 33%)');
    expect(text).toContain('제목은 그대로 두고 본문을 채운다');
    expect(text).toContain('지어내지 않는다');
  });
});
