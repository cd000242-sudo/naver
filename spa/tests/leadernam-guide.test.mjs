import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';

const scene='../../src/components/leword/LeadernamGuide.tsx';
const {LeadernamGuide,guideDay,restoreChecks,nextTopic}=createLoader()(scene);
const render=(Component=LeadernamGuide)=>renderToStaticMarkup(React.createElement(Component));

test('리더남 활용법은 사용자가 열기 전에는 닫혀 있고 대화상자와 이동 버튼의 이름이 연결된다',()=>{
    const html=render();
    const [dialog]=html.match(/<dialog[^>]*>/);
    assert.doesNotMatch(dialog,/\bopen\b/);
    const heading=dialog.match(/aria-labelledby="([^"]+)"/)[1];
    assert.ok(html.includes('id="'+heading+'">리더남 활용법'));
    const trigger=html.slice(0,html.indexOf(dialog));
    assert.match(trigger,/type="button"/);
    assert.match(trigger,/aria-haspopup="dialog"/);
    assert.match(trigger,/리더남 활용법 보기/);
    assert.match(html,/aria-label="활용법 닫기"/);
    const controls=[...html.matchAll(/aria-controls="([^"]+)"/g)];
    assert.ok(controls.length>=4);
    for(const [,id] of controls)assert.ok(html.includes('id="'+id+'"'),id);
});

test('현장 질문, 사례, 사진, 지시문 복사와 후속 글 선택까지 설명한다',()=>{
    const html=render();
    for(const label of ['실제 홈판 제목과 비교','반응 증가','다섯 가지 질문','이미 알려진','놓친','의견이 갈릴','사진이나 영상','내 상황',
        '고현정','나는 솔로','썸네일','첫 문단','발행 전','작성 지시문 복사','후속 글','홈판 유입']){
        assert.ok(html.includes(label),label);
    }
    assert.doesNotMatch(html,/상위 노출 보장|무조건 뜨|내부 자료|클릭률이 높아집니다/);
});

test('일곱 배점, 미확인 근거, 분야별 비중과 실험 일정은 개인 편집 예시로만 안내한다',()=>{
    const html=render();
    assert.deepEqual([...html.matchAll(/<dd>(\d+)점<\/dd>/g)].map(([,n])=>Number(n)),[20,15,20,15,15,10,5]);
    for(const value of ['80점','미확인','네이버','편집 기준','40%','25%','20%','15%','07:00','11:00','19:00','실험']){
        assert.ok(html.includes(value),value);
    }
});

test('루틴은 한국 자정에 해당 날짜로 전환하며 다른 날의 체크와 잘못 저장한 항목을 버린다',()=>{
    const kstDay='2026-12-20';
    assert.equal(guideDay(Date.parse('2026-12-19T14:59:59.999Z')),'2026-12-19');
    assert.equal(guideDay(Date.parse('2026-12-19T15:00:00.000Z')),kstDay);
    assert.deepEqual(restoreChecks('{"day":"2026-12-19","checks":[3]}',kstDay),[]);
    assert.deepEqual(restoreChecks('{"day":"2026-12-20","checks":[1,1,-1,6,7,2.5,"0",null]}',kstDay),[1,6]);
    assert.deepEqual(restoreChecks('{bad',kstDay),[]);
    assert.deepEqual(restoreChecks(null,kstDay),[]);
});

test('오늘 루틴은 각 항목을 체크하고 기록을 초기화할 수 있다',()=>{
    const html=render();
    assert.equal((html.match(/type="checkbox"/g)??[]).length,7);
    for(const label of ['KST','오늘 체크 초기화','이 브라우저','최근 10편','편수 초기화','다음 글'])assert.ok(html.includes(label),label);
    assert.equal((html.match(/<select /g)??[]).length,4);
});

test('다음 글은 입력한 글 수와 예시 비중을 토대로 가장 부족한 분야를 제안한다',()=>{
    assert.equal(nextTopic([0,0,0,0]),null);
    assert.equal(nextTopic([4,0,4,2]),'착장 비교');
    assert.equal(nextTopic([4,3,3,0]),'연예 소식과 패션');
    assert.equal(nextTopic([2,3,3,2]),'숨은 스타일링');
    assert.equal(nextTopic([4,4,0,2]),'대체 상품');
    for(const bad of [[0,1,1],[-1,1,2,1],[4,4,2,1],[1.1,0,2,0]])assert.equal(nextTopic(bad),null);
});
