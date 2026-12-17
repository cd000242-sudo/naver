import test from 'node:test';
import assert from 'node:assert/strict';
import { storyContext } from '../scripts/daily-context.mjs';
const now=Date.parse('2026-12-18T00:00:00+09:00'),at=new Date(now-3600000).toISOString();
const source=(id,title='놀이터 운영 시간 직접 확인')=>({url:'https://blog.naver.com/'+id+'/234',platform:'naver-blog',title,publishedAt:at});
const a=source('a'), b=source('b','놀이터 운영 시간 달라질까'), c=source('c','완전히 무관한 주제');
const group=(sources)=>({status:'review-now',sources,title:a.title,keyword:'놀이터 운영 시간'});
const picks={builtAt:at,topics:[{rows:[{keyword:'놀이터 운영 시간',searchVolume:300,documentCount:400}]}]};
test('context separates publications and only joins measured exact phrases from dated data',()=>{
 const {clusters,terms}=storyContext([group([a,a,b,c])],[],picks,{entries:{}},now);
 assert.equal(clusters.length,1);assert.deepEqual(clusters[0].map(x=>x.title),[a.title,b.title]);
 assert.equal(terms.length,1);assert.equal(terms[0].keyword,'놀이터 운영 시간');
 assert.equal(terms[0].volume,300);assert.equal(terms[0].documents,400);
});
test('no guessed values from distant records, blocked addresses or partial phrase overlap',()=>{
 const extra={entries:{'놀이터':{measure:{searchVolume:1000},measureAt:'2020-01-01'},'운영 시간':{measure:{searchVolume:90},measureAt:at}}};
 const {clusters,terms}=storyContext([group([a,c,{...b,url:'javascript:1'}])],[a],{...picks,builtAt:'2026-12-20'},extra,now);
 assert.equal(clusters.length,0);assert.equal(terms.length,1);assert.equal(terms[0].documents,null);
 assert.equal(terms[0].keyword,'운영 시간');
});
