import test from 'node:test';
import assert from 'node:assert/strict';
import {attachBodies} from '../lib/citation-enrich.mjs';
const url='https://blog.naver.com/author/',at=Date.parse('2026-12-18T01:00:00Z');
const body={paragraphs:9,images:3,tables:1,headings:2,chars:516,introMatch:true,signals:['steps']};
const row=(n)=>({keyword:'키워드'+n,sources:[{url:url+n},{url:url+(n+3)}],checkedAt:new Date(at).toISOString()});
test('examines one per keyword before second, never copies body evidence between URLs or searches',async()=>{
 const rows=[row(1),row(2),row(3)];
 const output=await attachBodies(rows,[],async()=>body,at,3);
 assert.deepEqual(output.map(r=>r.sources[0].body.paragraphs),[9,9,9]);
 assert.ok(!output[0].sources[1].body&&!rows[0].sources[0].body);
 const same=await attachBodies([rows[0],{...rows[0],keyword:'다른 키워드'}],output,async()=>null,at+100,4);
 assert.ok(same[0].sources[0].body&&!same[1].sources[0].body);
 const expired=await attachBodies(rows,output,async()=>null,at+10*86400000,4);
 assert.ok(!expired.some(r=>r.sources[0].body));
});
test('unavailable first URL does not starve later references and valid measurements renew before expiry',async()=>{
 const rows=[row(1)];
 const first=await attachBodies(rows,[],async()=>null,at,1);
 const second=await attachBodies(rows,first,async()=>body,at+3600000,1);
 assert.ok(second[0].sources[1].body);
 const prev=await attachBodies(rows,[],async()=>body,at,2);
 const refreshed=await attachBodies(rows,prev,async()=>({...body,images:7}),at+6*86400000,1);
 assert.equal(refreshed[0].sources[0].body.images,7);
 assert.equal(refreshed[0].sources[1].body.images,3);
});
test('measurements are projected to public fields on new and reused references',async()=>{
 const unsafe={...body,signals:['steps','private'],private:'extra text'};
 const rows=[row(1)];
 const result=await attachBodies(rows,[{...row(1),sources:[{url:url+1,body:{...unsafe,measuredAt:new Date(at).toISOString()}}]}],async()=>unsafe,at+42,1);
 assert.equal(result[0].sources.length,2);
 for(const s of result[0].sources)assert.deepEqual(s.body.signals,['steps']);
 assert.doesNotMatch(JSON.stringify(result),/private|extra text/);
});
test('rate limits stop without turning unobserved pages into evidence',async()=>{
 let n=0;
 const result=await attachBodies([row(1),row(2)],[],async()=>{n++;throw Object.assign(Error(),{code:'BLOCKED'})},at,4);
 assert.equal(n,1);assert.ok(result.every(r=>r.sources.every(s=>!s.body)));
});
