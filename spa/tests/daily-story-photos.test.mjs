import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';

const path='../../src/components/leword/StoryPhotos.tsx';
const {StoryPhotos}=createLoader()(path);
const source='https://blog.naver.com/example/123456789012';
const photos=[8,3,1,7].map(order=>({
    order,heading:'원문 장면 '+order,caption:'사진 설명 '+order,
    src:'https://postfiles.pstatic.net/MjAyNjEyMTFfMjQ0/MDAxNzk2OTk2NDIwNDk2.'+'X'.repeat(44)+'.'+'Z'.repeat(44)+'.PNG/test_'+order+'.png?type=w966',
}));
const feature={source,photos,reviewed:true,detail:'사진에서 확인한 색의 연결'};
const render=(patch={})=>renderToStaticMarkup(React.createElement(StoryPhotos,{feature:{...feature,...patch}}));
const tags=(html,name)=>html.match(new RegExp('<'+name+'\\b[^>]*>','g'))||[];

test('썸네일과 소제목 세 컷은 원문의 사진 번호와 출처를 각각 표시한다',()=>{
    const html=render();
    const images=tags(html,'img'),links=tags(html,'a');
    assert.equal(images.length,4);
    assert.equal(links.length,4);
    assert.ok(html.includes(feature.detail));
    assert.match(html,/썸네일/);
    for(let i=0;i<photos.length;i++){
        const p=photos[i];
        assert.ok(images[i].includes(p.src));
        assert.match(images[i],/referrerpolicy="no-referrer"/i);
        assert.match(images[i],/loading="lazy"/);
        assert.ok(html.includes(p.heading)&&html.includes(p.caption));
        assert.ok(html.includes('원문 사진 '+p.order));
        assert.ok(links[i].includes('href="'+source+'"'));
        assert.match(links[i],/rel="noopener noreferrer"/);
        if(i)assert.ok(html.includes('소제목 '+i));
    }
    assert.equal((html.match(/aria-haspopup="dialog"/g)||[]).length,4);
    assert.match(html,/<dialog[^>]*aria-label/);
    assert.doesNotMatch(html,/<dialog[^>]* open| download[ =>]/);
    assert.match(html,/사용|허락/);
});
test('사진 후보는 검토된 사진과 명확히 구분하고 부족한 컷을 채우지 않는다',()=>{
    const html=render({reviewed:false,photos:photos.slice(0,2),detail:'주변 단서'});
    assert.equal(tags(html,'img').length,2);
    assert.match(html,/후보/);
    assert.match(html,/직접 확인/);
    assert.match(html,/주변 단서/);
    assert.doesNotMatch(html,/사진 검토 완료|사진에서 확인한 색|소제목 2/);
    assert.equal(render({photos:[]}), '');
});
test('위조 링크, 주소와 설명의 주입, 잘못된 번호를 차단한다',()=>{
    for(const url of ['javascript:alert(1)','https://blog.naver.com.example.org/b/12',source+'?session=private']){
        assert.equal(render({source:url}), '');
    }
    const html=render({photos:[
        {...photos[0],src:'https://postfiles.pstatic.net.evil.invalid/test.jpg'},
        {...photos[1],order:-3},
        {...photos[2],heading:'<img src=x onerror=x>',caption:'<script>alert(1)</script>'},
        {...photos[3],order:201},
    ]});
    assert.equal(tags(html,'img').length,1);
    assert.doesNotMatch(html,/evil\.invalid|<script>|<img src=x|원문 사진 -3/);
    assert.match(html,/소제목 2/);
});
