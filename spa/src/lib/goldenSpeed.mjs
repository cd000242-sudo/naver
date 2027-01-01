import { liveEvidence, LIVE_TTL, loadTitleSamples } from './goldenGap.mjs';
import { parseKeywordEnrich } from './keywordEnrich.mjs';
import { targetDay, tomorrowSeeds } from './goldenTomorrow.mjs';

const FIVE_MIN=300000;
const fresh=(at,now,ttl)=>Number.isFinite(at)&&at<=now&&now-at<ttl;
export function mergeSamples(earlier,later,now) {
  const result=new Map();
  for(const [key,value] of [...earlier,...later]){
    if(!fresh(value.at,now,value.error?FIVE_MIN:LIVE_TTL))continue;
    const old=result.get(key);
    if(!old||old.at<value.at||old.at===value.at&&value.extra)result.set(key,value);
  }
  return result;
}

function readSamples(raw,now){
  const samples=new Map();
  for(const entry of Array.isArray(raw)?raw:[]){
    if(!Array.isArray(entry))continue;
    const [keyword,at,titles]=entry;
    if(typeof keyword!=='string'||!keyword.trim()||!fresh(at,now,LIVE_TTL))continue;
    const result=liveEvidence({keyword},titles,at);
    if(result)samples.set(keyword,{at,result,error:false});
  }
  return samples;
}

// A release contains public input fields only. The browser still applies the
// current time, eligibility rules, editorial checks and member's selection.
export function decodeStart(raw,view,now,notes=[]){
  if(raw?.schema!==1||raw.view!==view||raw.day!==targetDay(now).key||
     !fresh(raw.at,now,3600000)||!Array.isArray(raw.rows)||!raw.entries||Array.isArray(raw.entries)||
     typeof raw.entries!=='object'||(view==='gaps'?raw.seats?.schemaVersion!==1||!raw.seats.seats:
       !Array.isArray(raw.upcoming?.cards)||!Array.isArray(raw.seasonal?.topics)))throw Error('Invalid golden feed');
  const enrich=parseKeywordEnrich(raw);
  const pool=view==='tomorrow'?tomorrowSeeds({board:{rows:raw.rows},upcoming:raw.upcoming,seasonal:raw.seasonal,enrich,notes},now):[];
  return {rows:raw.rows,seats:raw.seats,enrich,pool,missing:[],samples:readSamples(raw.titles,now)};
}

async function json(fetcher,name,ms){
  const ctrl=new AbortController();
  const timer=setTimeout(()=>ctrl.abort(),ms);
  try{
    const r=await fetcher('/data/'+name+'.json',{cache:'no-cache',signal:ctrl.signal});
    if(!r.ok)throw Error('Missing feed');
    return await r.json();
  }finally{clearTimeout(timer);}
}
const files={
  'preemption-board':['기본 황금',d=>Array.isArray(d?.rows)],
  'keyword-enrich':['검색 수요',d=>d?.entries&&typeof d.entries==='object'&&!Array.isArray(d.entries)],
  'today-picks':['오늘의 추천',d=>Array.isArray(d?.topics)],
  'seat-now':['모바일 검색 결과',d=>d?.schemaVersion===1&&d.seats],
  'upcoming-topics':['예정 일정',d=>Array.isArray(d?.cards)],
  'seasonal-keywords':['시즌 키워드',d=>Array.isArray(d?.topics)],
};
async function original(view,fetcher,clock,notes){
  const names=['preemption-board','keyword-enrich',...(view==='gaps'?['today-picks','seat-now']:['upcoming-topics','seasonal-keywords'])];
  const loaded=await Promise.all(names.map(async name=>{
    const d=await json(fetcher,name,20000).catch(()=>null);
    return files[name][1](d)?d:null;
  }));
  const missing=names.filter((_,i)=>!loaded[i]).map(name=>files[name][0]);
  const [board,details,a,b]=loaded;
  const enrich=parseKeywordEnrich(details);
  const more=view==='gaps'?(a?.topics||[]).flatMap(t=>Array.isArray(t?.rows)?t.rows.map(r=>({...r,topic:t.topic})):[]):[];
  const pool=view==='tomorrow'?tomorrowSeeds({board,upcoming:a,seasonal:b,enrich,notes},clock()):[];
  return {rows:[...(board?.rows||[]),...more],seats:view==='gaps'?b:null,enrich,pool,missing,samples:new Map()};
}

// Created inside the user-keyed React parent. No member results on disk or in a
// module singleton. An unmounted subscriber never cancels another tab's read.
export function createGoldenSession(fetcher=fetch,clock=Date.now,notes=[]){
  const boards=new Map(),requests=new Map(),jobs=new Map();
  const metrics=new Map();
  let samples=new Map(),day=targetDay(clock()).key,epoch=0;
  function reset(){
    epoch++; boards.clear(); requests.clear(); jobs.clear(); metrics.clear(); samples=new Map();
  }
  function today(){
    const target=targetDay(clock()).key;
    if(day!==target){reset();day=target;}
    return day;
  }
  function peek(view){
    today();
    const entry=boards.get(view);
    if(!entry||!fresh(entry.at,clock(),FIVE_MIN))return undefined;
    return {...entry.data,samples:mergeSamples(entry.data.samples,samples,clock())};
  }
  function read(view,force=false,warming=false,useCompact=true){
    const date=today();
    if(force)reset();
    const hit=peek(view);
    if(hit)return Promise.resolve(hit);
    const prior=requests.get(view);
    if(prior)return prior.then(r=>(r||warming)?r:read(view,false,false,false));
    const version=epoch;
    const perform=async()=>{
      let data;
      if(!force&&useCompact){
        try{
          const raw=await json(fetcher,'golden-start-'+view,3500);
          data=decodeStart(raw,view,clock(),notes);
        }catch{
          // An idle preload must never start the full-size compatibility path.
          if(warming)return undefined;
        }
      }
      data??=await original(view,fetcher,clock,notes);
      if(date!==today())return warming?undefined:read(view);
      if(epoch===version&&!data.missing.length)boards.set(view,{at:clock(),data});
      return {...data,samples:mergeSamples(data.samples,samples,clock())};
    };
    const request=perform().finally(()=>{if(requests.get(view)===request)requests.delete(view);});
    requests.set(view,request);
    return request;
  }
  function remember(part){
    today();
    const ok=new Map([...part].filter(([,c])=>c.result&&!c.error));
    samples=mergeSamples(samples,ok,clock());
    if(samples.size>400)samples=new Map([...samples].slice(-400));
  }
  function scan(items,fetchTitles,publish,active){
    today();
    const key=JSON.stringify(items.map(r=>r.keyword));
    const existing=jobs.get(key);
    const observer={publish,active};
    if(existing){
      existing.listeners.push(observer);
      return existing.work;
    }
    const date=day,version=epoch;
    const listeners=[observer];
    const current=()=>today()===date&&version===epoch;
    const emit=(part,n)=>{
      if(!current())return;
      remember(part);
      for(const listener of listeners)if(listener.active())listener.publish(part,n);
    };
    const work=loadTitleSamples(items,fetchTitles,emit,()=>current()&&listeners.some(l=>l.active()))
      .finally(()=>{if(jobs.get(key)?.work===work)jobs.delete(key);});
    jobs.set(key,{work,listeners});
    return work;
  }
  return {warm:view=>read(view,false,true),peek,read,remember,scan,metrics};
}
