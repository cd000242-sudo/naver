import test from 'node:test';
import assert from 'node:assert/strict';
import {batch,eligibleInputs,currentFindings,forPublication} from '../scripts/vision-batch.mjs';
const photo='https://postfiles.pstatic.net/MjAyNjEyMTFfMjQ0/MDAxNzk2OTk2NDIwNDk2.'+'X'.repeat(44)+'.'+'Z'.repeat(44)+'.PNG/food.png?type=w966';
const input={title:'겨울 김밥 만들기',url:'https://blog.naver.com/recipe/314',photos:[{src:photo,order:4}],category:'생활'};
const row={source:input.url,original:input.title,order:4,src:photo,headline:'겨울 계란김밥, 당근 옆 노란 네모에 생긴 얇은 선',detail:'김밥 속 계란 안쪽에 여러 겹이 보여요.',opening:'노란 계란 사이에 선이 보입니다.',checked:true};
const solo={season:35,day:'2026-12-16',clips:[{title:'첫인상 선택',url:'https://programs.sbs.co.kr/plus/iamsolo/clip/69611/22000641354',image:'https://img2.sbs.co.kr/img/seditor/VD/2026/12/16/UWq1797407045664-1280-0.jpg'}]};
test('같은 원문과 사진은 재사용하고 교체된 사진에는 예전 제목을 붙이지 않는다',async()=>{
 assert.equal(eligibleInputs({angleContexts:[input,input]},solo).length,2);
 const out=await batch([input],[],{infer:async()=>row});
 assert.deepEqual(currentFindings(out,[input]),[row]);
 assert.deepEqual(currentFindings(out,[{...input,title:'다른 주제'}]),[]);
 assert.deepEqual(currentFindings(out,[{...input,photos:[]}]),[]);
 assert.deepEqual(await batch([input],out,{infer:async()=>assert.fail()}),out);
});
test('실패하면 다음 글도 대조하며 다른 주소를 AI가 끼워 넣을 수 없다',async()=>{
 const fake={...input,url:input.url+'2'};
 const out=await batch([fake,input],[],{infer:async p=>{if(p.url===fake.url)throw Error('busy');return row;}});
 assert.deepEqual(currentFindings(out,[fake,input]),[row]);
 assert.deepEqual(currentFindings(await batch([fake],[],{infer:async()=>row}),[fake]),[]);
});
test('공개 전에 미승인 필드와 입력에서 사라진 행을 빼고 보류 기록에는 원문을 남기지 않는다',async()=>{
 const out=await batch([input],[],{infer:async()=>null});
 assert.equal(out.length,1);assert.ok(!JSON.stringify(out).includes(input.url));
 assert.deepEqual(await batch([input],out,{infer:async()=>assert.fail()}),out);
 assert.deepEqual(forPublication([{...row,extra:'not public'}],[input]),[row]);
 assert.deepEqual(forPublication([{...row,src:'https://example.com'}],[input]),[]);
 assert.deepEqual(forPublication([row],[]),[]);
});
