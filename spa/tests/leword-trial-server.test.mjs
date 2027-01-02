import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {recommendForBlog} from '../src/lib/trialRecommendations.mjs';
const code=['TrialLedger','TrialService','TrialDaily'].map(n=>fs.readFileSync(new URL('../scripts/trial-server/'+n+'.js',import.meta.url),'utf8')).join('\n');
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
  TrialSignals:{recommendForBlog},Session:{}, Utilities:{},Date:class extends Date{static now(){return now}},
  ScriptApp:{getProjectTriggers:()=>[{getHandlerFunction:()=> 'runLewordTrialDaily'}]},
 };
 vm.createContext(context);vm.runInContext(code,context);
 const candidates=Array.from({length:48},(_,n)=>({keyword:'자동차 주행 '+n,category:n<24?'자동차':'가전',searchVolume:1000,documentCount:21}));
 context.trialLoadFeed_=()=>Object.fromEntries(['golden','gaps','tomorrow','briefs','issue','adsense','affiliate','naver'].map(k=>[k,candidates]));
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
test('automatic daily check, lock release, skip expired & removed trials',()=>{
 const {call,ctx,tick}=setup();call('start');call('blog',{blogId:'mine'});call('track',{keyword:'자동차'});
 tick(day);ctx.runLewordTrialDaily();assert.equal(call('status').trial.tracked[0].rank,2);
 ctx.runLewordTrialDaily();assert.equal(call('status').trial.tracked[0].rank,2);
 tick(day*29);ctx.runLewordTrialDaily();assert.equal(call('status').trial.state,'expired');
 ctx.trialForget_('a');ctx.runLewordTrialDaily();assert.equal(call('status').trial.state,'used');
});
