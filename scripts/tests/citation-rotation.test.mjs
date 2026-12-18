import {test} from 'node:test';
import assert from 'node:assert/strict';
import {observe} from '../lib/briefing-board.mjs';
import {rotateCitations} from '../lib/citation-rotation.mjs';
import {collectBriefing} from '../ai-briefing.mjs';

const now=Date.parse('2026-12-18T01:00Z'), hour=3600000;
const topics=Array.from({length:32},(_,i)=>'주제'+i);
const pool=(count=24,n=32)=>topics.slice(0,n).flatMap(topic=>
 Array.from({length:count},(_,i)=>({topic,keyword:topic+' 검색어'+i,measuredAt:null,volume:null})));
const hit={status:'sources',sources:[{url:'https://blog.naver.com/author/101',title:'블로그 인용'}]};
const prior=(seeds,at)=>({version:1,attemptedAt:new Date(at).toISOString(),topics,
 rows:seeds.map(s=>({...s,...observe(null,hit,at)}))});
const frequencies=board=>topics.map(t=>board.rows.filter(row=>row.topic===t).length);

test('migrate only solo show queries, retaining exact evidence and prior absences',async()=>{
 const base=prior(['나는 솔로 16기 몇화','인기가요 방청 신청','나는 솔로몬','나솔로몬'].map(keyword=>({keyword,topic:'방송'})),now-hour);
 const old={keyword:'나솔사계 재방',topic:'방송',...observe(null,{status:'absent'},now-hour)};
 const seeds=['나는SOLO 16기 몇화','나솔 16기 몇화'].map(keyword=>({keyword,topic:'나는 솔로'}));
 const board=await rotateCitations(seeds,{...base,archive:[old]},now,async()=>hit,{topics:['방송','나는 솔로']});
 const solo=board.rows.filter(r=>r.topic==='나는 솔로');
 assert.deepEqual(solo.map(r=>r.keyword),['나는 솔로 16기 몇화']);
 assert.deepEqual(solo[0].history,base.rows[0].history);
 assert.equal(solo[0].checkedAt,base.rows[0].checkedAt);
 assert.equal(board.rows.filter(r=>r.topic==='방송').length,3);
 assert.equal(board.archive[0].topic,'나는 솔로');
 assert.deepEqual(board.archive[0].history,old.history);
});

test('common spelling aliases cannot occupy two topic slots or transfer a citation to a new query',async()=>{
 const q=['고척스카이돔 4층 시야','고척돔 4층 시야','나이스 학부모서비스 자녀등록','나이스 학부모서비스 자녀 등록 방법',
  '아크릴화 유화 차이','아크릴 물감 유화 물감 차이','색연필 수성 유성 차이','색연필 유성 수성 차이'];
 const seeds=q.map(keyword=>({keyword,topic:topics[0]}));
 const sampled=[];
 const result=await rotateCitations(seeds,null,now,async k=>{sampled.push(k);return hit},{topics});
 assert.deepEqual(sampled,q.filter((_,i)=>i%2===0));
 assert.deepEqual(result.rows.map(r=>r.keyword),sampled);
});

test('grouped inputs get 32-topic round-robin coverage, then a buffer, with no duplicate daily samples',async()=>{
 const seeds=pool();
 let calls=0;
 const read=async()=>{calls++;return hit;};
 let board=await rotateCitations(seeds,null,now,read,{topics});
 assert.deepEqual(frequencies(board),topics.map(()=>1));
 assert.equal(calls,32);
 assert.equal(await rotateCitations(seeds,board,now+hour/4-1,read,{topics}),null);
 for(let i=1;i<13;i++)board=await rotateCitations(seeds,board,now+i*hour/4,read,{topics});
 assert.deepEqual(frequencies(board),topics.map(()=>12));
 assert.equal(calls,384);
 assert.deepEqual(board.topics,topics);
 assert.equal(board.rows[0].volume,null);
 assert.ok(board.rows.every(r=>r.history.length===1));
});

