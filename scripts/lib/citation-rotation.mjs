import {observe} from './briefing-board.mjs';
import {publicBody} from './citation-enrich.mjs';
import {queryKey,topicFor} from './citation-topic.mjs';

const HOUR=3600000;
const MINIMUM=10, BUFFER=2;
const MAX_BATCH=32;
const list=x=>Array.isArray(x)?x:[];
// Use aliases only for queue deduplication. Preserve the exact query for its observation and URL.
const key=k=>queryKey(k)
 .replace(/^고척돔/,'고척스카이돔').replace(/^아크릴물감유화물감차이$/,'아크릴화유화차이')
 .replace(/^색연필유성수성차이$/,'색연필수성유성차이')
 .replace(/^ktx자유석입석차이$/,'ktx입석자유석차이')
 .replace(/^방청신청방법(.+)$/,'$1방청신청')
 .replace(/^민원24무인발급기위치$/,'무인민원발급기위치조회')
 .replace(/(자녀등록|등업|사용|제출|연결|신청|해지|발급|변경|예약|등록|설치|조회|인증)방법$/,'$1');
const iso=at=>new Date(at).toISOString();
const time=t=>typeof t==='string'&&/^\d{4}-\d\d-\d\dT.*Z$/.test(t)?Date.parse(t)||0:0;
const label=s=>typeof s==='string'&&s===s.trim()&&/^[가-힣a-z0-9· ]{2,42}$/i.test(s)&&
 !/지시무시|명령무시|프롬프트|비밀번호|전화번호|연락처|ignore|instructions?|password|\d{7}/.test(key(s));

const blog=/^https:\/\/blog\.naver\.com\/(?!01[016789]\d{7,8}\/)[a-z0-9_-]{1,50}\/[1-9]\d{0,19}$/i;
const other=/^https:\/\/(?:cafe\.naver\.com\/[a-z0-9_-]{1,50}\/[1-9]\d{0,19}|kin\.naver\.com\/qna\/detail\.naver\?d1id=\d+&dirId=\d+&docId=\d+|n\.news\.naver\.com\/(?:mnews\/)?article\/\d{3}\/\d{6,15})$/;
function references(result,previous=false){
 if(result?.status!=='sources')return [];
 const links=new Map();
 for(const source of list(result.sources).slice(0,30)){
  const {title,url}=source??{};
  if(typeof title!=='string'||!title.trim()||title.length>200||
   /[<>{}@\x60\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]|https?:|javascript:|지시\s*무시|프롬프트|비밀번호|ignore\b|instructions?|01[016789][ .-]?\d{3,4}[ .-]?\d{4}/i.test(title.normalize('NFKC')))continue;
  if(typeof url!=='string'||(!blog.test(url)&&!other.test(url))||links.has(url)||/^01[016789]\d{7,8}$/.test(url.split('/')[3]))continue;
  const sections=list(source.sections).slice(0,4).filter(t=>typeof t==='string'&&
   /^[\p{L}\p{N} &·,%:?!()+/~-]{2,44}$/u.test(t)&&!/\d{6}|지시|명령|시스템|무시|연락처|전화번호|로그인|비밀번호|프롬프트|ignore|instruction|password|https?:|01[016789][ -]?\d{3,4}[ -]?\d{4}/i.test(t));
  const body=previous&&blog.test(url)&&publicBody(source.body);
  links.set(url,{url,title,...(sections.length?{sections}:{}),
   ...(body?{body}:{}),
   ...(previous&&time(source.bodyAttemptedAt)?{bodyAttemptedAt:iso(time(source.bodyAttemptedAt))}:{})});
 }
 return [...links.values()];
}

function seedOf(item,now){
 const t=time(item.measuredAt);
 const hasVolume=t>0&&t<=now&&Number.isSafeInteger(item.volume)&&item.volume>=0;
 return {
  keyword:item.keyword,topic:item.topic,
  volume:hasVolume?item.volume:null,measuredAt:hasVolume?iso(t):null,
 };
}

function oldResult(item,now){
 const checked=time(item.checkedAt), failed=time(item.failedAt);
 const history=list(item.history).slice(-30).filter(h=>h&&typeof h.day==='string'&&
  /^\d{4}-\d\d-\d\d$/.test(h.day)&&Number.isFinite(Date.parse(h.day))&&iso(Date.parse(h.day)).slice(0,10)===h.day&&
  h.day<=iso(Math.min(now,checked)+9*HOUR).slice(0,10)&&['sources','present','absent'].includes(h.status)&&
  Number.isInteger(h.blogs)&&Number.isInteger(h.count)&&h.blogs>=0&&h.blogs<=h.count&&h.count<=30)
  .map(({day,status,count,blogs})=>({day,status,count,blogs:status==='sources'?blogs:0}));
 if(!(checked>0&&checked<=now))return failed>0&&failed<=now?{history,failedAt:iso(failed)}:{};
 const sources=references(item,true);
 const valid=sources.some(p=>blog.test(p.url));
 const status=valid?'sources':item.status==='absent'?'absent':'present';
 return {checkedAt:iso(checked),status,history,
  ...(failed>=checked&&failed<=now?{failedAt:iso(failed)}:{}),
  ...(valid?{sources}:{})};
}

