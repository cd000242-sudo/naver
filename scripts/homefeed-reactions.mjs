#!/usr/bin/env node
/**
 * 두 번 이상 실제 측정한 원문의 최근 반응 변화만 배포한다.
 * 장부는 공개 채널의 자료이며 앱 연동, 회원 통계, 인증 정보는 읽지 않는다.
 * node scripts/homefeed-reactions.mjs [--out=spa/dist/data/homefeed-reactions.json] [--dry-run]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(import.meta.url);
const project = resolve(dirname(file), '..');
const minute = 60_000;
const day = 1_440 * minute;
const kst = 9 * 60 * minute;
const fields = ['likes', 'comments', 'views'];
const list = value => Array.isArray(value) ? value : [];
const iso = ms => new Date(ms).toISOString();

function instant(input) {
  if (typeof input !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(input)) return NaN;
  const date = input.slice(0,10);
  const ms = Date.parse(input);
  return Number.isFinite(ms) && iso(Date.parse(date)).startsWith(date) ? ms : NaN;
}

function publicPost(raw) {
  if (typeof raw !== 'string' || raw.length > 1200 || !/^https?:\/\//i.test(raw) ||
      /[\s\\]|\.\.|%2e/i.test(raw)) return null;
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  const { hostname, pathname, searchParams, username, password, port } = parsed;
  if (username || password || port) return null;
  if (['blog.naver.com','m.blog.naver.com'].includes(hostname)) {
    const path = /^\/([\w.-]+)\/(\d+)\/?$/.exec(pathname);
    const query = /^\/PostView\.naver$/i.test(pathname);
    if (!path && !query) return null;
    const blog = path ? path[1] : searchParams.get('blogId');
    const post = path ? path[2] : searchParams.get('logNo');
    if (!blog || !/^[\w.-]{1,50}$/.test(blog) || !/^[1-9]\d{0,19}$/.test(post)) return null;
    return {platform:'naver-blog', url:'https://blog.naver.com/'+blog.toLowerCase()+'/'+post};
  }
  if (['www.youtube.com','youtube.com','m.youtube.com','youtu.be'].includes(hostname)) {
    const id = hostname === 'youtu.be' ? pathname.slice(1) : pathname === '/watch' ? searchParams.get('v') : '';
    if (id && /^[\w-]{11}$/.test(id)) return {platform:'youtube',url:'https://www.youtube.com/watch?v='+id};
  }
  return null;
}

function publicTitle(value) {
  if (typeof value !== 'string' || /<[/!a-z]|https?:\/\/|@|01[016789][ .-]?\d{3,4}[ .-]?\d{4}/i.test(value)) return '';
  return value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\s]+/gu,' ').trim().slice(0,180);
}

function keepSource(posts, seen, now) {
  const post = publicPost(seen.u);
  if (!post || seen.pf !== post.platform) return;
  const title = publicTitle(seen.ti);
  const published = instant(seen.p);
  const captured = instant(seen.t);
  if (!title || !(published >= now - 3*day && published <= captured && captured <= now)) return;
  const previous = posts.get(post.url);
  if (previous && previous.captured >= captured) return;
  posts.set(post.url, {url:post.url, title, published, captured, observations:new Map()});
}

function addMeasurement(posts, url, platform, timestamp, metrics, now) {
  const key = publicPost(url);
  if (!key || (platform !== undefined && key.platform !== platform)) return;
  const post = posts.get(key.url);
  if (!post) return;
  const at = instant(timestamp);
  if (!(at >= Math.max(post.published,now - 2*day) && at <= now)) return;
  // 장부, 판, 상태 파일이 한 관측을 중복 기록할 수 있다. 같은 시각에 값이 다르면 해당 수치를 제외한다.
  for (const name of fields) {
    const count = metrics?.[name];
    if (!Number.isSafeInteger(count) || count < 0) continue;
    const previous = post.observations.get(at) || {};
    const next = name in previous && previous[name] !== count ? null : count;
    post.observations.set(at, {...previous, [name]:next});
  }
}

function growth({url,title,published,observations}, now) {
  const times = [...observations.keys()].sort((a,b)=>b-a);
  const end = times[0];
  if (!(end >= now-day)) return null;
  // 공감이 감소·정체한 경우 과거에 상승했던 구간을 골라내지 않는다.
  const start = times.find(t=>end-t >= 10*minute && end-t <= day);
  if (start === undefined) return null;
  const metrics = {};
  for (const name of fields) {
    const from = observations.get(start)[name];
    const to = observations.get(end)[name];
    if (Number.isSafeInteger(from) && Number.isSafeInteger(to)) metrics[name] = {from,to};
  }
  if (!Object.values(metrics).some(({from,to})=>to > from)) return null;
  return {url,title,publishedAt:iso(published),fromAt:iso(start),toAt:iso(end),metrics};
}

export function buildReactions({ledger=[], board, state, now=Date.now()}={}) {
  if (!Number.isFinite(now)) throw new TypeError('Invalid build time');
  const posts = new Map();
  const sources = list(board?.candidates).flatMap(c=>list(c?.sources))
    .filter(s => s && (!s.status || s.status === 'ok'));
  for (const seen of list(ledger)) if (seen?.k === 'seen') keepSource(posts,seen,now);
  for (const s of sources) {
    keepSource(posts,{u:s.url,pf:s.platform,ti:s.title,p:s.publishedAt,t:s.capturedAt ?? board.generatedAt},now);
  }
  for (const m of list(ledger)) if (m?.k === 'm') addMeasurement(posts,m.u,undefined,m.t,m.v,now);
  for (const s of [...sources,...list(state?.observations)]) {
    // 판 생성 시각이나 글 발행 시각은 원문 반응을 측정한 시각으로 쓸 수 없다.
    if (s?.platform && s.capturedAt) addMeasurement(posts,s.url,s.platform,s.capturedAt,s.metrics,now);
  }
  const rows = [...posts.values()].map(p=>growth(p,now)).filter(Boolean)
    .sort((a,b)=>b.toAt.localeCompare(a.toAt) || a.url.localeCompare(b.url));
  return {generatedAt:iso(now),rows};
}

function readJson(path, warn) {
  if (!existsSync(path)) return null;
  const data = readFileSync(path, 'utf8');
  try { return JSON.parse(data); }
  catch { warn('형식이 잘못된 반응 보조 자료를 생략했습니다.'); return null; }
}

function readDay(path,warn) {
  if (!existsSync(path)) return [];
  const rows = [];
  let invalid = 0;
  for (const line of readFileSync(path,'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { rows.push(JSON.parse(line)); }
    catch { invalid++; }
  }
  if (invalid) warn('형식이 잘못된 반응 관측 '+invalid+'건을 제외했습니다.');
  return rows;
}

export function readReactions({root=project,now=Date.now(),warn=console.warn,extra=[]}={}) {
  // 오늘과 직전 3일(한국 날짜)만 읽으면 경계 시각의 72시간 기사도 포함된다.
  const ledger = [3,2,1,0].flatMap(i=>{
    const date = iso(now + kst - i*day).slice(0,10);
    return readDay(join(root,'data/homefeed-ledger',date+'.jsonl'),warn);
  });
  const board = readJson(join(root,'spa/public/data/homefeed-benchmarks.json'),warn);
  const state = readJson(join(root,'data/homefeed-benchmark-state.json'),warn);
  return buildReactions({ledger,board,state:{observations:[...list(state?.observations),...list(extra)]},now});
}

if (process.argv[1] && resolve(process.argv[1]) === file) {
  const arg = name=>process.argv.slice(2).find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
  const out = arg('out') || join(project,'spa/public/data/homefeed-reactions.json');
  const data = readReactions({now:arg('now') ? instant(arg('now')) : Date.now()});
  if (!process.argv.includes('--dry-run')) {
    mkdirSync(dirname(resolve(out)),{recursive:true});
    writeFileSync(out,JSON.stringify(data)+'\n','utf8');
  }
  console.log('공개 원문 반응 증가 자료',data.rows.length,'건');
}