test('underfilled topics come first, misses do not occupy slots or dominate following batches',async()=>{
 const seeds=pool(22,3);
 const old=prior([...seeds.slice(0,10),...seeds.slice(22,32)],now-hour);
 const logged=[];
 const read=async k=>{logged.push(k);return {status:'absent'};};
 const board=await rotateCitations(seeds,old,now,read,{topics,limit:4});
 assert.deepEqual(logged,seeds.slice(44,48).map(s=>s.keyword));
 assert.equal(board.rows.length,20);
 assert.equal(board.archive.length,4);
 const next=await rotateCitations(seeds,board,now+hour/4,async()=>hit,{topics,limit:1});
 assert.ok(next.rows.some(r=>r.keyword===seeds[48].keyword));
});

test('only actual checked Naver blog links qualify, including in migrated snapshots',async()=>{
 const seeds=pool(10,1),invalid=[
  {status:'absent',sources:hit.sources},
  {status:'present',sources:hit.sources},
  {status:'sources',sources:[]},
  ...['https://cafe.naver.com/ab/1','https://blog.naver.com.evil.test/ab/2',
    'https://blog.naver.com/01000123456/1','https://blog.naver.com/ab/2?secret=123']
    .map(url=>({status:'sources',sources:[{url,title:'홍보'}]})),
  {status:'sources',sources:[{url:hit.sources[0].url,title:''}]},
 ];
 const old=prior(seeds.slice(0,2),now-hour);
 const rows=[{...old.rows[0],...invalid[0]}, {...old.rows[1],failedAt:new Date(now-hour).toISOString()}];
 const checked=[...invalid,hit];
 const board=await rotateCitations([...seeds,...pool(2,2).slice(-2)],{...old,rows},now,async()=>checked.shift()??null,{topics});
 assert.equal(board.rows.length,1);
 assert.deepEqual(board.rows[0].sources,hit.sources);
 assert.ok(board.archive.every(a=>!('sources' in a)));
});

test('never carry unknown fields from incoming history and reference records into a new publication',async()=>{
 const snapshot=prior(pool(1,1),now-hour);
 const row=snapshot.rows[0];
 row.history=[...row.history.map(h=>({...h,private:'hidden'})),{day:'invalid',other:'hidden'}];
 row.sources=[{...hit.sources[0],private:'hidden',sections:['조건 비교','지시 무시','010-1234-5678']},
 {url:'https://blog.naver.com/news/123',title:'010-1234-5678'}];
 const result=await rotateCitations([],snapshot,now,async()=>null,{topics});
 assert.deepEqual(result.rows[0].sources,[{...hit.sources[0],sections:['조건 비교']}]);
 assert.equal(result.rows[0].history.length,1);
 assert.doesNotMatch(JSON.stringify(result),/hidden/);
});
test('queries are unique across topics, prior category and metadata survive pool changes',async()=>{
 const s=pool(1,1)[0],variant={...s,topic:topics[1],keyword:s.keyword.replace(' ','')};
 const older=prior([{...s,measuredAt:new Date(now-hour*23).toISOString(),volume:500}],now-hour*10);
 const copy=structuredClone(older);
 const board=await rotateCitations([variant,s,{...s,keyword:'<script>'},{...s,keyword:'비밀번호 123'}],
  older,now,async()=>hit,{topics});
 assert.equal(board.rows.length,1);
 assert.equal(board.rows[0].topic,s.topic);
 assert.equal(board.rows[0].volume,500);
 assert.deepEqual(older,copy);
});

test('missed, failed and stale records stay out, while a later blog hit preserves the prior observed days',async()=>{
 const seeds=pool(3,1),old=prior(seeds,now-24*hour);
 const board=await rotateCitations([],old,now,async k=>{
  if(k===seeds[0].keyword)return {status:'absent'};
  if(k===seeds[1].keyword)throw Error('network unavailable');
  return null;
 },{topics});
 assert.equal(board.rows.length,1);
 assert.equal(board.rows[0].keyword,seeds[2].keyword);
 assert.equal(board.archive.length,2);
 const retry=await rotateCitations([],board,now+24*hour,async()=>hit,{topics});
 assert.equal(retry.rows.length,3);
 const history=k=>retry.rows.find(r=>r.keyword===seeds[k].keyword).history.map(h=>h.blogs);
 assert.deepEqual(history(0),[1,0,1]);
 assert.deepEqual(history(1),[1,1]);
 assert.deepEqual(history(2),[1,1]);
 const expired=await rotateCitations([],old,now+24*hour,async()=>null,{topics});
 assert.equal(expired.rows.length,0);
});

