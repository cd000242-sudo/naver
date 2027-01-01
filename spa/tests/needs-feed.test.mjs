import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader, fakeBrowser, restoreBrowser} from './helpers/load-ts.mjs';
const load=createLoader();
const {parseCustomerNeeds}=load('../../src/lib/customerNeeds.ts');
const {parseLive}=load('../../src/lib/needsLive.ts');
const {orderCards,makePlan}=load('../../src/lib/needsPlan.ts');
const {CustomerNeedsView}=load('../../src/components/leword/CustomerNeedsTab.tsx');
const data=parseCustomerNeeds(JSON.parse(readFileSync(new URL('../public/data/customer-needs.json',import.meta.url),'utf8')));
const now=new Date().toISOString();
const trade = data.trades[0];
const kin={id:'kin:1201',kind:'kin',question:'하수구 막힘 업체 견적이 달라요',url:'https://kin.naver.com/qna/detail.naver?docId=1201',signal:'견적',intent:'quote',keyword:'하수구 막힘',volume:314,volumeAt:now,seenAt:now,firstSeenAt:now};
const ac={id:'search:누수탐지업체추천',kind:'search',keyword:'누수탐지 업체 추천',autocomplete:'누수탐지 업체 추천',signal:'추천',intent:'ask',seenAt:now,firstSeenAt:now};
const live=parseLive({version:1,updatedAt:now,trades:[{id:'drain',proof:'사진',context:'비용이 달라지는 기준은?',ask:'대표님 업체는 어떤가요?',rows:[kin,ac]}]});
test('live evidence leads the default list, goal switches preserve sources and make the right call to action',()=>{
 const cards=[...live.byTrade.drain,...trade.cards];
 assert.equal(orderCards(cards,'all',trade.id)[0].live.id,kin.id);
 assert.equal(orderCards(cards,'ask',trade.id)[0].live.id,ac.id);
 assert.equal(orderCards(cards,'quote',trade.id)[0].live.id,kin.id);
 assert.equal(makePlan(trade,cards[0],{},'all','').goal,'quote');
 assert.equal(orderCards(cards,'quote',trade.id).length,cards.length);
});
test('feed displays source and actual timestamp, exact monthly numbers and ranking basis without overwriting static examples',()=>{
 fakeBrowser();
 try{
  const markup=renderToStaticMarkup(createElement(CustomerNeedsView,{data,live}));
  for (const part of ['3시간','지식iN','네이버 자동완성','월간 검색','314',kin.question,kin.url,'확인','추천순']) assert.ok(markup.includes(part),part);
  assert.ok(markup.indexOf(live.byTrade.drain[0].title)<markup.indexOf(trade.cards[0].title));
  assert.doesNotMatch(markup,/전환 확률|성공 보장/);
 }finally{restoreBrowser()}
});
