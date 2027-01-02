// Public snapshots only. Eligibility, personalization and daily limits belong to the server.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { goldenOf } from '../src/lib/affiliateGolden.mjs';
import { appRequest, assess, candidates, compileBrief, planAngle, reviewOrder } from '../src/lib/goldenGap.mjs';
import { evaluateTomorrow, targetDay, tomorrowSeeds } from '../src/lib/goldenTomorrow.mjs';
import { classifyIssuePublication } from '../src/lib/issueRecommendationGate.mjs';
import { enrichKey, parseKeywordEnrich } from '../src/lib/keywordEnrich.mjs';
import { parseSeats } from '../src/lib/seatNow.mjs';
import { recommendForBlog, trialInSeason } from '../src/lib/trialRecommendations.mjs';
import { evidenceFor, opportunityPool } from './strategy-evidence.mjs';
import { strategyWatch } from './strategy-watch.mjs';
import { readReserve, selectBoard } from './strategy-reserve.mjs';
import { calendar } from './strategy-calendar.mjs';

const files = {
  board: 'preemption-board', picks: 'today-picks', seats: 'seat-now', details: 'keyword-enrich',
  seasonal: 'seasonal-keywords', upcoming: 'upcoming-topics', issues: 'issue-niche-board',
  briefs: 'topic-briefs', adsense: 'adsense-benchmarks', affiliate: 'affiliate-golden-keywords',
};
const list = value => Array.isArray(value) ? value : [];
const count = value => Number.isSafeInteger(value) && value > 0 ? value : null;
const clean = value => typeof value === 'string' && !/[<>]|https?:|무조건|확정수익|완치보장|상위노출보장/i.test(value)
  ? value.normalize('NFKC').replace(/\s+/gu, ' ').trim() : '';
const identity = word => clean(word).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const bounded = (value, limit) => {
  const text = clean(value);
  return text.length <= limit ? text : text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';
};

function instant(value) {
  // Reject local times, impossible calendar days and numeric strings parsed as years.
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return NaN;
  const day = value.slice(0, 10);
  if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) return NaN;
  return Date.parse(value);
}
function recent(value, now, days = 7) {
  const age = now - instant(value);
  return age >= 0 && age < days * 86400000;
}
function currentRow(row, now) {
  return row && trialInSeason(row.keyword, now) && !row.stale && !row.manyPosts && row.revalidation?.status !== 'rejected' &&
    recent(row.measuredAt, now) && [row.searchVolumeMeasuredAt, row.documentCountMeasuredAt]
      .every(value => value === undefined || recent(value, now));
}
function oldest(...times) {
  const ms = Math.min(...times.filter(Boolean).map(instant));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}
function sourceLink(value) {
  if (typeof value !== 'string' || value.length > 420) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !url.hostname.includes('.') || /(\.local|\.localhost|^[\d.]+)$/i.test(url.hostname)) return '';
    if ([...url.searchParams.keys()].some(key => !/^(?:id|no|aid|oid|articleId|articleNo|idxno|idx|docId|dirId|d1id)$/i.test(key))) return '';
    url.hash = '';
    return url.href.length <= 420 ? url.href : '';
  } catch { return ''; }
}

// Explicit allowlist. In particular, never copy an API response, product or account into this file.
function entry(row, extra = {}) {
  const keyword = clean(row?.keyword), category = clean(row?.topic);
  if (identity(keyword).length < 2 || keyword.length > 80 || !category || category.length > 60) return null;
  const measuredAt = oldest(row.measuredAt, row.searchVolumeMeasuredAt, row.documentCountMeasuredAt);
  const title = bounded(extra.title, 130), reason = bounded(extra.reason, 260);
  const outline = list(extra.outline).map(line => bounded(line, 155)).filter(Boolean).slice(0, 5);
  const sourceUrl = sourceLink(extra.sourceUrl);
  const request = typeof extra.request === 'string' && extra.request.length <= 1800 ? extra.request : '';
  const opening=bounded(extra.opening,250);
  return {
    keyword, category,
    searchVolume: row.searchVolumeLt10 || row.searchVolumeUnder10 ? null : count(row.searchVolume),
    documentCount: row.documentCountMeasured === false ? null : count(row.documentCount),
    ...(measuredAt && { measuredAt }), ...(title && { title }), ...(outline.length && { outline }),
    ...(reason && { reason }), ...(request && { request }), ...(sourceUrl && { sourceUrl }),
    ...(opening && { opening }),
  };
}

