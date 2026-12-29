import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {StaticRouter} from 'react-router-dom/server.js';
import {React,createLoader} from './helpers/load-ts.mjs';
const load=createLoader();
const {LdbOffer,LdbShowcase}=load('../../src/components/products/LdbOffer.tsx');
const Page=load('../../src/pages/LdbWorkerPage.tsx').default;
const {applyStoreOverrides,sellableProducts}=load('../../src/lib/productCatalog.ts');
const render=(comp,props)=>renderToStaticMarkup(React.createElement(StaticRouter,{location:'/ldb-worker'},React.createElement(comp,props)));
test('올인원에서만 1년 이상 요금 표시, 워커 단독 결제는 만들지 않는다',()=>{
 const html=render(LdbOffer,{});
 for(const s of ['1년 이상','1개월','미포함','올인원','영구제','부가세 별도','500,000','2,000,000'])assert.ok(html.includes(s),s);
 assert.ok(!html.includes('>50,000원'));assert.doesNotMatch(html,/장바구니|결제하기|담기/);
 assert.ok(!sellableProducts().some(p=>p.id.startsWith('ldb')));
});
test('관리자 설정 변경, 판매 중지, 유효하지 않은 기간 금액을 따라간다',()=>{
 const show=(all)=>render(LdbOffer,{catalog:applyStoreOverrides({all})});
 assert.match(show({prices:{yearly:490000}}),/490,000/);
 assert.doesNotMatch(show({status:'off'}),/500,000|2,000,000/);
 assert.doesNotMatch(show({prices:{yearly:-3,lifetime:0}}),/-3원|>0원/);
});
test('제품 소개와 상세는 이용 조건과 예시를 제공하고 설치·구매를 유도하지 않는다',()=>{
 const detail=render(Page,{});
 for(const s of ['LDB 워커','Chrome','쇼츠','카드뉴스','캡션','1년 이상','/ldb-worker-privacy/','원고','사용 예시'])assert.ok(detail.includes(s),s);
 assert.doesNotMatch(detail,/href="\/(?:bank-order|pricing|download)|무료 체험하기|결제하기/);
 assert.match(render(LdbShowcase,{}),/href="\/ldb-worker"/);
 for(const [page,part] of [['PricingPage','<LdbStoreCard'],['ProductsPage','<LdbOffer']])assert.ok(readFileSync(new URL('../src/pages/'+page+'.tsx',import.meta.url),'utf8').includes(part),page);
});
