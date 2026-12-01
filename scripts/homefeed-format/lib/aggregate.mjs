// Aggregation of per-post measurements into distributions (counts, shares, medians, combos).
import { numStats } from './util.mjs';

const pct = (x) => Math.round(x * 1000) / 10;

export function dist(items, key, weights) {
  const counts = {}; const w = {};
  let total = 0; let wTotal = 0;
  for (const it of items) {
    const k = typeof key === 'function' ? key(it) : it[key];
    if (k === undefined || k === null) continue;
    const wt = weights ? weights(it) : 1;
    counts[k] = (counts[k] || 0) + 1; w[k] = (w[k] || 0) + wt;
    total++; wTotal += wt;
  }
  const out = {};
  for (const k of Object.keys(counts).sort((a, b) => counts[b] - counts[a])) {
    out[k] = { n: counts[k], pct: pct(counts[k] / total), ...(weights ? { weightedPct: pct(w[k] / wTotal) } : {}) };
  }
  return out;
}

export function combos(items, weights, fine) {
  return dist(items, (r) => {
    const m = r.m;
    const head = fine && m.headingMethod === 'quote' ? `quote:${m.headingQuoteShape}` : m.headingMethod;
    return `${head} | ${m.alignLabel} | ${m.emphasisLabel}`;
  }, weights);
}

const share = (items, f) => (items.length ? pct(items.filter(f).length / items.length) : null);
const stat = (items, f) => numStats(items.map(f));

function usageDist(items, getMap) {
  const posts = {}; const total = {};
  for (const r of items) {
    const map = getMap(r) || {};
    for (const [k, n] of Object.entries(map)) { if (!(n > 0)) continue; posts[k] = (posts[k] || 0) + 1; total[k] = (total[k] || 0) + n; }
  }
  const out = {};
  for (const k of Object.keys(posts).sort((a, b) => posts[b] - posts[a])) out[k] = { posts: posts[k], postPct: pct(posts[k] / items.length), instances: total[k] };
  return out;
}

function topColors(items, getMap, n = 5) {
  const t = {}; const posts = {};
  for (const r of items) for (const [k, c] of Object.entries(getMap(r) || {})) { t[k] = (t[k] || 0) + c; posts[k] = (posts[k] || 0) + 1; }
  return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, n).map(([color, phrases]) => ({ color, phrases, posts: posts[color] }));
}

export function aggregate(items, weights) {
  const n = items.length;
  if (!n) return { n: 0 };
  const photoComp = items.filter((r) => r.m.images.components > 0);
  const capPhotos = photoComp.reduce((a, r) => a + r.m.images.captioned, 0);
  const allPhotoComps = photoComp.reduce((a, r) => a + r.m.images.components, 0);
  return {
    n,
    headingMethod: dist(items, (r) => r.m.headingMethod, weights),
    headingQuoteShape: dist(items.filter((r) => r.m.headingMethod === 'quote'), (r) => r.m.headingQuoteShape),
    headingMixedPct: share(items, (r) => r.m.headingMixed),
    headingTotal: stat(items, (r) => r.m.headingTotal),
    styledKinds: usageDist(items, (r) => r.m.styledKinds),
    headingCenterRatioMedian: stat(items, (r) => r.m.headingCenterRatio).median,
    quoteShapesAny: usageDist(items, (r) => r.m.quotes.all),
    quoteShapesAsHeading: usageDist(items, (r) => r.m.quotes.heading),
    quotesPerPost: stat(items, (r) => r.m.counts.quotes),
    align: dist(items, (r) => r.m.alignLabel, weights),
    centerRatio: stat(items, (r) => r.m.align.centerRatio),
    emphasis: dist(items, (r) => r.m.emphasisLabel, weights),
    emphasisPhrases: { bold: stat(items, (r) => r.m.emphasis.bold), color: stat(items, (r) => r.m.emphasis.color), highlight: stat(items, (r) => r.m.emphasis.highlight) },
    emphasisAnyPct: { bold: share(items, (r) => r.m.emphasis.bold > 0), color: share(items, (r) => r.m.emphasis.color > 0), highlight: share(items, (r) => r.m.emphasis.highlight > 0), underline: share(items, (r) => r.m.emphasis.underline > 0) },
    topColors: topColors(items, (r) => r.m.colors), topHighlights: topColors(items, (r) => r.m.bgs),
    baseFontSize: dist(items, (r) => r.m.base.fs), baseFont: dist(items, (r) => r.m.base.ff), baseColor: dist(items, (r) => r.m.base.color),
    photos: stat(items, (r) => r.m.images.photos), imageLayout: dist(items, (r) => r.m.imageLayout),
    groupKinds: usageDist(items, (r) => r.m.images.groupKinds),
    captionPostPct: share(items, (r) => r.m.images.captioned > 0),
    captionPhotoPct: allPhotoComps ? pct(capPhotos / allPhotoComps) : null,
    sourcePostPct: { inCaption: share(items, (r) => r.m.source.inCaption > 0), shortLine: share(items, (r) => r.m.source.shortLine > 0), anywhere: share(items, (r) => r.m.source.anywhere) },
    dividerShapes: usageDist(items, (r) => r.m.divider), dividersPerPost: stat(items, (r) => r.m.counts.dividers),
    extras: {
      tablePostPct: share(items, (r) => r.m.counts.tables > 0), stickerPostPct: share(items, (r) => r.m.counts.stickers > 0),
      placePostPct: share(items, (r) => r.m.counts.places > 0), videoPostPct: share(items, (r) => r.m.counts.videos > 0),
      linkCardPostPct: share(items, (r) => r.m.counts.linkCards > 0), dividerPostPct: share(items, (r) => r.m.counts.dividers > 0),
      stickers: stat(items, (r) => r.m.counts.stickers),
    },
    otherTypes: usageDist(items, (r) => r.m.other),
    text: {
      chars: stat(items, (r) => r.m.text.chars), paragraphs: stat(items, (r) => r.m.text.paragraphs),
      avgParaChars: stat(items, (r) => r.m.text.avgParaChars), shortParaRatio: stat(items, (r) => r.m.text.shortParaRatio),
      blankParaRatio: stat(items, (r) => r.m.text.blankParaRatio),
    },
    endsQuestionPct: share(items.filter((r) => r.m.endsQuestion !== null), (r) => r.m.endsQuestion),
    hashtagsInBody: stat(items, (r) => r.m.hashtagsInBody), hashtagBodyPostPct: share(items, (r) => r.m.hashtagsInBody > 0),
    combos: combos(items, weights, false), combosFine: combos(items, weights, true),
  };
}