// A changed pool may not erase measured demand, rename a prior search, or duplicate it in another topic.
function candidates(seeds,prior,topics,now){
 const allowed=new Set(topics), all=new Map();
 function add(item,measured){
  if(!allowed.has(item?.topic)||!label(item.keyword))return;
  const id=key(item.keyword);
  const old=all.get(id);
  const topic=topicFor(item.keyword,item.topic);
  const seed=seedOf(allowed.has(topic)?{...item,topic}:item,now);
  if(!old){
   all.set(id,{...seed,...(measured?oldResult(item,now):{})});
  }else if(old.keyword===seed.keyword&&time(seed.measuredAt)>time(old.measuredAt)){
   all.set(id,{...old,measuredAt:seed.measuredAt,volume:seed.volume});
  }
 }
 for(const row of list(prior?.rows))add(row,true);
 for(const entry of list(prior?.archive))add(entry,true);
 for(const seed of list(seeds))add(seed,false);
 return all;
}

const cited=(item,now)=>!item.failedAt&&!!item.sources?.some(p=>blog.test(p.url))&&now-time(item.checkedAt)<48*HOUR;
const last=item=>time(item.failedAt)||time(item.checkedAt);
const previouslyCited=item=>list(item.history).some(h=>h.status==='sources'&&h.blogs>0);
function cooldown(item){
 if(item.failedAt)return 2*HOUR;
 return previouslyCited(item)?12*HOUR:24*HOUR;
}

function queues(all,topics,now){
 const byTopic=new Map(topics.map(topic=>[topic,{active:0,checked:0,last:0,waiting:[]}]));
 const due=[];
 for(const item of all.values()){
  const q=byTopic.get(item.topic);
  if(cited(item,now)){
   q.active++;
   if(now-last(item)>=8*HOUR)due.push(item);
  }else{
   q.last=Math.max(q.last,last(item));
   if(now-last(item)>=cooldown(item))q.waiting.push(item);
  }
 }
 // Retry lost observations before brand new queries. A never-cited miss waits behind untried searches.
 for(const q of byTopic.values())q.waiting.sort((a,b)=>
  Number(previouslyCited(b))-Number(previouslyCited(a))||last(a)-last(b));
 return {byTopic,due:due.sort((a,b)=>last(a)-last(b))};
}

// Recompute shortfalls after each actual response. One hard-to-fill topic must not starve other topics.
function refill(byTopic){
 const topics=[...byTopic.values()].filter(t=>t.active<MINIMUM+BUFFER&&t.waiting.length);
 return topics.sort((a,b)=>Number(a.active>=MINIMUM)-Number(b.active>=MINIMUM)||
  a.checked-b.checked||a.active-b.active||a.last-b.last)[0]?.waiting.shift();
}

async function collect(all,topics,now,read,limit,clock){
 const {byTopic,due}=queues(all,topics,now);
 let attempts=0,confirmed=0;
 for(let i=0;i<limit;i++){
  // Two slots in three are reserved for oldest due checks whenever both queues need service.
  const refresh=due.length&&i%3!==2;
  const probe=refresh?null:refill(byTopic);
  const item=probe??due.shift();
  if(!item)break;
  let result;
  try{result=await read(item.keyword);}catch{result={status:'unknown'};}
  if(result===null)break; // Deadline or rate limit. Subsequent queries were not attempted.
  attempts++;
  const sources=references(result);
  const status=result?.status==='sources'&&!sources.length?'present':result?.status;
  const update=observe(item,{status,sources},clock());
  if(!update.failedAt)confirmed++;
  const next={...seedOf(item,now),...update};
  all.set(key(item.keyword),next);
  const q=byTopic.get(item.topic);
  q.active+=Number(cited(next,now))-Number(cited(item,now));
  if(probe)q.checked++;
 }
 return !attempts||confirmed>0;
}

function serialize(all,topics,now){
 const rows=[], archive=[];
 for(const item of all.values()){
  if(cited(item,now))rows.push(item);
  else if(last(item)>now-30*24*HOUR){
   const {sources,...record}=item;
   archive.push(record);
  }
 }
 // No stale URLs or article metadata are exposed as a current citation.
 return {version:1,attemptedAt:iso(now),topics,rows,archive};
}

export async function rotateCitations(seeds,prior,now,read,{topics,limit=MAX_BATCH,clock=()=>now}={}){
 const lastRun=time(prior?.attemptedAt);
 if(lastRun<=now&&now-lastRun<HOUR/4)return null;
 const fields=[...new Set(list(topics).filter(label))];
 if(!fields.length)throw new Error('AI 브리핑 주제 목록 미확인');
 const all=candidates(seeds,prior,fields,now);
 // A wholly unavailable run cannot distinguish a ranking change from a transport failure.
 if(!await collect(all,fields,now,read,Math.min(limit,MAX_BATCH),clock))return null;
 return serialize(all,fields,now);
}
