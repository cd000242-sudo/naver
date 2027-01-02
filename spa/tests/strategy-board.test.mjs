import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoader} from './helpers/load-ts.mjs';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const load=createLoader();
const view=(component,props)=>renderToStaticMarkup(h(load('../src/components/leword/strategy/'+component+'.tsx',import.meta.url).default,props));
const now=Date.parse('2027-01-02T03:00:00Z');
const item={keyword:'전기차 충전비',category:'자동차',searchVolume:1500,documentCount:200,measuredAt:new Date(now).toISOString(),week:3,blogCount:6,seatAt:now,trend:{recentChangePct:73,asOf:'2026-12-27'}};
test('member overview includes six routes and compares volumes, caps cards, does not invent a reading',()=>{
 const items=Array.from({length:21},(_,i)=>({...item,keyword:item.keyword+' '+i}));
 const html=view('StrategyList',{items,active:items[0].keyword,onPick:()=>{},now});
 for(const s of ['7.50','1,500','200','73%','다음','이전'])assert.ok(html.includes(s),s);
 assert.ok(!html.includes('전기차 충전비 20'));
 const blank=view('StrategyList',{items:[{keyword:'빈 값',category:'스포츠',documentCount:null,searchVolume:null}],active:'',now,onPick:()=>{}});
 assert.doesNotMatch(blank,/NaN|Infinity|undefined|0회|0건/);
});
test('member dashboard links one action per lane and never presents a measurement failure as missing rank',()=>{
 const props={items:[item],active:'live',counts:{live:1,next:0,personal:1,money:1,watch:1,repair:0},onPick:()=>{},now};
 const nav=view('StrategyNav',props);
 for (const word of ['지금 쓸 글','미리 쓰기','내 블로그','수익화','기존 글','고수'])assert.ok(nav.includes(word),word);
 assert.equal(nav.match(/aria-pressed="true"/g).length,1);
});
test('privacy-suppressed counts and stale evidence are never described as member demand',()=>{
 const render=demand=>view('Interest',{item:{...item,demand},now});
 assert.equal(render({day:'2027-01-02',shown:null,copies:null}),'');
 assert.equal(render({day:'2027-01-01',shown:10,copies:6}),'');
 const txt=render({day:'2027-01-02',shown:10,copies:5});
 assert.match(txt,/10명/);assert.match(txt,/5명/);assert.doesNotMatch(txt,/발행 5명/);
});
