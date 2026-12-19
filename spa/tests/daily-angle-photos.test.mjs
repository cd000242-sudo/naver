import test from 'node:test';
import assert from 'node:assert/strict';
import {articleContext,enrichAngles} from '../scripts/angle-context.mjs';
import {isPhotoUrl} from '../src/lib/postPhotoUrl.mjs';

const post={title:'겨울 하객룩 전신 비교',url:'https://blog.naver.com/photo/132'};
const src=n=>'https://postfiles.pstatic.net/MjAyNjEyMTFfMjQ0/MDAxNzk2OTk2NDIwNDk2.'+'X'.repeat(44)+'.'+'Z'.repeat(44)+'.PNG/%EC%82%AC%EC%A7%84_'+n+'.png?type=w966';
const img=(url,attrs='data-width="886" data-height="1185"')=>'<img class="se-image-resource" alt="" src="'+url+'" '+attrs+'>';
const pic=n=>img(src(n).replace('w966','w80_blur'),'data-lazy-src="'+src(n)+'" data-width="886" data-height="1185"');
const para=text=>'<p class="se-text-paragraph"><span>'+text+'</span></p>';
const neutral=para('이어지는 장면입니다.');
const doc=(content,opening=para('허리선과 소매입니다.')+neutral.repeat(2))=>
 '<meta property="og:title" content="'+post.title+'"><meta property="og:url" content="'+post.url+'">'+pic(7)+
 '<div class="se-main-container">'+opening+content+'</div>'+pic(8);
const get=content=>articleContext(post,doc(content));

test('원문 파일명의 쉼표만 허용하고 주소 뒤에 연결한 다른 URL은 차단한다',()=>{
 const url=src(2).replace('_2.png','-18,00-4.png');
 assert.equal(isPhotoUrl(url),true);
 assert.equal(get(img(url)).photos[0].src,url);
 assert.equal(isPhotoUrl(url+',https://example.test/image.png'),false);
});

test('화면에서도 수집기와 같은 공개 사진 주소만 통과시킨다',()=>{
 const url=src(4);
 assert.equal(isPhotoUrl(url),true);
 assert.equal(isPhotoUrl(url.replace('?type=w966','')),true);
 for(const input of [null,42,{},[url],url+' ',url.replace('https','http'),url.replace('.net/','.net.bad/'),
  url.replace('w966','w80_blur'),url.replace('/%EC','/pixel_%EC'),url.replace('/%EC','/%0A%EC'),
  url.replace('/%EC','/a%40b.net_%EC'),url.replace('/%EC','/010%201234%205678_%EC'),url+'#bad',
  url.replace('/%EC','/%ZZ%EC'),url.replace('/%EC','/%252f%EC'),url.replace('.png?', '.svg?')]){
  assert.equal(isPhotoUrl(input),false,String(input));
 }
});

test('큰 원문 사진과 주변 단서는 같은 번호로만 연결하고 흐린 src는 노출하지 않는다',()=>{
 const body=pic(1)+neutral.repeat(3)+para('검은 아가일 스타킹')+img(src(2))+para('개인적인 감상과 구두 이야기')+neutral.repeat(3)+pic(3);
 const c=get(body);
 assert.deepEqual(c.photos,[
  {order:1,src:src(1),labels:[]},{order:2,src:src(2),labels:['아가일','스타킹','구두']},{order:3,src:src(3),labels:[]},
 ]);
 assert.deepEqual(c.visualHints,[{order:2,labels:c.photos[1].labels}]);
 assert.doesNotMatch(JSON.stringify(c),/blur|개인적인|검은|장면입니다/);
 assert.equal(articleContext(post,doc(body).replace(post.url,post.url+'1')),null);
 assert.equal(articleContext(post,doc(body).replace(post.title,'다른 제목')),null);
 assert.equal(articleContext(post,doc(body)+doc(body)),null);
});