function unique(rows, max) {
  const picked = new Map();
  for (const row of rows) {
    if (!row) continue;
    const key = identity(row.keyword);
    if (!picked.has(key)) picked.set(key, row);
    if (picked.size >= max) break;
  }
  return [...picked.values()];
}
// Preserve source order within a category without letting the busiest category fill the whole feed.
function diverse(rows, max) {
  const groups = new Map();
  for (const row of rows.filter(Boolean)) {
    if (!groups.has(row.category)) groups.set(row.category, []);
    groups.get(row.category).push(row);
  }
  const out = [];
  for (let i = 0; out.length < max; i++) {
    const round = [...groups.values()].map(group => group[i]).filter(Boolean);
    if (!round.length) break;
    out.push(...round);
  }
  return unique(out, max);
}
// Use the same 32 topic labels and matching rules as the site. Keep the source's own
// order inside each group, and never export the temporary recommendation text.
function preferMatches(rows, category, now) {
  const matches = recommendForBlog({ items: rows, posts: [], category, limit: rows.length, now });
  const preferred = new Set(matches.map(r => r.keyword));
  return rows.filter(r => preferred.has(r.keyword)).concat(rows.filter(r => !preferred.has(r.keyword)));
}
function naverBoard(topics, now, warn) {
  const byTopic = new Map();
  for (const t of topics) {
    const category = clean(t?.topic);
    if (!category) continue;
    const rows = list(t.rows).filter(r => currentRow(r, now)).map(r => entry({ ...r, topic: category }))
      .filter(r => r && recent(r.measuredAt, now) && r.searchVolume && r.documentCount);
    byTopic.set(category, [...(byTopic.get(category) || []), ...rows]);
  }
  if (byTopic.size !== 32) warn('Expected 32 Naver categories, found ' + byTopic.size);
  const used = new Set();
  return [...byTopic].slice(0, 32).flatMap(([category, items]) => {
    const rows = unique(preferMatches(items, category, now).filter(r => !used.has(identity(r.keyword))), 13);
    for (const row of rows) used.add(identity(row.keyword));
    if (rows.length < 10) warn('Fewer than 10 current Naver keywords for ' + category);
    return rows;
  });
}
function goldenBoard(all, now) {
  const ordered = all.filter(r => r?.revalidation?.status !== 'rejected' && !r?.manyPosts)
    .map(r => entry(r)).filter(r => r && recent(r.measuredAt, now) && r.searchVolume >= 100 &&
      r.documentCount && r.searchVolume > r.documentCount)
    .sort((a, b) => instant(b.measuredAt) - instant(a.measuredAt));
  const rows = unique(ordered, ordered.length);
  const byTopic = new Map();
  for (const row of rows) {
    if (!byTopic.has(row.category)) byTopic.set(row.category, []);
    byTopic.get(row.category).push(row);
  }
  const ranked = [...byTopic].flatMap(([category, items]) =>
    preferMatches(items.sort((a, b) => b.searchVolume / b.documentCount - a.searchVolume / a.documentCount), category, now));
  return diverse(ranked, 1200);
}

