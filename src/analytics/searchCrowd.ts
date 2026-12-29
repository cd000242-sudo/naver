/**
 * Who already stands on the first page: the only part of the old "difficulty" that is measured (2026-12-29).
 *
 * The card said "hard to enter" for a shopping keyword with no influencer and no special block, only because this app's own score of the
 * top posts averaged 76. That score says how a text looks to us, not how hard a place is to reach, so it no longer decides anything here.
 */
export type CrowdTier = 'easy' | 'medium' | 'hard' | 'expert';

/** @param influencerRatio share of influencer posts among the cards of the result page, 0~1 */
export function crowdTier(influencerRatio: number): CrowdTier {
  if (influencerRatio >= 0.7) return 'expert';
  if (influencerRatio >= 0.4) return 'hard';
  return influencerRatio >= 0.2 ? 'medium' : 'easy';
}

const CROWD_WORDS: Readonly<Record<CrowdTier, string>> = {
  easy: '인플루언서 글이 적음', medium: '인플루언서 글이 조금 있음', hard: '인플루언서 글이 많음', expert: '인플루언서 글이 대부분',
};

export function describeCrowd(influencerRatio: number, hasSmartblock: boolean): string {
  return `${CROWD_WORDS[crowdTier(influencerRatio)]} (첫 화면의 ${Math.round(influencerRatio * 100)}%${hasSmartblock ? ', AI 스마트블록 있음' : ''})`;
}
