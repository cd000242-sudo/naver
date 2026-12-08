import { describe, expect, it, vi } from 'vitest';
import { guardTitleSwap, judgeHomefeedTitleSwap } from '../content/homefeedTitleSwapGuard.js';

// 2026-12-08: the four real swaps recorded in daily-editorial-reviews (audit ids in the comments). In every one the
// title-review chain replaced the model's own title with a weaker one and the body was rewritten (~130 s extra).
const REAL_SWAPS = [
  { id: 'f1ad85a3f9', original: '2년 만에 김도영 MVP 2회, 이승엽 기록보다 19일 빨랐다', replacement: 'MVP보다 만족한 건 수비상…김도영의 달라진 수비', counts: '미달 0건 → 2건 · 장치 2개 → 1개' },
  { id: '883d093a01', original: 'KGM 렉스턴 스포츠 & 칸 후속이 무쏘라는데, 2,990만 원 신차 vs 중고 칸', replacement: '픽업 세제 혜택의 대가, 고속도로 1차로 지속 주행 금지', counts: '미달 1건 → 1건 · 장치 1개 → 0개' },
  { id: '82506ec128', original: '로제 뼈말라 몸매를 일부 팬들이 걱정한 포토월, 디자이너와 어떤 모습이었나', replacement: '로제의 황금빛 포토월에 찬사와 걱정이 함께 나온 까닭', counts: '미달 1건 → 1건 · 장치 0개 → 0개' },
  { id: '01d71b83aa', original: '카리나 산타의상 예약판매, 실착품 아닌 같은 디자인에 17만원', replacement: '카리나 맞춤 산타복이 일반 판매까지 이어진 까닭', counts: '미달 1건 → 2건 · 장치 1개 → 0개' },
] as const;

describe('homefeed title swap guard — real audit pairs', () => {
  it.each(REAL_SWAPS)('keeps the original title for audit $id and says why with the counts', ({ original, replacement, counts }) => {
    const verdict = judgeHomefeedTitleSwap(original, replacement);
    expect(verdict.accept).toBe(false);
    expect(verdict.reason).toContain(counts);
    expect(verdict.reason).toContain('원래 제목 유지');
  });
});

describe('homefeed title swap guard — judgement', () => {
  const body = '김도영은 올해도 MVP를 받았다. 김도영은 수비상도 받았다. 김도영의 기록은 이승엽보다 19일 빨랐다.';

  it('allows a swap that clears more of the gate and keeps the subject and every number', () => {
    const verdict = judgeHomefeedTitleSwap('김도영이 MVP 2회를 차지했다', '2년 만에 김도영 MVP 2회, 이승엽 기록보다 19일 빨랐다', body);
    expect(verdict.accept).toBe(true);
    expect(verdict.reason).toMatch(/미달 \d건 → \d건/);
  });

  it('rejects a better-scoring swap that drops a number of the original', () => {
    const verdict = judgeHomefeedTitleSwap('김도영 MVP 2회 이승엽보다 19일 빠르다', '2년 만에 김도영 MVP, 이승엽 기록보다 빨랐다', body);
    expect(verdict.accept).toBe(false);
    expect(verdict.reason).toContain('19');
  });

  it('rejects a better-scoring swap that drops an upper-case term such as KGM', () => {
    const verdict = judgeHomefeedTitleSwap('KGM 무쏘 후속', '2년 만에 돌아온 무쏘 후속, 픽업 세제 혜택보다 중요한 것은 따로 있었다', 'KGM 무쏘 후속 소식. KGM 무쏘 후속.');
    expect(verdict.accept).toBe(false);
    expect(verdict.reason).toContain('KGM');
  });

  it('rejects a swap that drops the leading subject when the body is about it', () => {
    const verdict = judgeHomefeedTitleSwap('김도영이 MVP를 차지했다', '2년 만에 이승엽 기록보다 19일 빨랐던 MVP 2회, 이번엔 달랐다', body);
    expect(verdict.accept).toBe(false);
    expect(verdict.reason).toContain('김도영');
  });

  it('keeps an identical or empty replacement as "not a swap"', () => {
    expect(judgeHomefeedTitleSwap('같은 제목', '같은 제목').accept).toBe(false);
    expect(judgeHomefeedTitleSwap('같은 제목', '').accept).toBe(false);
  });
});

