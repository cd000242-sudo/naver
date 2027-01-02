import { enrichKey } from './keywordEnrich.mjs';
import { planAngle } from './goldenGapAngle.mjs';
import { readerSources, readerTopic } from './goldenReader.mjs';
export { compileBrief, recurringFormats } from './goldenReader.mjs';
export { appRequest } from './goldenAppRequest.mjs';
export { planAngle };

const HOUR = 3600000;
export const LIVE_TTL = HOUR / 2;
export const GROUP = 10;
export function shouldExpand(shown, total, checked, liveMatches) {
  return shown === GROUP && total > shown && checked >= GROUP/2 && liveMatches < 3;
}
const valid = (time, now, ttl) => Number.isFinite(time) && time <= now && now - time < ttl;
function readTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return NaN;
  const day = value.slice(0,10);
  if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day) return NaN;
  return Date.parse(value);
}
const clean = text => typeof text==='string' ? text.replace(/\s+/g,' ').trim() : '';
const flat = s => clean(s).toLowerCase().replace(/[^가-힣a-z0-9]/g, '');

function fresher(rows) {
  const seen = new Map();
  for (const r of rows) {
    const keyword = clean(r?.keyword), key = enrichKey(keyword);
    if (!key || keyword.length>80 || !clean(r?.topic) || !Number.isFinite(readTime(r.measuredAt))) continue;
    const old = seen.get(key);
    if (!old || readTime(r.measuredAt)>readTime(old.measuredAt)) seen.set(key,{ ...r,keyword,topic:readerTopic(keyword,clean(r.topic)),
      // A newer volume measurement must never refresh an older set of titles.
      serp:r.serp && { ...r.serp,measuredAt:r.serp.measuredAt ?? r.measuredAt } });
  }
  return [...seen.values()];
}

export function candidates(rows,seats,details,now) {
  const entries = [];
  for (const r of fresher(rows)) {
    const {keyword,searchVolume:vol,documentCount:docs}=r;
    const seat = seats.get(keyword);
    if (!Number.isSafeInteger(vol) || !Number.isSafeInteger(docs) || docs<=0 || vol<100 || vol<=docs ||
        r.searchVolumeLt10 || r.manyPosts || r.revalidation?.status==='rejected') continue;
    const measured = [r.measuredAt,r.searchVolumeMeasuredAt,r.documentCountMeasuredAt].filter(v=>v!==undefined).map(readTime);
    if (!measured.every(t=>valid(t,now,168*HOUR))) continue;
    if (!seat || !['open','narrow'].includes(seat.seat) || !Number.isInteger(seat.week) || seat.week<1 ||
        !valid(readTime(seat.at),now,48*HOUR)) continue;
    const enrich = details.get(enrichKey(keyword));
    const trend = enrich?.demand;
    const asOf = Date.parse((trend?.asOf || '')+'T00:00:00+09:00');
    const demand = valid(asOf,now,14*24*HOUR) ? trend : null;
    if (['past-peak','cooling'].includes(demand?.verdict)) continue;
    const rising = ['rising','new'].includes(demand?.verdict);
    const ratio = vol/docs;
    // Cap extreme ratios. Demand, access for smaller blogs, and weekly freshness all matter.
    const specific = keyword.includes(' ') || /가격|비용|신청|단점|예약|후기|사용법|비교|방법|대상|일정|구매처/.test(keyword);
    const weight = (specific ? 3:0) + (enrich?.solves?.length ? 2:0) +
      Math.log2(Math.min(32,ratio)) + Math.log2(vol/100)*.55 + Math.min(5,seat.week)*.35
      + (seat.small?.visitors>0 ? 2:0) + (rising ? 3:0) - (now-readTime(seat.at))/(48*HOUR);
    entries.push({...r,seat,enrich,ratio,weight,demand,metricsAt:Math.min(...measured)});
  }
  return entries.sort((a,b)=>b.weight-a.weight || b.searchVolume-a.searchVolume || a.keyword.localeCompare(b.keyword,'ko'));
}

/** Round-robin in the mixed view, so one busy category cannot fill the first request. */
function interleave(rows,topic) {
  if(topic) return rows.filter(r=>r.topic===topic);
  const count=new Map();
  return rows.map(row=>{
    const occurrence=count.get(row.topic)||0;
    count.set(row.topic,occurrence+1);
    return {row,occurrence};
  }).sort((a,b)=>a.occurrence-b.occurrence).map(x=>x.row);
}
export function shortlist(rows,topic,offset=0) {
  return interleave(rows,topic).slice(offset,offset+GROUP);
}