function writing(item, brief, day = '') {
  const title = item.angle.title;
  return { title, opening:brief.lead || brief.guide?.answer, outline: brief.outline.map(step => step.heading || step.text),
    request: appRequest(brief, title, item.keyword, day) };
}
function gapBoard(all, seats, enrich, now) {
  const pool = candidates(all.filter(r => r && r.documentCountMeasured !== false && !r.searchVolumeUnder10),
    parseSeats(seats, now), enrich, now);
  return unique(reviewOrder(pool, '').slice(0, 60).map(r => {
    const checked = assess(r, undefined, now);
    // A seat alone is not a title comparison. Describe only the observed first page.
    const item = checked || { ...r, angle: planAngle(r, []), titles: [] };
    const result = writing(item, compileBrief(item));
    const day = new Date(instant(r.seat.at) + 9 * 3600000).toISOString().slice(0, 10);
    return entry(r, { ...result, sourceUrl: item.angle.question?.link,
      reason: day + ' 첫 화면에서 최근 일주일 내 작성한 블로그 글 ' + r.seat.week + '개를 확인했습니다. ' +
        (checked ? '저장된 제목 표본을 비교했습니다.' : '상위 글의 제목과 겹치는지 추가 확인이 필요합니다.') });
  }), 60);
}
function tomorrowBoard({ board, seasonal, upcoming }, enrich, now) {
  const day = targetDay(now);
  return unique(tomorrowSeeds({ board, seasonal, upcoming, enrich }, now).slice(0, 24).map(seed => {
    const item = evaluateTomorrow(seed, null, null);
    const result = entry(seed, { ...writing(item, item.brief, day.display), sourceUrl: seed.url,
      reason: day.display + ' 글감 후보 · ' + seed.reason });
    return result && {...result,target:day.key,...(clean(seed.when)?{cadence:bounded(seed.when,120)}:{})};
  }), 18);
}
function issueBoard(data, now) {
  const headlines = new Map(list(data?.issues).filter(Boolean).map(r => [r.issue, list(r.headlines)]));
  const rows = [...list(data?.rows), ...list(data?.observations)];
  return unique(rows.map(row => {
    if (!recent(row?.measuredAt, now, 2) || row.recommendationStatus === 'reject') return null;
    const links = headlines.get(row.issue) || [];
    const verdict = classifyIssuePublication(row, links);
    if (verdict.status === 'reject') return null;
    const observe = verdict.status === 'observe' || row.recommendationStatus === 'observe';
    return entry({ ...row, topic: row.topic || row.issue }, {
      title: row.titles?.seo?.text, sourceUrl: links[0]?.link,
      reason: observe ? '관찰용 · 실시간 검색 수요 미확인' + (row.searchVolumeLt10 ? ' · 월 검색량 10회 미만' : '') :
        list(row.reasons).map(clean).filter(Boolean).join(' · '),
    });
  }), 48);
}
function briefBoard(data, now) {
  return diverse(list(data?.briefs).map(r => {
    if (r?.editorial?.status !== 'supported') return null;
    const at = oldest(r.searchVolumeEvidence?.measuredAt, r.documentCountMeasuredAt, r.measuredAt);
    if (!recent(at, now)) return null;
    const outline = list(r.writingGuide?.mustInclude).map(clean).filter(Boolean).slice(0, 5);
    const request = outline.length && clean(r.title) ? appRequest({ outline: outline.map(heading => ({ heading })) },
      clean(r.title), r.coreKeyword) : '';
    const query = r.searchVolumeEvidence?.keyword;
    const searchVolume = query && enrichKey(query) !== enrichKey(r.coreKeyword) ? null : r.searchVolume;
    return entry({ ...r, keyword: r.coreKeyword, topic: r.field, measuredAt: at, searchVolume },
      { title: r.title, outline, request, reason: r.primaryIntent, sourceUrl: r.facts?.[0]?.link });
  }), 36);
}
function adsenseBoard(data, now) {
  return diverse(list(data?.candidates).map(r => {
    if (r?.recommended !== true || !recent(r.capturedAt, now)) return null;
    // Some benchmarks measure a broader phrase. Never attribute its counts to the longer title keyword.
    const exact = enrichKey(r.metrics?.query) === enrichKey(r.keyword) && recent(r.metrics?.measuredAt, now);
    const match = list(r.sources).find(s=>s&&(!s.title||identity(s.title).includes(identity(r.keyword)))&&sourceLink(s.url));
    if(list(r.sources).some(s=>s?.title)&&!match)return null;
    return entry({ ...(exact ? r.metrics : {}), keyword: r.keyword, topic: r.category }, {
      title: r.titles?.[0], sourceUrl: match?.url,
      reason: [data.fallbackLabel, !exact && '해당 검색어의 최근 실측값 없음', ...list(r.why)].filter(Boolean).join(' · '),
    });
  }), 80);
}
function affiliateBoard(data, now) {
  return diverse(Object.entries(data?.categories || {}).flatMap(([topic, group]) =>
    list(group?.keywords).map(r => {
      if (!recent(r?.measuredAt, now)) return null;
      const row = { keyword: r.keyword, measuredAt: r.measuredAt, topic, searchVolume: r.volume, documentCount: r.docs };
      return goldenOf(row).golden && count(r.volume) && count(r.docs) ? entry(row) : null;
    })), 80);
}