test('불분명한 경로·외부 주소·추적 쿼리·작은 사진·숨긴 사진·광고는 공개하지 않는다',()=>{
 const u=src(1);
 for(const bad of [
  'https://postfiles.pstatic.net/path/p.jpg?type=w966',u.replace('.net/','.net.bad/'),u.replace('https:','http:'),
  u.replace('.net/','.net@evil.test/'),u.replace('w966','w80_blur'),u.replace('w966','w120'),u+'#a',u+'&token=private',
  u.replace('/%EC','/%2e%2e/%EC'),u.replace('/%EC','/%2F%EC'),u.replace('/%EC','/%ZZ%EC'),
  u.replace('/%EC','/tracking_%EC'),u.replace('/%EC','/010-1234-5678_%EC'),u.replace('.png?', '.svg?'),
 ])assert.equal(get(img(bad)).photos,undefined,bad);
 for(const attrs of ['hidden','aria-hidden="true"','height="34"','data-width="180" data-height="510"',
  'style="opacity:0"','style="width:1px"','data-lazy-src="https://other.test/bad.png"']){
  assert.equal(get(img(u,attrs)).photos,undefined,attrs);
 }
 for(const content of [
  '<div hidden>'+pic(1)+'</div>','<aside class="se-advertisement">'+pic(1)+'</aside>',
  '<p hidden>'+pic(1)+'</p>','<a href="https://adcr.naver.com/">'+pic(1)+'</a>',
  '<noscript>'+pic(1)+'</noscript>',pic(1).replace('alt=""','alt="광고"'),
  '<img class="se-image-resource" alt="foo src=\''+u+'\'" src="https://evil.test/p.jpg">',
  img(u,'src="https://evil.test/p.jpg"'),img(u,'style="height:90px"'),img(u.replace('?type=w966',''),''),
 ])assert.equal(get(content).photos,undefined,content);
});

test('사진이 중심인 글은 유효한 사진 두 장과 안전한 문단 세 개부터 허용한다',()=>{
 const view=(body,n=3)=>articleContext(post,doc(body,neutral.repeat(n)));
 const found=view(pic(1)+pic(2));
 assert.deepEqual(found.focus,[]);
 assert.equal(found.photos.length,2);
 assert.equal(view(pic(1)+pic(2),2),null);
 assert.equal(view(pic(1)),null);
 assert.equal(view(pic(1)+img(src(1).replace('w966','w800'))),null);
 assert.equal(view(pic(1)+para('제보자 010-1234-5678')+pic(2),2),null);
 assert.equal(view(pic(1)+para('이웃공개 글입니다.')+pic(2)),null);
});

test('본문 첫 사진, 구체적인 단서, 중간과 끝의 사진을 원래 번호대로 최대 여덟 장 선별한다',()=>{
 const body=Array.from({length:22},(_,i)=>pic(i+1)+([2,11,17].includes(i)?para('구두 스타킹'): '')+neutral.repeat(3)).join('');
 const c=get(body);
 const orders=c.photos.map(p=>p.order);
 assert.equal(orders.length,8);
 assert.deepEqual(orders,[...orders].sort((a,b)=>a-b));
 for(const order of [1,3,12,18,22])assert.ok(orders.includes(order),String(orders));
 assert.ok(orders.some(i=>i>=6&&i<=9));
 for(const p of c.photos)assert.equal(p.src,src(p.order));
 const repeated=get(pic(1)+img(src(1))+pic(3)+para('스타킹'));
 assert.deepEqual(repeated.photos.map(p=>p.order),[1,3]);
 assert.deepEqual(repeated.photos[1].labels,['스타킹']);
});

test('기존 공개 본문 한 번만 요청하고 사진이나 추가 페이지는 요청하지 않는다',async()=>{
 const rows=[{...post,publishedAt:'2026-12-19T01:00:00Z',fromAt:'2026-12-19T02:00:00Z',toAt:'2026-12-19T06:40:00Z',metrics:{likes:{from:1,to:4}}}];
 const requests=[];
 const found=await enrichAngles({rows},{now:Date.parse('2026-12-19T07:30:00Z'),request:async(url,options)=>{
  requests.push([url,options.credentials,options.redirect]);
  return new Response(doc(pic(1)),{headers:{'Content-Type':'text/html'}});
 }});
 assert.deepEqual(requests,[['https://blog.naver.com/PostView.naver?blogId=photo&logNo=132','omit','error']]);
 assert.equal(found[0].photos[0].src,src(1));
});

test('민감한 설명은 사진 번호를 유지하되 전송하지 않고 직접 대조한 컷을 우선한다',()=>{
 const pictures=Array.from({length:16},(_,n)=>pic(n+1)).join('');
 const page=doc(pictures.replace('alt=""','alt="개인정보"').replace('alt=""','title="주민번호"'));
 const context=articleContext({...post,preferred:[3,5,9,14]},page);
 assert.deepEqual(context.photos.filter(p=>[1,2,3,5,9,14].includes(p.order)).map(p=>p.order),[3,5,9,14]);
 assert.ok(context.photos.length<=8);
});
test('가로로 긴 원문 표는 유지하되 높이가 낮은 띠 이미지는 제외한다',()=>{
 const photos=get(img(src(3),'data-width="886" data-height="231"')+img(src(4),'data-width="886" data-height="102"')).photos;
 assert.deepEqual(photos.map(p=>p.order),[1]);
});
