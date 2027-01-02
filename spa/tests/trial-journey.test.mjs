import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {createLoader} from './helpers/load-ts.mjs';
const load=createLoader();
const show=(file,props={})=>renderToStaticMarkup(h(StaticRouter,{location:'/leword?trial=1'},h(load('../../src/'+file+'.tsx').default,props)));
test('guest entry explains 30 days without charging and preserves login and signup destinations',()=>{
 const html=show('components/auth/LoginRequired',{area:'leword',next:'/leword?trial=1'});
 for(const pattern of [/30일 무료/,/자동결제/,/휴대폰/,/login\?next=%2Fleword%3Ftrial%3D1/,/signup\?next=%2Fleword%3Ftrial%3D1/])assert.match(html,pattern);
 assert.doesNotMatch(show('components/auth/LoginRequired',{area:'community',next:'/community'}),/30일 무료/);
});
test('trial visible on public product, free board and pricing pages',()=>{
 for(const name of ['LewordDetailPage','ProductsPage','BriefingPage','PricingPage']){
   const html=show('pages/'+name);
   assert.ok(html.includes('href="/leword?trial=1"'),name);
   assert.ok(html.includes('30일 무료'),name);
 }
});
test('trial onboarding, server status, expired controls, free-to-paid direct link',()=>{
 const basic={busy:false,onStart(){},onReload(){},onReset(){},trial:{now:Date.now(),begins:0,ends:0,tracked:[],shown:0,state:'eligible'}};
 const html=show('components/trial/TrialWelcome',basic);
 assert.match(html,/30일 무료로 시작하기/);
 assert.doesNotMatch(html,/카드 등록하기/);
 for(const state of ['expired','used','verify']){
  const s=show('components/trial/TrialWelcome',{...basic,trial:{...basic.trial,state}});
  assert.doesNotMatch(s,/30일 무료로 시작하기/);
  if(state!=='verify')assert.match(s,/pricing\?product=leword&amp;term=monthly/);
 }
});
