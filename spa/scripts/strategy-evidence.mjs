import { trialInSeason } from '../src/lib/trialRecommendations.mjs';

const DAY=86400000;
const text=x=>typeof x==='string'&&!/[<>\u0000-\u001f]|https?:|(?:token|password|secret)=/i.test(x)
  ? x.normalize('NFKC').trim().replace(/\s+/gu,' ') : '';
const key=x=>text(x).toLowerCase().replace(/\s+/g,'');
const list=x=>Array.isArray(x)?x:[];
const integer=n=>Number.isSafeInteger(n)&&n>0;
function stamp(x){
  if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x))return NaN;
  const date=Date.parse(x.slice(0,10));
  return Number.isFinite(date)&&new Date(date).toISOString().startsWith(x.slice(0,10))?Date.parse(x):NaN;
}
const fresh=(at,now,days=7)=>Number.isFinite(at)&&at<=now&&now-at<DAY*days;
const compact=(xs,n,len)=>[...new Set(xs.map(text).filter(x=>x.length>=2&&x.length<=len))].slice(0,n);
function combinedRows(data){
  return [...list(data.board?.rows).filter(r=>r?.keyword),
    ...list(data.picks?.topics).flatMap(t=>list(t?.rows).map(row=>({...row,topic:t?.topic})))];
}
function titlesOf(row,now){
  const s=row?.serp;
  const checked=[stamp(row?.measuredAt),stamp(s?.measuredAt??row?.measuredAt)];
  if(!checked.every(t=>fresh(t,now,1)))return {};
  const at=Math.min(...checked);
  const slots=list(s?.slots).filter(x=>integer(x?.rank)&&x.rank<=10).sort((a,b)=>a.rank-b.rank);
  const titles=compact(slots.map(s=>s.title),10,135);
  return new Set(slots.map(s=>s.rank)).size===slots.length&&titles.length>=6?{titles,at}:{};
}
function seatOf(s,now){
  const seatAt=stamp(s?.at),week=s?.week,blogCount=s?.blogCount;
  if(!fresh(seatAt,now,2)||!Number.isSafeInteger(week)||week<0)return {};
  if(blogCount==null&&['open','narrow','quiet','shut'].includes(s.seat)&&week<=100)return {week,seatAt};
  return integer(blogCount)&&week<=blogCount?{week,blogCount,seatAt}:{};
}
function interestOf(source,now){
  const demand=source?.demand,asOf=demand?.asOf;
  const recentChangePct=demand?.recentChangePct;
  if(!fresh(stamp(source?.demandAt),now)||!fresh(stamp(asOf+'T00:00:00+09:00'),now,14)||
    !Number.isFinite(recentChangePct)||recentChangePct < -100)return {};
  return {trend:{recentChangePct,asOf}};
}
// Only attach evidence for the same query. A receipt time or a new volume cannot renew an old title sample.
export function evidenceFor(data,now){
  const seats=new Map(Object.entries(data.seats?.seats||{}).map(([k,v])=>[key(k),v]));
  const details=new Map(Object.entries(data.details?.entries||{}).map(([k,v])=>[key(k),v]));
  const board=new Map(list(data.board?.rows).filter(r=>r?.keyword).map(r=>[key(r.keyword),r]));
  const prices=new Map();
  for(const r of combinedRows(data)){
    const time=stamp(r.measuredAt),val=r.money?.value,id=key(r.keyword);
    if(integer(val)&&fresh(time,now)&&(!prices.has(id)||time>prices.get(id).time))prices.set(id,{time,val});
  }
  return item=>{
    const k=key(item.keyword),r=board.get(k),e=details.get(k);
    const questions=fresh(stamp(e?.guideAt),now,14)?compact(list(e.kinQuestions).map(x=>x?.title),2,90):[];
    const related=fresh(stamp(r?.measuredAt),now)?compact(list(r?.subKeywords).map(x=>x?.keyword),3,42):[];
    return {...item,...seatOf(seats.get(k),now),...titlesOf(r,now),...interestOf(e,now),
      ...(prices.has(k)?{bid:prices.get(k).val}:{}),...(questions.length?{questions}:{}),
      ...(related.length?{related}:{})};
  };
}
export function opportunityPool(data,now){
  const byKey=new Map(),year=new Date(now+32400000).getUTCFullYear();
  for(const r of combinedRows(data)){
    const keyword=text(r.keyword),category=text(r.topic),id=key(keyword);
    const years=[...keyword.matchAll(/(?:^|\D)(20\d\d)(?!\d)/gu)].map(m=>Number(m[1]));
    if(!category||category.length>60||id.length<2||keyword.length>80||!trialInSeason(keyword,now)||
       (years.length&&Math.max(...years)<year)||/무조건|수익보장|완치보장|상위노출보장/.test(keyword))continue;
    const {searchVolume,documentCount}=r;
    const ms=[r.measuredAt,r.documentCountMeasuredAt,r.searchVolumeMeasuredAt].filter(x=>x!==undefined).map(stamp);
    if(!r.measuredAt||!ms.every(x=>fresh(x,now))||r.stale||r.manyPosts||r.searchVolumeUnder10||r.searchVolumeLt10||
       r.documentCountMeasured===false||r.revalidation?.status==='rejected'||!integer(documentCount)||!integer(searchVolume))continue;
    const measuredAt=new Date(Math.min(...ms)).toISOString();
    if(!byKey.has(id)||byKey.get(id).measuredAt<measuredAt)
      byKey.set(id,{keyword,category,searchVolume,documentCount,measuredAt});
  }
  return [...byKey.values()].filter(x=>x.searchVolume>=100&&x.searchVolume>x.documentCount)
    .map(evidenceFor(data,now));
}
