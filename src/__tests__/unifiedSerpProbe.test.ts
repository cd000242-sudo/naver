/**
 * unifiedSerpProbe 단위 테스트
 *
 * 첫 화면 판정 + mode 변환 함수만 테스트 (네트워크 의존 0).
 * probeUnifiedSerp 자체는 통합 테스트 영역 (실제 API 필요).
 */

import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { crowdTier, describeCrowd } from '../analytics/searchCrowd';
import { toSerpMode } from '../analytics/unifiedSerpProbe';

describe('toSerpMode', () => {
  it('seo 모드 정상', () => {
    expect(toSerpMode('seo')).toBe('seo');
  });

  it('homefeed/affiliate/business/custom 정상 전달', () => {
    expect(toSerpMode('homefeed')).toBe('homefeed');
    expect(toSerpMode('affiliate')).toBe('affiliate');
    expect(toSerpMode('business')).toBe('business');
    expect(toSerpMode('custom')).toBe('custom');
    expect(toSerpMode('mate')).toBe('mate');
  });

  it('알 수 없는 모드는 seo로 fallback', () => {
    expect(toSerpMode('unknown')).toBe('seo');
    expect(toSerpMode(undefined)).toBe('seo');
    expect(toSerpMode('')).toBe('seo');
  });
});

// [2026-12-29] "진입 어려움" stood on a shopping post with no influencer on the page: only this app's own score of the top posts said so.
describe('검색 첫 화면에 누가 서 있나', () => {
  it('인플루언서 비율로만 정한다', () => {
    expect([0, 0.19, 0.2, 0.39, 0.4, 0.69, 0.7, 1].map(crowdTier)).toEqual(['easy', 'easy', 'medium', 'medium', 'hard', 'hard', 'expert', 'expert']);
  });
  it('쉽다 · 어렵다 · 노출된다는 말을 하지 않는다', () => {
    for (const ratio of [0, 0.3, 0.5, 0.9]) expect(describeCrowd(ratio, true)).not.toMatch(/진입|노출|쉬움|어려움/);
    expect(describeCrowd(0.45, false)).toBe('인플루언서 글이 많음 (첫 화면의 45%)');
  });
  it('우리 점수가 높아도 첫 화면 판정은 그대로다', async () => {
    vi.doMock('../analytics/serpProbe', () => ({ probeSerp: async () => ({ baseline: { avgFinalScore: 99 } }) }));
    vi.resetModules();
    const { probeUnifiedSerp } = await import('../analytics/unifiedSerpProbe');
    const report = await probeUnifiedSerp('남자 방한화', 'id', 'secret', { skipDynamic: true });
    expect(report.difficulty.tier).toBe('easy');
  });
  it('화면에 "진입 어려움"이라는 말이 남아 있지 않다', () => {
    const screen = readFileSync('src/renderer/renderer.ts', 'utf8');
    expect(screen).not.toMatch(/진입 어려움|진입 쉬움|진입 중간|일반 블로그 노출 한계/);
  });
});
