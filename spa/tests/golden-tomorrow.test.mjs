import test from 'node:test';
import assert from 'node:assert/strict';
import { targetDay, tomorrowSeeds, dailySignal, evaluateTomorrow, titleKeys, sortTomorrow } from '../src/lib/goldenTomorrow.mjs';
const now=Date.parse('2027-01-01T11:30:00Z'),day=86400000;
const base={keyword:'듀오링고 요금제',topic:'어학',searchVolume:8700,documentCount:4000,subKeywords:[{keyword:'듀오링고 환불',searchVolume:1520}],measuredAt:new Date(now).toISOString()};
const trend=(f,ratio=1)=>({...base,shortTermTrend:{ratio,status:ratio>=1.2?'rising':'steady',windowEnd:'2026-12-31',measuredAt:base.measuredAt,series:Array.from({length:14},(_,i)=>({period:new Date(Date.parse('2026-12-18')+i*day).toISOString().slice(0,10),ratio:f(i)}))}});
const sat=trend(i=>i%7===1?20:10);
const context={board:{rows:[sat]},enrich:new Map()};
const card={id:'A',title:'국민가수 새해 부산 콘서트',kind:'schedule',startsAt:'2027-01-01T15:00:00.000Z',dateOnly:true,articles:[{url:'https://example.com/a',title:'국민가수 부산 콘서트'}],
 watch:[{name:'국민가수',signal:'새해 공연',quote:'국민가수 부산 콘서트',url:'https://example.com/a',publishAt:'1월 2일 부산 공연',suggestions:['국민가수 부산'],searchVolume:2400,documentCount:1800}]};
