import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {recommendForBlog, trialShelf} from '../src/lib/trialRecommendations.mjs';
const sources=['TrialLedger','TrialService','TrialDaily'].map(n=>{
 const filename=fileURLToPath(new URL('../scripts/trial-server/'+n+'.js',import.meta.url));
 return new vm.Script(fs.readFileSync(filename,'utf8'),{filename});
});
const day=86400000;
function setup(){
 const records=[];
 const sheet={getLastRow:()=>records.length,appendRow(row){records.push(row)},getRange(r,c,h,w){return {
  getValues:()=>records.slice(r-1,r-1+h).map(row=>row.slice(c-1,c-1+w)),
  setValues(rows){for(const [i,row] of rows.entries()){records[r-1+i]??=[];records[r-1+i].splice(c-1,row.length,...row)}}
 }}};
 let created=false,now=Date.parse('2027-01-02T14:50:00Z'),reads=0;
 const actor={role:'community',userId:'a',member:{phoneHash:'phoneA'},sessionRow:{userId:'a'}};
 const context={
  actor,sha256Hex_:s=>'hash_'+s, communityActor_:d=>d.communityToken==='ok'?{ok:true,actor}:{ok:false,response:{code:'LOGIN_REQUIRED'}},
  communityWithLock_:f=>f(),communityOk_:data=>({ok:true,...data}),communityFail_:(code,message)=>({ok:false,code,message}),
  communityFreshSession_:session=>session,getPlatformRuntimeSettings:()=>({serviceEnabled:true}),SpreadsheetApp:{flush(){}},
  communitySpreadsheet_:()=>({getSheetByName:()=>created?sheet:null,insertSheet(){created=true;return sheet}}),
  handleVerifyWebLogin:()=>({getContent:()=>JSON.stringify({ok:true,valid:true,userId:actor.userId})}),
  trialBlogId_:s=>/^[a-z0-9_]+$/.test(s||'')?s:'',trialBlogQuery_:s=>typeof s==='string'&&s.length<=40?s:'',
  trialReadBlog_:id=>({id,posts:[{title:'자동차 주행',date:'2027-01-01',url:'https://blog.naver.com/'+id+'/1'}],visitors:[{date:'2027-01-02',count:22}],postsAvailable:true,visitorsAvailable:true}),
  trialReadRank_:()=>({rank:++reads,checked:20,available:true}),trialReadKeyword_:keyword=>({keyword,available:true,searchVolume:1200,documentCount:30}),
  TrialSignals:{recommendForBlog,trialShelf},Session:{}, Utilities:{},Date:class extends Date{static now(){return now}},
  ScriptApp:{getProjectTriggers:()=>[{getHandlerFunction:()=> 'runLewordTrialDaily'}]},
 };
 vm.createContext(context);for(const source of sources)source.runInContext(context);
 const candidates=Array.from({length:48},(_,n)=>({keyword:'자동차 주행 '+n,category:n<24?'자동차':'가전',searchVolume:1000,documentCount:21}));
 context.trialLoadFeed_=()=>({generatedAt:new Date(now).toISOString(),...Object.fromEntries(['golden','gaps','tomorrow','briefs','issue','adsense','affiliate','naver'].map(k=>[k,candidates]))});
 return {ctx:context,records,actor,call:(op,params={})=>context.handleLewordTrial_({communityToken:'ok',op,...params}),tick:ms=>{now+=ms},candidates};
}
test('revocation before reservation and during a slow read is honored',()=>{
 const {ctx,call,records}=setup();
 ctx.communityFreshSession_=()=>null;
 assert.equal(call('start').code,'SESSION_INVALID');assert.equal(records.length,0);
 ctx.communityFreshSession_=s=>s;call('start');
 ctx.trialReadBlog_=()=>{ctx.communityFreshSession_=()=>null;return {id:'abc',postsAvailable:true,posts:[{title:'A'}]};};
 assert.equal(call('blog',{blogId:'abc'}).code,'SESSION_INVALID');
 ctx.communityFreshSession_=s=>s;assert.equal(call('status').trial.blog,null);
});
test('personal picks are available after opening the full general list, limited to three daily',()=>{
 const {ctx,call,candidates}=setup();
 call('start');const before=call('feed',{board:'golden'}).items;
 call('blog',{blogId:'mine'});
 ctx.TrialSignals.recommendForBlog=({items})=>[29,30,31].map(n=>items.find(i=>i.keyword.endsWith(' '+n))).filter(Boolean);
 const a=call('feed',{board:'golden'});assert.equal(a.recommendations.length,3);assert.deepEqual(a.items,before);
 candidates.reverse();
 const b=call('feed',{board:'golden'});assert.deepEqual(b.recommendations,a.recommendations);
});
test('failed measurements refund analysis but limit total attempts',()=>{
 const {call,ctx}=setup();call('start');ctx.trialReadKeyword_=()=>({available:false});
 for(let i=0;i<15;i++)assert.equal(call('analyze',{keyword:'running'}).trial.analysisLeft,10);
 assert.equal(call('analyze',{keyword:'running'}).ok,false);
});
test('verified, opt-in only, paid member unchanged, key bound to authenticated user',()=>{
 const {call,records,actor,ctx}=setup();
 assert.equal(call('start',{communityToken:''}).code,'LOGIN_REQUIRED');
 assert.equal(call('status',{userId:'other'}).trial.state,'eligible');
 assert.equal(records.length,0);
 actor.member.phoneHash='';
 assert.equal(call('status').trial.state,'verify');
 assert.equal(call('start',{phoneHash:'attacker'}).ok,false);
 actor.role='licensed';actor.member.phoneHash='phoneA';
 assert.equal(call('start').trial.state,'paid');assert.equal(records.length,0);
 ctx.handleVerifyWebLogin=()=>({getContent:()=>JSON.stringify({ok:false,code:'USER_BLOCKED'})});
 assert.equal(call('start').ok,false);
});
test('exact 30 days, idempotence, phone + id anti replay, deletion clears blog',()=>{
 const {call,tick,records,actor,ctx}=setup();
 const start=call('start').trial;
 assert.equal(start.state,'active');assert.equal(start.ends-start.begins,30*day);
 tick(day);assert.equal(call('start').trial.ends,start.ends);
 assert.equal(call('blog',{blogId:'leader'}).trial.blog.id,'leader');
 actor.userId='b';assert.equal(call('status').trial.state,'used');assert.equal(call('start').ok,false);
 actor.userId='a';actor.member.phoneHash='changed';assert.equal(call('start').ok,false);
 actor.member.phoneHash='phoneA';tick(29*day-1);assert.equal(call('status').trial.state,'active');
 tick(1);assert.equal(call('status').trial.state,'expired');
 for(const op of ['start','feed','track','analyze','blog','refresh'])assert.equal(call(op).ok,false);
 ctx.trialForget_('a');assert.doesNotMatch(JSON.stringify(records),/leader/);
 assert.equal(call('status').trial.state,'used');assert.equal(call('start').ok,false);
});
test('server fixes daily slices across revisions, category caps, analysis counter resets at KST midnight',()=>{
 const {call,candidates,tick}=setup();
 assert.equal(call('feed',{board:'golden'}).ok,false);call('start');
 for(const [board,n] of Object.entries({golden:20,issue:10,gaps:3,tomorrow:3,briefs:5,adsense:5,affiliate:5,naver:10})){
  const opts={board,category:'자동차',limit:999};
  const a=call('feed',opts);assert.equal(a.items.length,n,board);candidates.reverse();
  const b=call('feed',opts);assert.deepEqual(a.items.map(x=>x.keyword),b.items.map(x=>x.keyword));
 }
 for(const board of ['__proto__','constructor','unknown'])assert.equal(call('feed',{board}).ok,false);
 assert.ok(call('feed',{board:'naver',category:'가전'}).items.every(x=>x.category==='가전'));
 for(let i=0;i<10;i++)assert.equal(call('analyze',{keyword:'차'+i}).trial.analysisLeft,9-i);
 assert.equal(call('analyze',{keyword:'기타'}).ok,false);tick(600000);
 assert.equal(call('analyze',{keyword:'재개'}).trial.analysisLeft,9);
});
test('one blog, measurements with history, no extra refreshes, clear tracking',()=>{
 const {call,tick}=setup();call('start');
 assert.equal(call('track',{keyword:'아무말'}).ok,false);
 assert.equal(call('blog',{blogId:'//invalid'}).ok,false);
 assert.equal(call('blog',{blogId:'mine'}).trial.blog.visitors[0].count,22);
 assert.equal(call('blog',{blogId:'other'}).ok,false);
 assert.equal(call('track',{keyword:'자동차'}).trial.tracked[0].rank,1);
 assert.equal(call('track',{keyword:'자동차'}).trial.tracked.length,1);
 tick(day);
 const info=call('refresh').trial.tracked[0];assert.equal(info.rank,2);assert.equal(info.previousRank,1);
 assert.equal(call('remove',{keyword:'자동차'}).trial.tracked.length,0);
});
test('personal selection is bound to the server identity and Korean day and retains its order on reload',()=>{
 const {call,ctx,candidates,tick}=setup();call('start');call('blog',{blogId:'mine'});
 const request=()=>call('feed',{board:'golden',seed:'client-choice',account:'client-account'});
 const seen=[];
 ctx.TrialSignals.recommendForBlog = input=>{seen.push(input.seed);return recommendForBlog(input);};
 const a=request();
 assert.equal(a.recommendations.length,3);
 assert.ok(seen[0] && !seen[0].includes('client'));
 assert.ok(!JSON.stringify(a).includes(seen[0]));
 candidates.reverse();
 assert.deepEqual(request().recommendations,a.recommendations);
 assert.equal(seen[0],seen[1]);
 tick(600000);request();assert.notEqual(seen[2],seen[0]);
});
test('automatic daily check, lock release, skip expired & removed trials',()=>{
 const {call,ctx,tick}=setup();call('start');call('blog',{blogId:'mine'});call('track',{keyword:'자동차'});
 tick(day);ctx.runLewordTrialDaily();assert.equal(call('status').trial.tracked[0].rank,2);
 ctx.runLewordTrialDaily();assert.equal(call('status').trial.tracked[0].rank,2);
 tick(day*29);ctx.runLewordTrialDaily();assert.equal(call('status').trial.state,'expired');
 ctx.trialForget_('a');ctx.runLewordTrialDaily();assert.equal(call('status').trial.state,'used');
});

