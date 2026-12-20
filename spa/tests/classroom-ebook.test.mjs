import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {createLoader,React} from './helpers/load-ts.mjs';

const pdf='homefeed-starter-revised.pdf';

test('전자책 탭에서 홈판 무료입문편 개정판을 결제 없이 직접 내려받는다',()=>{
 const View=createLoader()('../../src/pages/ClassroomPage.tsx').default;
 const html=renderToStaticMarkup(React.createElement(StaticRouter,{location:'/classroom?tab=ebooks'},React.createElement(View)));
 const content=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
 assert.match(content,/홈판\s*무료입문편/);
 assert.match(content,/개정판/);
 assert.doesNotMatch(content,/전자책\s*준비 중|결제하기|구매하기/);
 const links=html.match(/<a\b[^>]*>/g)??[];
 assert.ok(links.some(link=>link.includes('href="/ebooks/'+pdf+'"')&&link.includes('download="홈판_무료입문편_개정판.pdf"')));
});

test('공개 전자책 폴더의 배포 자료는 검증된 개정판 한 부이며 유료판과 강사용 파일을 제외한다',()=>{
 const folder=new URL('../public/ebooks/',import.meta.url);
 const materials=readdirSync(folder,{recursive:true}).filter(name=>/\.(pdf|zip|html?|docx?|hwp[x]?)$/i.test(name));
 assert.deepEqual(materials,[pdf]);
 const file=readFileSync(new URL(pdf,folder));
 assert.equal(createHash('sha256').update(file).digest('hex'),'9bc20db0b7a9a47d5edfb1083539bf314fccf15459dc4e032a164685b172e2db');
});
