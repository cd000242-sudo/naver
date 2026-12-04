import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { goldenOf } from '../src/lib/affiliateGolden.mjs';
import { assessAffiliateRecommendation } from '../src/lib/affiliateRecommendation.mjs';

test('첫 화면 경쟁이 높은 동일 상품 검색어만 근거와 경고를 함께 표시한다', async () => {
  const vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)),
    server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
  try {
    const { assessmentForGolden, displayGolden, GoldenRatioBadge } = await vite.ssrLoadModule('/src/components/leword/AffiliateGoldenParts.tsx');
    const now = Date.parse('2026-12-04T03:00:00Z');
    const measuredAt = new Date(now).toISOString();
    const query = '타이탄 방한마스크';
    const record = { query, serpQuery: query, monthlySearches: 1500, documentCount: 100, serpTop: { sampled: 10, exact: 8 },
      measuredAt, source: 'naver-searchad+blog-search' };
    const item = { name: query, keyword: query, keywordEvidence: [record] };
    const initial = assessAffiliateRecommendation(item, { now, collectedAt: measuredAt });
    const golden = goldenOf(item, initial, { now, collectedAt: measuredAt, measuredAt, enrich: new Map() });
    assert.equal(golden.priority.crowded, true);
    assert.equal(golden.priority.tier, 0);
    assert.deepEqual(initial.reasons, ['competition-saturated']);
    const selected = assessmentForGolden(item, golden, initial, now, measuredAt);
    assert.equal(selected.status, 'research');
    assert.equal(displayGolden(golden, initial, selected).priority.tier, 0);
    assert.match(renderToStaticMarkup(createElement(GoldenRatioBadge, { golden })), /첫 화면 경쟁 높음/);
    for (const other of [
      { ...golden, docs: 999 }, { ...golden, query: '다른 상품' },
      { ...golden, priority: { ...golden.priority, tier: 3 } },
    ]) {
      const result = assessmentForGolden(item, other, initial, now, measuredAt);
      assert.ok(result.status === 'excluded' || !result.reasons.includes('direct-competition-needs-review'));
    }
    for (const reason of ['product-stale-or-unverified', 'product-intent-mismatch', 'same-query-serp-unverified']) {
      assert.equal(assessmentForGolden(item, golden, { ...initial, reasons: [...initial.reasons, reason] }, now, measuredAt).status, 'excluded');
    }
    assert.equal(assessmentForGolden(item, golden, initial, now, measuredAt, true).status, 'excluded');
  } finally {
    await vite.close();
  }
});
