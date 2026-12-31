import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {createLoader,React} from './helpers/load-ts.mjs';
import {courses,lessons} from '../src/lib/classroom.mjs';

const ClassroomPage=createLoader()('../../src/pages/ClassroomPage.tsx').default;
function page(location,done=[],recent=''){
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const getItem=key=>key==='leaderspro.classroom.done.v1'?JSON.stringify(done):
  key==='leaderspro.classroom.recent.v1'?recent:null;
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem}});
  return renderToStaticMarkup(React.createElement(StaticRouter,{location},React.createElement(ClassroomPage)));
 }finally{
  if(previous)Object.defineProperty(globalThis,'localStorage',previous);
  else delete globalThis.localStorage;
 }
}

const visible=html=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
function region(html,label){
 const open=new RegExp('<(\\w+)\\b[^>]*aria-label="'+label+'"[^>]*>').exec(html);
 assert.ok(open,label+' 영역 누락');
 const body=html.slice(open.index+open[0].length);
 const tags=new RegExp('</?'+open[1]+'\\b[^>]*>','g');
 let depth=1;
 for(const tag of body.matchAll(tags)){
  depth+=tag[0].startsWith('</')?-1:1;
  if(!depth)return body.slice(0,tag.index);
 }
 assert.fail(label+' 영역 종료 태그 누락');
}

test('강의실 첫 방문에는 네 가지 목표별로 과정명과 추천 강의에서 얻는 내용을 보여 준다',()=>{
 const goals=region(page('/'),'목표별 추천 강의');
 const entries=[...goals.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(match=>visible(match[2]));
 assert.equal(entries.length,4);
 for(const course of courses){
  const matches=entries.filter(text=>text.includes(course.title)&&
   course.lessons.some(({outcome})=>outcome&&text.includes(outcome)));
  assert.equal(matches.length,1,course.title+' 과정명과 추천 강의의 학습 결과');
 }
});

test('순서와 무관하게 수강한 경우에도 첫 미완료 강의를 상단에 추천한다',()=>{
 const done=[...courses[0].lessons,lessons[6]].map(lesson=>lesson.id);
 const feature=region(page('/',done),'추천 강의');
 assert.ok(visible(feature).includes(lessons[5].title));
 assert.ok(feature.includes('AI 브리핑 인용 1화 재생'));
});

test('전체 목록의 14개 강의 카드는 각 강의만의 짧은 학습 결과를 표시한다',()=>{
 const catalog=region(page('/classroom'),'강의 목록');
 const cards=(catalog.match(/<li\b[^>]*>[\s\S]*?<\/li>/g)??[]).map(visible);
 assert.equal(cards.length,14);
 const outcomes=new Set();
 for(const lesson of lessons){
  const {title,outcome}=lesson;
  assert.ok(typeof outcome==='string'&&/[가-힣]/.test(outcome),title+' 학습 결과 누락');
  assert.ok(![title,lesson.goal,lesson.practice].includes(outcome),title+' 기존 문구 중복');
  assert.ok(!outcomes.has(outcome),title+' 학습 결과 중복');
  outcomes.add(outcome);
  assert.ok(cards.some(card=>card.includes(title)&&card.includes(outcome)),title+' 카드에 학습 결과 누락');
 }
});

test('다시 열 수 있는 미완료 강의만 추천하고 공유 링크가 우선한다',()=>{
 const last=lessons[10];
 const feature=(url,done,recent)=>visible(region(page(url,done,recent),'추천 강의'));
 assert.ok(feature('/classroom',[],last.id).includes(last.title));
 assert.ok(!feature('/classroom',[last.id],last.id).includes(last.title));
 assert.ok(feature('/classroom',[],'unknown').includes(lessons[0].title));
 assert.ok(feature('/classroom?lesson='+lessons[5].id,[],last.id).includes(lessons[5].title));
 assert.ok(feature('/classroom?course=prompt',[],last.id).includes(lessons[7].title));
});

test('홈판 1화를 마친 뒤에는 같은 과정 2화를 추천하고 완료한 회차는 건너뛴다',()=>{
 const [first,second,third,last]=courses[3].lessons;
 const after=items=>visible(region(page('/classroom',items.map(item=>item.id),first.id),'추천 강의'));
 assert.ok(after([first]).includes(second.title));
 assert.ok(after([first,second]).includes(third.title));
 assert.ok(after([first,second,third,last]).includes(lessons[0].title));
});

test('각 회차의 미리보기에는 서로 다른 적용 예시와 실습이 있다',()=>{
 const examples=new Set();
 for(const lesson of lessons){
  const top=visible(region(page('/classroom?lesson='+lesson.id),'추천 강의'));
  for(const line of lesson.example){
   assert.ok(line.length>15&&!examples.has(line)&&top.includes(line),lesson.title);
   examples.add(line);
  }
  assert.ok(top.includes(lesson.practice));
 }
});

test('공유된 강의는 재생 전부터 상단에 해당 회차와 실습을 함께 보여 준다',()=>{
 const id='JUpbRmpFUWA';
 const lesson=lessons.find(item=>item.id===id);
 const html=page('/classroom?lesson='+id,[lessons[0].id]);
 const feature=region(html,'추천 강의');
 assert.ok(feature.includes('프롬프트 2화 재생'));
 assert.ok(visible(feature).includes(lesson.title));
 assert.ok(!html.includes('<iframe'),'클릭 전 플레이어 로드');
 assert.ok(visible(feature).includes(lesson.practice),'추천 강의에서 실습을 확인할 수 없음');
});
