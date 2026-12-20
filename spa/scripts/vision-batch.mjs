import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isPhotoUrl} from '../src/lib/postPhotoUrl.mjs';
import {validFinding,officialShot,cleanLine} from '../src/lib/visionSafety.mjs';
import {BENCHMARK_TOPICS,benchmarkTopic} from '../src/lib/homefeedTopic.mjs';
const list=value=>Array.isArray(value)?value:[];
const root=fileURLToPath(new URL('../../',import.meta.url));
const cache=resolve(root,'data/homefeed-vision.json');

export function eligibleInputs(index,solo){
 const posts=new Map();
 for(const row of list(index?.angleContexts).slice(0,190)){
  if(!/^https:\/\/blog\.naver\.com\/[a-z0-9_-]{1,50}\/[1-9]\d{0,19}$/.test(row?.url)||!cleanLine(row.title,2,240)||row.reviewed===true)continue;
  const photos=list(row.photos).slice(0,8).filter(p=>isPhotoUrl(p?.src)&&Number.isInteger(p.order)&&p.order>0&&p.order<=200);
  if(!photos.length)continue;
  const category=BENCHMARK_TOPICS.includes(row.category)?row.category:benchmarkTopic({title:row.title});
  posts.set(row.url,{url:row.url,title:row.title,category,photos});
 }
 const clips=[];
 if(Number.isInteger(solo?.season)&&solo.season>=1&&solo.season<1000&&/^\d{4}-\d\d-\d\d$/.test(solo.day)){
  for(const clip of list(solo.clips).slice(0,24)){
   if(!officialShot(clip?.url,clip?.image)||!cleanLine(clip.title,2,130)||!clip.image.includes('/'+solo.day.replaceAll('-','/')+'/')||
     /예고|사계|스포|선공개/.test(clip.title))continue;
   clips.push({url:clip.url,title:clip.title,category:'나는 솔로',season:solo.season,photos:[{src:clip.image,order:1}]});
  }
 }
 const out=[...posts.values()];
 // Each topic gets its leading story before second picks. Keep a slot for official clips.
 if(clips.length)out.splice(3,0,clips[0]);
 return [...out,...clips.slice(1)];
}

function match(v,row){
 return v&&row.url===v.source&&row.title===v.original&&row.photos.some(p=>p.src===v.src&&p.order===v.order);
}
function project(v){
 const {source,original,src,order,headline,detail,opening}=v;
 return {source,original,src,order,headline,detail,opening,checked:true};
}
export function currentFindings(saved,inputs){
 const map=new Map(list(saved).slice(0,240).map(v=>[v?.source,v]));
 return inputs.flatMap(row=>{
  const v=map.get(row.url);
  return match(v,row)&&v.checked===true&&validFinding(v)?[project(v)]:[];
 });
}

function key(row){
 return createHash('sha256').update(JSON.stringify([row.url,row.title,row.photos.map(p=>[p.order,p.src])])).digest('hex');
}
// Only rows re-matched to today's public inputs may be written by the publisher.
// A rejected item leaves no original title, URL, photo details or model output in git.
export function forPublication(saved,inputs,now=Date.now()){
 const rows=currentFindings(saved,inputs);
 const known=new Set(inputs.map(key));
 for(const r of list(saved).slice(0,240)){
  if(r?.checked!==false||!known.delete(r.key)||!Number.isSafeInteger(r.until)||r.until<=now||r.until>now+36e5*6)continue;
  rows.push({key:r.key,until:r.until,checked:false});
 }
 return rows.sort((a,b)=>(a.source||a.key).localeCompare(b.source||b.key));
}

export async function batch(inputs,saved,{infer,max=20,ms=1200000,now=Date.now()}){
 const start=Date.now(),keep=new Map(currentFindings(saved,inputs).map(v=>[v.source,v]));
 const backoff=new Map(list(saved).filter(v=>v?.checked===false&&v.until>now&&v.until<=now+36e5*12).map(v=>[v.key,v]));
 let attempts=0,failures=0;
 for(const row of inputs){
  if(keep.has(row.url))continue;
  const old=backoff.get(key(row));
  if(old){keep.set(row.url,old);continue;}
  if(attempts>=max||Date.now()-start>=ms)continue;
  attempts++;
  try{
   const v=await infer(row);
   if(match(v,row)&&validFinding(v)&&v.checked===true)keep.set(row.url,project(v));
   else keep.set(row.url,{key:key(row),checked:false,until:now+36e5*6});
  }catch{failures++;console.warn('사진 분석 실패 · 다음 회차 재시도',row.category);}
 }
 if(attempts>0&&failures===attempts)throw Error('No responses from photo inference');
 return forPublication([...keep.values()],inputs,now);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const index=process.argv.includes('--local')?JSON.parse(readFileSync(resolve(root,'spa/dist/data/reader-daily.json'),'utf8')):
  await fetch('https://leaderspro.kr/data/reader-daily.json',{redirect:'error',signal:AbortSignal.timeout(20000)}).then(r=>{
   if(!r.ok)throw Error('No daily data');
   return r.json();
  });
 const clips=JSON.parse(readFileSync(resolve(root,'spa/public/data/solo-clips.json'),'utf8'));
 const inputs=eligibleInputs(index,clips);
 if(!inputs.some(r=>!r.season))throw Error('Missing article input, keeping previous findings');
 const publish=process.argv.indexOf('--publish');
 if(publish!==-1){
  const approved=forPublication(JSON.parse(readFileSync(process.argv[publish+1],'utf8')),inputs);
  if(approved.length)writeFileSync(cache,JSON.stringify(approved,null,1)+'\n');
  process.exit(0);
 }
 const old=existsSync(cache)?JSON.parse(readFileSync(cache,'utf8')):[];
 const {analyze}=await import('./vision-engine.mjs');
 let attempted=0,accepted=0;
 const result=await batch(inputs,old,{max:process.env.GITHUB_EVENT_NAME==='workflow_dispatch'?4:20,infer:async row=>{
  attempted++;
  const v=await analyze(row,{strict:true});
  if(v)accepted++;
  console.log('사진 대조',attempted,row.category,v?'채택':'보류');
  return v;
 }});
 console.log('후보',inputs.length,'새 분석',attempted,'채택',accepted,'누적',result.filter(r=>r.checked).length);
 if(attempted>0)writeFileSync(cache,JSON.stringify(result,null,1)+'\n');
}
