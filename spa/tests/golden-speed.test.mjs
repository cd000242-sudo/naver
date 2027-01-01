import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compact, warmSamples, firstPage, carrySamples, lastPublished, publishSamples } from '../scripts/build-golden-start.mjs';
import { createGoldenSession, decodeStart, mergeSamples } from '../src/lib/goldenSpeed.mjs';
import { candidates, LIVE_TTL, shortlist, reviewOrder } from '../src/lib/goldenGap.mjs';
import { parseSeats } from '../src/lib/seatNow.mjs';
import { parseKeywordEnrich } from '../src/lib/keywordEnrich.mjs';
import { targetDay, tomorrowSeeds } from '../src/lib/goldenTomorrow.mjs';

const at=Date.parse('2027-01-02T00:45:00+09:00');
const titles=Array.from({length:10},(_,i)=>'소카 가격 비교 '+i);
const kw='소카 가격';
const pack=(view='gaps',t=at)=>({schema:1,view,at:t,day:targetDay(t).key,
  rows:[{keyword:kw}],seats:{schemaVersion:1,seats:{}},entries:{},
  upcoming:{cards:[]},seasonal:{topics:[]},titles:[[kw,t,titles]]});
const ok=data=>({ok:true,json:async()=>data});
test('a thin publication retains only current exact matches and cannot reset age or replace new samples',async()=>{
 const feed=pack('tomorrow'),old=at-9*60000;
 const valid=[kw,old,titles];
 const earlier={...feed,titles:[valid,['unrelated',old,titles],['stale',at-LIVE_TTL,titles],['future',at+1,titles],['thin',old,titles.slice(0,7)],['stolen',old,titles.concat('extra')]]};
 const wanted=[kw,'stale','future','thin','stolen'];
 const retained=carrySamples(feed,[],earlier,wanted,at);
 assert.deepEqual(retained,[valid]);
 assert.equal(decodeStart({...feed,titles:retained},'tomorrow',old+LIVE_TTL).samples.size,0);
 const recent=[kw,at,titles.map(s=>s+' 새 글')];
 assert.deepEqual(carrySamples(feed,[recent],earlier,wanted,at),[recent]);
 for(const bad of [null,{...earlier,view:'gaps'},{...earlier,day:'2027-01-01'},{...earlier,titles:'bad'}])
    assert.deepEqual(carrySamples(feed,[],bad,wanted,at),[]);
 const prior=await lastPublished(feed,async(url,request)=>{
   assert.equal(url,'https://leaderspro.kr/data/golden-start-tomorrow.json');
   assert.equal(request.credentials,'omit');assert.equal(request.redirect,'error');
   return new Response(JSON.stringify(earlier),{headers:{'content-type':'application/json'}});
 });
 assert.deepEqual(prior,earlier);
 assert.equal(await lastPublished(feed,async()=>{throw Error('timeout')}),null);
 assert.equal(await lastPublished(feed,async()=>new Response('x'.repeat(1800000))),null);
});
test('an outage during warm-up retains both pieces of a recent current pair, never a removed query',async()=>{
 const time=Date.parse('2027-01-02T00:40:00+09:00');
 const feed={...pack('tomorrow'),seasonal:{topics:[{keyword:'딸기 체험',month:1}]},entries:{딸기체험:{demand:{asOf:'2026-12-30',recentChangePct:55,verdict:'rising',fact:'상승'}}}};
 const [item]=decodeStart(feed,'tomorrow',at).pool;
 const expected=[item.keyword,item.niche].map(k=>[k,time,titles]);
 const older={...feed,titles:[...expected,['이전 후보',time,titles]]};
 const read=async(url,opts)=>opts.method==='POST'?ok({ok:false}):new Response(JSON.stringify(older),{headers:{'content-type':'application/json'}});
 assert.deepEqual(await publishSamples(feed,read,at,()=>at),expected);
 assert.deepEqual(await publishSamples(feed,read,at,()=>time+LIVE_TTL),[]);
});
test('compact public inputs preserve the exact category and next-day choices, without publishing a verdict',async()=>{
  const [board,picks,seats,details,upcoming,seasonal]=await Promise.all(['preemption-board','today-picks','seat-now','keyword-enrich','upcoming-topics','seasonal-keywords']
    .map(async name=>JSON.parse(await readFile(new URL('../public/data/'+name+'.json',import.meta.url),'utf8'))));
  const now=Date.parse(picks.builtAt)||Date.parse(board.publishedAt)||at;
  const raw={board,picks,seats,details,upcoming,seasonal};
  const inputs=compact(raw,now);
  const enrich=parseKeywordEnrich(details);
  const rows=[...board.rows,...picks.topics.flatMap(t=>t.rows.map(r=>({...r,topic:t.topic})))];
  const expected=candidates(rows,parseSeats(seats,now),enrich,now);
  const unpack=view=>decodeStart(JSON.parse(JSON.stringify(inputs[view])),view,now);
  const g=unpack('gaps'),t=unpack('tomorrow');
  const actual=candidates(g.rows,parseSeats(g.seats,now),g.enrich,now);
  const summary=r=>[r.keyword,r.topic,r.metricsAt,r.weight,r.seat.week,r.demand?.verdict];
  assert.deepEqual(actual.map(summary),expected.map(summary));
  assert.deepEqual(shortlist(actual,'').map(summary),shortlist(expected,'').map(summary));
  const expectedTomorrow=tomorrowSeeds({board,upcoming,seasonal,enrich},now);
  const project=({item,...rest})=>JSON.parse(JSON.stringify(rest));
  assert.deepEqual(t.pool.map(project),expectedTomorrow.map(project));
  assert.ok(JSON.stringify(inputs).length < JSON.stringify(raw).length/3);
  assert.equal(inputs.gaps.rows.some(r=>'tier' in r || 'weight' in r),false);
  const fetched=[];
  const send=async(url,init)=>{
    const keys=JSON.parse(init.body).keywords.split('\n');
    assert.ok(keys.length<=10);
    fetched.push(keys);
    return ok({ok:true,titles:Object.fromEntries(keys.map(k=>[k,titles]))});
  };
  const front=await firstPage(inputs.gaps,send,now);
  assert.deepEqual(front.map(([keyword])=>keyword),reviewOrder(expected,'').slice(0,20).map(r=>r.keyword));
  assert.equal((await firstPage(inputs.gaps,async()=>ok({ok:false}),now)).length,0);
  await firstPage(inputs.tomorrow,send,now);
  assert.ok(fetched.length<=5);
});
test('last bounded request checks missing samples first then uses remaining capacity for new pairs',async()=>{
 const topics=Array.from({length:15},(_,i)=>({keyword:'딸기 체험 '+i,month:1}));
 const feed={...pack('tomorrow'),seasonal:{topics},entries:Object.fromEntries(topics.map(({keyword})=>[keyword.replaceAll(' ',''),{demand:{asOf:'2026-12-30',recentChangePct:55,verdict:'rising',fact:'수요 상승'}}]))};
 const keys=decodeStart(feed,'tomorrow',at).pool.flatMap(r=>[r.keyword,r.niche]);
 assert.equal(keys.length,30);
 const batches=[];
 await firstPage(feed,async(url,init)=>{
    const words=JSON.parse(init.body).keywords.split('\n');batches.push(words);
    return ok({ok:true,titles:Object.fromEntries(words.slice(batches.length===1?1:0).map(k=>[k,titles]))});
 },at);
 assert.deepEqual(batches,[keys.slice(0,10),keys.slice(10,20),[keys[0],...keys.slice(20,28)]]);
});
test('verify grounded angles first across topics, keeping all other candidates available and scores unchanged',()=>{
  const known={keyword:'소카 렌터카 요금',topic:'자동차',weight:1,subKeywords:[{keyword:'소카 주행요금',searchVolume:10}]};
  const other={keyword:'씨드비 물염색 방법',topic:'패션·미용',weight:1,subKeywords:[{keyword:'씨드비 물염색 사용법',searchVolume:140}]};
  const top=Array.from({length:40},(_,i)=>({keyword:'예시 '+i,weight:99,topic:i%2?'자동차':'일반'}));
  const input=[...top,known,other];
  const first=reviewOrder(input,'');
  assert.equal(first[0].keyword,known.keyword);
  assert.equal(first.length,input.length);
  assert.equal(new Set(first).size,input.length);
  assert.equal(input[0].keyword,'예시 0');
  assert.equal(first[0].weight,1);
  assert.deepEqual(reviewOrder(input,'자동차'),[known,...top.filter(r=>r.topic==='자동차')]);
});
test('a day boundary or invalid feed forces a fresh read. old, future, thin title samples are never a recommendation',()=>{
  assert.throws(()=>decodeStart(pack('tomorrow',at-46*60000),'tomorrow',at));
  assert.throws(()=>decodeStart(pack(),'tomorrow',at));
  assert.throws(()=>decodeStart({...pack(),rows:null},'gaps',at));
  const rows=[[kw,at,titles],['얇은 표본',at,titles.slice(0,7)],['미래',at+1,titles],['만료',at-LIVE_TTL,titles]];
  const d=decodeStart({...pack(),titles:rows},'gaps',at);
  assert.deepEqual([...d.samples.keys()],[kw]);
  assert.equal(d.samples.get(kw).at,at);
  assert.equal(mergeSamples(d.samples,new Map(),at+LIVE_TTL).size,0);
});
test('member cache joins warm and cold reads, expires in five minutes, and manual refresh bypasses the published snapshot',async()=>{
  let now=at,calls=0;
  const fetcher=async url=>{
    calls++;
    if(url.includes('golden-start'))return ok(pack('gaps',now));
    if(url.endsWith('today-picks.json'))return ok({topics:[]});
    return ok(pack('gaps',now));
  };
  const s=createGoldenSession(fetcher,()=>now);
  await Promise.all([s.warm('gaps'),s.read('gaps'),s.read('gaps')]);
  assert.equal(calls,1);
  assert.equal(s.peek('gaps').samples.size,1);
  assert.equal(createGoldenSession(fetcher,()=>now).peek('gaps'),undefined);
  now+=5*60000;
  assert.equal(s.peek('gaps'),undefined);
  await s.read('gaps');
  assert.equal(calls,2);
  const manual=await s.read('gaps',true);
  assert.equal(manual.samples.size,0);
  assert.equal(calls,6);
});
test('partial fallback can recover immediately and a new target day cannot use yesterday’s snapshot',async()=>{
  let bad=true,now=at;
  const session=createGoldenSession(async url=>{
    if(!bad)return ok(pack('tomorrow',now));
    if(url.endsWith('preemption-board.json'))return ok({rows:[]});
    return {ok:false};
  },()=>now);
  assert.equal((await session.read('tomorrow')).missing.length,3);
  bad=false;
  assert.equal((await session.read('tomorrow')).missing.length,0);
  assert.ok(session.peek('tomorrow'));
  now=Date.parse('2027-01-02T23:59:00+09:00');
  await session.read('tomorrow');
  now+=60000;
  assert.equal(session.peek('tomorrow'),undefined);
});
test('a failed deployment lookup leaves inputs usable, a partial one only seeds valid titles and never credentials',async()=>{
  const good=async(url,init)=>{
    const body=JSON.parse(init.body);
    assert.deepEqual(Object.keys(body).sort(),['action','keywords']);
    return ok({ok:true,titles:{[kw]:titles,bad:titles.slice(0,2)}});
  };
  const rows=await warmSamples([kw,'bad'],good);
  assert.deepEqual(rows.map(([key])=>key),[kw]);
  assert.deepEqual(await warmSamples([kw],async()=>{throw Error('offline')}),[]);
  assert.deepEqual(await warmSamples([],good),[]);
});
test('switching tabs mid-request shares one call and cannot publish to an unmounted screen',async()=>{
  const s=createGoldenSession(async()=>ok(pack()),Date.now);
  let resolve,calls=0;
  const ask=()=>{calls++;return new Promise(done=>{resolve=done;});};
  const first=s.scan([{keyword:kw}],ask,()=>assert.fail('unmounted'),()=>false);
  const accepted=[];
  const second=s.scan([{keyword:kw}],ask,part=>accepted.push(part),()=>true);
  resolve({ok:true,data:{titles:{[kw]:titles}}});
  await Promise.all([first,second]);
  assert.equal(calls,1);
  assert.equal(accepted.length,1);
  assert.equal(accepted[0].get(kw).result.total,10);
});
test('both tabs read warm data before effects, cache successful samples, and remove the fixed startup delay',async()=>{
  for(const [file,view] of [['GoldenGaps','gaps'],['TomorrowTab','tomorrow']]){
    const src=await readFile(new URL('../src/components/leword/seat/'+file+'.tsx',import.meta.url),'utf8');
    assert.ok(src.includes("session.peek('"+view+"')"));
    assert.ok(src.includes('session.scan('));
    assert.doesNotMatch(src,/},(?:200|300|350)\);/);
  }
});
test('clicking during a failed preload goes straight to the ordinary data once',async()=>{
  let calls=0, previews=0;
  const session=createGoldenSession(async url=>{
    if(url.includes('golden-start')){previews++;return {ok:false};}
    calls++;
    return ok({...pack(),topics:[]});
  },()=>at);
  const [,a,b]=await Promise.all([session.warm('gaps'),session.read('gaps'),session.read('gaps')]);
  assert.equal(previews,1);assert.equal(calls,4);assert.equal(a.rows.length,b.rows.length);
});
test('a live title must not regain a fresh timestamp on a cached tab switch',async()=>{
  let now=at;
  const s=createGoldenSession(async()=>ok({...pack(),titles:[[kw,at-LIVE_TTL+1,titles]]}),()=>now);
  await s.read('gaps');
  assert.equal(s.peek('gaps').samples.size,1);
  now+=2;
  assert.equal(s.peek('gaps').samples.size,0);
});
