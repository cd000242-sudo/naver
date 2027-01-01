import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require=createRequire(import.meta.url);
const src=fs.readFileSync(new URL('../src/components/leword/seat/GoldenTabWithSeats.tsx',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(src,{compilerOptions:{
  module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020
}});
function render(view,member) {
  const exports={};
  new Function('require','exports',outputText)(id=>{
    if(id==='react-router-dom')return {useSearchParams:()=>[new URLSearchParams(view),()=>{}]};
    if(id==='./GoldenGaps')return {default:({topic})=>'GAP_PICKS '+topic};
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
test('a bookmarked category reaches the gap report, never the original list',()=>{
  assert.match(render('view=gaps&gapTopic=자동차',true),/GAP_PICKS 자동차/);
  assert.doesNotMatch(render('gapTopic=자동차',true),/GAP_PICKS/);
});
