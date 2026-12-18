import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader,React} from './helpers/load-ts.mjs';

const load=createLoader();
const {selectTen}=load('../../src/lib/dailyTen.ts');
const {DailyList}=load('../../src/components/leword/DailyTen.tsx');
const {sectionImages}=load('../../src/lib/dailySectionImages.ts');
const story=title=>selectTen({homefeedWeek:[{title,day:'2026-12-15',rank:3,url:'https://blog.naver.com/real/12345'}]},null,Date.parse('2026-12-18T08:20:00+09:00'))[0];

test('each outline gets distinct copyable illustration guidance and the same verified reference as the whole prompt',()=>{
 const s=story('하정우 결혼식에서 모두에게 칭찬 쏟아진 고현정 하객룩');
 const items=sectionImages(s);
 assert.deepEqual(items.map(i=>i.heading),s.plan.outline);
 assert.equal(new Set(items.map(i=>i.prompt)).size,3);
 const html=renderToStaticMarkup(React.createElement(DailyList,{items:[s],mode:'feed'}));
 assert.match(html,/소제목별 이미지/);
 assert.equal((html.match(/AI 이미지 문구 복사/g)||[]).length,3);
 for(const i of items){
   assert.ok(s.plan.text.includes(i.prompt)&&s.plan.text.includes(i.caption));
   assert.match(i.prompt,/16:9/);assert.match(i.prompt,/여백/);
   assert.match(i.caption,/AI/);
   assert.doesNotMatch(i.prompt,/고현정|하정우|김태리/);
   assert.ok(html.includes(i.caption));
 }
 assert.match(items[0].ref.link,/mk\.co\.kr/);
 assert.match(items[1].ref.link,/youtube.*t=\d+s/);
 assert.match(items[2].guide,/앉/);
 assert.doesNotMatch(html,/Unsplash|Mixkit/);
});
test('sports footage cannot stand in for a transfer, and unverified matches only offer search',()=>{
 const s=story('KIA 타이거즈 내야 박민, 홍창기 보상선수로 LG 트윈스에 갈까?');
 const items=sectionImages(s);
 assert.match(items[0].ref.link,/sports_photo/);
 assert.match(items[0].guide,/수비/);
 assert.match(items[1].prompt,/기록|포지션/);
 assert.match(items[1].ref.link,/WI_0_gtGWLw&t=17s/);
 assert.match(items[1].ref.label,/00:17/);
 assert.doesNotMatch(items.map(i=>i.prompt).join(' '),/박민|홍창기|KIA/);
 const other=story('LG 트윈스 홍창기 보상선수 KIA 투수를 지명할까?');
 for(const item of sectionImages(other)){
   assert.ok(!item.ref);
   assert.match(item.search,/^https:\/\/search\.naver\.com/);
   assert.doesNotMatch(item.prompt,/박민|홍창기/);
 }
 assert.match(other.plan.text,/검색.*미확인/);
 const pitcher=story('KBO 삼성라이온즈 투수 9년간 이닝 기록');
 assert.ok(sectionImages(pitcher).every(i=>!i.ref&&i.search));
 assert.doesNotMatch(pitcher.plan.text,/unsplash|mixkit/i);
});
test('a different season, a named guest and routine topics keep their own references',()=>{
 const solo=story('나는솔로 35기 직업과 촬영지, 정숙 첫인상 3표');
 assert.doesNotMatch(JSON.stringify(sectionImages(solo)),/uN9KlDop3uo|vjtOQl3LQsg/);
 const other=story('나는솔로 30기 출연진 첫인상 선택');
 assert.ok(sectionImages(other).every(i=>i.search&&!i.ref));
 const car=story('자동차세 연납 12월 고지서');
 assert.match(sectionImages(car)[0].prompt,/고지서|연납/);
 assert.ok(sectionImages(car).every(i=>!i.ref&&!i.search));
 assert.match(car.plan.text,/unsplash/);
});
