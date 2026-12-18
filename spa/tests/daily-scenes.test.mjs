import assert from 'node:assert/strict';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';

const load=createLoader();
const {DailyImages}=load('../../src/components/leword/DailyImages.tsx');
const {articleMedia}=load('../../src/lib/dailyMedia.ts');
const scene={
    subject:'공개 행사 입장 장면',
    photos:[
        {label:'공식 행사 사진',link:'https://news.example.org/event',detail:'벨트가 보이는 정면 전신 사진'},
        {label:'현장 취재 사진',link:'https://news.example.org/arrival',detail:'신발까지 보이는 측면 사진'},
    ],
    clips:[{label:'주최 측 입장 영상',link:'https://www.youtube.com/watch?v=example&t=125s',seconds:125,detail:'문을 지나 멈추는 순간'}],
    note:'정면 사진과 영상의 촬영일을 먼저 맞추세요.',
};
function render(changes={}, watch=[{label:'행사 소개',link:'https://news.example.org/about'}]){
    // Deliberately mix in a stock result. The scene must take precedence even if old data survives a refresh.
    const media={...articleMedia('자동차세 납부','자동차세 연납'),scene:{...scene,...changes},watch};
    const s={keyword:'행사',plan:{hook:{thumb:'벨트 하나의 차이'}},media};
    return renderToStaticMarkup(React.createElement(DailyImages,{s}));
}
test('a matching event opens its own photo pages first, never a stock studio or embedded capture',()=>{
    const html=render();
    for(const item of [scene.subject,scene.note,'벨트 하나의 차이','참고용 · 캡처 게시 허락 미확인'])assert.ok(html.includes(item),item);
    const links=html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)??[];
    for(const [i,p] of scene.photos.entries()){
        const link=links[i];
        assert.ok(link.includes(p.label)&&link.includes(p.detail)&&link.includes(p.link));
        assert.match(link,/사진 (?:원문 )?(?:열기|보기)/);
        assert.match(link,/target="_blank"/);
        assert.match(link,/rel="[^"]*noreferrer/);
    }
    assert.doesNotMatch(html,/<(?:canvas|img|iframe|video)\b|download=|썸네일 저장|사진 저장|Unsplash|Mixkit|00:02|자료사진|주차장/i);
});
test('the 125-second cue uses the supplied link and 02:05, with manual seeking and untimed sources separate',()=>{
    const html=render(), clip=scene.clips[0];
    const anchor=(html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g)??[]).find(a=>a.includes('02:05'));
    assert.ok(anchor?.includes(clip.link.replace('&','&amp;')));
    assert.ok(anchor.includes(clip.detail)&&anchor.includes(clip.label));
    assert.match(html,/직접 이동|직접 맞|재생 바/);
    assert.ok(html.includes('행사 소개')&&html.includes('https://news.example.org/about'));
    assert.match(html,/시점 미확인|시점이 확인되지/);
    assert.ok(html.indexOf('행사 소개')>html.indexOf('02:05'));
});
test('photo-only and video-only scenes never supply a guessed timestamp or a missing photo link',()=>{
    const photo=render({clips:[]},[]);
    assert.ok(photo.includes(scene.photos[0].link));
    assert.match(photo,/시점.*(?:미확인|없|확인되지|확인하지)/);
    assert.doesNotMatch(photo,/\b\d+:\d{2}\b|직접 이동|추가 자료/);
    const video=render({photos:[]},[]);
    assert.ok(video.includes('02:05'));
    assert.doesNotMatch(video,/사진 (?:원문 )?(?:열기|보기)|무료 사진|사진 저장/);
});
