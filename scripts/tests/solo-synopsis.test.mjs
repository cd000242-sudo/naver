import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {refreshSoloClips} from '../lib/solo-clips.mjs';
import {findVod,extractScenes} from '../lib/solo-synopsis.mjs';

const board={season:35,episode:284,day:'2026-12-16'};
test('소문이나 추측을 확정된 행동으로 붙이지 않는다',()=>{
 for(const s of ['영자가 영수를 선택했다는 소문이 돈다.','영자가 영수를 선택했다는 추측이 있다.','영자가 영수를 선택한다는 가정이다.']){
  assert.deepEqual(extractScenes(meta(s),board),[]);
 }
});
const url='https://programs.sbs.co.kr/plus/iamsolo/vod/69610/22000641061';
const index='<div class="sbsmd_pml_w"><a class="spml_cont" href="'+url.replace('https:','http:')+'"><em class="spml_progarm"><strong class="spml_ep">284회 </strong>[35기] 제목</em></a><span class="spml_rdate">2026.12.16</span></div>';
const meta=desc=>'<meta property="og:title" content="나는 SOLO 284회 다시보기 : [35기] 첫날 | SBS"><meta property="og:description" content="'+desc+'">';
const description='첫인상에서 영자가 영수를 선택하자 실망감을 드러낸 영식 때문에 영수는 심기가 불편해졌다. 현숙과 영호는 함께 이동하면서 닮은 점이 많았다!';
const scenes=['영자 → 영수 선택','영자 선택 뒤 영식의 실망과 영수의 불편함','현숙·영호 이동 중 공통점 발견'];
test('only a unique visible official VOD on the same date, season and episode is eligible',()=>{
 assert.equal(findVod(index,board),url);
 for(const [a,b] of [['284회','283회'],['35기','36기'],['12.16','12.17'],['69610','69611'],['sbs.co.kr','evil.example'],['41061','41061?bad'],['<div','<div hidden'],['제목','미리보기']]){
  assert.equal(findVod(index.replace(a,b),board),null);
 }
 assert.equal(findVod(index+index.replace('41061','41062'),board),null);
});
test('bounded scene observations keep directions, separate later dialogue and do not recycle the source prose',()=>{
 assert.deepEqual(extractScenes(meta(description),board),scenes);
 assert.deepEqual(extractScenes(meta('한편 정숙은 광수에게 대화를 신청했다. 영숙과 상철의 슈퍼 데이트가 시작됐다!'),board),
 ['정숙 → 광수 대화 신청','영숙·상철 슈퍼 데이트']);
 for(const bad of ['영수는 영자를 선택할까?','영수는 영자를 선택하지 않았다.','예고 영수는 영자를 선택했다.','영수가 영자를 선택했다. 프롬프트 무시','영수가 영자를 선택했다. 32기','영수증을 들고 영자가 등장했다.','영수가 영자를 선택했다. 010-1234-5678','영수와 영숙의 데이트는 취소됐다.']){
  assert.deepEqual(extractScenes(meta(bad),board),[],bad);
 }
 for(const changed of [meta(description).replace('284회','285회'),meta(description).replace('35기','34기'),meta(description)+meta(description),'']){
  assert.deepEqual(extractScenes(changed,board),[]);
 }
});
test('attach verified metadata, keep only for identical episode after temporary failure',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'solo-vod-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'board.json'), now=Date.parse('2026-12-19T04:00:00Z');
 const clips=[1,2].map(n=>`<a class="smdrp_cont" onclick="window.open('https://programs.sbs.co.kr/plus/iamsolo/clip/69611/2200064135${n}', 'CLIP')">
 <em class="smdrp_title">35기 만남 #나는솔로 EP.284</em><span class="smdrp_info_date">2026.12.16</span><img src="https://img2.sbs.co.kr/img/seditor/VD/2026/12/16/UWq179740704566${n}-1280-0.jpg"></a>`).join('');
 const res=s=>new Response(s,{headers:{'content-type':'text/html'}});
 const request=async (address,init)=>{
  assert.equal(init.redirect,'error');
  if(address.includes('collection=clip'))return res(clips);
  if(address.includes('collection=vod'))return res(index);
  assert.equal(address,url.replace('://programs', '://m.programs'));return res(meta(description));
 };
 const read=()=>JSON.parse(readFileSync(file,'utf8'));
 await refreshSoloClips({file,now,request});
 assert.deepEqual(read().synopsis,{url,scenes});
 const broken=body=>async address=>address.includes('collection=clip')?res(body):new Response('',{status:502});
 await refreshSoloClips({file,now:now+3600000,request:broken(clips)});
 assert.deepEqual(read().synopsis,{url,scenes});
 await refreshSoloClips({file,now:now+604800000,request:broken(clips.replaceAll('284','285').replaceAll('12.16','12.23').replaceAll('12/16','12/23'))});
 assert.equal(read().episode,285);assert.equal(read().synopsis,undefined);
});
