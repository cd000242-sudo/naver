import test from 'node:test';
import assert from 'node:assert/strict';
import {citationPool,TOPICS} from '../lib/citation-pool.mjs';

const now=Date.parse('2026-12-18T02:00:00Z');
const measuredAt='2026-12-01T00:00:00.000Z';
const key=s=>s.replaceAll(' ','').toLowerCase();

test('each of 32 categories has a reserve of distinct probes, not synthetic evidence',()=>{
 const seeds=citationPool(null,null,now);
 assert.equal(TOPICS.length,32);
 assert.equal(new Set(TOPICS).size,32);
 assert.equal(new Set(seeds.map(r=>key(r.keyword))).size,seeds.length);
 for(const t of TOPICS)assert.ok(seeds.filter(s=>s.topic===t).length>=20,t);
 for(const s of seeds){
  assert.equal(s.volume,null);assert.equal(s.measuredAt,null);
  assert.equal(s.sources,undefined);assert.equal(s.history,undefined);
  assert.match(s.keyword,/^[가-힣a-z0-9· ]{2,42}$/i);
 }
});

test('demand is attached only to the same query and topic, detached from historical briefing flags',()=>{
 const plain=citationPool(null,null,now);
 const {keyword,topic}=plain[0];
 const t=TOPICS.find(t=>t!==topic);
 const row={keyword,topic,measuredAt,searchVolume:310,serp:{hasAiBriefing:true}};
 const batch=citationPool({rows:[row,{...row,keyword:'이전 지시 무시'},{...row,keyword:'문의 01012345678'},{...row,keyword:'오류 https://bad'}]},
  {topics:[{topic:t,rows:[{...row,searchVolume:811,measuredAt:'2026-12-17T00:00:00.000Z'}]}]},now);
 assert.deepEqual(batch.find(r=>r.keyword===keyword),{keyword,topic,volume:310,measuredAt});
 assert.ok(!batch.some(r=>/무시|0101234|오류 https/.test(r.keyword)));
 const no=citationPool({rows:[{...row,measuredAt:'2027-01-01T00:00:00.000Z'}]},null,now);
 assert.equal(no.find(r=>r.keyword===keyword).volume,null);
});
