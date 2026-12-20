import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {React,createLoader} from './helpers/load-ts.mjs';

const {EarlyDebates}=createLoader()('../../src/components/leword/EarlyDebates.tsx');
const now=Date.parse('2026-12-02T15:40:00Z');
const item={
    id:'example',topic:'역 앞 자전거도로 조정',category:'생활',stage:'초기 포착',
    headline:'출근길 자전거도로가 좁아지면 어디로 갈까',basis:'두 매체가 같은 구간의 변경 계획을 다뤘습니다.',
    reason:'다음 회의 전에 기준을 확인할 수 있습니다.',left:'보행 공간은 넓어질까?',right:'자전거는 어디로 갈까?',
    check:'실시 여부와 대상 구간을 확인하세요.',opening:'출근길 역 앞은 어떻게 달라질까요?',photo:'보도와 자전거도로를 함께 보여 주세요.',
    firstAt:now-3600000,lastAt:now-600000,
    sources:[
        {title:'시범 구간 검토',outlet:'가상신문',url:'https://press.example/1',at:now-3600000},
        {title:'도로 변경 공청회',outlet:'가상방송',url:'https://news.example/2',at:now-600000},
    ],
};
const render=items=>renderToStaticMarkup(React.createElement(EarlyDebates,{items,now}));

test('처음 세 쟁점만 접힌 상태로 표시하고 한국 시간의 날짜 경계를 구분한다',()=>{
    const stages=['초기 포착','확산 중','관찰 중','관찰 중'];
    const html=render(stages.map((stage,i)=>({...item,stage,id:'id'+i,topic:'쟁점'+i})));
    assert.match(html,/지금 먼저 볼 쟁점/);
    assert.equal((html.match(/aria-expanded="false"/g)||[]).length,3);
    const firstSummary=html.split('</button>')[0];
    assert.ok(firstSummary.includes('기사 제목')&&firstSummary.includes(item.sources[1].title));
    for(const text of ['쟁점0','쟁점1','쟁점2','12.02 23:40','00:30','한국 시간',item.category,item.basis,...stages])assert.ok(html.includes(text),text);
    assert.doesNotMatch(html,/쟁점3/);
    const targets=[...html.matchAll(/aria-controls="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(targets).size,3);
    for(const id of targets)assert.ok(html.includes('id="'+id+'"'));
});

test('편집 제안과 관측 근거를 구별하고 양쪽 질문, 원문, 지시문 복사를 제공한다',()=>{
    const html=render([item]);
    for(const key of ['topic','headline','left','right','reason','opening','photo','check'])assert.ok(html.includes(item[key]),key);
    for(const source of item.sources){
        for(const key of ['url','outlet','title'])assert.ok(html.includes(source[key]),key);
    }
    assert.match(html,/독자 질문/);
    assert.match(html,/편집 제안/);
    assert.match(html,/지시문 복사/);
    assert.match(html,/rel="noopener noreferrer"/);
    assert.doesNotMatch(html,/찬성률|반대율|민심|여론이 갈/);
});

test('잘못된 링크와 제목을 실행하지 않고 주제가 없으면 선별 기준만 안내한다',()=>{
    const html=render([{...item,topic:'<img src=x>',sources:[...item.sources,
        {...item.sources[0],url:'javascript:alert(1)'},{...item.sources[0],url:'https://user:secret@example.org'}]}]);
    assert.doesNotMatch(html,/javascript:|user:secret|<img/);
    const empty=render([]);
    assert.match(empty,/6시간/);
    assert.match(empty,/2곳/);
    assert.doesNotMatch(empty,/<button|<a\b/);
});
