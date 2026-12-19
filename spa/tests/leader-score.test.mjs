import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader, React} from './helpers/load-ts.mjs';

const load=createLoader();
const {leaderScore}=load('../../src/lib/leaderScore.ts');
const {LeaderScorePanel}=load('../../src/components/leword/LeaderScorePanel.tsx');
const now=Date.parse('2026-12-19T13:00:00.000Z');
const hour=3_600_000;
const id='do-not-render-private-id';
const rise=Object.freeze({from:23,to:35,fromAt:now-hour,toAt:now,label:'공감'});
const editorial=Object.freeze({verifiedDiscovery:true,question:true,visual:true,practical:true,followup:true});
const all=Object.freeze({id,now,rise,proof:true,ready:true,body:true,...editorial});
const render=(input,checks)=>renderToStaticMarkup(React.createElement(LeaderScorePanel,{input,checks}));

test('편집 기준 100점은 독립된 일곱 항목의 합계다',()=>{
 const score=leaderScore(all);
 assert.equal(score.score,100);
 assert.deepEqual(score.rows.map(r=>r.points),[20,15,20,15,15,10,5]);
 assert.equal(score.unknown,0);
 assert.equal(score.priority,true);
 assert.equal(score.label,'우선 작성 후보');
 for(const [key,deduction] of Object.entries({proof:20,rise:15,verifiedDiscovery:20,question:15,visual:15,practical:10,followup:5})){
  const result=leaderScore({...all,[key]:undefined});
  assert.equal(result.unknown,1,key);
  assert.equal(result.score,100-deduction,key);
 }
});
test('원문 후보만 있고 제목이나 요약, 분야별 비교가 있어도 미확인은 득점하지 않는다',()=>{
 const input={id,now,related:true,ready:true,body:true,rise:null};
 const result=leaderScore(input);
 assert.equal(result.unknown,7);
 assert.equal(result.score,0);
 assert.equal(result.label,'근거 확인');
 assert.equal(result.priority,false);
 assert.match(result.rows[0].reason,/다른 글/);
 assert.equal(leaderScore({...input,proof:false,visual:'URL',verifiedDiscovery:1}).score,0);
 assert.equal(leaderScore({id,ready:false,body:true}).score,0);
});
test('최근 24시간 내 유효한 두 관측값에서 증가가 보일 때만 반응 점수를 준다',()=>{
 const measure=(values={},clock=now)=>leaderScore({id,now:clock,rise:{...rise,...values}}).rows[1];
 assert.equal(measure().points,15);
 assert.match(measure().reason,/공감 23 → 35/);
 assert.equal(measure({fromAt:now-hour*25,toAt:now-hour*24}).points,15);
 assert.equal(measure({fromAt:now-hour/6}).points,15);
 for(const values of [{fromAt:now-hour/6+1},{fromAt:now-hour*25},{fromAt:now-hour*26,toAt:now-hour*25},
   {fromAt:now+1},{toAt:now+1},{from:-1},{from:1.2},{to:Infinity},{fromAt:NaN},{fromAt:0},{toAt:null}]){
  const row=measure(values);
  assert.equal(row.points,0,JSON.stringify(values));
  assert.equal(row.state,'unknown');
 }
 for(const to of [20,23]){
  const row=measure({to});assert.equal(row.points,0);assert.equal(row.state,'no');
 }
 assert.equal(measure({},NaN).points,0);
 assert.doesNotMatch(measure({label:'<script>bad</script>'}).reason,/script/);
});
test('80점부터 우선 작성하며 작성자가 직접 확인한 항목만 바꿀 수 있다',()=>{
 const edits=Object.freeze({verifiedDiscovery:false});
 const eighty=leaderScore(all,edits);
 assert.equal(eighty.score,80);assert.equal(eighty.unknown,0);assert.equal(eighty.priority,true);
 assert.equal(eighty.rows[2].state,'no');
 const less=leaderScore(all,{...edits,followup:false});
 assert.equal(less.score,75);assert.equal(less.label,'보류');
 const only=leaderScore({id}, {...editorial,proof:true,rise});
 assert.equal(only.score,65);assert.equal(only.unknown,2);
 assert.equal(leaderScore(all).score,100);
});
test('접힌 평가표에 전체 점수와 확인 상태가 있고 독자가 다섯 가지를 조정한다',()=>{
 const html=render({id,now,related:true,rise});
 for(const label of ['리더남','15점','100점','미확인','80점','홈판','반응','발견','의견','사진','실용','후속','네이버'])assert.ok(html.includes(label),label);
 assert.match(html,/<details[^>]*><summary/);
 assert.doesNotMatch(html,/<details[^>]* open|do-not-render-private-id/);
 assert.equal((html.match(/<select /g)||[]).length,5);
 assert.equal((html.match(/aria-label=/g)||[]).length>=5,true);
 assert.match(render(all),/우선 작성 후보/);
 assert.match(render(all,{question:false,visual:false}),/70점/);
 assert.match(render({id,body:true}),/본문/);
});

test('직접 평가와 초기화는 해당 글만 바꾸고 관측값과 인자를 보존한다',()=>{
 let current={};
 const hooks={...React,useState:()=>[current,next=>{current=next;}]};
 const {LeaderScorePanel:Panel}=createLoader(hooks)('../../src/components/leword/LeaderScorePanel.tsx');
 const controls=(props)=>{
  const root=Panel(props);
  assert.equal(root.key,props.input.id);
  const all=[];
  function walk(el){
   if(!React.isValidElement(el))return;
   if(['select','button'].includes(el.type))all.push(el.props);
   React.Children.forEach(el.props.children,walk);
  }
  walk(root.type(root.props));
  return all;
 };
 const set=(el,value)=>el.onChange({target:{value}});
 const props={input:all};
 const first=controls(props);
 assert.equal(first.length,6);
 assert.equal(first[5].disabled,true);
 set(first[0],'no');
 assert.equal(leaderScore(all,current).score,80);
 set(controls(props)[4],'yes');
 assert.deepEqual(current,{verifiedDiscovery:false,followup:true});
 set(controls(props)[0],'auto');
 assert.deepEqual(current,{followup:true});
 controls(props)[5].onClick();assert.deepEqual(current,{});
 const controlled={input:all,checks:Object.freeze({visual:false}),onChange:next=>{current=next;}};
 set(controls(controlled)[2],'yes');
 assert.deepEqual(current,{visual:true});
 controls(controlled)[5].onClick();assert.deepEqual(current,{});
 assert.deepEqual(controlled.checks,{visual:false});
});