const halfHour=1800000;
function withBlog() {
 const env=setup();
 env.call('start');env.call('blog',{blogId:'mine'});
 return env;
}
test('manual recheck the same day, cooldown, daily limit and verified history',()=>{
 const {call,tick,ctx}=withBlog();
 tick(600000);
 const added=call('track',{keyword:'자동차'}).trial;
 assert.equal(added.refreshLeft,3);
 assert.equal(added.tracked[0].startedAt,added.now);
 assert.equal(added.tracked[0].history.length,1);
 assert.equal(call('refresh').trial.refreshLeft,3); // too early without any eligible keyword
 tick(halfHour);
 const measured=call('refresh').trial;
 assert.equal(measured.refreshLeft,2);
 assert.equal(measured.refreshAfter,measured.now+halfHour);
 assert.equal(measured.tracked[0].rank,2);
 assert.equal(measured.tracked[0].history.length,2);
 assert.equal(call('refresh').trial.tracked[0].history.length,2);
 tick(halfHour);
 ctx.trialReadRank_=()=>({available:false});
 const failed=call('refresh').trial.tracked[0];
 assert.equal(failed.available,false);
 assert.equal(failed.history.length,2);
 assert.equal(failed.attempted,measured.now+halfHour);
 tick(halfHour);
 ctx.trialReadRank_=()=>({available:true,rank:null,checked:17});
 const outside=call('refresh').trial;
 assert.equal(outside.tracked[0].rank,null);
 assert.equal(outside.tracked[0].history.length,3);
 assert.equal(outside.tracked[0].history[2].checked,17);
 assert.equal(outside.refreshLeft,0);
 tick(halfHour);assert.equal(call('refresh').ok,false);
 tick(day);assert.equal(call('status').trial.refreshLeft,3);
});
test('changed permalink starts a new comparison and history is bounded, including legacy rows',()=>{
 const {ctx}=setup();
 const first=ctx.Date.now();
 const old={keyword:'자리',rank:12,url:'https://blog.naver.com/mine/1',updated:first,checked:20};
 const read={rank:4,url:'https://blog.naver.com/mine/2',checked:20,available:true};
 let row=ctx.trialMergeRank_(old,read,first+halfHour);
 assert.equal(row.switched,true);
 assert.equal(row.previousRank,undefined);
 assert.equal(row.startedAt,first);
 assert.equal(row.history.length,2);
 for(let i=2;i<80;i++)row=ctx.trialMergeRank_(row,{...read,rank:7},first+halfHour*i);
 assert.equal(row.previousRank,7);assert.equal(row.switched,false);
 assert.ok(row.history.length<=14);assert.equal(row.history[0].at,first);
 assert.ok(row.history.some(h=>h.at===first+halfHour*6));
 assert.ok(row.history.some(h=>h.at===first+day));
 assert.equal(row.history.at(-1).at,row.updated);
});
test('automatic rank checkpoints skip immediate duplicate reads, synchronize with manual checks',()=>{
 const {call,tick,ctx}=withBlog();
 tick(600000);call('refresh');call('track',{keyword:'자동차'});
 const read=()=>{ctx.runLewordTrialDaily();return call('status').trial.tracked[0];};
 const start=read().startedAt;
 tick(halfHour-1);assert.equal(read().rank,1);
 tick(1);assert.equal(read().rank,2);assert.equal(read().rank,2);
 tick(halfHour*5);assert.equal(call('refresh').trial.tracked[0].rank,3);
 assert.equal(read().rank,3);
 tick(halfHour*6);assert.equal(read().rank,4);
 tick(halfHour*36);assert.equal(read().rank,5);
 tick(day*2);assert.equal(read().rank,6);
 tick(day*4);const final=read();assert.equal(final.rank,7);
 assert.equal(final.startedAt,start);assert.equal(final.history.length,7);
});
test('late measurement cannot reappear after removal and immediate retracking',()=>{
 const {ctx,call,tick}=withBlog();
 call('track',{keyword:'자동차'});tick(day);
 const task=ctx.trialDue_(ctx.Date.now());
 const old=ctx.trialMeasure_(task);
 call('remove',{keyword:'자동차'});tick(1);
 const fresh=call('track',{keyword:'자동차'}).trial.tracked[0];
 ctx.trialCommit_({account:task.record.account,phone:task.record.phone,scheduled:true},task,old);
 assert.equal(JSON.stringify(call('status').trial.tracked[0]),JSON.stringify(fresh));
});
function paidBlog(){
 const env=setup(),{ctx,call,actor}=env;
 actor.role='licensed';
 const profile={userId:'a',platform:'LEWORD',blocked:false,used:true,revoked:false,expiresAt:ctx.Date.now()+day*10};
 ctx.communitySheet1Rows_=()=>({headers:Object.keys(profile),rows:[Object.values(profile)]});
 ctx.findColumnIndex=(h,k)=>h.indexOf(k)+1;
 ctx.licenseIsRevoked_=()=>profile.revoked;ctx.subscriptionLicenseIndex_=()=>({});
 ctx.isOwnerUserId_=()=>false;ctx.licenseLoginExpiry_=()=>new Date(profile.expiresAt);
 ctx.licenseAllowsPlatform=(platform,expected)=>platform===expected;
 ctx.normalizePlatform=p=>p;
 call('blog',{blogId:'mine'});call('track',{keyword:'자동차'});
 return {...env,profile};
}
test('paid tracking requires active server-side license on every scheduled check',()=>{
 const {call,tick,ctx,profile}=paidBlog();
 assert.equal(call('status').trial.scheduled,true);
 tick(day);ctx.runLewordTrialDaily();assert.equal(call('status').trial.tracked[0].rank,2);
 for(const changes of [{platform:'OTHER'},{blocked:true},{used:false},{revoked:true},{userId:'stranger'},{expiresAt:ctx.Date.now()}]){
  const before={...profile};Object.assign(profile,changes);tick(day);ctx.runLewordTrialDaily();
  assert.equal(call('status').trial.tracked[0].rank,2,JSON.stringify(changes));Object.assign(profile,before);
 }
 const task=ctx.trialDue_(ctx.Date.now());
 assert.ok(task);const m=ctx.trialMeasure_(task);profile.revoked=true;
 const who={account:task.record.account,paid:true,scheduled:true};
 assert.equal(ctx.trialCommit_(who,task,m).ok,false);
 assert.equal(call('status').trial.tracked[0].rank,2);
});
test('only served phrases count, deduplicate accounts across boards, hide small groups and expire in KST',()=>{
 const {ctx,call,actor,candidates,tick}=setup();const cache=new Map();
 candidates.length=1; // all three accounts must have received the same keyword
 ctx.CacheService={getScriptCache:()=>({
  getAll:keys=>Object.fromEntries(keys.filter(k=>cache.has(k)).map(k=>[k,cache.get(k)])),
  putAll:values=>Object.entries(values).forEach(([k,v])=>cache.set(k,v)),
 })};
 const feed=(board='golden')=>call('feed',{board}).items[0];
 const keyword=candidates[0].keyword;
 assert.equal(call('copy',{keyword}).ok,false);
 for(let i=0;i<3;i++){
  actor.userId='fake_user_'+i;actor.member.phoneHash='phone'+i;call('start');
  assert.equal(call('copy',{keyword}).ok,false);
  const item=feed();feed('gaps');feed();feed();
  if(i<2)assert.equal(item.demand.shown,null);
  assert.equal(call('copy',{keyword:'not served'}).ok,false);
  assert.equal(call('copy',{keyword}).ok,true);
  assert.equal(call('copy',{keyword}).ok,true);
  if(i<2)assert.equal(feed().demand.copies,null);
 }
 assert.equal(feed().demand.shown,3);
 assert.equal(feed().demand.copies,3);
 assert.doesNotMatch(JSON.stringify([...cache]),/fake_user_|phone\d/);
 assert.equal(feed().demand.day,'2027-01-02');
 tick(600000);
 assert.equal(call('copy',{keyword}).ok,false);
 assert.equal(feed().demand.day,'2027-01-03');
 assert.equal(feed().demand.shown,null);assert.equal(feed().demand.copies,null);
 ctx.CacheService.getScriptCache=()=>{throw Error('cache is down');};
 assert.equal(feed().keyword,keyword);
});

