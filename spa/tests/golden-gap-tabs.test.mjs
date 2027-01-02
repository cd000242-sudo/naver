import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as api from '../src/lib/goldenGap.mjs';
import * as speed from '../src/lib/goldenSpeed.mjs';

const require=createRequire(import.meta.url);
const src=fs.readFileSync(new URL('../src/components/leword/seat/GoldenTabWithSeats.tsx',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(src,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020
}});
function render(view,member) {
  const exports={};
  new Function('require','exports',outputText)(id=>{
    if(id==='react-router-dom')return {useSearchParams:()=>[new URLSearchParams(view),()=>{}]};
    if(id.endsWith('/goldenSpeed.mjs'))return speed;
    if(id==='./GoldenGaps')return {default:({topic})=>'GAP_PICKS '+topic};
    if(id==='./TomorrowTab')return {default:()=>'TOMORROW_PICKS'};
    if(id==='../GoldenTab')return {default:()=>'ORIGINAL_BOARD'};
    if(id.startsWith('.'))return {};
    return require(id);
  },exports);
  return renderToStaticMarkup(React.createElement(exports.default,{member,login:()=>{},onAnalyze:()=>{}},'AFFILIATE_BANNER'));
}
test('the two switches precede the original banner, and gaps open without an affiliate promotion',()=>{
  const basic=render('',true), gaps=render('view=gaps',true);
  assert.match(basic,/기본 황금.*빈자리 실시간 황금.*AFFILIATE_BANNER.*ORIGINAL_BOARD/);
  assert.match(gaps,/빈자리 실시간 황금.*GAP_PICKS/);
  assert.doesNotMatch(gaps,/AFFILIATE_BANNER|ORIGINAL_BOARD/);
  assert.doesNotMatch(render('view=gaps',false),/GAP_PICKS|AFFILIATE_BANNER/);
  assert.match(render('view=gaps',false),/로그인/);
});
test('tomorrow is a separate member view without the original board or handoff',()=>{
 const member=render('view=tomorrow',true),guest=render('view=tomorrow',false);
 assert.match(member,/내일.*TOMORROW_PICKS/);
 assert.equal(member.match(/aria-pressed="true"/g).length,1);
 assert.doesNotMatch(member,/GAP_PICKS|ORIGINAL_BOARD|AFFILIATE_BANNER/);
 assert.doesNotMatch(guest,/TOMORROW_PICKS|ORIGINAL_BOARD/);
 assert.match(guest,/로그인/); assert.match(render('view=other',true),/ORIGINAL_BOARD/);
});
test('a bookmarked category reaches the gap report, never the original list',()=>{
  assert.match(render('view=gaps&gapTopic=자동차',true),/GAP_PICKS 자동차/);
  assert.doesNotMatch(render('gapTopic=자동차',true),/GAP_PICKS/);
});
test('one card delivers the evidence, competing examples and complete writing brief without a tab handoff',()=>{
  const cardSrc=fs.readFileSync(new URL('../src/components/leword/seat/GapCard.tsx',import.meta.url),'utf8');
  const code=ts.transpileModule(cardSrc,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const exports={};
  new Function('require','exports',code)(id=>id.endsWith('goldenGap.mjs')?api:require(id),exports);
  const titles=Array.from({length:10},(_,i)=>'소카 가격 비교 '+i);
  const row={keyword:'소카 렌터카 요금',topic:'자동차',subKeywords:[{keyword:'소카 주행요금',searchVolume:10}],searchVolume:900,documentCount:300,seat:{week:2,at:100},metricsAt:100,ratio:3};
  const item=api.assess(row,api.liveEvidence(row,titles,100),100);
  const markup=renderToStaticMarkup(React.createElement(exports.GapCard,{item}));
  for(const term of ['소카 주행요금','소카 가격 비교 0','30km','100km','첫 문단','추천 제목','글 구성 복사'])assert(markup.includes(term),term);
  for(const term of ['<table','<caption','차액','예약 화면','발행 전','상위 제목 10개'])assert(markup.includes(term),term);
  for(const term of ['자동화 추가 요청사항 복사','키워드 복사','요청사항 미리 보기','노릴 검색어: 소카 렌터카 요금'])assert(markup.includes(term),term);
  assert.doesNotMatch(markup,/키워드 분석|글 계획 세우기/);
});
