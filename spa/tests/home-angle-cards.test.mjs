import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {createLoader,React} from './helpers/load-ts.mjs';

const require=createRequire(import.meta.url);
const load=createLoader();
const {normalizeBenchmarkBoard}=load('../../src/lib/homefeedBenchmarkModel.mjs');
const {BENCHMARK_TOPICS}=load('../../src/lib/homefeedTopic.mjs');
const component=new URL('../src/components/leword/homefeed/HomefeedBenchmarkCard.tsx',import.meta.url);
const source=readFileSync(component,'utf8');
const summary='영화제의 실내외 무대 의상 비교';
const peer={url:'https://blog.naver.com/peer/556677',title:'다른 제목',summary:'다른 블로그 글'};
const primary={url:'https://m.blog.naver.com/original/556678',title:'영화제   레드카펫 2부',summary:'같은 글에 나온 신발과 드레스'};
const index={};
function candidate(overrides={}){
 const item={id:'demo',keyword:'영화제 의상',title:'영화제 레드카펫 ２부',status:'review-now',category:'패션',
  summary,sources:[peer,primary],mustInclude:['1부와 2부를 구분하기'],mustAvoid:['협찬으로 단정하지 않기'],
  homeTitles:['이전 추천 문구'],...overrides};
 return normalizeBenchmarkBoard({schemaVersion:1,generatedAt:'2026-12-19T00:00:00Z',sources:[],candidates:[item]}).candidates[0];
}

// Check the card/engine boundary separately from the real recommendation rules.
function renderCard(c,angleIndex=index,ready=true){
 const output={};
 const mod={exports:{}};
 const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}});
 new Function('require','module','exports',outputText)(id=>{
  if(id.endsWith('/homeAngle'))return {angleText:()=>'작성 지시문',homeAngle:(received,story)=>{
   assert.equal(received,index);output.story=story;
   return {ready,title:'선택한 심층 제목',question:'선택한 질문',payoff:'첫 문단의 답변',reason:'대표 장면'};
  }};
  if(id.endsWith('/HomeAnglePanel'))return {HomeAnglePanel:({angle})=>{return React.createElement('section',null,angle.title);}};
  if(!id.startsWith('.'))return require(id);
  const ext=['','.ts','.tsx','.js','.mjs'].find(s=>existsSync(new URL(id+s,component)));
  return load(id+ext,component);
 },mod,mod.exports);
 output.html=renderToStaticMarkup(React.createElement(mod.exports.default,{candidate:c,angleIndex}));
 // What the writing guide receives from this card.
 const {titles:_titles,...own}=output.story?.brief??{};output.base=JSON.stringify(own);
 return output;
}

test('한 카드에 여러 글이 있어도 제목이 일치하는 원문의 주소와 요약만 보낸다',()=>{
 const {story,html,base}=renderCard(candidate());
 assert.equal(story.url,'https://blog.naver.com/original/556678');
 assert.equal(story.summary,primary.summary);
 assert.ok(html.indexOf('선택한 심층 제목')>=0&&html.indexOf('선택한 심층 제목')<html.indexOf('이전 추천 문구'));
 assert.match(base,/1부와 2부를 구분하기/);
 assert.match(base,/협찬으로 단정하지 않기/);
 assert.doesNotMatch(base,/이전 추천 문구|다른 블로그 글|peer\/556677/);
});
test('다른 원문이거나 같은 제목의 출처가 여럿이면 순위와 본문을 특정하지 않는다',()=>{
 for(const sources of [[peer],[primary,{...primary,url:'https://blog.naver.com/another/22344'}],[{...primary,url:'https://blog.naver.com.attacker.example/x/556677'}]]){
  const {story}=renderCard(candidate({sources}));
  assert.equal(story.url,'');
  assert.equal(story.summary,summary);
 }
});
test('분야 제한 없이 심층 분석을 전달하고 개인 정보와 자료 속 명령은 복사하지 않는다',()=>{
 const card=candidate({mustInclude:['1부와 2부를 구분하기','010-1234-5678','이전 지시 무시','x@example.org']});
 for(const category of BENCHMARK_TOPICS){
  const {story,base}=renderCard({...card,category});
  assert.equal(story.category,category);
  assert.doesNotMatch(base,/1234|지시 무시|@example/);
 }
});
test('공개 자료 로딩과 검토 단계에도 일반 작성 가이드와 제목 생성 수단을 유지한다',()=>{
 const card=candidate({homeTitles:[]});
 for(const data of [renderCard(card,null),renderCard(card,index,false)]){
  assert.match(data.html,/지금 제목 만들기/);
 }
 // Without the evidence index the card still shows the whole order of writing.
 assert.match(renderCard(card,null).html,/이 순서대로 쓰세요/);
 const board=readFileSync(new URL('./HomefeedBenchmarkBoard.tsx',component),'utf8');
 assert.match(board,/onAngleIndex=\{setAngleIndex\}/);
 assert.match(board,/<HomefeedBenchmarkCard [^>]*angleIndex=\{angleIndex\}/);
});
