import assert from 'node:assert/strict';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';
const load=createLoader(),{articleMedia,photos}=load('../../src/lib/dailyMedia.ts');
const {selectTen}=load('../../src/lib/dailyTen.ts');
const {DailyList}=load('../../src/components/leword/DailyTen.tsx');
const now=Date.parse('2026-12-18T08:20:00+09:00');
const ref=(title,rank=1)=>({day:'2026-12-15',title,rank,url:'https://blog.naver.com/example/'+(100+rank)});
const post=(title)=>({title,url:'https://blog.naver.com/fresh/277',publishedAt:'2026-12-17T10:00:00Z',fromAt:'2026-12-17T13:30:00Z',toAt:'2026-12-17T22:00:00Z',metrics:{likes:{from:10,to:24}}});
test('a related ranked example cannot become the selected post’s exposure or inject a headline in the prompt',()=>{
 const sample=ref('자동차세 개편 소식 원제목',3);
 const s=selectTen({homefeedWeek:[sample],rows:[post('자동차세 납부 연납한 차 12월 고지서')]},null,now).find(s=>s.rise);
 assert.ok(s&&!s.proof);assert.equal(s.example.url,sample.url);assert.ok(s.media.weak.includes('날짜'));
 const muted=renderToStaticMarkup(React.createElement(DailyList,{items:[{...s,rise:null,example:null}],mode:'feed'}));
 assert.doesNotMatch(muted,/반응이 늘어난 글을 기준/);
 assert.match(s.plan.text,/unsplash\.com\/photos/);
 assert.match(s.plan.text,/mixkit\.co\/free-stock-video/);
 assert.doesNotMatch(s.plan.text,/원제목/);
 const html=renderToStaticMarkup(React.createElement(DailyList,{items:[s],mode:'feed'}));
 for(const t of ['다른 원문','홈판 노출 미확인','기존 제안','원제목','사진 저장','썸네일 저장','00:02','자료사진'])assert.ok(html.includes(t),t);
});
test('ranked event photos open in context, not the stock studio or a different guest’s gallery',()=>{
 const original={...ref('하정우 결혼식에서 모두에게 칭찬 쏟아진 고현정 하객룩'),url:'https://blog.naver.com/merryeeun/224514827226'};
 const s=selectTen({homefeedWeek:[original]},null,now)[0];
 assert.ok(s.proof&&s.example.url===s.proof.url);
 const html=renderToStaticMarkup(React.createElement(DailyList,{items:[s],mode:'feed'}));
 assert.match(html,/누구의 결혼식/);
 const {scene}=s.media;
 assert.ok(scene?.photos.length);
 assert.match(scene.subject,/고현정/);
 for(const photo of scene.photos){
    assert.match(photo.link,/^https:\/\//);
    assert.ok(s.plan.text.includes(photo.link));
    assert.ok(html.includes(photo.link.replaceAll('&','&amp;'))&&html.includes(photo.detail));
 }
 assert.doesNotMatch(html+s.plan.text,/unsplash\.com|mixkit\.co|사진 저장|썸네일 저장|<canvas|김태리/);
 assert.equal(s.media.photos.length,0);
 assert.match(s.plan.text,/참고용/);
 assert.ok(s.plan.text.includes(s.plan.hook.thumb));
 assert.ok(photos.pension.top && photos.device.top && photos.goldring.top);
 assert.ok(!s.media.clip);
 const other=articleMedia('김태리 하객룩','결혼식에 워커를.. 힙하다는 반응 나온 김태리 하객룩');
 assert.ok(other.scene?.photos.length);
 assert.match(JSON.stringify(other.scene),/워커/);
 assert.doesNotMatch(JSON.stringify(other.scene),/고현정/);
 assert.ok(!articleMedia('고현정 하객룩','겨울 하객룩 일반 코트').scene);
 assert.ok(!articleMedia('겨울 하객룩',original.title).scene);
 assert.ok(!articleMedia('겨울 하객룩','겨울 결혼식 하객룩').watch.length);
 assert.ok(!articleMedia('나는솔로 30기','나는솔로 30기').watch.length);
 assert.ok(!articleMedia('나는솔로 30기','나는솔로 30기').previous);
 assert.ok(!articleMedia('연관 없음','https://untrusted.invalid').photos.length);
});
test('direct assets use a fixed host and only inspected photos, video links never contain raw inputs',()=>{
 assert.ok(Object.keys(photos).length>=18);
 for(const p of Object.values(photos)){
  assert.match(p.src,/^https:\/\/images\.unsplash\.com\/photo-\d+-[a-f0-9]+\?/);
  assert.match(p.link,/^https:\/\/unsplash\.com\/photos\/[\w-]+$/);
  assert.ok(p.by&&p.alt);
 }
 for (const k of ['자동차세 납부','나는솔로 35기','금값 1돈','천천히 강렬하게 파트2','소상공인 지원금 신청','국민연금 보험료','유튜브 자막','고현정 하객룩','KIA FA 보상선수','코스트코']){
   const m=articleMedia(k,k+(k==='자동차세 납부'?' 연납':k==='코스트코'?' 카트':'')+' 악의적인 주소 https://untrusted.invalid');
   if(/나는솔로|천천히 강렬하게|고현정|보상선수/.test(k)){
     if(m.scene)assert.ok(!m.photos.length&&!m.clip,k);
   } else {
     assert.equal(m.photos.length,2,k);assert.notEqual(m.photos[0].link,m.photos[1].link);assert.ok(m.previous&&m.weak&&m.use);
   }
   assert.doesNotMatch(JSON.stringify(m),/untrusted/);
   if(m.clip)assert.match(m.clip.link,/^https:\/\/mixkit\.co\/free-stock-video\/[\w-]+\/$/);
 }
});
