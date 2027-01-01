// Only package public fields already in dist/data. No session, keys, private
// responses, recommended titles or ranks are written. A failed warm-up is optional.
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { candidates, reviewOrder, liveEvidence, GROUP, LIVE_TTL } from '../src/lib/goldenGap.mjs';
import { dailySignal, tomorrowSeeds, targetDay, titleKeys } from '../src/lib/goldenTomorrow.mjs';
import { parseSeats } from '../src/lib/seatNow.mjs';
import { enrichKey, parseKeywordEnrich } from '../src/lib/keywordEnrich.mjs';
import { decodeStart } from '../src/lib/goldenSpeed.mjs';

const keep=(r,fields)=>Object.fromEntries(fields.filter(key=>r?.[key]!==undefined).map(key=>[key,r[key]]));
const core=['keyword','topic','searchVolume','documentCount','measuredAt','searchVolumeMeasuredAt','documentCountMeasuredAt',
  'searchVolumeLt10','manyPosts','frontalSaturated','shortTermTrend'];
function slim(r){
  const slots=r.serp?.slots;
  return {...keep(r,core),revalidation:keep(r.revalidation,['status']),
    kinTop:r.kinTop?.map?.(q=>keep(q,['title','link'])),
    subKeywords:r.subKeywords?.map?.(s=>keep(s,['keyword','searchVolume','drifted','searchVolumeLt10'])),
    serp:Array.isArray(slots)?{...keep(r.serp,['measuredAt','verdict']),slots:slots.map(s=>keep(s,['title','coverage','rank']))}:undefined};
}
function entriesFor(keys,details){
  const picked=new Set(keys.map(enrichKey));
  return Object.fromEntries(Object.entries(details.entries).filter(([k])=>picked.has(enrichKey(k))).map(([k,v])=>
    [k,{...keep(v,['solves','actionTitles']),demand:keep(v?.demand,['verdict','asOf','recentChangePct','fact']),
      kinQuestions:v?.kinQuestions?.map?.(q=>keep(q,['title','link']))}]));
}
export function compact({board,picks,seats,details,upcoming,seasonal},at){
  const shared={schema:1,at,day:targetDay(at).key,titles:[]};
  const all=board.rows.concat(picks.topics.flatMap(t=>t.rows.map(r=>({...r,topic:t.topic}))));
  const gaps=candidates(all,parseSeats(seats,at),new Map(),at)
    .sort((a,b)=>a.keyword.localeCompare(b.keyword,'ko'));
  const keys=gaps.map(r=>r.keyword);
  const selected=Object.fromEntries(gaps.map(({keyword,seat})=>[keyword,{...keep(seat,['at','seat','week','blogCount']),
    small:keep(seat.small,['visitors'])}]));
  const rows=[...board.rows,...(board.trendCandidates||[])].filter(r=>dailySignal(r,at)).map(slim);
  const eligible=new Set(tomorrowSeeds({seasonal,enrich:parseKeywordEnrich(details)},at).map(r=>r.keyword));
  const topics=seasonal.topics.filter(t=>eligible.has(t.keyword)).map(r=>keep(r,['keyword','category','month','suggestions']));
  const enrichKeys=[...rows,...topics].map(r=>r.keyword);
  return {
    gaps:{...shared,view:'gaps',rows:gaps.map(r=>({...slim(r),shortTermTrend:undefined})),
      seats:{schemaVersion:1,seats:selected},entries:entriesFor(keys,details)},
    tomorrow:{...shared,view:'tomorrow',rows,upcoming,seasonal:{topics},entries:entriesFor(enrichKeys,details)}
  };
}

export async function warmSamples(keys,fetcher=fetch,signal=AbortSignal.timeout(12000)){
  if(!keys.length)return [];
  try{
    const res=await fetcher('https://leword-keyword-api.leword.workers.dev/',{
      method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},credentials:'omit',signal,
      body:JSON.stringify({action:'keyword-frontal',keywords:keys.join('\n')})
    });
    const reply=res.ok&&await res.json();
    if(reply?.ok!==true)return [];
    const at=Date.now();
    return keys.flatMap(keyword=>{
      const hit=liveEvidence({keyword},reply.titles?.[keyword],at);
      return hit?[[keyword,at,hit.titles]]:[];
    });
  }catch{return [];}
}

