import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {createLoader,React} from './helpers/load-ts.mjs';

// Every readable public file is listed on purpose: paid books and teacher files must never slip into this folder.
// The two previews are the free pages of the paid books; the books themselves lie encrypted in paid/ (classroom-paid-ebooks.test.mjs).
const books=[
 {pdf:'naver-blog-starter-2027.pdf',name:'네이버블로그_무료입문서_2027년판.pdf',kind:/네이버 블로그 무료 입문서\s*2027년판/},
 {pdf:'homefeed-starter-revised.pdf',name:'홈판_무료입문편_2027년판.pdf',kind:/홈판 무료입문편\s*2027년판/},
 // Written by another teacher against November 2026 rules, so they must not wear the 2027 badge.
 {pdf:'shopping-shorts-lim.pdf',name:'리더스프로_임성화(부방장)_강사_쇼핑숏츠_전자책.pdf',kind:/쇼핑숏츠 무료 전자책\s*2026년 11월 기준/},
 {pdf:'instagram-affiliate-lim.pdf',name:'리더스프로_임성화(부방장)_강사_인스타그램_페이스북_제휴수익_전자책.pdf',kind:/인스타그램 무료 전자책\s*2026년 11월 기준/},
];
const published={
 'ai-briefing-2027-preview.pdf':'8fc99387eb17c12ae8be3904f615fb8bae1b95a10a1822d1a3904ba516bab81f',
 'homefeed-pro-2027-preview.pdf':'324f0d99a42589c2676af5ec7a680f62595bd6b2cd0e6a8c32c626595ed64f68',
 'homefeed-starter-revised.pdf':'ed5674f5d1224f33232e1bff75347fa7f44c4f6dccd264118a32ec566a3c2394',
 'instagram-affiliate-lim.pdf':'2ea220f80554ceaf04639bf40409a4dfc0ea4be488c2f6ece92e88eb03c241cd',
 'naver-blog-starter-2027-worksheets.pdf':'b22a02c7d592699b1da2d3f1dd7c62765d91c109e1695755b2689e663112e7eb',
 'naver-blog-starter-2027.pdf':'4669a99fabe0679585ef0150bf91d0fdc75db30939fa93d48f52cc6d3a8ba321',
 'shopping-shorts-lim.pdf':'889c77a89e5ab5f4cf68dadbebae707d8241d66831970b78ece0a1d998c0cf21',
};

const View=createLoader()('../../src/pages/ClassroomPage.tsx').default;
const page=location=>renderToStaticMarkup(React.createElement(StaticRouter,{location},React.createElement(View)));
const freeUrl='/classroom?tab=ebooks';

test('전자책은 무료로 시작하고 각 서가 링크와 기존 주소가 선택한 책만 연다',()=>{
 function shelves(location){
  const html=page(location);
  const nav=html.match(/<nav\b[^>]*aria-label="전자책 종류"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(nav);
  return [...nav.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([,attrs,label])=>({
   href:attrs.match(/href="([^"]+)"/)?.[1],
   label:label.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim(),
   current:attrs.includes('aria-current="location"'),
  }));
 }
 const free=shelves(freeUrl);
 assert.deepEqual(free.map(link=>link.label),['무료 전자책 4권','유료 전자책 2권']);
 assert.deepEqual(free.map(link=>link.current),[true,false]);
 assert.equal(free[1].href,freeUrl+'#paid');
 const paid=shelves(free[1].href);
 assert.deepEqual(paid.map(link=>link.current),[false,true]);
 assert.deepEqual(shelves(paid[0].href),free);
 assert.deepEqual(shelves(freeUrl+'#free-books'),free);
});

test('전자책 탭에서 무료 책 네 권을 결제 없이 직접 내려받는다',()=>{
 const html=page(freeUrl);
 const content=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 assert.doesNotMatch(content,/전자책\s*준비 중|개정판/);
 assert.equal(content.match(/리더스프로 임성화\(부방장\) 강사/g)?.length,2);
 // Names from the edition sold elsewhere must not come along.
 assert.doesNotMatch(content,/크몽|대외비/);
 assert.doesNotMatch(html,/id="paid"|결제하기|구매하기|pricing|-preview\.pdf/);
 const links=html.match(/<a\b[^>]*>/g)??[];
 for(const {pdf,name,kind} of books){
  assert.match(content,kind);
  assert.ok(links.some(link=>link.includes('href="/ebooks/'+pdf+'"')&&link.includes('download="'+name+'"')));
 }
 assert.ok(links.some(link=>link.includes('href="/ebooks/naver-blog-starter-2027-prompt.txt"')));
 assert.ok(links.some(link=>link.includes('href="/ebooks/naver-blog-starter-2027-worksheets.pdf"')));
});

test('전자책 탭이 가리키는 파일은 모두 공개 폴더에 있다',()=>{
 const html=page(freeUrl)+page(freeUrl+'#paid');
 const files=[...html.matchAll(/(?:href|src)="\/ebooks\/([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(files).size,14);
 for(const file of files)assert.ok(existsSync(new URL('../public/ebooks/'+file,import.meta.url)),file);
});

test('공개 전자책 폴더에는 검증한 무료 책만 있고 유료판과 강사용 파일은 없다',()=>{
 const folder=new URL('../public/ebooks/',import.meta.url);
 const materials=readdirSync(folder,{recursive:true}).filter(name=>/\.(pdf|zip|html?|docx?|hwp[x]?)$/i.test(name));
 assert.deepEqual(materials.sort(),Object.keys(published));
 for(const [name,hash] of Object.entries(published)){
  assert.equal(createHash('sha256').update(readFileSync(new URL(name,folder))).digest('hex'),hash,name);
 }
});
