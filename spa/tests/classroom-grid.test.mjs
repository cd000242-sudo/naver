import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {createLoader,React} from './helpers/load-ts.mjs';
import {courses,findEpisodes,timeLabel} from '../src/lib/classroom.mjs';

const load=createLoader();
const ClassroomPage=load('../../src/pages/ClassroomPage.tsx').default;
const {ebooks}=load('../../src/lib/classroomEbooks.ts');
const page=location=>renderToStaticMarkup(React.createElement(StaticRouter,{location},React.createElement(ClassroomPage)));

test('14편 모두 기본 화면부터 원본 영상 썸네일을 보여 주며 재생 표시와 시간은 이미지 밖에 둔다',()=>{
 const grid=page('/classroom').split('class="cr-grid"')[1].split('</ul>')[0];
 const images=Array.from(grid.matchAll(/class="cr-thumb">([\s\S]*?)<\/span>/g),m=>m[1]);
 assert.equal(images.length,14);
 courses.flatMap(course=>course.lessons).forEach(({id},index)=>{
  assert.ok(images[index].includes('https://i.ytimg.com/vi/'+id+'/maxresdefault.jpg'));
  assert.doesNotMatch(images[index],/<svg|cr-cover|cr-preview|<small/);
 });
 const css=readFileSync(new URL('../src/pages/ClassroomPage.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/\.cr-thumb img\s*\{[^}]*opacity:\s*0|\.cr-preview/);
});

test('자동 광고가 들어와도 탭과 강의가 먼저 나오고 그리드의 열을 차지하지 않는다',()=>{
 const css=readFileSync(new URL('../src/pages/ClassroomPage.css',import.meta.url),'utf8');
 assert.match(css,/\.classroom\s*\{[^}]*display:\s*flex;\s*flex-direction:\s*column/);
 assert.match(css,/\.classroom\s*>\s*:is\(\.google-auto-placed,\s*ins\.adsbygoogle\)[^{]*\{[^}]*order:\s*1/);
 assert.match(css,/:is\(\.cr-grid,\s*\.cr-book-grid\)\s*>\s*:is\(\.google-auto-placed,\s*ins\.adsbygoogle\)\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
});

test('검색은 띄어쓰기와 영문 대소문자에 관계없이 적용하고 원래 회차를 유지한다',()=>{
 assert.equal(findEpisodes('','').length,14);
 assert.equal(findEpisodes('basic','').length,5);
 assert.equal(findEpisodes('','ai 브리핑').length,2);
 assert.equal(findEpisodes('prompt','gEo')[0].number,3);
 assert.equal(findEpisodes('homefeed','13배   차이')[0].number,4);
 assert.equal(findEpisodes('basic','13배 차이').length,0);
 assert.equal(findEpisodes('','기초 4화')[0].lesson.id,courses[0].lessons[3].id);
 assert.equal(findEpisodes('','   ').length,14);
 assert.deepEqual(findEpisodes('','['),[]);
});

test('공유한 과정은 그 과정만 표시한다',()=>{
 assert.equal((page('/classroom?course=prompt').match(/class="cr-episode"/g)??[]).length,3);
});

test('전자책은 선택한 서가의 그리드만 표시한다',()=>{
 for(const [hash,count] of [['',4],['#paid',2]]){
  const html=page('/classroom?tab=ebooks'+hash);
  assert.equal((html.match(/class="cr-book-grid"/g)??[]).length,1);
  assert.equal((html.match(/<article\b/g)??[]).length,count);
 }
});

test('링크에 과정과 강의가 서로 다르면 지정한 회차가 목록에서 사라지지 않는다',()=>{
 const html=page('/classroom?course=basic&lesson=JUpbRmpFUWA');
 assert.ok(html.includes('aria-current="true" aria-label="프롬프트 2화'));
});

test('진행 중인 수강생에게 보이는 버튼 이름과 접근성 이름이 일치한다',()=>{
 const old=globalThis.localStorage;
 try{
  globalThis.localStorage={getItem:()=>JSON.stringify([courses[0].lessons[0].id])};
  assert.match(page('/classroom'),/aria-label="이어서 학습하기 · 블로그 기초 2화 재생"/);
 }finally{
  if(old)globalThis.localStorage=old;
  else delete globalThis.localStorage;
 }
});

test('강의 목록은 14편을 각각 한 항목으로 표시하고 과정명, 회차, 제목, 재생 시간을 유지한다',()=>{
 const grid=page('/classroom').match(/<ul\b[^>]*class="cr-grid"[^>]*>([\s\S]*?)<\/ul>/);
 assert.ok(grid,'강의 그리드는 ul 목록이어야 합니다.');
 const cards=grid[1].match(/<li\b[^>]*>[\s\S]*?<\/li>/g)??[];
 assert.equal(cards.length,14);
 let index=0;
 for(const course of courses){
  for(const [n,lesson] of course.lessons.entries()){
   const buttons=cards[index++].match(/<button\b[^>]*class="cr-episode"[^>]*>[\s\S]*?<\/button>/g)??[];
   assert.equal(buttons.length,1,lesson.title);
   const text=buttons[0].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
   for(const value of [course.title,(n+1)+'화',lesson.title,timeLabel(lesson.seconds)]){
    assert.ok(text.includes(value),lesson.title+' — '+value);
   }
  }
 }
});

test('무료 강의 목록에서 강의 검색이라는 이름의 검색창을 제공한다',()=>{
 const inputs=page('/classroom').match(/<input\b[^>]*>/g)??[];
 assert.ok(inputs.some(input=>input.includes('type="search"')&&input.includes('aria-label="강의 검색"')));
});

test('전자책 탭은 무료 책 네 권을 각각 내려받을 수 있는 카드로 한 그리드에 담는다',()=>{
 const free=page('/classroom?tab=ebooks');
 const grid=free.match(/<div\b[^>]*class="cr-book-grid"[^>]*>((?:\s*<article\b[\s\S]*?<\/article>)+)\s*<\/div>/);
 assert.ok(grid,'무료 책 카드를 한 그리드에 묶어야 합니다.');
 const cards=grid[1].match(/<article\b[\s\S]*?<\/article>/g)??[];
 assert.equal(cards.length,4);
 for(const [i,book] of ebooks.entries()){
  assert.ok(cards[i].includes('download="'+book.download+'"'),book.kind);
 }
});
