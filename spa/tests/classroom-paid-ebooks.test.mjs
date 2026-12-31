import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createCipheriv,randomBytes} from 'node:crypto';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {createLoader,fakeBrowser,React,restoreBrowser} from './helpers/load-ts.mjs';
import {EBOOK_SHELF_HREF,purchaseGuide} from '../src/lib/purchaseGuide.mjs';

const folder=new URL('../public/ebooks/paid/',import.meta.url);
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const session={userId:'reader',role:'licensed',nickname:'독자',communityToken:'token-1',hasPassword:true};

test('유료 책은 잠긴 파일로만 올라가 있고, 목록의 파일이 모두 있다',()=>{
 const {paidBooks}=createLoader()('../../src/lib/paidEbooks.ts');
 const listed=paidBooks.flatMap(book=>[...book.chapters,...book.extras]).map(file=>file.file+'.bin').sort();
 assert.equal(new Set(listed).size,13);
 assert.deepEqual(readdirSync(folder).sort(),listed);
 for(const name of listed){
  const bytes=readFileSync(new URL(name,folder));
  assert.ok(statSync(new URL(name,folder)).size>4000,name);
  const head=bytes.subarray(0,8).toString('latin1');
  assert.ok(!head.startsWith('%PDF')&&!head.startsWith('PK'),name+' 이 잠기지 않았다');
  // Encrypted bytes are spread evenly; a readable PDF, zip or text is not.
  const seen=new Set(bytes.subarray(12,4012)).size;
  assert.ok(seen>250,name+' '+seen);
  assert.equal(bytes.includes(Buffer.from('/Type /Page')),false,name);
  assert.equal(bytes.includes(Buffer.from('지시문')),false,name);
 }
});

test('맞는 열쇠로만 열린다 — 파일 모양은 IV 12 + 본문 + 꼬리표 16',async()=>{
 const {decryptBook}=createLoader()('../../src/lib/ebookShelf.ts');
 const key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 const sealed=Buffer.concat([iv,cipher.update('책 내용'),cipher.final(),cipher.getAuthTag()]);
 const buffer=sealed.buffer.slice(sealed.byteOffset,sealed.byteOffset+sealed.length);
 assert.equal(Buffer.from(await decryptBook(buffer,key.toString('base64'))).toString(),'책 내용');
 await assert.rejects(decryptBook(buffer,randomBytes(32).toString('base64')));
});

test('책장 — 로그인 전에는 서버를 부르지 않고, 열린 책에만 열쇠가 있다',async()=>{
 try{
  const guest=fakeBrowser();
  assert.deepEqual(await createLoader()('../../src/lib/ebookShelf.ts').loadShelf(),{kind:'guest'});
  assert.equal(guest.calls.length,0);
  const answer={ok:true,books:[{id:'ebookhome',open:true,via:'book',key:'K'},{id:'ebookai',open:false,code:'NO_LICENSE',message:'닫힘',key:'새면 안 됨'},{id:'other',open:true,key:'x'}]};
  const member=fakeBrowser({'ebook-shelf':answer});
  member.store.set('leaderspro.community.session.v1',JSON.stringify(session));
  const load=createLoader();
  assert.deepEqual(await load('../../src/lib/ebookShelf.ts').loadShelf(),{kind:'ready',books:[{id:'ebookhome',open:true,key:'K'},{id:'ebookai',open:false,code:'NO_LICENSE',message:'닫힘'}]});
  assert.equal(member.calls[0].communityToken,'token-1');
  assert.doesNotMatch(member.storedText(),/"key"|새면/);
  const gone=fakeBrowser({'ebook-shelf':{ok:false,code:'SESSION_INVALID',message:'만료'}});
  gone.store.set('leaderspro.community.session.v1',JSON.stringify(session));
  assert.deepEqual(await createLoader()('../../src/lib/ebookShelf.ts').loadShelf(),{kind:'guest'});
 }finally{restoreBrowser();}
});