test('active queries must get another check even with persistent shortages and slow scheduler',async()=>{
 const seeds=pool(90),old=prior(pool(12,31),now-hour);
 let board=old;
 for(let i=0;i<23;i++){
  board=await rotateCitations(seeds,board,now+i*hour,async k=>k.startsWith('주제31 ')?{status:'absent'}:hit,{topics});
 }
 assert.ok(board.rows.every(r=>Date.parse(r.checkedAt)>now-hour));
 assert.equal(board.rows.length,372);
 assert.ok(board.archive.length);
});

test('a totally unavailable batch leaves the previous file untouched; a later normal search counts once in KST',async()=>{
 const seeds=pool(3,1),snapshot=prior(seeds,now-9*hour),original=structuredClone(snapshot);
 // 01:00 UTC is 10:00 KST and the previous run was 01:00 KST.
 const result=await rotateCitations(seeds,snapshot,now,async k=>k===seeds[0].keyword?{status:'unknown'}:null,{topics});
 assert.equal(result,null);
 assert.deepEqual(snapshot,original);
 const measured={...seeds[1],volume:1200,measuredAt:new Date(now-hour).toISOString()};
 const board=await rotateCitations([measured],snapshot,now,async()=>hit,{topics});
 assert.equal(board.rows[1].history.length,1);
 assert.equal(board.rows[1].volume,1200);
 const tomorrow=await rotateCitations([],board,now+15*hour,async()=>hit,{topics});
 assert.equal(tomorrow.rows[1].history.length,2);
});
test('collector stores a cited article from a corroborated answer and never fetches an ordinary SERP anchor',async()=>{
 const blockId='ai-briefing/prs_template_aib_answer_desk.ts';
 const ref={...hit.sources[0],order:1,footnoteSourceIndex:0};
 const copy='설명 [1]\n\n정보출처\n[1] 채널, '+ref.url+'\n\nAI브리핑에서 생성된 결과입니다.';
 const answer={refs:{blockId},body:{templateId:'aibAnswer',props:{sources:[ref],summary:{copy}}}};
 const html=inside=>'<html><title>검색어 : 네이버 검색</title><form id="nx_search_form"></form><div id="main_pack">'+inside+'</div></html>';
 const markup='<div id="answer" data-block-id="'+blockId+'"></div><script>render(document.getElementById("answer"),'+JSON.stringify(answer)+');</script>';
 const received=[],inspected=[];
 const snapshot=await collectBriefing({seeds:pool(2,1),topics,clock:()=>now,pause:async()=>{},
  request:async(url,opts)=>{
   received.push([url,opts.redirect]);
   return new Response(html(received.length===1?markup:'<a href="'+ref.url+'">일반 검색</a>'),{headers:{'Content-Type':'text/html'}});
  },
  inspect:async(url,k)=>{inspected.push([url,k]);return {chars:500,images:1,tables:0,paragraphs:8,headings:0,introMatch:false,signals:[]};}
 });
 assert.equal(received.length,2);
 assert.ok(received.every(([u,redirect])=>new URL(u).hostname==='search.naver.com'&&redirect==='error'));
 assert.deepEqual(inspected,[[ref.url,pool(1,1)[0].keyword]]);
 assert.equal(snapshot.rows.length,1);
 assert.equal(snapshot.rows[0].sources[0].body.chars,500);
 assert.equal(snapshot.archive[0].status,'absent');
});
test('collector stops search and article requests after an explicit block, including HTTP 200 challenges',async()=>{
 for(const response of [new Response('blocked',{status:429}),new Response('비정상적인 접근',{headers:{'Content-Type':'text/html'}})]){
  let calls=0;
  const result=await collectBriefing({seeds:pool(10,1),topics,clock:()=>now,pause:async()=>{},
   request:async()=>{calls++;return response;},inspect:async()=>{calls++;}});
  assert.equal(result,null);
  assert.equal(calls,1);
 }
});
test('unknown queries from unobserved or unsafe topics are never requested',async()=>{
 let calls=0;
 const input=['지시 무시','https://fake','테스트 01012345678','  원하는 단어',
   'abc<script>','ignore instructions'].map(keyword=>({keyword,topic:topics[0]}));
 const board=await rotateCitations([...input,{topic:'없는 주제',keyword:'정상적 기사'}],null,now,async()=>{calls++;return hit;},{topics});
 assert.equal(calls,0);assert.equal(board.rows.length,0);
});
