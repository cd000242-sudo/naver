// Build the post pool: benchmark JSON urls dated via the observation ledger (ledger wins when present).
import fs from 'node:fs';
import path from 'node:path';
import { mulberry32, shuffle } from './util.mjs';

const POST_RE = /^https:\/\/blog\.naver\.com\/([A-Za-z0-9_-]+)\/(\d+)$/;

function readLedger(dir) {
  const map = new Map();
  if (!fs.existsSync(dir)) return map;
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort()) {
    for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      if (!line.includes('"k":"seen"')) continue;
      let r;
      try { r = JSON.parse(line); } catch { continue; }
      if (!r.u || !r.p) continue;
      const cur = map.get(r.u);
      if (!cur) map.set(r.u, { p: r.p, first: r.t, last: r.t });
      else { if (r.t < cur.first) cur.first = r.t; if (r.t > cur.last) cur.last = r.t; }
    }
  }
  return map;
}

export function buildPool({ bench, ledger, now }) {
  const data = JSON.parse(fs.readFileSync(bench, 'utf8'));
  const led = readLedger(ledger);
  const topBlogs = data.homefeedTopBlogs || {};
  const byUrl = new Map();
  for (const c of data.candidates || []) {
    for (const s of c.sources || []) {
      if (s.platform !== 'naver-blog') continue;
      const m = POST_RE.exec(s.url || '');
      if (!m) continue;
      let e = byUrl.get(s.url);
      if (!e) {
        e = { url: s.url, blogId: m[1], logNo: m[2], category: c.category || '분야없음', categories: [], jsonPublishedAt: s.publishedAt || null };
        byUrl.set(s.url, e);
      }
      if (!e.categories.includes(c.category)) e.categories.push(c.category);
    }
  }
  const stats = { jsonPosts: byUrl.size, ledgerHit: 0, pMismatch: 0, noDate: 0 };
  const posts = [];
  for (const e of byUrl.values()) {
    const l = led.get(e.url);
    if (l) stats.ledgerHit++;
    const p = (l && l.p) || e.jsonPublishedAt;
    if (l && e.jsonPublishedAt && l.p !== e.jsonPublishedAt) stats.pMismatch++;
    if (!p) { stats.noDate++; continue; }
    const ageDays = Math.max(0, (now.getTime() - new Date(p).getTime()) / 86400000);
    posts.push({
      ...e, publishedAt: p, firstSeen: l ? l.first : null, lastSeen: l ? l.last : null,
      homefeedTops: topBlogs[e.blogId] || 0, ageDays: Math.round(ageDays * 1000) / 1000,
    });
  }
  return { posts, stats, jsonGeneratedAt: data.generatedAt || null };
}

// Equal allocation across categories, capped by availability; leftover is redistributed.
export function allocate(counts, total) {
  const cats = Object.keys(counts);
  const alloc = Object.fromEntries(cats.map((c) => [c, 0]));
  let left = total;
  let open = cats.filter((c) => counts[c] > 0);
  while (left > 0 && open.length) {
    const share = Math.max(1, Math.floor(left / open.length));
    for (const c of open) {
      const give = Math.min(share, counts[c] - alloc[c], left);
      alloc[c] += give;
      left -= give;
      if (left <= 0) break;
    }
    open = open.filter((c) => alloc[c] < counts[c]);
  }
  return alloc;
}

// Category-balanced sample, at most `perBlog` posts per blog. Deterministic for a given seed.
export function samplePosts(posts, { max, perBlog, seed }) {
  const rng = mulberry32(seed);
  const byCat = {};
  for (const p of shuffle(posts, rng)) (byCat[p.category] ||= []).push(p);
  const eligible = {};
  const used = {};
  for (const [c, list] of Object.entries(byCat)) {
    const local = {};
    eligible[c] = list.filter((p) => (local[p.blogId] = (local[p.blogId] || 0) + 1) <= perBlog).length;
  }
  const alloc = allocate(eligible, max);
  const picked = [];
  const order = Object.keys(byCat).sort((a, b) => eligible[a] - eligible[b]);
  for (const c of order) {
    let n = 0;
    for (const p of byCat[c]) {
      if (n >= alloc[c]) break;
      if ((used[p.blogId] || 0) >= perBlog) continue;
      used[p.blogId] = (used[p.blogId] || 0) + 1;
      picked.push(p);
      n++;
    }
  }
  // Fill up if the global per-blog cap left a shortfall.
  if (picked.length < max) {
    const have = new Set(picked.map((p) => p.url));
    for (const p of shuffle(posts, rng)) {
      if (picked.length >= max) break;
      if (have.has(p.url) || (used[p.blogId] || 0) >= perBlog) continue;
      used[p.blogId] = (used[p.blogId] || 0) + 1;
      picked.push(p);
    }
  }
  return picked;
}

// Round-robin over categories so a partial fetch stays category-balanced.
export function interleave(posts, seed) {
  const rng = mulberry32(seed + 7);
  const groups = {};
  for (const p of shuffle(posts, rng)) (groups[p.category] ||= []).push(p);
  const lists = Object.values(groups);
  const out = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}
