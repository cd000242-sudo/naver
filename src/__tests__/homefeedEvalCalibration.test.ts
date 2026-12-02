import { describe, expect, it } from 'vitest';
import { evaluateHomefeed } from '../content/evaluators/homefeedEval.js';

/**
 * v2.11.417 — the homefeed score no longer rewards cue words that real homefeed posts use less.
 * Measured 2026-12-02 on 360 posts of the last 7 days (C:/vc/homefeed_format/eval_measure.mjs):
 *   · a "가치" word in the title (기준·차이·이유 …): 21% of posts without a homefeed top record, 13% with one, 0 of 22 regulars
 *   · a "가치" word in the first 260 characters: 37% without a record, 25% with one
 *   · more than 85% short sentences lost points, which 48% of the posts (77% of the regulars) do
 * The title now counts the lecture's hook devices (the title gate's own rule), the opening is judged by the wording
 * defects the app already fixes (homefeedIntroOpening), and short lines are not a fault.
 */
const body = (opening: string) => [
  opening,
  '경기 뒤 그는 방망이보다 글러브 이야기를 먼저 꺼냈다.',
  '',
  '작년 실책은 서른 개였다.',
  '올해는 열두 개로 줄었다.',
  '',
  '코치는 "발이 먼저 움직였다"고 말했다.',
  '그 말이 시상식장에서 다시 나왔다.',
  '',
  '수비상을 받은 날 그는 웃었다.',
  '다음 목표를 묻자 짧게 답했다.',
].join('\n');
const evaluate = (title: string, text: string, primaryKeyword = '김도영') => evaluateHomefeed({
  title, body: text, primaryKeyword, mode: 'homefeed', contentMode: 'homefeed', groundingText: `${title}\n${text}`, rawText: text,
});

describe('도입부 — 낱말이 아니라 결함으로 본다', () => {
  it('상황 · 가치 낱말이 없어도 결함 없는 도입부는 만점이고 지적이 없다', () => {
    const result = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', body('김도영이 시상식에서 가장 오래 들고 있던 트로피는 수비상이었다.'));
    expect(result.details.introStrength).toBe(18);
    expect(result.issues.join('\n')).not.toContain('첫 화면');
  });

  it('"피드에서 ○○ 소식을 보면 헷갈리죠"로 열면 낱말이 다 있어도 감점하고 지적한다', () => {
    const stock = '피드에서 김도영 MVP 소식을 보면 무엇이 기준인지 헷갈리죠.';
    const result = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', body(stock));
    expect(result.details.introStrength).toBeLessThan(14);
    expect(result.issues.join('\n')).toContain('첫 화면');
    expect(result.suggestions.join('\n')).toContain('사건·장면·숫자·자료 속 말');
    expect(result.suggestions.join('\n')).not.toContain('판단 기준을 첫 2~3문장에 배치');
  });

  it('"최근 ○○가 화제입니다"로 열면 감점한다', () => {
    const result = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', body('최근 김도영의 수상 소식이 화제입니다.'));
    expect(result.details.introStrength).toBeLessThan(14);
  });

  it('진행 안내("알아볼게요")가 도입부에 있으면 감점한다', () => {
    const result = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', body('김도영이 수비상을 받았다. 무엇이 달라졌는지 순서대로 알아볼게요.'));
    expect(result.details.introStrength).toBeLessThan(14);
  });
});

describe('도입부는 첫 세 문장만 본다', () => {
  it('넷째 문장 뒤(본문)에 있는 "알아볼게요"는 도입부 결함이 아니다', () => {
    const text = body('김도영이 시상식에서 가장 오래 들고 있던 트로피는 수비상이었다.').replace('다음 목표를 묻자 짧게 답했다.', '다음 편에서 기록을 순서대로 알아볼게요.');
    const result = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', text);
    expect(result.details.introStrength).toBe(18);
  });
});

describe('제목 — 강의의 장치를 센다', () => {
  it('가치 낱말이 없어도 장치가 둘 이상이면 읽을 이유가 있는 제목이다', () => {
    const hooked = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', body('김도영이 시상식에서 가장 오래 들고 있던 트로피는 수비상이었다.'));
    const plain = evaluate('김도영 시상식 수상 소식 정리 글', body('김도영이 시상식에서 가장 오래 들고 있던 트로피는 수비상이었다.'));
    expect(hooked.details.titleHook).toBeGreaterThan(plain.details.titleHook);
  });

  it('가치 낱말이 있는 제목은 지금까지처럼 인정한다', () => {
    const result = evaluate('김도영 수비가 달라진 이유, 코치가 꼽은 한 가지', body('김도영이 시상식에서 가장 오래 들고 있던 트로피는 수비상이었다.'));
    expect(result.details.titleHook).toBeGreaterThanOrEqual(13);
  });

  it('과장 표현은 지금까지처럼 크게 깎는다', () => {
    const result = evaluate('"충격" 김도영 대박 소식, 2년 만에 달라졌다', body('김도영이 시상식에서 가장 오래 들고 있던 트로피는 수비상이었다.'));
    expect(result.details.titleHook).toBeLessThanOrEqual(3);
  });
});

describe('짧은 문장', () => {
  it('짧은 줄로만 쓴 글을 깎지 않는다', () => {
    const result = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', body('김도영이 가장 오래 들고 있던 건 수비상이었다.'));
    expect(result.details.shortSentenceRatio).toBe(10);
  });

  it('긴 문장뿐인 글은 지금까지처럼 깎는다', () => {
    const long = Array.from({ length: 8 }, (_, index) => `김도영이 올해 시상식에서 받은 상과 그 상을 받기까지 코치진이 설명한 훈련 과정 가운데 ${index + 1}번째 대목을 길게 이어서 적는다`).join('. ');
    const result = evaluate('"MVP보다 수비상"…2년 만에 달라진 김도영', `${long}.`);
    expect(result.details.shortSentenceRatio).toBeLessThan(10);
  });
});
