import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const require = createRequire(import.meta.url);
const portalTargets=[];
const documentStub={body:{style:{}},activeElement:null,querySelector:()=>null,addEventListener:()=>{},removeEventListener:()=>{}};
function load(path, hooks) {
 const url = new URL(path, import.meta.url);
 const code = ts.transpileModule(fs.readFileSync(url,'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}}).outputText;
 const output={exports:{}};
 new Function('require','module','exports','document',code)((id)=>{
  if(id==='react'&&hooks)return hooks;
  if(id==='react-dom')return {createPortal:(children,target)=>{portalTargets.push(target);return children;}};
  if(id.endsWith('/siteOps'))return {fetchSiteContent:()=>Promise.resolve(null)};
  if(id==='./StoreStyles')return {default:()=>null};
  if(id.startsWith('.')){for(const ext of ['','.tsx','.ts']){const resolved=new URL(id+ext,url);if(fs.existsSync(resolved)&&fs.statSync(resolved).isFile())return load(resolved);}}
  return require(id);
 },output,output.exports,documentStub);
 return output.exports;
}
const catalog=load('../src/lib/productCatalog.ts');
const product=id=>catalog.PRODUCTS.find(p=>p.id===id);
test('LEWORD monthly is 19,900 including VAT while other published prices remain unchanged',()=>{
 // 2026-10-07 사장님 결정: 월 19,900원 유지 · 1년 199,000원(월 10달 치) · 영구제 판매 중지(가격 칸 없음 → 0 = 안 팜).
 assert.deepEqual(product('leword').prices,{monthly:19900,yearly:199000});
 assert.equal(catalog.productCardAmount(product('leword'),'monthly'),19900);
 assert.equal(catalog.productCardAmount(product('leword'),'yearly'),218900);
 assert.equal(catalog.productCardAmount(product('leword'),'lifetime'),0);
 assert.equal(catalog.productCardAmount(product('naver'),'monthly'),31900);
 assert.equal(catalog.productCardAmount(product('all'),'monthly'),55000);
});
test('mixed checkout charges VAT per product without adding VAT twice to LEWORD monthly',()=>{
 const total=['leword','naver','orbit'].reduce((sum,id)=>sum+catalog.productCardAmount(product(id),'monthly'),0);
 assert.equal(total,94700);
 const patched=catalog.applyStoreOverrides({leword:{prices:{monthly:25000,yearly:150000,lifetime:750000}}});
 assert.equal(catalog.productCardAmount(patched.find(p=>p.id==='leword'),'monthly'),25000);
});
function render(cart=[],payOpen=false,term='monthly'){
 let index=0;const effects=[];
 const hooks={...React,useEffect:fn=>effects.push(fn),useMemo:fn=>fn(),useState:initial=>{const i=index++;return [i===0?term:i===1?cart:i===3?payOpen:typeof initial==='function'?initial():initial,()=>{}];}};
 const Store=load('../src/components/store/ProductStore.tsx',hooks).default;
 let pick;const html=renderToStaticMarkup(React.createElement(Store,{onPick:p=>{pick=p;}}));
 for(const effect of effects)effect();
 return {html,pick};
}
test('store passes the actual card amount and explains automatic card versus manual bank renewal',()=>{
 const {html,pick}=render(['leword','naver'],true);
 assert.equal(pick.amount,48900);assert.equal(pick.amountCard,51800);
 assert.match(html,/19,900/);assert.match(html,/부가세 포함/);
 assert.match(html,/30일마다 자동결제/);assert.match(html,/자동출금 없음/);assert.match(html,/수동 갱신/);
 assert.match(html,/51,800/);
});
test('LEWORD monthly primary price remains monthly instead of only a daily equivalent',()=>{
 const {html}=render();
 const leword=html.slice(html.indexOf('<h3><span aria-hidden="true" style="color:#f0b53f">'));
 assert.match(leword,/<b>19,900<\/b><i>원 \/ 월<\/i>/);
});

test('LEWORD monthly is an independent cart selection in both directions',()=>{
 // The store opens on the one-year term since 2026-11-17, so the monthly rules are checked with the term set to monthly.
 let index=0;const states=['monthly'];
 const hooks={...React,useEffect:()=>{},useMemo:fn=>fn(),useState:initial=>{const at=index++;if(!(at in states))states[at]=typeof initial==='function'?initial():initial;return [states[at],next=>{states[at]=typeof next==='function'?next(states[at]):next;}];}};
 const Store=load('../src/components/store/ProductStore.tsx',hooks).default;
 const buttons=()=>{index=0;const list=[];const walk=node=>{if(!node||typeof node!=='object')return;if(node.type==='button'&&String(node.props.className).startsWith('st-buy'))list.push(node);React.Children.forEach(node.props?.children,walk);};walk(Store({}));return list;};
 buttons()[1].props.onClick();assert.deepEqual(states[1],['naver']);
 buttons()[3].props.onClick();assert.deepEqual(states[1],['leword']);
 buttons()[1].props.onClick();assert.deepEqual(states[1],['naver']);
});
test('monthly subscription checkout requires explicit consent before immediate recurring card charge',()=>{
 const {html}=render(['leword'],true);
 assert.match(html,/type="checkbox"/);assert.match(html,/첫 결제는 즉시/);
 assert.match(html,/href="\/lookup"/);assert.match(html,/19,900원/);
 assert.match(html,/class="st-pay-opt" disabled=""/);
});

test('bank transfer LEWORD order shows 19,900 including VAT and explicitly requires manual renewal',()=>{
 const hooks={...React,useEffect:()=>{},useState:initial=>[typeof initial==='function'?initial():initial,()=>{}],useRef:initial=>({current:initial})};
 const Bank=load('../src/pages/BankOrderPage.tsx',hooks).default;
 const {MemoryRouter}=require('react-router-dom');
 const html=renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:['/bank-order?items=leword&term=monthly']},React.createElement(Bank)));
 assert.match(html,/19,900/);assert.match(html,/합계 \(부가세 포함\)/);
 assert.match(html,/30일 이용 후 수동 갱신/);assert.match(html,/자동출금되지 않습니다/);
});