// Only enrich sparse categories. A newer sighting, including a rejection,
// always supersedes older rows regardless of how favorable the old ratio was.
function matchReserves(data,primary,now) {
  const volume=new Map();
  for(const row of primary)volume.set(row.category,(volume.get(row.category)||0)+1);
  const seen=new Set([...list(data.board?.rows),...list(data.picks?.topics).flatMap(t=>list(t?.rows))]
    .map(r=>identity(r?.keyword)));
  const year=new Date(now+9*3600000).getUTCFullYear();
  const archive=list(data.history).filter(d=>recent(d?.builtAt,now))
    .sort((a,b)=>instant(b.builtAt)-instant(a.builtAt));
  const out=[];
  for(const snapshot of archive){
    for(const t of list(snapshot.topics)){
      const topic=clean(t?.topic);
      for(const raw of list(t?.rows)){
        const k=identity(raw?.keyword);
        if(!k||seen.has(k))continue;
        seen.add(k);
        if(!topic||(volume.get(topic)||0)>=24||!currentRow(raw,now))continue;
        if(instant(raw.measuredAt)>instant(snapshot.builtAt)||/오늘|내일|어제|실시간|방금|축제|공연일정|마감일|수능선물|수능시계|선착순|당첨자발표/.test(k))continue;
        if(topic==='비즈니스·경제'&&/텐트|캠핑용품|패딩|장례|49[재제]|이혼서류/.test(k))continue;
        const years=[...raw.keyword.matchAll(/(?:^|\D)(20\d\d)(?!\d)/gu)].map(m=>Number(m[1]));
        if(years.length&&Math.max(...years)<year)continue;
        const row=entry({...raw,topic},{reason:'최근 7일 실측 자료에서 보충한 후보입니다. 발행 전에 현재 검색 결과를 확인하세요.'});
        if(!row||!row.measuredAt||row.searchVolume<100||!row.documentCount||row.searchVolume<=row.documentCount)continue;
        volume.set(topic,(volume.get(topic)||0)+1);
        out.push(row);
      }
    }
  }
  return out;
}
export function buildTrialFeed(data, now = Date.now(), warn = console.warn) {
  const topics = list(data.picks?.topics).filter(t => clean(t?.topic));
  const naver = naverBoard(topics, now, warn);
  const all = [...list(data.board?.rows), ...topics.flatMap(t => list(t.rows).map(r => ({ ...r, topic: t.topic })))]
    .filter(r => currentRow(r, now));
  const enrich = parseKeywordEnrich(data.details);
  const attach = evidenceFor(data, now);
  const feed = {
    generatedAt: new Date(now).toISOString(),
    golden: [], issue: issueBoard(data.issues, now).map(attach),
    gaps: gapBoard(all, data.seats, enrich, now).map(attach), tomorrow: tomorrowBoard(data, enrich, now).map(attach),
    briefs: briefBoard(data.briefs, now).map(attach), adsense: adsenseBoard(data.adsense, now).map(attach),
    affiliate: affiliateBoard(data.affiliate, now).map(attach), naver:naver.map(attach),
  };
  // Grow the matching pool, never the per-member allowance. Reserve bytes for all other boards first.
  const room=980000-Buffer.byteLength(JSON.stringify(feed));
  let used=0;
  const primary=goldenBoard(all,now);
  for(const row of primary.concat(matchReserves(data,primary,now))){
    const full=attach(row);
    used+=Buffer.byteLength(JSON.stringify(full))+1;
    if(used>room&&feed.golden.length>=20)break;
    feed.golden.push(full);
  }
  return feed;
}
export function encodeTrialFeed(feed) {
  const text = JSON.stringify(feed);
  if (Buffer.byteLength(text) > 1_000_000) throw new Error('Trial feed exceeds size limit');
  return text;
}
async function sources(directory, warn, now, includeWatch=false) {
  const data = {};
  for (const [key, name] of Object.entries(includeWatch?{...files,homefeed:'homefeed-benchmarks'}:files)) {
    try {
      const raw = await readFile(join(directory, name + '.json'), 'utf8');
      data[key] = JSON.parse(raw.replace(/^\uFEFF/, ''));
    } catch (error) {
      warn('Could not load ' + name + ' for the trial feed (' + (error.code || error.name) + ')');
    }
  }
  if(directory==='public/data'){
    data.adsense=selectBoard(data.adsense,await readReserve(),now);
    data.history=await Promise.all(Array.from({length:6},async(_,i)=>{
      const day=new Date(now+9*3600000-(i+1)*86400000).toISOString().slice(0,10);
      try{return JSON.parse(await readFile(join(directory,'today-picks-archive',day+'.json'),'utf8'));}
      catch(error){if(error.code!=='ENOENT')warn('Could not parse picks archive '+day);return null;}
    }));
  }
  return data;
}
export async function readTrialFeed(directory = 'public/data', now = Date.now(), warn = console.warn) {
  return buildTrialFeed(await sources(directory,warn,now), now, warn);
}
// Public signals only. Personal matches and tracking never enter build artifacts.
export function buildStrategy(data,feed,now){
  const {generatedAt,gaps,tomorrow,affiliate}=feed;
  const pool=opportunityPool(data,now);
  const extra=matchReserves(data,pool,now).map(evidenceFor(data,now));
  return {generatedAt,gaps,tomorrow,affiliate,pool:pool.concat(extra),
    watch:strategyWatch(data.adsense,data.homefeed,now),calendar:calendar(data.upcoming,now)};
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const now=Date.now(),data=await sources('public/data',console.warn,now,true);
  const feed = buildTrialFeed(data,now);
  const strategy = buildStrategy(data,feed,now);
  await writeFile('dist/data/leword-strategy.json',JSON.stringify(strategy));
  console.log('strategy',strategy.pool.length,'keywords',strategy.watch.length,'benchmarks');
  const text = encodeTrialFeed(feed);
  await writeFile('dist/data/leword-trial.json', text);
  console.log('leword-trial', Buffer.byteLength(text), 'bytes',
    ...Object.entries(feed).filter(([, rows]) => Array.isArray(rows)).map(([key, rows]) => key + '=' + rows.length));
}
