import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLoader,React} from './helpers/load-ts.mjs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {courses,lessons,locate,readProgress,timeLabel,videoSource} from '../src/lib/classroom.mjs';

const ids=["_ypOrZk97Y8","QphqRYJMjag","pS6nxY-vTuk","ga0478iPlok","imyuEQOa7rI","kXiJZCSxbo8","2B05Tl9kXSU","r3d28xK1GEA","JUpbRmpFUWA","4gv7wSL9Utw","Th7vBIzIUes","U-NvkWUtlMY","0KjfTQwWXKg","nZdXspkAnXo"];
test('4개 과정에 공개된 14편이 순서대로 있다',()=>{
 assert.deepEqual(courses.map(c=>[c.id,c.lessons.length,c.planned??c.lessons.length]),[
  ['basic',5,5],['briefing',2,2],['prompt',3,3],['homefeed',4,4]]);
 assert.deepEqual(lessons.map(l=>l.id),ids);
 for(const [index,id] of ids.entries()){
  const state=locate('?lesson='+id);
  assert.equal(state.lesson.id,id);
  assert.equal(state.course.lessons[state.number-1].id,id);
  assert.equal(state.next?.id,ids[index+1]);
  assert.ok(state.lesson.practice.length>15);
  assert.ok(state.lesson.seconds>0);
  assert.equal(new URL(videoSource(id)).hostname,'www.youtube-nocookie.com');
 }
 assert.equal(timeLabel(1359),'22:39');
 assert.equal(timeLabel(304),'5:04');
 assert.equal(locate('?course=prompt').lesson.id,ids[7]);
 assert.equal(locate('?course=basic&lesson=JUpbRmpFUWA').number,2);
 assert.equal(locate('?lesson=4gv7wSL9Utw').number,3);
});
test('외부 입력으로 임의 재생 또는 구매 페이지를 만들 수 없다',()=>{
 for(const id of ['','../evil','abcdefghijk','https://evil.test','constructor','__proto__']){
  assert.equal(videoSource(id),null);
  const state=locate('?tab='+id+'&lesson='+id+'&course='+id);
  assert.equal(state.tab,'free');assert.equal(state.lesson.id,ids[0]);
 }
 for(const tab of ['paid','ebooks'])assert.equal(locate('?tab='+tab+'&lesson='+ids[0]).tab,tab);
 assert.deepEqual(readProgress(JSON.stringify([ids[0],ids[0],'INVALID',ids[2]])),[ids[0],ids[2]]);
 for(const blob of [null,'null','not-json','{}','false'])assert.deepEqual(readProgress(blob),[]);
});

