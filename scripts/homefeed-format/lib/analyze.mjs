// Parse cached HTML for every planned post, aggregate by window/category, write result.json and summary.md.
import fs from 'node:fs';
import path from 'node:path';
import { readCached } from './fetchHtml.mjs';
import { parsePost } from './parse.mjs';
import { aggregate } from './aggregate.mjs';
import { writeSummary } from './report.mjs';

function weightsFor(items, poolByCat) {
  const have = {};
  for (const r of items) have[r.meta.category] = (have[r.meta.category] || 0) + 1;
  return (r) => (poolByCat[r.meta.category] || 0) / (have[r.meta.category] || 1) || 0;
}

export async function analyze({ cfg, plan }) {
  const metas = [...plan.sample, ...plan.refSample];
  const records = [];
  const statusCount = { recent: {}, older: {} };
  for (const meta of metas) {
    const html = readCached(cfg.htmlDir, meta.blogId, meta.logNo);
    const st = statusCount[meta.group];
    if (html === null) { st.not_fetched = (st.not_fetched || 0) + 1; continue; }
    let parsed;
    try { parsed = parsePost(html); } catch (e) { parsed = { status: 'parse_error', error: String(e.message || e) }; }
    st[parsed.status] = (st[parsed.status] || 0) + 1;
    records.push({ meta, status: parsed.status, m: parsed.status === 'ok' ? parsed : null });
  }
  const ok = records.filter((r) => r.status === 'ok');
  const recent = ok.filter((r) => r.meta.group === 'recent');
  const short = recent.filter((r) => r.meta.ageDays <= cfg.short);
  const older = ok.filter((r) => r.meta.group === 'older');
  const hfBlog = recent.filter((r) => r.meta.homefeedTops > 0);
  const pb = plan.pool.byCat;
  const groups = {
    short: aggregate(short, weightsFor(short, pb.short)),
    recent: aggregate(recent, weightsFor(recent, pb.recent)),
    homefeedBlogOnly: aggregate(hfBlog),
    older: aggregate(older),
  };
  const byCategory = {};
  for (const c of [...new Set(recent.map((r) => r.meta.category))]) byCategory[c] = aggregate(recent.filter((r) => r.meta.category === c));
  const range = (items) => {
    const t = items.map((r) => r.meta.publishedAt).sort();
    return t.length ? { from: t[0], to: t[t.length - 1] } : null;
  };
  const summaryMeta = {
    runAt: cfg.now.toISOString(), days: cfg.days, short: cfg.short, pool: plan.pool, status: statusCount,
    n: { short: short.length, recent: recent.length, homefeedBlogOnly: hfBlog.length, older: older.length },
    ranges: { short: range(short), recent: range(recent), older: range(older) },
  };
  const result = {
    meta: summaryMeta, groups, byCategory,
    posts: records.map((r) => ({ url: r.meta.url, group: r.meta.group, category: r.meta.category, publishedAt: r.meta.publishedAt, ageDays: r.meta.ageDays, homefeedTops: r.meta.homefeedTops, status: r.status, measure: r.m })),
  };
  fs.writeFileSync(path.join(cfg.out, 'result.json'), JSON.stringify(result, null, 1));
  fs.writeFileSync(path.join(cfg.out, 'summary.md'), writeSummary(result));
  console.log('analyzed', records.length, 'ok', ok.length, JSON.stringify(summaryMeta.n), JSON.stringify(statusCount));
}