const schedule=(c=card)=>({generatedAt:base.measuredAt,cards:[c]});
test('an exact weekday signal supports a specific viewing question without claiming a release',()=>{
 const r=seeds({board:{rows:[{...sat,keyword:'먼작귀 영화 ott',topic:'영화',subKeywords:[]}]}})[0];
 assert.equal(r.kind,'weekday');assert.match(r.niche,/공개일/);
});
test('two versions of a film question with shared evidence become one writing assignment without adding their volumes',()=>{
 const questions=[{title:'달빛 문라이트 애니메이션 보는 곳'},{title:'문라이트 영화 더빙판 있나요?'},{title:'달빛 극장판 OTT 언제 나오나요?'},{title:'문라이트 극장판 ott 나왔나요?'}];
 const film=(name,q=questions)=>({...sat,keyword:name+' 영화 ott',topic:'영화',subKeywords:[],kinTop:q});
 const rows=seeds({board:{rows:[film('달빛'),film('문라이트'),film('다른영화'),film('다른작품',questions.slice(0,1))]}});
 assert.equal(rows.length,3);assert.equal(rows[0].also,'문라이트 영화 ott');
 assert.equal(rows[0].searchVolume,sat.searchVolume);
 assert.match(rows[0].angle.title,/영화 OTT/);
 assert.match(rows[0].angle.title,/극장판/);
 assert.match(rows[0].angle.steps[0],/회차/);
 assert.doesNotMatch(rows.find(r=>r.keyword.startsWith('다른영화')).angle.title,/극장판/);
 const unrelated=[{title:'달빛 문라이트 애니메이션 보는 곳'},{title:'더빙판 출시인가요?'}];
 assert.equal(seeds({board:{rows:[film('달빛 아래',unrelated),film('문라이트 선셋',unrelated)]}}).length,2);
});
test('source-grounded broadcast, sports and release topics have distinct questions',()=>{
 for(const [name,signal,topic] of [['파도','신년 첫 방송 출연','본방'],['소리','첫 컴백','발매'],['가람','선발 경기','중계']]){
   const sport=name==='가람';
   const c={...card,title:"'겨울' "+name+' '+signal,watch:[{...card.watch[0],name,signal,quote:name+' '+signal,suggestions:[]}],kind:sport?'sports':'schedule',dateOnly:!sport,league:sport?'KBL':''};
   const a=seeds({upcoming:schedule(c)})[0];assert.match(a.angle.title,new RegExp(topic));
 }
});
test('weekend ideas require recent seasonal growth and an outing, never imply an opening date',()=>{
 const topics=['딸기 체험','동백꽃 명소','설 선물세트','해돋이 명소','겨울 온천 여행'].map(keyword=>({keyword,month:1,category:'여행'}));
 const enrich=new Map(topics.map(({keyword:k})=>[k.replaceAll(' ',''),{demand:{asOf:'2026-12-28',verdict:'rising',recentChangePct:100}}]));
 const rows=seeds({board:{},seasonal:{topics},enrich});
 assert.deepEqual(rows.map(r=>r.keyword),['딸기 체험','동백꽃 명소','겨울 온천 여행']);
 assert.equal(seeds({board:{},seasonal:{topics}}).length,0);
 const feb=tomorrowSeeds({seasonal:{topics:[{keyword:'발렌타인데이 선물',month:2}]}},Date.parse('2027-02-13T11:00Z'));
 assert.match(feb[0].angle.title,/수령/);
});
const seeds=(props={})=>tomorrowSeeds({...context,...props},now);
test('each observed destination has its own title sample and the proposed question is not a claimed autocomplete',()=>{
 const keyword='딸기 체험';
 const topics=[{keyword,month:1,suggestions:['딸기체험농장','논산 딸기체험','양평딸기체험','양평 딸기 체험','가평 여행','포천 딸기체험','서울 딸기 체험 취소']}];
 const enrich=new Map([['딸기체험',{demand:{asOf:'2026-12-28',verdict:'rising',recentChangePct:100}}]]);
 const rows=seeds({board:{},seasonal:{topics},enrich});
 assert.equal(rows.length,3);assert.equal(new Set(titleKeys(rows)).size,4);
 const r=rows.find(s=>s.niche.startsWith('양평'));
 assert.match(r.niche,/보호자 요금/);assert.match(r.angle.title,/보호자/);
 assert.match(r.origin,/‘양평딸기체험’/);assert.doesNotMatch(r.origin,/보호자 요금’/);
 const sample=(word,n=9)=>({total:n,facing:0,titles:Array.from({length:n},(_,i)=>word+i)});
 const base=sample('딸기 체험 농장');
 assert.equal(evaluateTomorrow(r,base,sample('포천 딸기 체험')).state,'pending');
 assert.equal(evaluateTomorrow(r,base,sample('양평 딸기 체험',7)).state,'pending');
 assert.equal(evaluateTomorrow(r,base,sample('양평 딸기 체험')).state,'open');
 assert.equal(evaluateTomorrow(r,base,sample('양평 딸기 체험 동반 요금')).state,'busy');
 assert.equal(evaluateTomorrow(r,base,{...sample('양평 딸기 체험'),facing:3}).state,'busy');
 const [noPlace]=seeds({board:{},seasonal:{topics:[{keyword,month:1,suggestions:['서울 딸기 체험 취소']}]},enrich});
 assert.doesNotMatch(noPlace.niche,/서울|취소/);
});
test('current bloom and family cost questions have distinct checks and never recycle an occupied phrase',()=>{
 const topics=[{keyword:'동백꽃 명소',month:1,suggestions:['제주도 동백꽃 명소']}];
 const enrich=new Map([['동백꽃명소',{demand:{asOf:'2026-12-28',verdict:'rising',recentChangePct:100}}]]);
 const [r]=seeds({board:{},seasonal:{topics},enrich});
 assert.match(r.niche,/제주도 동백꽃 명소 개화 현황/);
 const sample=words=>({total:10,facing:0,titles:Array.from({length:10},(_,i)=>'제주 동백꽃 명소 '+(words[i]||'방문')+i)});
 assert.equal(evaluateTomorrow(r,sample([]),sample(['개화 현황','개화 상황','개화율'])).state,'busy');
 enrich.set('제주도동백꽃명소',enrich.get('동백꽃명소'));
 topics.push({keyword:'제주도 동백꽃 명소',month:1,suggestions:[]});
 assert.equal(seeds({board:{},seasonal:{topics},enrich}).length,1);
});
test('KST tomorrow crosses month, year, leap day and midnight',()=>{
 assert.equal(targetDay(now).key,'2027-01-02');assert.equal(targetDay(now).weekday,6);
 assert.equal(targetDay(Date.parse('2026-12-31T14:59:59Z')).key,'2027-01-01');
 assert.equal(targetDay(Date.parse('2026-12-31T15:00:00Z')).key,'2027-01-02');
 assert.equal(targetDay(Date.parse('2028-02-28T09:00:00Z')).key,'2028-02-29');
});
test('a sourced time and address only refine the matching programme and date',()=>{
 const note={day:'2027-01-02',keyword:'국민가수',niche:'국민가수 부산',time:'17:00',source:'예매처',url:'https://example.com/box',summary:'부산 공연장 17시 시작',title:'국민가수 부산 공연, 주차장부터 입구까지',lead:'주차장 위치를 먼저 확인합니다.'};
 const first=n=>seeds({upcoming:schedule(),notes:[n]})[0];
 assert.equal(first(note).angle.title,note.title);assert.match(first(note).reason,/17:00/);
 for (const n of [{url:'javascript:abc'},{day:'2027-01-03'},{keyword:'다른 가수'},{time:'27:50'},{niche:'국민가수 서울'}]){
    assert.notEqual(first({...note,...n}).angle.title,note.title);
 }
});
test('weekday holidays are not weekend trips and a TV show with concert in its name is not a venue',()=>{
 const kids=tomorrowSeeds({seasonal:{topics:[{keyword:'어린이날 무료행사',month:5}]}},Date.parse('2027-05-04T10:00Z'))[0];
 assert.doesNotMatch(JSON.stringify(kids.angle),/주말/);
 const show={...card,title:'‘개그콘서트’ 새 코너 첫선',watch:[{...card.watch[0],name:'봇&봇',signal:'새 코너 첫선',quote:'개그콘서트 봇&봇 첫선',publishAt:'1월 2일 방송 직후'}]};
 const result=seeds({upcoming:schedule(show)})[0];
 assert.match(result.angle.title,/본방/);assert.doesNotMatch(result.angle.title,/주차/);
 assert.equal(result.topic,'방송·문화');
 for(const publishAt of ['1월 2일 방송 녹화','1월 2일 저녁(D-1)','2026년 1월 2일 첫 방송']){
  assert(!seeds({upcoming:schedule({...show,watch:[{...show.watch[0],publishAt}]})}).some(r=>r.kind==='event'));
 }
});
test('shared generic words or another destination do not establish a gap',()=>{
 const sample=word=>({total:10,facing:0,titles:Array.from({length:10},(_,i)=>word+i)});
 const r=seeds({board:{rows:[{...sat,keyword:'먼작귀 영화 ott',topic:'영화',subKeywords:[]}]}})[0];
 assert.equal(evaluateTomorrow(r,sample('타사 영화'),sample('영화 ott')).state,'pending');
 const busan=seeds({upcoming:schedule()})[0];
 assert.equal(evaluateTomorrow(busan,sample('국민가수'),sample('국민가수 대전')).state,'pending');
 assert.equal(evaluateTomorrow(busan,sample('국민가수'),sample('국민가수 부산 주차')).state,'busy');
});
test('festival date is specific, sourced, not stale or a different event in a compound headline',()=>{
 const a=seeds({upcoming:schedule()})[0];
 assert.equal(a.kind,'event');assert.equal(a.keyword,'국민가수');assert.match(a.niche,/부산/);
 assert.equal(a.url,'https://example.com/a');assert.equal(a.searchVolume,2400);
 const mixed={...card,title:'신년 만찬 2일…국민가수 새해 부산 콘서트',watch:[{...card.watch[0],publishAt:'1월 1일 저녁'}]};
 for(const upcoming of [schedule(mixed),schedule({...card,startsAt:'2027-01-01T14:59:59Z'}),{...schedule(),generatedAt:'2026-12-25'},schedule({...card,watch:[]}),null]){
  assert(!seeds({upcoming}).some(x=>x.kind==='event'));
 }
});
test('new year sunrise is for Dec 31, not Jan 1 even if old seasonal interest is high',()=>{
 const seasonal={topics:[{month:1,keyword:'해돋이 명소',category:'여행',suggestions:['정동진 해돋이 명소']}]};
 const r=tomorrowSeeds({seasonal},now-day)[0];
 assert.equal(r.kind,'calendar');assert.match(r.niche,/해돋이/);
 assert.match(r.when,/오늘/);assert.match(r.angle.title,/해돋이/);
 assert(!seeds({seasonal}).some(r=>r.keyword==='해돋이 명소'));
});
test('weekly repeat needs two comparable weekdays, contiguous days, no zero baseline and recent actuals',()=>{
 const a=dailySignal(sat,now);
 assert.equal(a.kind,'weekday');assert.match(a.reason,/토요일/);
 assert.equal(dailySignal(trend(i=>i===1?20:10),now),null);
 assert.equal(dailySignal(trend(()=>0),now),null);
 assert.equal(dailySignal(sat,now+day*4),null);
 assert.equal(dailySignal(sat,now-day),null);
 const broken=structuredClone(sat);broken.shortTermTrend.series[1].period='2026-12-21';
 assert.equal(dailySignal(broken,now),null);
 const rising=trend(i=>i<7?10:30,3);
 assert.equal(dailySignal(rising,now).kind,'trend');
 assert.equal(dailySignal(trend(i=>i<7?10:30,10),now),null);
});
test('exact keyword and narrower expression are measured separately and do not inherit the same volume',()=>{
 const seed=seeds()[0];const keys=titleKeys([seed,seed]);
 assert.deepEqual(keys,['듀오링고 요금제','듀오링고 환불']);
 const titles=Array.from({length:10},(_,i)=>'듀오링고 가격 비교 '+i);
 const sample=(k,x)=>({at:now,titles:x,total:x.length,facing:x.filter(t=>t.includes(k)).length});
 const make=(t,n)=>evaluateTomorrow(seed,sample(keys[0],t),n&&sample(keys[1],n));
 assert.equal(evaluateTomorrow(seed,null,null).state,'pending');
 assert.equal(make(titles).state,'pending');
 const a=make(titles,titles);
 assert.equal(a.state,'open');assert.match(a.angle.title,/환불/);
 assert.match(a.brief.copy,/결제 경로/);assert.match(a.niche,/환불/);
 const b=make(titles,titles.map(s=>'듀오링고 환불 '+s));
 assert.equal(b.state,'busy');
 assert.equal(sortTomorrow([b,a])[0].state,'open');
 assert.notEqual(make(titles.map(t=>t+' 환불'),titles).state,'open');
 assert.equal(make(titles.map(()=> '전혀 다른 제목'),titles).state,'pending');
});