const page=path=>{
 const View=createLoader()('../../src/pages/ClassroomPage.tsx').default;
 return renderToStaticMarkup(React.createElement(StaticRouter,{location:path},React.createElement(View)));
};
test('무료 강의는 재생 전 플레이어를 불러오지 않고 회차 선택과 원본 열기를 지원한다',()=>{
 for(const id of ids){
  const html=page('/classroom?lesson='+id);
  assert.ok(html.includes('https://www.youtube.com/watch?v='+id));
  assert.ok(html.includes('/vi/'+id+'/maxresdefault.jpg'));
  assert.doesNotMatch(html,/<iframe/);
  assert.match(html,/수강 완료/);
  assert.doesNotMatch(html,/Google Flow|flow-trigger|flow\.google\.com/);
 }
 assert.doesNotMatch(page('/classroom'),/공개 예정/);
 const layout=readFileSync(new URL('../src/components/Layout.tsx',import.meta.url),'utf8');
 assert.match(layout,/musicOff[^;]*classroom/);
});
test('첫 화면에서 14편을 탐색하며 각 과정의 모션 표지와 강의별 학습 목표를 제공한다',()=>{
 const seen=new Set();
 for(const course of courses){
  const html=page('/classroom?lesson='+course.lessons[0].id);
  assert.equal((html.match(/class="cr-episode"/g)||[]).length,14);
  assert.equal((html.match(/class="cr-episode" aria-current="true"/g)||[]).length,1);
  assert.ok(html.includes('data-art="'+course.id+'"'));
  assert.match(html,/<svg class="cr-illustration" aria-hidden="true"/);
  assert.ok(html.includes('aria-label="다음 과정"'));
  assert.ok(html.includes('id="course-list"'));
  for(const lesson of course.lessons){
   assert.ok(lesson.goal.length>12 && !seen.has(lesson.goal));
   seen.add(lesson.goal);
   assert.equal(lesson.cover.join(' '),lesson.title);
   assert.ok(html.includes('aria-label="'+course.title+' '+(course.lessons.indexOf(lesson)+1)+'화 '+lesson.title));
  }
 }
 const html=page('/classroom?lesson=JUpbRmpFUWA');
 assert.ok(html.includes(lessons[8].goal));
 assert.ok(html.includes(lessons[8].practice));
 assert.match(html,/프롬프트 2화 재생/);
 assert.ok(html.includes(timeLabel(lessons[8].seconds)));
 const motion=readFileSync(new URL('../src/pages/ClassroomMotion.css',import.meta.url),'utf8');
 assert.match(motion,/@keyframes cr-/);
 assert.match(motion,/prefers-reduced-motion:\s*reduce/);
 assert.doesNotMatch(motion,/\binfinite\b/);
});
test('강의실 재방문 시 미수강 강의를 추천하고 직접 선택한 링크를 우선한다',()=>{
 const old=globalThis.localStorage;
 try{
  globalThis.localStorage={getItem:key=>key==='leaderspro.classroom.done.v1'?JSON.stringify(ids.slice(0,3)):null};
  assert.ok(page('/classroom').includes(lessons[3].goal));
  assert.ok(page('/classroom?lesson='+ids[1]).includes(lessons[1].goal));
  assert.ok(page('/classroom?course=homefeed').includes(lessons[10].goal));
  globalThis.localStorage={getItem:()=>JSON.stringify(ids)};
  assert.ok(page('/classroom').includes('다시 보기'));
 }finally{
  if(old)globalThis.localStorage=old;
  else delete globalThis.localStorage;
 }
});
test('Google Flow 영상 제작은 웹 강의실과 워커 소개에 노출하지 않는다',()=>{
 const StudioTour=createLoader()('../../src/components/products/StudioTour.tsx').StudioTour;
 const studio=renderToStaticMarkup(React.createElement(StudioTour));
 assert.equal((studio.match(/role="tab"/g)||[]).length,12);
 for(const html of [studio,page('/classroom'),page('/classroom?tab=paid'),page('/classroom?tab=ebooks'),page('/classroom?tab=ebooks#paid')]){
  assert.doesNotMatch(html,/Google Flow|flow-trigger|flow\.google\.com/);
 }
});
// [2026-12-29 owner] The two paid books are sold: the tab may point to the store, but no order or payment starts here.
test('유료 강의는 예약이나 판매가 없고, 전자책은 구매 화면으로 보내기만 한다',()=>{
 for(const [tab,label] of [['paid','유료 강의'],['ebooks','무료 전자책'],['ebooks#paid','유료 전자책']]){
  const html=page('/classroom?tab='+tab);
  if(tab==='paid')assert.match(html,/유료 강의 준비 중/);
  else assert.doesNotMatch(html,/준비 중/);
  assert.ok(html.includes(label));
  assert.doesNotMatch(html,/youtube-nocookie|<iframe|\/bank-order|결제하기/);
  if(tab!=='ebooks#paid')assert.doesNotMatch(html,/구매하기/);
  else assert.deepEqual([...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*>구매하기</g)].map(m=>m[1]),['/pricing#ebooks','/pricing#ebooks']);
 }
});
