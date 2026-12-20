import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLoader,React} from './helpers/load-ts.mjs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {courses,lessons,locate,readProgress,timeLabel,videoSource} from '../src/lib/classroom.mjs';

const ids=["_ypOrZk97Y8","QphqRYJMjag","pS6nxY-vTuk","kXiJZCSxbo8","2B05Tl9kXSU","r3d28xK1GEA","JUpbRmpFUWA","4gv7wSL9Utw","Th7vBIzIUes","U-NvkWUtlMY","0KjfTQwWXKg","nZdXspkAnXo"];
test('4개 과정 · 공개 12편과 기초 후속 2편을 구별한다',()=>{
 assert.deepEqual(courses.map(c=>[c.id,c.lessons.length,c.planned??c.lessons.length]),[
  ['basic',3,5],['briefing',2,2],['prompt',3,3],['homefeed',4,4]]);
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
 assert.equal(locate('?course=prompt').lesson.id,ids[5]);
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
 assert.match(page('/classroom'),/4·5화 공개 예정/);
 const layout=readFileSync(new URL('../src/components/Layout.tsx',import.meta.url),'utf8');
 assert.match(layout,/musicOff[^;]*classroom/);
});
test('Google Flow 영상 제작은 웹 강의실과 워커 소개에 노출하지 않는다',()=>{
 const StudioTour=createLoader()('../../src/components/products/StudioTour.tsx').StudioTour;
 const studio=renderToStaticMarkup(React.createElement(StudioTour));
 assert.equal((studio.match(/role="tab"/g)||[]).length,12);
 for(const html of [studio,page('/classroom'),page('/classroom?tab=paid'),page('/classroom?tab=ebooks')]){
  assert.doesNotMatch(html,/Google Flow|flow-trigger|flow\.google\.com/);
 }
});
test('유료 강의와 전자책은 예약이나 판매 없이 분리된다',()=>{
 for(const [tab,label] of [['paid','유료 강의'],['ebooks','전자책']]){
  const html=page('/classroom?tab='+tab);
  assert.match(html,/준비 중/);
  assert.ok(html.includes(label));
  assert.doesNotMatch(html,/youtube-nocookie|<iframe|\/bank-order|결제하기|구매하기/);
 }
});
