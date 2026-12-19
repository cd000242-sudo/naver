import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import {measurePhotos} from '../scripts/photo-metrics.mjs';

const src=n=>'https://postfiles.pstatic.net/MjAyNjEyMTFfMjQ0/MDAxNzk2OTk2NDIwNDk2.'+'X'.repeat(44)+'.'+'Z'.repeat(44)+'.PNG/pic_'+n+'.png?type=w966';
const sample=(id,count=1)=>({url:'https://blog.naver.com/photo/'+id,title:'전신 사진',basis:'body',focus:[],
 photos:Array.from({length:count},(_,i)=>({order:i+1,src:src(id*10+i),labels:i===2?['스타킹']:[]}))});
const pixel=(x,y,rgb=[255,214,10],w=30,h=30)=>({x,y,rgb,w,h});
const pair=color=>[pixel(30,30,color),pixel(270,270,color)];
async function image(blocks,type='png',size=360){
 const data=Buffer.alloc(size*size*3,128);
 for(const {x,y,rgb,w,h} of blocks){
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)data.set(rgb,3*(j*size+i));
 }
 return sharp(data,{raw:{width:size,height:size,channels:3}})[type]().toBuffer();
}
const response=(body,type='png',headers={})=>new Response(body,{headers:{'Content-Type':'image/'+type,...headers}});

test('JPEG·PNG·WebP 픽셀에서 멀리 떨어진 두 색점만 찾아 단어와 구역을 제한한다',async()=>{
 const rows=[
  ['jpeg',[255,214,10],'노란색'],['webp',[238,37,39],'빨간색'],['png',[255,126,10],'주황색'],
  ['png',[50,225,49],'초록색'],['jpeg',[15,210,190],'청록색'],['png',[40,80,242],'파란색'],
  ['png',[157,47,246],'보라색'],['webp',[250,47,169],'분홍색'],
 ];
 const inputs=rows.map((_,i)=>sample(i)),before=structuredClone(inputs);
 const buffers=await Promise.all(rows.map(([type,color])=>image(pair(color),type)));
 const calls=[];
 const results=await measurePhotos(inputs,{request:async(url,options)=>{
  calls.push({url,options});
  const i=inputs.findIndex(p=>p.photos[0].src===url);
  return response(buffers[i],rows[i][0]);
 }});
 assert.deepEqual(inputs,before);
 assert.equal(calls.length,rows.length);
 for(const {options} of calls){
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  assert.ok(options.signal instanceof AbortSignal);
 }
 for(const [i,result] of results.entries()){
  const accent={color:rows[i][2],first:'왼쪽 위',second:'오른쪽 아래'};
  assert.deepEqual(result,{...before[i],photos:[{...before[i].photos[0],accent}]});
 }
});

test('한 덩어리, 가까운 색, 흐린 색, 다른 색, 작은 점과 배경색은 반복 포인트로 만들지 않는다',async()=>{
 const rows=[
  [],[pixel(30,30)],[pixel(75,75),pixel(129,129)],pair([235,219,196]),
  [pixel(30,30),pixel(270,270,[40,80,242])],[pixel(10,10,undefined,4,4),pixel(310,310,undefined,4,4)],
  [pixel(0,0,undefined,360,100),pixel(10,280)],[pixel(30,30,undefined,300,12)],
 ];
 const inputs=rows.map((_,i)=>sample(i));
 const buffers=await Promise.all(rows.map(parts=>image(parts)));
 assert.deepEqual(await measurePhotos(inputs,{request:async url=>response(buffers[inputs.findIndex(p=>p.photos[0].src===url)])}),inputs);
});

test('거의 같은 컷은 글 안에서만 먼저 나온 번호를 유지하며 실패한 후보는 남긴다',async()=>{
 const a=sample(1,4),b=sample(2),first=await image(pair()),similar=await image(pair(),'jpeg');
 const other=await image([pixel(175,15),pixel(170,310)]);
 const out=await measurePhotos([a,b],{request:async url=>{
  if(url===a.photos[1].src)return response(similar,'jpeg');
  if(url===a.photos[2].src)return response(other);
  if(url===a.photos[3].src)throw Error('unavailable');
  return response(first);
 }});
 assert.deepEqual(out[0].photos.map(p=>p.order),[1,3,4]);
 assert.deepEqual(out[0].photos[1].accent,{color:'노란색',first:'가운데 위',second:'가운데 아래'});
 assert.deepEqual(out[0].photos[2],a.photos[3]);
 assert.equal(out[1].photos.length,1);
 assert.deepEqual(out[1].photos[0].accent,out[0].photos[0].accent);
});

test('주소, 콘텐츠 형식, 매직 바이트, 크기, 픽셀 수 및 스트림 한도를 지키며 실패해도 후보 보존',async()=>{
 const good=await image(pair());
 const tooMany=await sharp({create:{width:4000,height:3300,channels:3,background:'yellow'}}).png().toBuffer();
 let cancelled=0,reads=0;
 const stream=new ReadableStream({pull(controller){
  reads++;controller.enqueue(new Uint8Array(600_000));
 },cancel(){cancelled++;}});
 const responses=[
  response(good,'gif'),response(good,'jpeg'),response(good,'png',{'Content-Length':'2200000'}),response(tooMany),
  response(Buffer.from('untrusted')),response(stream),new Response(null,{status:302}),response(good.subarray(0,16)),
 ];
 const rows=responses.map((_,i)=>sample(i));
 rows.push({photos:[{order:2,src:src(1)+'&auth=bad'},{order:3,src:'https://evil.invalid/p.jpg'}]},{focus:[]});
 const calls=[];
 const out=await measurePhotos(rows,{request:async url=>{
  calls.push(url);return responses[rows.findIndex(r=>r.photos?.[0].src===url)];
 }});
 assert.equal(calls.length,responses.length);
 assert.deepEqual(out,rows);
 assert.equal(cancelled,1);
 assert.ok(reads<=5);
});

test('최대 24개 글의 첫 사진부터 순회하고, 6개 이하의 동시 요청과 전체 시간 제한을 지킨다',async()=>{
 const rows=Array.from({length:24},(_,i)=>sample(i,8));
 let pending=0,peak=0;
 const calls=[];
 const out=await measurePhotos(rows,{request:async url=>{
  calls.push(url);pending++;peak=Math.max(peak,pending);
  await new Promise(resolve=>setTimeout(resolve,3));
  pending--;return new Response(null,{status:503});
 }});
 assert.deepEqual(out,rows);
 assert.deepEqual(calls.slice(0,24),rows.map(r=>r.photos[0].src));
 assert.ok(calls.length>24&&calls.length<=96);
 assert.ok(peak>1&&peak<=6);
 const signals=[];
 const start=Date.now();
 const timed=await measurePhotos(rows,{budgetMs:40,request:(_,opt)=>{
  signals.push(opt.signal);return new Promise(()=>{});
 }});
 assert.deepEqual(timed,rows);
 assert.ok(Date.now()-start<1500);
 assert.ok(signals.length&&signals.every(s=>s.aborted));
 assert.deepEqual(await measurePhotos(rows,{budgetMs:0,request:()=>assert.fail('no budget')}),rows);
});

test('원본이 없어진 404·410은 제외하고 일시적 요청 실패에는 링크를 보존한다',async()=>{
 const row=sample(2,3);
 const out=await measurePhotos([row],{request:async url=>new Response(null,{status:[404,503,410][row.photos.findIndex(p=>p.src===url)]})});
 assert.deepEqual(out[0].photos,[row.photos[1]]);
});
