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
 'ai-briefing-2027-preview.pdf':'29edc6080ed332ddad4b96d7631e7903cdd721247e0351c674624ccd29c7964e',
 'homefeed-pro-2027-preview.pdf':'6810512b877ee8af92e7bcd0abb642f4290b09815ebc9a44652092eb29bdd876',
 'homefeed-starter-revised.pdf':'ed5674f5d1224f33232e1bff75347fa7f44c4f6dccd264118a32ec566a3c2394',
 'instagram-affiliate-lim.pdf':'2ea220f80554ceaf04639bf40409a4dfc0ea4be488c2f6ece92e88eb03c241cd',
 'naver-blog-starter-2027-worksheets.pdf':'b22a02c7d592699b1da2d3f1dd7c62765d91c109e1695755b2689e663112e7eb',
 'naver-blog-starter-2027.pdf':'4669a99fabe0679585ef0150bf91d0fdc75db30939fa93d48f52cc6d3a8ba321',
 'shopping-shorts-lim.pdf':'889c77a89e5ab5f4cf68dadbebae707d8241d66831970b78ece0a1d998c0cf21',
};

test('전자책 탭에서 무료 책 네 권을 결제 없이 직접 내려받는다',()=>{
 const View=createLoader()('../../src/pages/ClassroomPage.tsx').default;
 const html=renderToStaticMarkup(React.createElement(StaticRouter,{location:'/classroom?tab=ebooks'},React.createElement(View)));
 const content=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 assert.doesNotMatch(content,/전자책\s*준비 중|개정판/);
 // Buying belongs to the paid shelf below; nothing above it may ask for money.
 const freeShelf=html.slice(0,html.indexOf('id="paid"'));
 assert.ok(freeShelf.length>1000);
 const freeText=freeShelf.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 assert.match(freeText,/무료 책 4권/);
 assert.equal(freeText.match(/리더스프로 임성화\(부방장\) 강사/g)?.length,2);
 // Names from the edition sold elsewhere must not come along.
 assert.doesNotMatch(freeText,/크몽|대외비/);
 assert.doesNotMatch(freeShelf,/결제하기|구매하기|pricing/);
 const links=html.match(/<a\b[^>]*>/g)??[];
 for(const {pdf,name,kind} of books){
  assert.match(content,kind);
  assert.ok(links.some(link=>link.includes('href="/ebooks/'+pdf+'"')&&link.includes('download="'+name+'"')));
 }
 assert.ok(links.some(link=>link.includes('href="/ebooks/naver-blog-starter-2027-prompt.txt"')));
 assert.ok(links.some(link=>link.includes('href="/ebooks/naver-blog-starter-2027-worksheets.pdf"')));
});

test('전자책 탭이 가리키는 파일은 모두 공개 폴더에 있다',()=>{
 const View=createLoader()('../../src/pages/ClassroomPage.tsx').default;
 const html=renderToStaticMarkup(React.createElement(StaticRouter,{location:'/classroom?tab=ebooks'},React.createElement(View)));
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