test('all single monthly cards require explicit, plan-specific consent, while bank and one-time checkout stay independent',()=>{
 const calls=[], states=['monthly',['naver'],undefined,true,'member@example.test'];
 let index=0;
 const hooks={...React,useEffect:()=>{},useMemo:fn=>fn(),useState:initial=>{
  const at=index++;
  if(states[at]===undefined)states[at]=typeof initial==='function'?initial():initial;
  return [states[at],value=>{states[at]=value;}];
 }};
 const Store=load('../src/components/store/ProductStore.tsx',hooks).default;
 function controls(){
  index=0;
  const result={};
  function walk(node){
   if(!node||typeof node!=='object')return;
   if(node.props?.className==='st-pay-opt')result[node.type]=node.props;
   if(node.props?.className==='st-pay-consent')result.label=renderToStaticMarkup(node);
   if(node.props?.type==='checkbox')result.check=node.props;
   React.Children.forEach(node.props?.children,walk);
  }
  walk(Store({onCardPay:(...args)=>calls.push(args)}));
  return result;
 }
 for(const id of ['naver','orbit','all','leword']){
  states[1]=[id];states[3]=true;states[6]=false;
  const fields=controls();
  const amount=catalog.productCardAmount(product(id),'monthly');
  assert.ok(fields.check,id);
  assert.equal(fields.check.checked,false);
  assert.match(fields.label,id==='leword'?/첫 결제는 즉시/:/7일 무료 체험.*7일 후/);
  assert.ok(fields.label.includes(amount.toLocaleString('ko-KR')+'원'));
  assert.match(fields.label,/30일마다/);
  assert.match(fields.label,/href="\/lookup"/);
  assert.ok(fields.a.href.startsWith('/bank-order?items='+id));
  assert.equal(fields.button.disabled,true);
  fields.button.onClick();
  assert.deepEqual(calls,[]);
  fields.check.onChange({target:{checked:true}});
  controls().button.onClick();
  assert.deepEqual(calls.pop(),[states[4],{productId:id+'-monthly',amount,version:id==='leword'?'paid-30d-v1':'trial-7d-30d-v1'}]);
 }
 for(const [cart,term] of [[['naver','orbit'],'monthly'],[['naver'],'yearly']]){
  states[0]=term;states[1]=cart;states[3]=true;states[6]=false;
  const fields=controls();
  assert.equal(fields.check,undefined);
  fields.button.onClick();
  assert.equal(calls.length,1);
  assert.equal(calls.pop()[1],undefined);
 }
});
test('edited email, plan, amount or closing checkout resets recurring consent',()=>{
 const state=['monthly',['naver'],undefined,true,'member@example.test'];
 const deps=[];
 let index, effect;
 const hooks={...React,useMemo:fn=>fn(),useState:initial=>{
  const at=index++;
  if(state[at]===undefined)state[at]=typeof initial==='function'?initial():initial;
  return [state[at],value=>{state[at]=value;}];
 },useEffect:(fn,next)=>{
  const at=effect++;
  if(!deps[at]||next.some((value,i)=>!Object.is(value,deps[at][i])))fn();
  deps[at]=next;
 }};
 const Store=load('../src/components/store/ProductStore.tsx',hooks).default;
 const draw=()=>{index=0;effect=0;Store({});};
 draw();
 for(const change of [
  ()=>{state[4]='other@example.test';},
  ()=>{state[1]=['orbit'];},
  ()=>{state[2]=catalog.applyStoreOverrides({orbit:{prices:{monthly:50000}}});},
  ()=>{state[0]='yearly';},
  ()=>{state[0]='monthly';},
  ()=>{state[3]=false;},
  ()=>{state[3]=true;},
 ]){
  state[6]=true;
  draw();assert.equal(state[6],true);
  change();draw();assert.equal(state[6],false,String(change));
 }
});
test('unchanged cart does not notify the parent on every render',()=>{
 let index=0;const slots=[];let pending=[];let calls=0;
 const changed=(left,right)=>!left||left.length!==right.length||left.some((item,i)=>!Object.is(item,right[i]));
 const hooks={...React,useState:initial=>{const at=index++;if(!(at in slots))slots[at]=typeof initial==='function'?initial():initial;return [slots[at],()=>{}];},useMemo:(fn,deps)=>{const at=index++;if(!slots[at]||changed(slots[at].deps,deps))slots[at]={deps,value:fn()};return slots[at].value;},useEffect:(fn,deps)=>{const at=index++;if(!slots[at]||changed(slots[at].deps,deps)){slots[at]={deps};pending.push(fn);}}};
 const Store=load('../src/components/store/ProductStore.tsx',hooks).default;
 const onPick=()=>calls++;
 for(let i=0;i<3;i++){index=0;pending=[];Store({onPick});for(const effect of pending)effect();}
 assert.equal(calls,1);
});


