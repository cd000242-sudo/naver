import { normalizeUpcoming } from './upcomingTopicsModel.mjs';
import { enrichKey } from './keywordEnrich.mjs';
import { compileBrief,readerPlan,readerTopic } from './goldenReader.mjs';
import { eventIdea,seasonIdeas,demandIdea,validText,localTarget,filmName } from './tomorrowAngles.mjs';
const DAY=86400000;
const kst=t=>new Date(t+32400000).toISOString().slice(0,10);
const recent=(date,now,days)=>typeof date==='string'&&Date.parse(date)<=now&&now-Date.parse(date)<=days*DAY;
const list=x=>Array.isArray(x)?x:[];
const flat=s=>enrichKey(s).replace(/[^\p{L}\p{N}]/gu,'');
const count=n=>Number.isSafeInteger(n)&&n>0?n:null;
const round=n=>Number(n.toFixed(2));
export function targetDay(now=Date.now()){
 const key=kst(now+DAY),d=new Date(key),weekday=d.getUTCDay();
 const label=(d.getUTCMonth()+1)+'월 '+d.getUTCDate()+'일';
 return {key,label,weekday,display:label+' ('+'일월화수목금토'[weekday]+')'};
}
export function dailySignal(r,now){
 const t=r?.shortTermTrend;
 if(!t||!recent(t.measuredAt,now,3)||!recent(r.measuredAt,now,7))return null;
 const d=list(t.series).slice(-14),end=Date.parse(t.windowEnd),ago=(Date.parse(kst(now))-end)/DAY;
 if(d.length!==14||!Number.isInteger(ago)||ago<1||ago>3||
    !d.every((p,i)=>p?.period===new Date(end-(13-i)*DAY).toISOString().slice(0,10)&&Number.isFinite(p.ratio)&&p.ratio>=0&&p.ratio<=100))return null;
 const week=targetDay(now).weekday;
 const mean=xs=>xs.reduce((a,b)=>a+b.ratio,0)/7;
 const weeks=[d.slice(0,7),d.slice(7)],a=mean(weeks[0]),b=mean(weeks[1]);
 if(!a||!b||!Number.isFinite(t.ratio)||Math.abs(b/a-t.ratio)>.01||b/a<.85)return null;
 const pattern=weeks.map(w=>w.find(x=>new Date(x.period).getUTCDay()===week).ratio/mean(w));
 const date=t.windowEnd;
 if(Math.min(...pattern)>=1.15)return {kind:'weekday',power:Math.min(...pattern),reason:date+'까지 14일간 두 번의 '+'일월화수목금토'[week]+'요일 검색 지수가 각 7일 평균의 '+round(pattern[0])+'배와 '+round(pattern[1])+'배였습니다. 두 차례의 관찰입니다.'};
 if(t.status==='rising'&&b/a>=1.2&&mean(d.slice(-3))*7/3>=b*.7)return {kind:'trend',power:b/a,reason:date+'까지 최근 7일 검색 지수가 직전 7일의 '+round(b/a)+'배입니다. 내일도 관심이 이어질지 살펴볼 후보입니다.'};
 return null;
}
const annual=new Map([
 ['01-01',['해돋이 명소']],['02-14',['발렌타인데이 선물']],['03-14',['화이트데이 선물']],
 ['05-05',['어린이날 무료행사','어린이날 선물','어린이날 공연']],['11-11',['빼빼로데이 선물']],
 ['12-24',['크리스마스 케이크 예약','크리스마스 가볼만한곳']],['12-25',['크리스마스 가볼만한곳']],
 ['12-31',['연말 해넘이 명소']]
]);
const annualKeys=new Set([...annual.values()].flat());
function seasons(seasonal,enrich,day,now){
 const found=[];
 for(const row of list(seasonal?.topics)){
   const k=row?.keyword;
   if(!validText(k))continue;
   const fixed=annual.get(day.key.slice(5))?.includes(k);
   const entry=enrich.get(enrichKey(k)),d=entry?.demand;
   const active=recent(d?.asOf,kstMidnight(now),14)&&d?.verdict==='rising'&&Number.isFinite(d.recentChangePct)&&d.recentChangePct>=30;
   if(!fixed && (annualKeys.has(k)||/해돋이|해넘이|제야|새해|설날|추석|선물|케이크|추모|크리스마스|어린이날/.test(k)||
     ![0,6].includes(day.weekday)||row.month!==Number(day.key.slice(5,7))||!active))continue;
   const ideas=seasonIdeas(row,day.label,fixed).filter(Boolean);
   const reason=(fixed?day.label+'에 맞춰 매년 반복되는 검색 주제입니다.':'내일은 주말로, 이달 나들이를 준비하는 독자를 겨냥합니다.')+
     (active?' '+d.asOf+' 기준 최근 4주 검색 관심이 직전 8주보다 '+d.recentChangePct+'% 높습니다.':'');
   for(const idea of ideas)found.push({...idea,keyword:k,topic:row.category||'생활',kind:fixed?'calendar':'weekend',reason,
     power:active?d.recentChangePct/100:1,when:fixed?'오늘 저녁 발행 · 출발 또는 수령 전 정보 갱신':'오늘 저녁 발행 · 내일 아침 운영 공지 확인',
     searchVolume:null,documentCount:null,url:null});
 }
 return found;
}
function kstMidnight(now){return Date.parse(kst(now))}
function eventRows(upcoming,day,now){
 const board=normalizeUpcoming(upcoming);
 if(!board||!recent(board.generatedAt,now,2))return [];
 const out=[];
 for(const card of board.cards){
   if(kst(Date.parse(card.startsAt))!==day.key)continue;
   for(const w of card.watch){
     if(!validText(w.name)||!w.url||!flat(w.quote+' '+card.title).includes(flat(w.name)))continue;
     const isGame=card.kind==='sports'&&!!card.league&&!card.dateOnly&&/경기|vs|대결|전\b|:|매치/i.test(card.title+' '+w.signal);
     if(card.kind==='sports'&&!isGame)continue;
     const sourceParts=card.title.split(/…|\.{3}|[→]/);
     const matchesDate=s=>new RegExp('(?:^|\\D)'+day.label.replace(' ','\\s*')).test(s);
     if(!isGame&&(/녹화/.test(w.signal+w.quote+w.publishAt)||/20\d\d년/.test(w.publishAt)&&!w.publishAt.includes(day.key.slice(0,4)+'년')))continue;
     const eventDate=w.publishAt.split(/[,·]/).some(s=>matchesDate(s)&&!/D\s*-\s*\d|전날|하루 전/i.test(s));
     if(!isGame&&!eventDate&&!matchesDate(w.quote)&&!sourceParts.some(s=>s.includes(w.name)&&matchesDate(s)))continue;
     if(!isGame&&sourceParts.length>1&&sourceParts.some(s=>s.includes(day.label.split(' ')[1])&&!s.includes(w.name))&&
       !sourceParts.some(s=>s.includes(w.name)&&matchesDate(s)))continue;
     const idea=eventIdea(card,w,day.label);
     if(!idea)continue;
     const time=card.dateOnly?'':new Date(Date.parse(card.startsAt)+32400000).toISOString().slice(11,16);
     const topic=isGame?'스포츠':idea.venue?'공연·전시':'방송·문화';
     out.push({...idea,keyword:w.name,topic,kind:'event',power:Math.min(card.articles.length,5),url:w.url,
       searchVolume:count(w.searchVolume),documentCount:count(w.documentCount),measuredAt:board.generatedAt,
       reason:day.label+(time?' '+time:'')+' 예정으로 수집한 일정입니다. '+card.title+' · 관련 보도 '+card.articles.length+'건',
       when:'오늘 예고·준비 글 발행 · 내일 '+(time?time+' 전':'일정 전')+' 공식 공지 재확인'});
   }
 }
 return out;
}
const order={calendar:0,event:1,weekday:2,weekend:3,trend:4};
function dailyRows(board,enrich,now){
 const out=[];
 for(const row of [...list(board?.rows),...list(board?.trendCandidates)]){
   const signal=dailySignal(row,now);
   if(!signal||!validText(row.keyword)||!count(row.searchVolume)||!count(row.documentCount)||row.searchVolume<100||
     row.revalidation?.status==='rejected'||row.searchVolumeLt10||row.manyPosts)continue;
   const item={...row,topic:readerTopic(row.keyword,row.topic),enrich:enrich.get(enrichKey(row.keyword))};
   const idea=demandIdea(item);
   if(!idea)continue;
   out.push({...idea,...signal,item,keyword:row.keyword,topic:item.topic||'일반',searchVolume:row.searchVolume,
     documentCount:row.documentCount,measuredAt:row.measuredAt,url:idea.angle.question?.link||null,when:'오늘 발행 · 내일 오전 검색 결과와 변동 사항 확인'});
 }
 return out;
}
function sourceCheck(row,day,notes){
 const n=list(notes).find(x=>x?.day===day.key&&flat(x.keyword)===flat(row.keyword)&&flat(x.niche)===flat(row.niche));
 if(!n||!/^([01]\d|2[0-3]):[0-5]\d$/.test(n.time)||!validText(n.source)||!validText(n.title)||!validText(n.summary)||
    typeof n.lead!=='string'||!n.lead.trim()||n.lead.length>250||!flat(n.title).includes(flat(row.niche)))return row;
 try{
   const u=new URL(n.url);
   if(u.protocol!=='https:'||u.username||u.password)return row;
   return {...row,reason:day.label+' '+n.time+' 예정 · '+n.summary,url:u.href,checkedBy:n.source,
     when:'오늘 발행 · 내일 '+n.time+' 전 공식 안내 재확인',angle:{...row.angle,title:n.title,lead:n.lead}};
 }catch{return row;}
}
// Two names can lead to one reader decision. Require the same writing plan,
// two shared questions and a question naming both works before grouping them.
function distinctAssignments(rows){
 const result=[];
 const questions=r=>new Set(list(r.item?.kinTop).map(q=>q?.title).filter(validText).map(flat));
 for(const r of rows){
   const words=questions(r);
   const i=words.size<2?-1:result.findIndex(other=>{
     if(other.also||r.topic!==other.topic||r.kind!==other.kind||r.angle.need!==other.angle.need)return false;
     const a=filmName(r.keyword), b=filmName(other.keyword);
     if(!a||!b||a===b||a.includes(b)||b.includes(a))return false;
     const shared=[...questions(other)].filter(s=>words.has(s));
     return shared.length>=2&&shared.some(s=>s.includes(a)&&s.includes(b));
   });
   if(i<0)result.push(r);
   else result[i]={...result[i],also:r.keyword};
 }
 return result;
}
export function tomorrowSeeds({upcoming,seasonal,board,enrich=new Map(),notes=[]},now=Date.now()){
 const day=targetDay(now);
 const pool=[...eventRows(upcoming,day,now).map(r=>sourceCheck(r,day,notes)),...seasons(seasonal,enrich,day,now),...dailyRows(board,enrich,now)];
 const seen=new Map(),niches=new Set();
 const rows=pool.sort((a,b)=>order[a.kind]-order[b.kind]||b.power-a.power).filter(r=>{
   const key=flat(r.keyword);
   const niche=flat(r.niche);
   if(!key||!validText(r.niche)||!niche||niches.has(niche))return false;
   const place=r.kind==='weekend'&&localTarget(r.keyword,r.niche);
   const regions=seen.get(key);
   if(regions&&(!place||!regions.size||regions.has(place)||regions.size>=3))return false;
   if(!regions)seen.set(key,new Set());
   if(place)seen.get(key).add(place);
   niches.add(niche);return true;
 });
 const picked=new Set();
 const first=rows.filter(r=>{
    if(order[r.kind]<2)return true;
    if(picked.has(r.kind))return false;
    picked.add(r.kind);return true;
 });
 const unique=new Set(),more=[];
 const ordered=distinctAssignments([...first,...rows.filter(r=>!first.includes(r))]);
 const primary=ordered.filter(r=>{
    const key=flat(r.keyword);
    if(unique.has(key)){more.push(r);return false;}
    unique.add(key);return true;
 });
 return [...primary,...more];
}
export function titleKeys(rows){
 return [...new Set(rows.flatMap(r=>[r.keyword,r.niche]))];
}
function enough(keyword,proof,place){
 if(!proof||proof.total<8)return false;
 const tokens=keyword.split(/\s+/).map(flat).filter(t=>t&&!/^(영화|ott|vod|다시보기|드라마|공개일|명소|신청|가격|요금제|예약|발급|시간|사전예약|게임|여행)$/.test(t));
 const anchor=flat(tokens.join('')||keyword);
 return proof.titles.filter(t=>flat(t).includes(anchor)&&(!place||flat(t).includes(place))).length>=2;
}
export function evaluateTomorrow(seed,base,tight){
 const related=enough(seed.keyword,base)&&enough(seed.keyword,tight,localTarget(seed.keyword,seed.niche));
 const terms=seed.matches;
 const hits=sample=>list(sample?.titles).filter(t=>terms.some(s=>flat(t).includes(flat(s)))).length;
 const angle={...seed.angle,mentions:hits(base)};
 const nicheHits=hits(tight);
 const analysis=seed.item&&base?readerPlan(seed.item,base.titles):null;
 const overlap=base?.titles.some(t=>flat(t)===flat(angle.title))||tight?.titles.some(t=>flat(t)===flat(angle.title));
 const state=!related?'pending':overlap||angle.mentions>2||nicheHits>2||tight.facing>2||seed.angle.confidence&&analysis?.title!==angle.title?'busy':'open';
 const brief=compileBrief({keyword:seed.keyword,titles:list(base?.titles),angle});
 return {...seed,base,tight,angle,state,brief,nicheHits,overlap};
}
export function sortTomorrow(items){
 const grade={open:0,busy:1,pending:2};
 return [...items].sort((a,b)=>grade[a.state]-grade[b.state]||order[a.kind]-order[b.kind]||
   (a.tight?.facing||0)-(b.tight?.facing||0)||a.angle.mentions-b.angle.mentions||b.power-a.power);
}
