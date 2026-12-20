import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {React,createLoader} from './helpers/load-ts.mjs';

const load=createLoader();
const {studioTools}=load('../../src/lib/studioTour.ts');
const {StudioTour}=load('../../src/components/products/StudioTour.tsx');

const labels={
    blog:'블로그 글로 쇼츠',shopping:'쇼핑 쇼츠',webtoon:'웹툰 영상',architecture:'3D 건축 쇼츠',
    story:'이야기 쇼츠','webtoon-script':'대본으로 웹툰',cardnews:'카드뉴스',longform:'롱폼에서 쇼츠',
    travel:'여행 쇼츠',trend:'떡상 롱폼','video-cleanup':'영상 블러·워터마크 제거',threads:'스레드 글 만들기',
};

test('제작 스튜디오의 실제 순서대로 각 메뉴에 사용 예시, 단계, 결과와 확인점을 제공한다',()=>{
    assert.deepEqual(studioTools.map(t=>t.id),Object.keys(labels));
    for(const item of studioTools){
        assert.equal(item.label,labels[item.id]);
        assert.ok(item.steps.length>=3);
        for(const text of [item.example,item.result,item.check,item.alt,...item.steps]){
            assert.ok(text.length>=12,item.id+' '+text);
        }
        const image=readFileSync(new URL('../public/images/ldb-worker/studio/'+item.id+'.jpg',import.meta.url));
        assert.ok(image.length>5000&&image.readUInt16BE(0)===0xffd8,item.id);
    }
    const guide=id=>JSON.stringify(studioTools.find(item=>item.id===id));
    assert.match(guide('blog'),/fal/);
    assert.match(guide('webtoon-script'),/대본/);
    assert.match(guide('video-cleanup'),/허락|권한/);
    assert.match(guide('trend'),/허락|권한/);
});

test('모든 메뉴를 처음부터 펼치고 선택한 한 화면만 읽어 오며 확대 대화상자를 연결한다',()=>{
    const html=renderToStaticMarkup(React.createElement(StudioTour));
    assert.match(html,/id="worker-studio-tools"/);
    assert.equal((html.match(/role="tab"/g)||[]).length,12);
    assert.equal((html.match(/aria-selected="true"/g)||[]).length,1);
    assert.equal((html.match(/role="tabpanel"/g)||[]).length,1);
    for(const label of Object.values(labels))assert.ok(html.includes(label),label);
    assert.equal((html.match(/<img\b/g)||[]).length,1);
    assert.match(html,/src="\/images\/ldb-worker\/studio\/blog\.jpg"/);
    assert.match(html,/loading="lazy"/);
    assert.match(html,/aria-haspopup="dialog"/);
    assert.match(html,/<dialog[^>]*aria-label/);
    assert.match(html,/교육용|예시 화면/);
    const first=studioTools[0];
    for(const text of [first.example,first.result,first.check,first.alt,...first.steps])assert.ok(html.includes(text),text);
});
