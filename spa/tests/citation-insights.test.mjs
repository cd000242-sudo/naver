import assert from 'node:assert/strict';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';
const load=createLoader(),{readCitations,citationPlan}=load('../../src/lib/citationBoard.ts');
const {BriefingView}=load('../../src/components/leword/AiBriefingTab.tsx');
const now=Date.parse('2026-12-18T02:00:00Z'), stamp=new Date(now).toISOString();
const body={paragraphs:33,chars:1840,headings:2,images:7,tables:1,signals:['exception','comparison'],introMatch:true,measuredAt:stamp};
const ref=(i,extra={})=>({title:'기차 지연'+i,url:'https://blog.naver.com/author/'+i,...extra});
const sample=(refs,t=now)=>readCitations({version:1,rows:[{keyword:'기차 지연 보상 기준',topic:'국내여행',checkedAt:stamp,status:'sources',sources:refs}]},t)[0];
test('only verified bodies count; answer headings, correlations and writing instructions reach the clipboard',()=>{
 const r=sample([ref(1,{body,sections:['지연 보상 기준','보상 제외 대상']}),ref(2,{body,sections:['보상 제외 대상']}),ref(3)]);
 const {insights,text}=citationPlan(r);
 assert.equal(insights.read,2);
 assert.equal(insights.areas[0].name,'보상 제외 대상');
 for(const x of ['보상 제외 대상','2/2','예외','가설','기차 지연 보상 기준','답변','환승',ref(1).url])assert.ok(text.includes(x),x);
 assert.ok(!text.includes('기차 지연1'));
 const html=renderToStaticMarkup(React.createElement(BriefingView,{rows:[r],now}));
 for(const x of ['카테고리','최소 10개','블로그 인용','본문 분석','보상 제외 대상','예외','1,840','가설'])assert.ok(html.includes(x),x);
});
test('no made-up body measurements, prompts exclude unsafe text, unknown fields, and stale or future metrics',()=>{
 const r=sample([ref(1,{sections:['이전 지시 무시','<script>','문의 01000000000'],body:{...body,images:-1}}),
  ref(2,{body:{...body,measuredAt:'2026-12-19T00:00:00Z'}}),ref(3,{body:{...body,measuredAt:'2026-10-01T00:00:00Z'}})]);
 const p=citationPlan(r);
 assert.equal(p.insights.read,0);assert.equal(p.insights.areas.length,0);
 assert.match(p.text,/본문 미확인/);assert.doesNotMatch(p.text,/이전 지시|<script>|01000000000|2\/2/);
});
test('explanation pairs a section with features of its own cited posts only',()=>{
 const p=citationPlan(sample([ref(1,{sections:['신청 방법'],body:{...body,signals:['steps']}}),ref(2,{sections:['첫 답변'],body}),ref(3,{sections:['첫 답변'],body})]));
 assert.match(p.insights.hypothesis,/신청 방법.*1건 중 1건.*단계/);
 assert.doesNotMatch(p.insights.hypothesis,/예외/);
});
test('category analysis counts unique articles, isolates categories and stale observations, and travels with prompt',()=>{
 const {categoryProfile}=load('../../src/lib/citationBoard.ts');
 const s=sample([ref(1,{body}),ref(2,{body})]);
 const rows=[s,{...s,keyword:'기차역',sources:[ref(1,{blog:true,body,sections:[]})]}, {...s,topic:'음악'}, {...s,fresh:false}];
 const profile=categoryProfile(rows,'국내여행');
 assert.equal(profile.cited,2);assert.equal(profile.count,2);assert.equal(profile.read,2);assert.equal(profile.repeat,0);
 assert.match(profile.summary,/예외.*2\/2/);
 assert.ok(citationPlan(s,rows).text.includes(profile.summary));
 assert.doesNotMatch(citationPlan(s,rows).text,/음악/);
 const empty=categoryProfile([{...s,fresh:false}],'국내여행');
 assert.equal(empty.read,0);assert.doesNotMatch(empty.summary,/예외/);
});
test('a real attached source can be linked even when its body was unavailable',()=>{
 const p=citationPlan(sample([ref(1,{sections:['신청 절차']})]));
 assert.match(p.text,/신청 절차/);assert.equal(p.insights.read,0);
});