test('로그인 전 화면 — 로그인 · 구매 · 맛보기가 보이고 여는 단추와 잠긴 파일 주소는 없다',()=>{
 const View=createLoader()('../../src/pages/ClassroomPage.tsx').default;
 const paid=renderToStaticMarkup(React.createElement(StaticRouter,{location:EBOOK_SHELF_HREF},React.createElement(View)));
 assert.match(paid,/id="paid"/);
 assert.doesNotMatch(paid,/무료 PDF 다운로드|starter-revised\.pdf|starter-2027\.pdf/);
 assert.match(paid,/홈판 실전편/);assert.match(paid,/AI 브리핑 완성편/);
 assert.match(paid,/href="\/login\?next=[^"]*paid"/);
 assert.equal((paid.match(/href="\/pricing#ebooks"/g)||[]).length,2);
 assert.equal((paid.match(/맛보기 6쪽 읽기/g)||[]).length,2);
 assert.doesNotMatch(paid,/ebooks\/paid|내려받기|>열기</);
 assert.match(paid,/무료 체험 기간 제외/);
});

test('로그인해도 무료 서가에서는 유료 책 권한을 요청하지 않는다',async()=>{
 try{
  const browser=fakeBrowser({'ebook-shelf':{ok:true,books:[]}});
  browser.store.set('leaderspro.community.session.v1',JSON.stringify(session));
  const effects=[];
  const Books=createLoader({...React,useEffect:effect=>effects.push(effect)})('../../src/components/classroom/Books.tsx').default;
  async function visit(location){
   renderToStaticMarkup(React.createElement(StaticRouter,{location},React.createElement(Books)));
   const cleanups=effects.splice(0).map(effect=>effect());
   await new Promise(resolve=>setImmediate(resolve));
   for(const cleanup of cleanups)cleanup?.();
  }
  await visit('/classroom?tab=ebooks');
  assert.deepEqual(browser.actions(),[]);
  await visit(EBOOK_SHELF_HREF);
  assert.deepEqual(browser.actions(),['ebook-shelf']);
 }finally{restoreBrowser();}
});

test('구매 목록 — 앱 상점과 따로사기 합계에는 섞이지 않고, 값과 카드 금액이 서버와 같다',()=>{
 const load=createLoader();
 const catalog=load('../../src/lib/productCatalog.ts');
 const {paidBooks}=load('../../src/lib/paidEbooks.ts');
 assert.deepEqual(catalog.sellableProducts().map(p=>p.id),['naver','orbit','leword','all']);
 assert.equal(catalog.individualTotal('lifetime'),3500000);
 const books=catalog.ebookProducts();
 assert.deepEqual(books.map(p=>[p.id,p.licensePlatform,p.prices.lifetime,catalog.productCardAmount(p,'lifetime'),catalog.termLabelOf(p,'lifetime')]),
  [['ebookhome','EBOOK_HOME',39000,42900,'평생 소장'],['ebookai','EBOOK_AI',29000,31900,'평생 소장']]);
 assert.deepEqual(books.map(p=>p.id),paidBooks.map(b=>b.id));
 // The admin price wins, "off" takes a book off the page, and neither turns it into a store card.
 const changed=catalog.applyStoreOverrides({ebookhome:{prices:{lifetime:45000}},ebookai:{status:'off'}});
 assert.deepEqual(catalog.ebookProducts(changed).map(p=>[p.id,p.prices.lifetime]),[['ebookhome',45000]]);
 assert.equal(catalog.sellableProducts(changed).length,4);
 assert.ok(catalog.PRODUCTS.find(p=>p.id==='all').features.includes('유료 전자책 2권'));
});