// Choose what to measure first. This is not an eligibility check: assess()
// still requires a real sample and evaluates the angle again against its titles.
export function reviewOrder(rows,topic) {
  const planned=[],linked=[],remaining=[];
  for(const r of rows){
    if(topic && r.topic!==topic)continue;
    if(!readerSources(r).length)remaining.push(r);
    else if(planAngle(r,[]).confidence)planned.push(r);
    else linked.push(r);
  }
  return [planned,linked,remaining].flatMap(group=>interleave(group,topic));
}

function evidence(item,titles,at,source) {
  if (!Array.isArray(titles)) return null;
  const sample=titles.slice(0,10).map(clean).filter(Boolean);
  const minimum=source==='live'?8:6;
  if (sample.length<minimum || new Set(sample.map(flat).filter(Boolean)).size<minimum) return null;
  const tokens=item.keyword.toLowerCase().split(/\s+/).map(flat).filter(Boolean);
  if (!tokens.length) return null;
  const coverage=sample.map(title=>tokens.filter(word=>flat(title).includes(word)).length/tokens.length);
  const facing=coverage.filter(x=>x===1).length;
  const partial=coverage.filter(x=>x>0 && x<1).length;
  return {source,at,total:sample.length,titles:sample,facing,partial};
}
export const liveEvidence=(item,titles,at)=>evidence(item,titles,at,'live');
// Publish usable samples immediately. Retry only the gaps of a partially
// successful response, never an outage, an authorization error or the whole set.
export async function loadTitleSamples(items,fetchTitles,publish,canRetry){
  let batch=items;
  for(let attempt=0;attempt<2;attempt++){
    const reply=await fetchTitles(batch.map(r=>r.keyword)).catch(()=>null);
    const at=Date.now(), samples=new Map(), missing=[];
    for(const item of batch){
      const titles=reply?.ok?reply.data?.titles?.[item.keyword]:undefined;
      const result=liveEvidence(item,titles,at);
      if(result)samples.set(item.keyword,{at,result,error:false});
      else missing.push(item);
    }
    if(attempt===0 && missing.length && samples.size && canRetry()){
      publish(samples,missing.length);
      batch=missing;
      continue;
    }
    for(const item of missing)samples.set(item.keyword,{at,result:null,error:true});
    publish(samples,0);
    return;
  }
}
function archived(item, now) {
  const s=item.serp;
  if (!Array.isArray(s?.slots) || item.frontalSaturated || ['LOCKED','CONTESTED','NO_DATA'].includes(s.verdict)) return null;
  const at=Math.min(readTime(item.measuredAt),readTime(s.measuredAt));
  if(!valid(at,now,24*HOUR))return null;
  const rows=s.slots.filter(slot=>Number.isInteger(slot?.rank)&&slot.rank>=1&&slot.rank<=10&&Number.isFinite(slot.coverage)&&slot.coverage>=0&&slot.coverage<=1);
  if (new Set(rows.map(r=>r.rank)).size!==rows.length || !rows.some(r=>r.coverage<.6)) return null;
  return evidence(item,rows.sort((a,b)=>a.rank-b.rank).map(s=>s.title),at,'saved');
}
export function assess(item,live,now) {
  const hit = live===undefined ? archived(item,now):live;
  if (!hit || !valid(hit.at,now,hit.source==='live'?LIVE_TTL:24*HOUR) || hit.facing/hit.total>.5 ||
      hit.facing+hit.partial<2) return null;
  const angle=planAngle(item,hit.titles);
  if (!angle || angle.mentions>2 || hit.titles.some(t=>flat(t)===flat(angle.title))) return null;
  const tier=hit.facing<=2 && angle.mentions<=1 && hit.source==='live' && angle.confidence>0?'priority':'review';
  return {...item,...hit,angle,tier};
}
export function rankGaps(items) {
  return items.filter(Boolean).sort((a,b)=>Number(b.tier==='priority')-Number(a.tier==='priority') ||
    Number(b.source==='live')-Number(a.source==='live') ||
    (b.angle.confidence||0)-(a.angle.confidence||0) ||
    a.facing/a.total-b.facing/b.total || a.angle.mentions-b.angle.mentions || b.weight-a.weight);
}