test('checkout dialog mounts on document body beyond the filtered pricing container',()=>{
 portalTargets.length=0;
 const {html}=render(['leword'],true);
 assert.equal(portalTargets.length,1);
 assert.equal(portalTargets[0],documentStub.body);
 assert.match(html,/class="st st-pay-backdrop"/);
 const styles=fs.readFileSync(new URL('../src/components/store/StoreStyles.tsx',import.meta.url),'utf8');
 assert.match(styles,/max-height: calc\(100dvh - 36px\)/);
 assert.match(styles,/overflow-y: auto/);
});
test('the store opens on the one-year term and marks the bundle body that carries media',()=>{
 const source=fs.readFileSync(new URL('../src/components/store/ProductStore.tsx',import.meta.url),'utf8');
 const Store=load('../src/components/store/ProductStore.tsx',{...React,useLayoutEffect:React.useEffect}).default;
 assert.match(renderToStaticMarkup(React.createElement(Store)),/aria-pressed="true">1년/);
 assert.match(source,/st-has-media/);
});
test('each single product carries a clip whose files exist, and the bundle keeps its own showcase',()=>{
 for(const id of ['naver','orbit','leword']){
  const {clip}=product(id);
  assert.ok(clip,`${id} has a clip`);
  for(const file of [clip.src,clip.poster])assert.ok(fs.existsSync(new URL(`../public${file}`,import.meta.url)),`${file} exists`);
 }
 assert.equal(product('all').clip,undefined);
 const store=fs.readFileSync(new URL('../src/components/store/ProductStore.tsx',import.meta.url),'utf8');
 assert.match(store,/product\.clip\s*\?\s*<InViewClip/);
 const band=fs.readFileSync(new URL('../src/components/products/ProductsExtras.tsx',import.meta.url),'utf8');
 assert.match(band,/useState\(film \? -1 : 0\)/);
});
test('the bundle card says the special event price runs until November and the label is gated by a deadline constant',()=>{
 // 2026-11-17 owner: "올인원카드 특별 이벤트가 11월까지로 표시해주고". Source-level lock, no hooks added to ProductStore.
 const source=fs.readFileSync(new URL('../src/components/store/ProductStore.tsx',import.meta.url),'utf8');
 assert.match(source,/<em className="st-evt">특별 이벤트가 · 11월까지<\/em>/);
 assert.doesNotMatch(source,/<em className="st-evt">특별 이벤트가<\/em>/);
 assert.match(source,/Date\.now\(\) < EVENT_PRICE_UNTIL_MS/);
 const schedule=load('../src/lib/pricingSchedule.ts');
 assert.equal(schedule.EVENT_PRICE_UNTIL_MS,Date.parse('2026-12-01T00:00:00+09:00'));
});
test('the "until November" label renders before 2026-12-01 KST and disappears from that instant on',()=>{
 const realNow=Date.now;
 const labelAt=ms=>{Date.now=()=>ms;try{return render().html.includes('특별 이벤트가 · 11월까지');}finally{Date.now=realNow;}};
 const until=Date.parse('2026-12-01T00:00:00+09:00');
 assert.equal(labelAt(until-1),true);
 assert.equal(labelAt(until),false);
 assert.equal(labelAt(until+86400000),false);
});
test('free trial copy states the verified limits the same way on every page (3 per day, 30 days, what is locked)',()=>{
 // 2026-11-17 owner: "무료 체험 막히는 기능 안내 제대로". Facts: BLN freeTrialPolicy.ts (3/day) + featureLockModal.ts (locks); Orbit auth-utils.ts (3/day, 30 days, blockIfFreeTier list).
 const read=name=>fs.readFileSync(new URL(`../src/pages/${name}`,import.meta.url),'utf8');
 const detail=read('DetailPage.tsx');
 assert.match(detail,/무료 체험에서 못 쓰는 기능이 있나요\?[^\]]*하루 3편[^\]]*연속 발행[^\]]*풀오토 다중계정 발행[^\]]*이미지 생성 스튜디오/);
 const orbit=read('OrbitPage.tsx');
 assert.match(orbit,/무료 체험에서 못 쓰는 기능이 있나요\?[^\]]*하루 3편[^\]]*예약 발행[^\]]*다중계정 발행[^\]]*거미줄 통합글[^\]]*외부유입 글 생성/);
 const pricing=read('PricingPage.tsx');
 assert.doesNotMatch(pricing,/매일 2편 발행 제한/);
 assert.match(pricing,/'30일 동안 하루 3편까지', '연속 발행 · 풀오토 다중계정은 이용권 구매 후'/);
 for(const id of ['naver','orbit']){
  const {limits}=product(id).trial;
  assert.equal(limits[0],'30일 동안 · 하루 3편까지');
  assert.ok(limits.some(line=>/이용권 구매 후/.test(line)),`${id} trial lists what is locked`);
 }
});
