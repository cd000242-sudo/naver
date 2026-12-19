import test from 'node:test';
import assert from 'node:assert/strict';
import {createLoader,React} from './helpers/load-ts.mjs';
import {renderToStaticMarkup} from 'react-dom/server';
const load=createLoader();
const {soloEpisode}=load('../../src/lib/soloEpisode.ts');
const {soloBoard,soloText}=load('../../src/lib/soloBoard.ts');
const {SoloPane}=load('../../src/components/leword/SoloPane.tsx');
const now=Date.parse('2026-12-19T01:00:00Z');
const feed={rows:[{url:'https://blog.naver.com/demo/133',title:'나는 솔로 35기 정숙 첫인상 3표',publishedAt:'2026-12-18T03:00:00Z',
 fromAt:'2026-12-18T21:00:00Z',toAt:'2026-12-19T00:00:00Z',metrics:{likes:{from:1,to:8}}}]};
const clip={title:'영수와 영식의 저녁 대화',url:'https://programs.sbs.co.kr/plus/iamsolo/clip/69611/22000641999',image:'https://img2.sbs.co.kr/img/seditor/VD/2026/12/23/u2340000000000-1280-0.jpg'};
const next={version:1,day:'2026-12-23',checkedAt:'2026-12-23T15:30:00Z',season:35,episode:285,clips:[clip,{...clip,title:'영자와 옥순의 대화',url:clip.url.replace('999','998')}]};
test('current episode uses dedicated scene titles, observed deltas, source photos and checked timecodes',()=>{
 const board=soloBoard(null,feed,null,now);
 assert.equal(board.season,35);assert.equal(board.episode,284);
 assert.ok(board.ideas.length>=7);
 assert.equal(new Set(board.ideas.map(a=>a.title)).size,board.ideas.length);
 assert.match(board.ideas[0].title,/정숙/);
 for(const a of board.ideas){
   assert.ok(a.shots.length>=2);assert.ok(a.steps.length>=3);
   const p=soloText(board,a);
   for(const s of ['나는 솔로 35기','284회',a.title,a.seo,a.shots[0].url,a.shots[0].caption,'본방','예고','사생활'])assert.ok(p.includes(s),s);
   assert.doesNotMatch(p,/홈판 노출 보장|확정 커플/);
   assert.ok(a.shots.every(s=>s.image.startsWith('https://')&&s.url.startsWith('https://')));
 }
 assert.ok(board.ideas.some(i=>i.moments?.some(m=>m.seconds===337)));
 const html=renderToStaticMarkup(React.createElement(SoloPane,{board}));
 for(const t of ['제목만 복사','작성 지시문 복사','사진','방송','35기','284회','+7','<img'])assert.ok(html.includes(t),t);
});
test('new episode cannot inherit first episode images, counts, old timings, malicious links or preview titles',()=>{
 const t=Date.parse('2026-12-24T01:00:00Z');
 const board=soloBoard({...next,clips:[...next.clips,{...clip,url:'https://bad.com/x'},{...clip,title:'36기 예고'},{...clip,image:'javascript:1'}]},feed,null,t);
 assert.equal(board.episode,285);assert.equal(board.ideas.length,2);
 const text=soloText(board,board.ideas[0]);
 assert.match(text,/285회/);assert.ok(text.includes(clip.url));assert.doesNotMatch(text,/284회|3표|javascript:|bad\.com|36기/);
 assert.ok(!board.ideas[0].moments?.length);
 assert.equal(soloBoard(next,feed,null,now).episode,284);
 assert.equal(soloBoard({...next,season:36},null,null,t).season,36);
 const old={...feed.rows[0],title:'나는솔로 35기 영수 영식 저녁 대화',publishedAt:'2026-12-23T11:00:00Z',
    fromAt:'2026-12-23T21:00:00Z',toAt:'2026-12-24T00:00:00Z'};
 const fresh={...old,publishedAt:'2026-12-23T20:00:00Z'};
 const count=row=>soloBoard(next,{rows:[row]},null,t).ideas.find(i=>i.source===clip.url).signals.rises.length;
 assert.equal(count(old),0);
 assert.equal(count({...fresh,title:'나는솔로 35기 영수 영식 첫인상'}),0);
 assert.equal(count({...fresh,title:old.title+' 284회'}),0);
 assert.equal(count(fresh),1);
});
test('stale and missing material does not republish an old cast as today',()=>{
 assert.equal(soloBoard(null,null,null,Date.parse('2027-01-09T00:00:00Z')).ideas.length,0);
 assert.equal(soloBoard(null,null,null,Date.parse('2026-12-14T00:00:00Z')).ideas.length,0);
 assert.equal(soloEpisode.season,35);
});
