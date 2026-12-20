// Resolve only published benchmark URLs. The list contains no account results or raw Advisor data.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {storyContext} from './daily-context.mjs';
import {recapture} from './measure-daily.mjs';
import {readReactions} from '../../scripts/homefeed-reactions.mjs';
const script=fileURLToPath(import.meta.url);
const root=resolve(dirname(script),'../..');
const dayMs=86400000;
const dayOf=ms=>new Date(ms+9*3600000).toISOString().slice(0,10);
const array=value=>Array.isArray(value)?value:[];
function canonical(url){
 const p=typeof url==='string' && /^https?:\/\/(?:m\.)?blog\.naver\.com\/([a-z0-9_-]{1,50})\/([1-9]\d{0,19})\/?$/i.exec(url);
 return p?'https://blog.naver.com/'+p[1].toLowerCase()+'/'+p[2]:null;
}
export function rankKey(url){
 const key=canonical(url);
 return key?createHash('sha256').update(key).digest('hex'):null;
}
export function publicMatches(keys,ledger,now){
 const today=dayOf(now),first=dayOf(now-7*dayMs);
 const valid=new Map(),seats=new Set();
 for (const k of array(keys)){
  if(!k||!Number.isInteger(k.rank)||k.rank<1||k.rank>20||!/^[0-9a-f]{64}$/.test(k.hash)||
     typeof k.day!=='string'||k.day<first||k.day>=today||!Number.isFinite(Date.parse(k.day))||
     new Date(k.day).toISOString().slice(0,10)!==k.day)continue;
  const position=k.day+'/'+k.rank;
  if(seats.has(position))continue;
  seats.add(position);
  if(!valid.has(k.hash)||valid.get(k.hash).day<k.day)valid.set(k.hash,k);
 }
 const hits=new Map();
 for(const item of ledger){
  if(item?.k!=='seen'||typeof item.ti!=='string'||item.ti.length>240||
     /@|01[016789][ .-]?\d{3,4}[ .-]?\d{4}|[\u0000-\u001f\u202a-\u202e]|<\/?[a-z!]|https?:\/\/|javascript:/i.test(item.ti))continue;
  const url=canonical(item.u),match=valid.get(rankKey(url));
  if(!match||!item.ti.trim())continue;
  const published=Date.parse(item.p),seen=Date.parse(item.t);
  if(!(published<=seen&&seen<=now)||dayOf(published)>match.day)continue;
  hits.set(url,{url,title:item.ti.trim(),day:match.day,rank:match.rank});
 }
 return [...hits.values()].sort((a,b)=>b.day.localeCompare(a.day)||a.rank-b.rank).slice(0,140);
}
function* publicLedger(){
 const dir=join(root,'data/homefeed-ledger');
 if(!existsSync(dir))return;
 for(const file of readdirSync(dir).filter(f=>/^\d{4}-\d\d-\d\d\.jsonl$/.test(f)).sort().slice(-12)){
  for(const line of readFileSync(join(dir,file),'utf8').split('\n')){
   if(!line.trim())continue;
   try{yield JSON.parse(line)}catch{console.warn('원문 기록 한 행을 읽지 못했습니다.')}
  }
 }
}
export function buildDaily(now=Date.now(),extra=[]){
 const read=rel=>existsSync(join(root,rel))?JSON.parse(readFileSync(join(root,rel),'utf8')):{};
 const board=read('spa/public/data/homefeed-benchmarks.json');
 const keys=[...array(board.publicRankKeys),
             ...array(read('data/homefeed-rank-keys.json').publicRankKeys)];
 const growth=readReactions({root,now,extra});
 const homefeedWeek=publicMatches(keys,publicLedger(),now);
 const context=storyContext(board.candidates,[...growth.rows,...homefeedWeek],read('spa/public/data/today-picks.json'),read('spa/public/data/keyword-enrich.json'),now);
 return {...growth,homefeedWeek,...context};
}
if(process.argv[1] && resolve(process.argv[1])===script){
 const out=join(root,'spa/dist/data/reader-daily.json');
 let extra=[];
 const recheck=(process.env.GITHUB_EVENT_NAME && process.env.GITHUB_REF==='refs/heads/main' && process.env.GITHUB_REPOSITORY==='cd000242-sudo/naver' && process.env.GITHUB_WORKFLOW==='Deploy Website to GitHub Pages') || process.argv.includes('--recheck');
 if(recheck){
  const read=rel=>existsSync(join(root,rel))?JSON.parse(readFileSync(join(root,rel),'utf8')):{};
  const sources=array(read('spa/public/data/homefeed-benchmarks.json').candidates).flatMap(c=>array(c?.sources));
  extra=await recapture(sources,array(read('data/homefeed-benchmark-state.json').observations));
  console.log('공개 공감 재측정',extra.length,'건');
 }
 const index=buildDaily(Date.now(),extra);
 if(recheck){
  try{
   const {enrichAngles}=await import('./angle-context.mjs');
   index.angleContexts=await enrichAngles(index,{limit:180,budgetMs:22000});
   console.log('공개 본문 단서 대조 완료 · '+index.angleContexts.length+'건');
  }catch{
   index.angleContexts=[];
   console.warn('공개 본문 단서 수집 불가 · 기존 순위와 관측 자료만 반영합니다.');
  }
  if(index.angleContexts.length){
   try{
    const {measurePhotos}=await import('./photo-metrics.mjs');
    index.angleContexts=await measurePhotos(index.angleContexts);
    console.log('사진 색상 단서 · '+index.angleContexts.flatMap(c=>c.photos??[]).filter(p=>p.accent).length+'장');
   }catch{
    console.warn('사진 분석 실패 · 수집한 원문과 사진 후보를 유지합니다.');
   }
  }
 }
 const cachePath=join(root,'data/homefeed-vision.json');
 if(existsSync(cachePath)){
  const {eligibleInputs,currentFindings}=await import('./vision-batch.mjs');
  const clips=JSON.parse(readFileSync(join(root,'spa/public/data/solo-clips.json'),'utf8'));
  index.vision=currentFindings(JSON.parse(readFileSync(cachePath,'utf8')),eligibleInputs(index,clips));
  console.log('원문과 사진이 일치하는 AI 근거 · '+index.vision.length+'건');
 }
 mkdirSync(dirname(out),{recursive:true});
 writeFileSync(out,JSON.stringify(index)+'\n');
 console.log('공개 원문 대조 완료 · 홈판 일치 '+index.homefeedWeek.length+'건 · 반응 증가 '+index.rows.length+'건');
}
