import {test} from 'node:test';
import assert from 'node:assert/strict';
import {statSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {React,createLoader} from './helpers/load-ts.mjs';
const load=createLoader();
const {tour}=load('../../src/lib/workerTour.ts');
const Page=load('../../src/pages/LdbWorkerPage.tsx').default;
test('워커 기능별 실제 캡처와 설명, 확대 버튼, 목차와 이용권 안내를 제공한다',()=>{
 const html=renderToStaticMarkup(React.createElement(StaticRouter,{location:'/ldb-worker'},React.createElement(Page)));
 assert.ok(tour.length>=7);assert.equal(tour.length,new Set(tour.map(t=>t.id)).size);
 for(const step of tour){
  const path='/images/ldb-worker/'+step.id+'.jpg';
  assert.ok(statSync(new URL('../public'+path,import.meta.url)).size>5000);
  assert.ok(step.steps.length>=3);
  for(const s of [path,step.title,step.alt,'href="#worker-'+step.id+'"','id="worker-'+step.id+'"',...step.steps])assert.ok(html.includes(s),s);
 }
 assert.match(html,/href="#worker-studio-tools"/);assert.match(html,/id="worker-studio-tools"/);
 assert.match(html,/확대/);assert.match(html,/예시/);assert.match(html,/올인원 1년 이상/);
 assert.doesNotMatch(html,/결제하기|장바구니|설치하기/);
});