test('automatic work is bounded, splits long queues and never repeats recent keywords while others wait',()=>{
 const {ctx,actor,call,tick}=setup();
 const seen=[];
 ctx.trialReadRank_=(id,q)=>{seen.push(id+':'+q);return {available:true,rank:1,checked:20};};
 for(let i=0;i<8;i++) {
  actor.userId='user'+i;actor.member.phoneHash='p'+i;call('start');
  call('blog',{blogId:'blog'+i});
  for(let j=0;j<10;j++)call('track',{keyword:'term'+j});
 }
 seen.length=0;
 tick(day);ctx.runLewordTrialDaily();
 assert.equal(seen.length,6);
 assert.equal(new Set(seen.map(k=>k.split(':')[0])).size,6);
 tick(900000);ctx.runLewordTrialDaily();
 assert.equal(new Set(seen.map(k=>k.split(':')[0])).size,8);
 assert.ok(seen.length<=18);
 assert.equal(new Set(seen).size,seen.length);
});
test('simultaneous rechecks do not double-charge and a failed stage retries only once',()=>{
 const {ctx,call,tick}=withBlog();
 tick(600000);call('refresh');call('track',{keyword:'auto'});
 tick(halfHour);const t=ctx.trialDue_(ctx.Date.now());
 assert.equal(t.cost,1);
 const duplicate=call('refresh');assert.ok(duplicate.notice);assert.equal(duplicate.trial.refreshLeft,2);
 const who={account:t.record.account,phone:t.record.phone,scheduled:true};
 let failures=0;ctx.trialReadRank_=()=>{failures++;return {available:false}};
 ctx.trialCommit_(who,t,ctx.trialMeasure_(t));
 tick(halfHour);ctx.runLewordTrialDaily();assert.equal(failures,2);
 tick(halfHour);ctx.runLewordTrialDaily();assert.equal(failures,2);
 tick(halfHour*3);ctx.runLewordTrialDaily();assert.equal(failures,3);
 tick(halfHour*6);
 const pending=ctx.trialReserve_(who,ctx.trialFind_(who),{op:'refresh'},ctx.Date.now());
 assert.ok(pending.task);assert.equal(ctx.trialDue_(ctx.Date.now()),null);
});
test('reserve shared API budget for interactive users and show notice on stale daily selection',()=>{
 const {ctx,call,tick,candidates}=withBlog();call('track',{keyword:'단어'});
 call('feed',{board:'golden'});candidates.length=0;
 const missing=call('feed',{board:'golden'});
 assert.match(missing.notice,/갱신/);assert.equal(missing.items.length,0);
 ctx.KEYWORD_API_LIMITS={dailyCalls:3000,urlFetchDaily:20000};
 ctx.keywordApiDailyCounter_=()=>({calls:2899,fetches:20});
 tick(day);ctx.runLewordTrialDaily();
 assert.equal(call('status').trial.tracked[0].rank,1);
});
test('same-day ranking evidence remains available after tracking one of today’s picks',()=>{
 const {ctx,call}=withBlog();
 call('track',{keyword:'자동차 고수'});
 const seen=[];
 const original=ctx.TrialSignals.recommendForBlog;
 ctx.TrialSignals.recommendForBlog=opts=>{seen.push(opts.tracked.map(r=>r.keyword).join());return original(opts)};
 const picks=call('feed',{board:'golden'}).recommendations;
 call('track',{keyword:picks[0].keyword});
 assert.deepEqual(call('feed',{board:'golden'}).recommendations,picks);
 assert.deepEqual(seen,['자동차 고수','자동차 고수']);
});

