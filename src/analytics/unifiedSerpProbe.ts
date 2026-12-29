/**
 * Unified SERP Probe — 끝판왕 Phase 3.12 (v2.10.195)
 *
 * 정적(검색 API) + 동적(통합탭 HTML) 두 layer를 *통합 호출*하여
 * 가장 풍부한 SERP baseline을 사용자에게 제공.
 *
 * 호출 흐름:
 *   1. probeSerp() — 검색 API + PostView fetch (정적)
 *      → 상위 N개 글 본문 + qualityEvaluator 신호 측정
 *   2. probeDynamicSerp() — 통합탭 HTML 파싱 (동적)
 *      → AI 스마트블록 노출 / 인플루언서 비율 / 실제 노출 순위
 *   3. 두 결과 통합 → 통합 baseline + 진입 난이도 지표
 *
 * fail-safe: 동적 호출 실패해도 정적 결과만으로 baseline 산출 (정상 흐름 유지).
 *
 * 추가 baseline 신호:
 *   - hasSmartblock — AI 스마트블록 노출 여부 (네이버가 AI로 골라 띄우는 영역)
 *   - influencerRatio — 인플루언서 비율 (키워드 진입 난이도)
 *   - difficulty.tier — how many influencers stand on the first page (searchCrowd.ts); our own text score takes no part in it
 */

import { probeSerp, type SerpProbeReport, type SerpProbeOptions } from './serpProbe';
import { probeDynamicSerp, type DynamicSerpReport } from './dynamicSerpProbe';
import type { Mode } from '../content/qualityEvaluator';
import { crowdTier, describeCrowd } from './searchCrowd';

export interface UnifiedSerpReport {
  readonly staticReport: SerpProbeReport;
  readonly dynamicReport: DynamicSerpReport | null;
  readonly probedAt: string;
  readonly difficulty: {
    readonly tier: 'easy' | 'medium' | 'hard' | 'expert';
    readonly reasoning: string;
    readonly influencerRatio: number;       // 0~1
    readonly hasSmartblock: boolean;
    readonly avgSerpFinalScore: number;
  };
}

export interface UnifiedSerpProbeOptions extends SerpProbeOptions {
  readonly skipDynamic?: boolean;          // true 시 동적 호출 건너뜀
  readonly dynamicTimeout?: number;        // 동적 HTML fetch 타임아웃 (기본 8000ms)
}

/**
 * 정적 + 동적 SERP 통합 분석.
 */
export async function probeUnifiedSerp(
  keyword: string,
  clientId: string,
  clientSecret: string,
  options: UnifiedSerpProbeOptions = {},
): Promise<UnifiedSerpReport> {
  const probedAt = new Date().toISOString();

  // 1. 정적 SERP (필수)
  const staticReport = await probeSerp(keyword, clientId, clientSecret, options);

  // 2. 동적 SERP (옵션) — 실패해도 정적 결과만으로 진행
  let dynamicReport: DynamicSerpReport | null = null;
  if (!options.skipDynamic) {
    try {
      dynamicReport = await probeDynamicSerp(keyword, {
        maxCards: options.display ?? 10,
        timeout: options.dynamicTimeout ?? 8000,
      });
      if (!dynamicReport.fetchSuccess) {
        // fetch 실패는 silent — 정적 결과로만 진행
        dynamicReport = null;
      }
    } catch {
      dynamicReport = null;
    }
  }

  // 3. 통합 난이도 산출
  const avgScore = staticReport.baseline?.avgFinalScore ?? 0;
  const totalCards = dynamicReport?.totalCards ?? 0;
  const influencerRatio = totalCards > 0
    ? (dynamicReport?.influencerCount ?? 0) / totalCards
    : 0;
  const hasSmartblock = dynamicReport?.hasSmartblock ?? false;

  const tier = crowdTier(influencerRatio);
  const reasoning = describeCrowd(influencerRatio, hasSmartblock);

  return {
    staticReport,
    dynamicReport,
    probedAt,
    difficulty: {
      tier,
      reasoning,
      influencerRatio,
      hasSmartblock,
      avgSerpFinalScore: avgScore,
    },
  };
}

/**
 * mode를 SerpProbeOptions['mode']로 안전하게 변환.
 */
export function toSerpMode(mode: string | undefined): Mode {
  if (mode === 'homefeed' || mode === 'affiliate' || mode === 'business' || mode === 'custom' || mode === 'mate') {
    return mode;
  }
  return 'seo';
}
