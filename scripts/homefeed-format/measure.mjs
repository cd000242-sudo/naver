// Measure the editor formatting of recent Naver homefeed blog posts.
// Usage: node scripts/homefeed-format/measure.mjs --days=7 [--short=3] [--max=300] [--ref=60] [--seed=20261201]
//        [--fetch-min=25] [--fetch-only] [--no-fetch] [--now=ISO] [--out=DIR]
// Reads spa/public/data/homefeed-benchmarks.json and data/homefeed-ledger (never writes them). Output (result.json,
// summary.md, the gzip HTML cache) goes to --out, by default .cache/homefeed-format (git-ignored).
// The daily job runs this, then publish-profile.mjs turns result.json into spa/public/data/homefeed-format.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPool, samplePosts, interleave } from './lib/pool.mjs';
import { fetchAll } from './lib/fetchHtml.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');

function parseArgs(argv) {
  const o = {};
  for (const a of argv) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    if (m) o[m[1]] = m[2] === undefined ? true : m[2];
  }
  return o;
}

const countBy = (list) => list.reduce((o, p) => ({ ...o, [p.category]: (o[p.category] || 0) + 1 }), {});
const a = parseArgs(process.argv.slice(2));
const cfg = {
  days: Number(a.days ?? 7),
  short: Number(a.short ?? 3),
  max: Number(a.max ?? 300),
  ref: Number(a.ref ?? 60),
  refMaxDays: Number(a['ref-max-days'] ?? 30),
  perBlog: Number(a['per-blog'] ?? 3),
  seed: Number(a.seed ?? 20261201),
  fetchMin: Number(a['fetch-min'] ?? 25),
  bench: a.bench || `${REPO}/spa/public/data/homefeed-benchmarks.json`,
  ledger: a.ledger || `${REPO}/data/homefeed-ledger`,
  out: a.out || path.join(REPO, '.cache', 'homefeed-format'),
  now: a.now ? new Date(a.now) : new Date(),
};
cfg.htmlDir = path.join(cfg.out, 'html');
fs.mkdirSync(cfg.out, { recursive: true });

const { posts, stats, jsonGeneratedAt } = buildPool(cfg);
const recent = posts.filter((p) => p.ageDays <= cfg.days);
const older = posts.filter((p) => p.ageDays > cfg.days);
const refPool = older.filter((p) => p.ageDays <= cfg.refMaxDays);
const sample = samplePosts(recent, { max: cfg.max, perBlog: cfg.perBlog, seed: cfg.seed });
const refSample = cfg.ref > 0 ? samplePosts(refPool, { max: cfg.ref, perBlog: cfg.perBlog, seed: cfg.seed + 1 }) : [];
const plan = {
  cfg: { ...cfg, now: cfg.now.toISOString() },
  pool: { ...stats, jsonGeneratedAt, recent: recent.length, older: older.length, refPool: refPool.length, recentShort: recent.filter((p) => p.ageDays <= cfg.short).length,
    byCat: { recent: countBy(recent), short: countBy(recent.filter((p) => p.ageDays <= cfg.short)) } },
  sample: sample.map((p) => ({ ...p, group: 'recent' })),
  refSample: refSample.map((p) => ({ ...p, group: 'older' })),
};
fs.writeFileSync(path.join(cfg.out, 'sample.json'), JSON.stringify(plan, null, 1));
console.log('pool', plan.pool, 'sample', sample.length, 'ref', refSample.length);

if (!a['no-fetch']) {
  const order = [...interleave(sample, cfg.seed), ...interleave(refSample, cfg.seed)];
  const logFile = path.join(cfg.out, 'fetch-log.jsonl');
  const res = await fetchAll(cfg.htmlDir, order, {
    logFile, maxMinutes: cfg.fetchMin,
    onProgress: (i, n, s) => console.log(`fetch ${i}/${n} last=${s}`),
  });
  const stop = res.find((r) => r.stop);
  console.log('fetch done', res.length, stop ? `stopped: ${stop.stop} at ${stop.at}` : 'complete');
}

if (!a['fetch-only']) {
  const { analyze } = await import('./lib/analyze.mjs');
  await analyze({ cfg, plan });
}