test('tomorrow cannot consume the next day quota with stale forecasts after KST midnight',()=>{
 const {ctx,call,tick,candidates}=withBlog();
 const feed={generatedAt:'2027-01-02T14:30:00Z',tomorrow:candidates.slice(0,3).map(item=>({...item,target:'2027-01-03'}))};
 ctx.trialLoadFeed_=()=>feed;
 const first=call('feed',{board:'tomorrow'});assert.equal(first.items.length,3);
 tick(600000);
 const stale=call('feed',{board:'tomorrow'});
 assert.equal(stale.items.length,0);assert.equal(stale.trial.shown,first.trial.shown);
 assert.match(stale.notice,/새로/);
 feed.tomorrow=candidates.slice(3,6);
 assert.equal(call('feed',{board:'tomorrow'}).items.length,0);
 feed.generatedAt='2027-01-02T15:01:00Z';feed.tomorrow=feed.tomorrow.map(item=>({...item,target:'2027-01-04'}));
 const next=call('feed',{board:'tomorrow'});
 assert.equal(next.items.length,3);assert.equal(next.trial.shown,6);
});

test('single-keyword queue checks twelve different members inside the shared twelve-call budget',()=>{
 const {ctx,actor,call,tick}=setup();tick(600000);
 for(let i=0;i<15;i++) {
  actor.userId='u'+i;actor.member.phoneHash='p'+i;call('start');
  call('blog',{blogId:'group'+i});call('track',{keyword:'term'});
 }
 const reads=[];
 ctx.trialReadRank_=(id)=>{reads.push(id);return {rank:1,checked:20,available:true}};
 tick(halfHour);ctx.runLewordTrialDaily();assert.equal(new Set(reads).size,12);
 tick(900000);ctx.runLewordTrialDaily();assert.equal(new Set(reads).size,15);
});