test('구매하기 화면 — 두 권의 값 · 카드 금액 · 맛보기가 보인다',()=>{
 const Offer=createLoader()('../../src/components/store/EbookOffer.tsx').default;
 const html=renderToStaticMarkup(React.createElement(StaticRouter,{location:'/pricing'},React.createElement(Offer)));
 const text=html.replace(/<[^>]+>/g,'');
 for(const words of ['39,000원','42,900원','29,000원','31,900원'])assert.ok(text.includes(words),words);
 assert.match(html,/id="ebooks"/);
 assert.match(html,/homefeed-pro-2027-preview\.pdf/);
 assert.match(read('../src/pages/PricingPage.tsx'),/<EbookOffer catalog=/);
});

test('산 뒤 안내 — 책은 설치 파일이 아니라 강의실로 보낸다',()=>{
 for(const label of ['Leaders Pro 전자책 홈판 실전편 평생 소장','전자책 AI 브리핑 완성편 평생 소장']){
  const guide=purchaseGuide(label);
  assert.equal(guide.ebook,true);
  assert.equal(guide.downloadHref,EBOOK_SHELF_HREF);
  assert.doesNotMatch(guide.usage,/설치|앱/);
 }
 assert.equal(purchaseGuide('LEWORD 1년').ebook,false);
 assert.equal(purchaseGuide('All in one 1년').ids[0],'all');
});

function successPage(productId,result){
 const source=read('../../payment-page/success.html').match(/<script>([\s\S]*?)<\/script>/)[1];
 const nodes=new Map();
 const node=id=>{
  if(!nodes.has(id)){const names=new Set();nodes.set(id,{textContent:'',style:{},href:'',names,classList:{add:n=>names.add(n),remove:n=>names.delete(n)},remove(){}});}
  return nodes.get(id);
 };
 const context=vm.createContext({URLSearchParams,encodeURIComponent,console,setTimeout,clearTimeout,
  window:{location:{search:'?'+new URLSearchParams({paymentKey:'pk',orderId:'LP-1-A',amount:'42900',productId,email:'reader@example.test'})}},
  localStorage:{getItem:()=>null,setItem(){}},
  document:{title:'',getElementById:node,querySelector:node,createElement:()=>({remove(){}}),addEventListener(){},head:{appendChild(script){
   queueMicrotask(()=>context.window[new URL(script.src).searchParams.get('callback')](result));}}}});
 vm.runInContext(source,context);
 context.autoSendEmail=()=>{};
 return {run:()=>context.main(),node};
}
test('카드 결제 완료 화면 — 책은 강의실로, 앱 다운로드 비밀번호와 앱 단톡방은 숨긴다',async()=>{
 const one=successPage('ebookhome-lifetime',{ok:true,code:'LP-BOOK-1',product:'전자책 홈판 실전편 평생 소장'});
 await one.run();
 assert.equal(one.node('license-code').textContent,'LP-BOOK-1');
 assert.equal(one.node('download-link').href,'/classroom?tab=ebooks#paid');
 for(const id of ['download-password','pro-room-link'])assert.ok(one.node(id).names.has('hidden'),id);
 assert.match(one.node('license-usage').textContent,/강의실/);
 const two=successPage('ebookhome+ebookai-lifetime',{ok:true,code:'LP-A, LP-B',product:'x'});
 await two.run();
 assert.equal(two.node('license-code').textContent,'전자책 홈판 실전편  LP-A\n전자책 AI 브리핑 완성편  LP-B');
 assert.doesNotMatch(two.node('license-usage').textContent,/앱의/);
 const app=successPage('all-yearly',{ok:true,code:'LP-APP',product:'All in one 1년'});
 await app.run();
 assert.ok(!app.node('pro-room-link').names.has('hidden'));
});

test('책 이름과 번호가 서버 · 완료 화면 · 안내에서 같다',()=>{
 const {PRODUCTS}=createLoader()('../../src/lib/productCatalog.ts');
 const done=read('../../payment-page/success.html');
 for(const book of PRODUCTS.filter(p=>p.kind==='ebook')){
  assert.ok(done.includes(book.id+": '"+book.name+"'"),book.name);
  assert.deepEqual(purchaseGuide(book.name).ids,[book.id]);
 }
});
