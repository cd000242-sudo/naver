// src/content/homefeedTitleCtrBonus.ts
//
// The homefeed CTR / Neo-Hook part of the title quality score. Moved out of contentTitleEvaluator.ts unchanged
// (2026-12-08, file size limit). The two scorers are still loaded lazily, exactly as before: when they cannot be
// loaded the bonus is 0 and the rest of the score stands.

/**
 * Points to add to a homefeed title's quality score.
 * [v1.8.1 LDF Phase 2] CTR prediction, [v2.6.0 Neo-Hook] novelty axis (paradox · senses · spoken tone, minus the
 * extended cliche list). The Neo-Hook total already contains the base CTR score, so only one of the two is applied.
 */
export function computeHomefeedCtrBonus(title: string, categoryHint?: string): number {
  try {
    const { scoreTitleForHomefeed } = require('./ctrCombat.js');
    const ctrResult = scoreTitleForHomefeed(title, categoryHint);
    try {
      const { scoreNeoHookTitle } = require('./neoHookTitles.js');
      const neo = scoreNeoHookTitle(title, { category: categoryHint, baseCTRScore: ctrResult.score });
      // Weighted slightly above the plain CTR score.
      const neoBonus = Math.round((neo.totalScore - 50) * 0.4);
      if (neoBonus !== 0) {
        console.log(`[TitleQuality] 🎯 Neo-Hook ${neo.totalScore}점 (${neo.verdict}) → ${neoBonus > 0 ? '+' : ''}${neoBonus}점`);
        if (neo.noveltyMatches.length > 0) console.log(`[TitleQuality] 🌟 신박 매칭: ${neo.noveltyMatches.join(', ')}`);
        if (neo.clicheHits.length > 0) console.log(`[TitleQuality] ⛔ B급 훅: ${neo.clicheHits.join(', ')}`);
      }
      return neoBonus;
    } catch {
      // Neo-Hook unavailable: the plain CTR score alone.
      return Math.round((ctrResult.score - 50) * 0.3);
    }
  } catch {
    // ctrCombat unavailable: no bonus.
    return 0;
  }
}
