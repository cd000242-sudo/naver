// Polite sequential fetcher with a gzip file cache (read-only GET, no login).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { sleep } from './util.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export function cachePath(dir, blogId, logNo) {
  return path.join(dir, `${blogId}_${logNo}.html.gz`);
}

export function readCached(dir, blogId, logNo) {
  const f = cachePath(dir, blogId, logNo);
  return fs.existsSync(f) ? zlib.gunzipSync(fs.readFileSync(f)).toString('utf8') : null;
}

async function once(blogId, logNo) {
  const url = `https://blog.naver.com/PostView.naver?blogId=${encodeURIComponent(blogId)}&logNo=${logNo}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9', Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(30000),
  });
  return { code: res.status, html: res.status === 200 ? await res.text() : '' };
}

// One post: cache hit, or a single GET with one retry after 5 s.
export async function getPost(dir, blogId, logNo) {
  if (fs.existsSync(cachePath(dir, blogId, logNo))) return { status: 'cached', cached: true };
  let last = 'error';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await once(blogId, logNo);
      if (r.code === 200 && r.html.length > 2000) {
        fs.writeFileSync(cachePath(dir, blogId, logNo), zlib.gzipSync(r.html));
        return { status: 'ok', cached: false };
      }
      last = `http_${r.code}`;
    } catch (e) {
      last = `net_${e.name || 'error'}`;
    }
    if (attempt === 0) await sleep(5000);
  }
  return { status: last, cached: false };
}

// Sequential (concurrency 1), 1-2 s between network requests, stops on a run of failures.
export async function fetchAll(dir, posts, { logFile, maxMinutes, onProgress }) {
  fs.mkdirSync(dir, { recursive: true });
  const started = Date.now();
  let consecutiveFail = 0;
  const results = [];
  for (let i = 0; i < posts.length; i++) {
    if ((Date.now() - started) / 60000 > maxMinutes) { results.push({ stop: 'time_budget', at: i }); break; }
    const p = posts[i];
    const r = await getPost(dir, p.blogId, p.logNo);
    fs.appendFileSync(logFile, JSON.stringify({ t: new Date().toISOString(), url: p.url, status: r.status }) + '\n');
    results.push({ url: p.url, ...r });
    consecutiveFail = r.status === 'ok' || r.status === 'cached' ? 0 : consecutiveFail + 1;
    if (consecutiveFail >= 8) { results.push({ stop: 'consecutive_failures', at: i }); break; }
    if (onProgress && i % 25 === 0) onProgress(i, posts.length, r.status);
    if (!r.cached) await sleep(1000 + Math.random() * 1000);
  }
  return results;
}
