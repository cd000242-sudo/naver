import { describe, expect, it } from 'vitest';
import { sanitizeTitleSpecialChars } from '../contentTitleHelpers';

// 2026-12-08: the thousands-separator guard also glued "없는데, 2029년" into "없는데,2029년" (2 of the last 11 titles).
describe('sanitizeTitleSpecialChars — comma spacing', () => {
  it.each([
    ['EV7 출시 소식은 아직 없는데, 2029년까지 기다려야 할까', 'EV7 출시 소식은 아직 없는데, 2029년까지 기다려야 할까'],
    ['가격은 오르는데, 1000원 더 내야 한다', '가격은 오르는데, 1000원 더 내야 한다'],
    ['2023년, 2024년 연속 우승', '2023년, 2024년 연속 우승'],
    ['신차 2,990만 원 vs 중고 칸', '신차 2,990만 원 vs 중고 칸'],
    ['1,234명이 몰렸다', '1,234명이 몰렸다'],
    ['1,234,567원을 돌려받는다', '1,234,567원을 돌려받는다'],
  ])('keeps "%s" as is', (title, expected) => {
    expect(sanitizeTitleSpecialChars(title)).toBe(expected);
  });

  it('still joins a thousands separator that was typed with a space', () => {
    expect(sanitizeTitleSpecialChars('가격 2, 990만 원')).toBe('가격 2,990만 원');
  });

  it('still puts one space after a comma that follows a word', () => {
    expect(sanitizeTitleSpecialChars('없는데,2029년까지')).toBe('없는데, 2029년까지');
  });
});