// [2026-12-08] The first word of the original title is the "subject" only when it is a name. Opening words (time,
// connective, evaluation, generic labels) are mentioned in most bodies, so they used to block better swaps.
describe('homefeed title swap guard — opening words are not the subject', () => {
  const better = '2년 만에 김도영 MVP 2회, 이승엽 기록보다 19일 빨랐다';
  const bodyAbout = (word: string): string => `${word} 시즌 김도영은 MVP를 받았다. ${word}에도 김도영의 수비는 좋았다. ${word} 기록은 이승엽보다 19일 빨랐다.`;

  it('lets a better swap through when the original starts with "이번 주말 …"', () => {
    const verdict = judgeHomefeedTitleSwap('이번 주말 김도영 MVP 2회 이승엽보다 19일 빠르다', better, bodyAbout('이번'));
    expect(verdict.accept).toBe(true);
    expect(verdict.reason).not.toContain('버림');
  });

  it.each(['이번', '올해', '지금', '결국', '단독', '오늘', '최근', '드디어', '논란의', '지금은', '이게'])(
    'does not treat the opening word "%s" as the subject the replacement must keep', (word) => {
      const verdict = judgeHomefeedTitleSwap(`${word} 김도영 MVP 2회 이승엽보다 19일 빠르다`, better, bodyAbout(word.replace(/[은는의]$/u, '')));
      expect(verdict.reason).not.toContain('버림');
      expect(verdict.accept).toBe(true);
    });

  it.each(['김도영', '손예진', '변우석', '카리나', '렉스턴'])(
    'still rejects a swap that drops the name "%s" the original starts with', (name) => {
      const body = `${name}은 화제였다. ${name}의 소식이 이어졌다. ${name}도 입장을 밝혔다.`;
      const verdict = judgeHomefeedTitleSwap(`${name}이 MVP를 차지했다`, '2년 만에 이승엽 기록보다 19일 빨랐던 MVP 2회, 이번엔 달랐다', body);
      expect(verdict.accept).toBe(false);
      expect(verdict.reason).toContain(`${name}을(를) 버림`);
    });
});

describe('guardTitleSwap — what the review callback returns', () => {
  const swapped = { title: '카리나 맞춤 산타복이 일반 판매까지 이어진 까닭', originalTitle: '카리나 산타의상 예약판매, 실착품 아닌 같은 디자인에 17만원', candidates: [] as unknown[] };

  it('hands back the original title, records the proposal and logs one line when the swap is weaker', () => {
    const log = vi.fn();
    const out = guardTitleSwap(swapped, '카리나 산타의상 예약판매, 실착품 아닌 같은 디자인에 17만원', { log });
    expect(out.title).toBe('카리나 산타의상 예약판매, 실착품 아닌 같은 디자인에 17만원');
    expect(out.swapGuard).toMatchObject({ kept: true, proposedTitle: swapped.title });
    expect(out.candidates).toBe(swapped.candidates);
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toContain('미달 1건 → 2건 · 장치 1개 → 0개');
  });

  it('returns the review result untouched when the swap is allowed or when nothing changed', () => {
    const log = vi.fn();
    const allow = { title: '2년 만에 김도영 MVP 2회, 이승엽 기록보다 19일 빨랐다' };
    expect(guardTitleSwap(allow, '김도영이 MVP 2회를 차지했다', { log, body: '김도영 김도영 김도영' })).toBe(allow);
    const same = { title: '같은 제목' };
    expect(guardTitleSwap(same, '같은 제목', { log })).toBe(same);
    expect(log).not.toHaveBeenCalled();
  });
});

// [2026-12-08] The multi-account / daily path calls the review directly (not through homefeedTitleReview.ts): it must use the same guard.
describe('multi-account / daily path wiring', () => {
  it('main.ts passes the reviewed title through guardTitleSwap with the first title and the body', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const main = readFileSync(join(__dirname, '..', 'main.ts'), 'utf8');
    expect(main).toMatch(/review: async article => guardTitleSwap\(await reviewDailyPublishingTitle\([\s\S]{0,160}\), article\.selectedTitle, \{ body: article\.bodyPlain/);
    expect(main).not.toMatch(/review: article => reviewDailyPublishingTitle\(/);
  });
});
