// The last cleaning passes may not break what the article says (2026-12-26 review).
import { describe, expect, it } from 'vitest';
import { removeDuplicateHeadings } from '../contentDuplicateCleanup';
import { optimizeContentForNaver } from '../contentOptimizer';

const clean = (body: string): string => String(optimizeContentForNaver(body, 'friendly', true, { skipDictInjection: true }));

describe('final cleaning', () => {
  it('keeps one whole emoji and the line break after it', () => {
    expect(clean('정말 좋았어요 😊😊😊\n\n다음 줄이에요')).toBe('정말 좋았어요 😊\n\n다음 줄이에요');
  });
  it('keeps ratings but still drops decoration', () => {
    expect(clean('평균은 ★★★★☆ 이었어요')).toContain('★★★★☆');
    expect(clean('별점 ★★★★★ 을 준 분이 많아요')).toContain('★★★★★');
    expect(clean('◆◆◆◆ 오늘 소식 ★★★★★ 시작')).not.toMatch(/[◆★]{3,}/);
  });
  it('does not take two facts that differ in a number for a repeat', () => {
    const lines = ['1인 가구는 소득이 월 71만 원보다 적으면 생계급여를 받을 수 있습니다.', '2인 가구는 소득이 월 117만 원보다 적으면 생계급여를 받을 수 있습니다.', '3인 가구는 소득이 월 150만 원보다 적으면 생계급여를 받을 수 있습니다.'];
    const body = `${'앞쪽 이야기는 서로 다른 말로 길게 이어집니다. '.repeat(3)}\n\n${lines.join('\n\n')}\n\n${lines.join(' ')}`;
    const out = removeDuplicateHeadings(body, []);
    for (const line of lines) expect(out).toContain(line);
  });
});
