import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';

const load=createLoader();
const {soloBoard,soloText}=load('../../src/lib/soloBoard.ts');
const {SoloPane}=load('../../src/components/leword/SoloPane.tsx');
const board=soloBoard(null,null,null,Date.parse('2026-12-19T01:00:00Z'));
const fields=['before','turn','question','payoff','discussion','avoid'];

test('284회 글감 10개는 각각 다른 장면과 독자 질문을 바탕으로 제목과 도입을 제안한다',()=>{
    assert.equal(board.episode,284);
    assert.equal(board.ideas.length,10);
    for(const key of ['title','lead','reason',...fields]){
        const values=board.ideas.map(item=>{
            const value=fields.includes(key)?item.hook?.[key]:item[key];
            assert.equal(typeof value,'string',item.id+' '+key);
            assert.match(value,/[가-힣]/,item.id+' '+key);
            assert.doesNotMatch(value,/준비 중|분석 대기|작성 예정/);
            return value.replace(/\s+/g,'');
        });
        assert.equal(new Set(values).size,board.ideas.length,key+' 중복');
    }
});

test('각 글감의 복사본에 선택한 제목과 장면별 분석이 빠짐없이 담긴다',()=>{
    for(const item of board.ideas){
        const text=soloText(board,item);
        assert.ok(text.includes(item.title),item.id);
        for(const key of fields){
            assert.ok(item.hook?.[key]&&text.includes(item.hook[key]),item.id+' '+key);
        }
    }
});

test('첫 화면에서 선택한 장면의 독자 질문과 첫 문단 답을 함께 보여 준다',()=>{
    const html=renderToStaticMarkup(React.createElement(SoloPane,{board}));
    assert.match(html,/독자가 궁금해할 질문/);
    assert.match(html,/첫 문단에서 줄 답/);
    const {hook}=board.ideas[0];
    for(const text of [hook.question,hook.payoff]){
        assert.ok(html.includes(renderToStaticMarkup(text)),text);
    }
});
