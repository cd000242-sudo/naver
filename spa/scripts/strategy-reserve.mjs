import { readFile,writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const within=(date,now)=>{
  const ms=typeof date==='string'?Date.parse(date):NaN;
  return ms<=now && now-ms<7*86400000;
};
const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').filter(k=>['string','boolean','number'].includes(typeof obj?.[k])).map(k=>[k,obj[k]]));
const list=x=>Array.isArray(x)?x:[];
const texts=x=>list(x).filter(s=>typeof s==='string').slice(0,5);

// Keep the original clocks. Recheck each row, article and metric on every build.
export function reserveBoard(data,now) {
  if(!within(data?.generatedAt,now))return null;
  const candidates=list(data.candidates).filter(r=>r?.recommended===true&&within(r.capturedAt,now)&&
    (!r.status||r.status==='review-now')&&typeof r.keyword==='string'&&r.keyword.trim()).slice(0,300).map(r=>({
    ...pick(r,'keyword category recommended capturedAt status'),
    metrics:pick(r.metrics,'query searchVolume documentCount bid measuredAt searchVolumeLt10 manyPosts documentCountMeasured'),
    why:texts(r.why),titles:texts(r.titles).slice(0,1),
    sources:list(r.sources).slice(0,15).map(s=>pick(s,'url title name publishedAt platform')),
  }));
  return candidates.length?{...pick(data,'generatedAt windowDays'),candidates}:null;
}
export function selectBoard(current,backup,now){
  if(current?.status!=='partial'||list(current.candidates).some(r=>r?.recommended===true))return current;
  const verified=reserveBoard(backup,now);
  if(!verified||Date.parse(verified.generatedAt)>Date.parse(current.generatedAt))return current;
  const stamp=new Date(Date.parse(verified.generatedAt)+9*3600000).toISOString().slice(5,16).replace('-','.').replace('T',' ');
  return {...verified,fallbackLabel:'이전 검증 자료 '+stamp+' (한국 시간)'};
}

const file=new URL('./verified-adsense.json',import.meta.url);
export async function readReserve(){
  try{return JSON.parse(await readFile(file,'utf8'));}catch{return null;}
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  const current=reserveBoard(JSON.parse(await readFile('public/data/adsense-benchmarks.json','utf8')),Date.now());
  const saved=await readReserve();
  if(current&&(!saved||Date.parse(current.generatedAt)>Date.parse(saved.generatedAt))){
    await writeFile(file,JSON.stringify(current)+'\n');
  }
}