export async function lastPublished(feed,fetcher=fetch){
  if(!['gaps','tomorrow'].includes(feed.view))return null;
  try{
    const response=await fetcher('https://leaderspro.kr/data/golden-start-'+feed.view+'.json',{
      signal:AbortSignal.timeout(4000),credentials:'omit',redirect:'error',cache:'no-cache'
    });
    if(!response.ok||!response.headers.get('content-type')?.includes('application/json'))return null;
    const chunks=[];
    let size=0;
    for await(const chunk of response.body){
      size+=chunk.length;
      if(size>1500000)return null;
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }catch{return null;}
}
// Recover only a missing public sample, never a decision, member, or metric.
// Retain the actual query time so successive builds cannot extend freshness.
export function carrySamples(feed,fresh,previous,keys,now=Date.now()){
  if(previous?.schema!==1||previous.view!==feed.view||previous.day!==feed.day||
     !Array.isArray(previous.titles)||previous.titles.length>30)return fresh;
  const wanted=new Set(keys);
  for(const [key] of fresh)wanted.delete(key);
  const kept=[];
  for(const entry of previous.titles){
    if(!Array.isArray(entry)||entry.length!==3)continue;
    const [key,at,titles]=entry;
    if(!wanted.has(key)||!Number.isSafeInteger(at)||now<at||now-at>=LIVE_TTL||
       !Array.isArray(titles)||titles.length>10||titles.some(s=>typeof s!=='string'||s.length>500))continue;
    const hit=liveEvidence({keyword:key},titles,at);
    if(!hit)continue;
    kept.push([key,at,hit.titles]);wanted.delete(key);
  }
  return fresh.concat(kept);
}
function plannedKeys(feed,now){
  const data=decodeStart(feed,feed.view,now);
  const pairs=feed.view==='tomorrow'?data.pool:[];
  const keys=feed.view==='tomorrow'?titleKeys(pairs.slice(0,10)):
    reviewOrder(candidates(data.rows,parseSeats(data.seats,feed.at),data.enrich,feed.at),'')
      .slice(0,2*GROUP).map(r=>r.keyword);
  return {keys,pairs};
}
export async function firstPage(feed,fetcher=fetch,now=Date.now(),plan=plannedKeys(feed,now)){
  const {keys,pairs}=plan;
  const limit=AbortSignal.timeout(22000);
  const first=await warmSamples(keys.slice(0,GROUP),fetcher,limit);
  if(!first.length)return first;
  const more=await warmSamples(keys.slice(GROUP),fetcher,limit);
  const ready=first.concat(more);
  const done=new Set(ready.map(([keyword])=>keyword));
  const missing=keys.filter(k=>!done.has(k));
  if(missing.length>GROUP||limit.aborted||(!more.length&&keys.length>GROUP))return ready;
  // Never submit half a new comparison or retry the same key twice.
  for(const pair of pairs.slice(10,15)){
    const extra=titleKeys([pair]).filter(k=>!done.has(k)&&!missing.includes(k));
    if(missing.length+extra.length>GROUP)continue;
    missing.push(...extra);
  }
  if(!missing.length)return ready;
  return ready.concat(await warmSamples(missing,fetcher,limit));
}
export async function publishSamples(feed,fetcher=fetch,now=Date.now(),clock=Date.now){
  const plan=plannedKeys(feed,now);
  const {keys,pairs}=plan;
  const allowed=pairs.length?titleKeys(pairs.slice(0,15)):keys;
  const [fresh,previous]=await Promise.all([firstPage(feed,fetcher,now,plan),lastPublished(feed,fetcher)]);
  return carrySamples(feed,fresh,previous,allowed,clock());
}
async function build(){
  const dir=new URL('../dist/data/',import.meta.url);
  const load=async name=>JSON.parse(await readFile(new URL(name+'.json',dir),'utf8'));
  const [board,picks,seats,details,upcoming,seasonal]=await Promise.all(
    ['preemption-board','today-picks','seat-now','keyword-enrich','upcoming-topics','seasonal-keywords'].map(load));
  const feeds=compact({board,picks,seats,details,upcoming,seasonal},Date.now());
  await Promise.all(Object.values(feeds).map(async feed=>{
    const titles=process.argv.includes('--warm')||process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_REF==='refs/heads/main'
      ?await publishSamples(feed):[];
    const out=JSON.stringify({...feed,titles:[...titles].sort(([a],[b])=>a.localeCompare(b,'ko'))});
    await writeFile(new URL('golden-start-'+feed.view+'.json',dir),out);
    console.log('golden-start',feed.view,Buffer.byteLength(out),'bytes, title sets',titles.length);
  }));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  build().catch(error=>console.warn('Optional golden start files unavailable, using source feeds.',error.message));