test('200 new members in one burst get a turn even when link and ten initial readings consume 2,200 calls',()=>{
 const {ctx,records,call,tick}=setup();tick(600000);call('start');
 const now=ctx.Date.now();
 const tracked=Array.from({length:10},(_,i)=>({keyword:'term'+i,startedAt:now,updated:now,attempted:now,
   available:true,checked:20,rank:12,history:[{at:now,checked:20,rank:12}]}));
 const readers=Array(200).fill(0);
 for(let i=0;i<200;i++){
   const data={blog:{id:'blog'+i,updated:now,posts:[],visitors:[]},scheduled:true,tracked};
   records[i+1]=['a_'+i,'phone'+i,now,now+day*30,JSON.stringify(data)];
 }
 let calls=2200;
 ctx.KEYWORD_API_LIMITS={dailyCalls:3000,urlFetchDaily:20000};
 ctx.keywordApiDailyCounter_=()=>({calls,fetches:calls+200});
 ctx.trialReadRank_=id=>{calls++;readers[Number(id.slice(4))]++;return {available:true,rank:11,checked:20};};
 for(let i=0;i<95;i++){
   const before=calls;tick(900000);ctx.runLewordTrialDaily();assert.ok(calls-before<=12);
 }
 assert.equal(calls,2550);
 assert.equal(readers.filter(n=>n>0).length,200);
 assert.equal(Math.max(...readers),2);
});
