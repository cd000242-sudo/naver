import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {parseBriefing} from './lib/briefing-parse.mjs';
import {discover,runBatch} from './lib/briefing-board.mjs';
import {discoverMore} from './lib/citation-discovery.mjs';
import {inspectBody} from './lib/citation-body.mjs';
import {attachBodies} from './lib/citation-enrich.mjs';

const path=file=>fileURLToPath(new URL('../spa/public/data/'+file,import.meta.url));
const load=file=>JSON.parse(readFileSync(path(file),'utf8'));
const key='ai-briefing.json';

export async function refreshBriefing(bootstrap=false){
 const now=Date.now(),preemption=load('preemption-board.json');
 const prior=existsSync(path(key))?load(key):null;
 const seeds=discoverMore(preemption,load('today-picks.json'),now,discover(preemption,now),160,prior?.rows);
 if(prior?.rows?.length>seeds.length*1.25)throw new Error('비정상적인 후보 감소');
 const stop=now+(bootstrap?1000000:86000);
 let blocked=false;
 async function read(keyword){
  if(blocked||Date.now()>stop)return null;
  await wait(1050);
  const res=await fetch('https://search.naver.com/search.naver?where=nexearch&query='+encodeURIComponent(keyword),
    {signal:AbortSignal.timeout(8000),redirect:'error'});
  if([429,403].includes(res.status))blocked=true;
  if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))return {status:'unknown'};
  const buf=[];let length=0;
  for await(const chunk of res.body){
   length+=chunk.length;
   if(length>8000000)return {status:'unknown'};
   buf.push(chunk);
  }
  const parsed=parseBriefing(Buffer.concat(buf).toString());
  if(bootstrap)console.log(keyword,parsed.status,parsed.sources.length);
  return parsed;
 }
 const base=await runBatch(seeds,prior,now,read,bootstrap?160:16);
 if(!base)return;
 const rows=await attachBodies(base.rows,prior?.rows??[],async(url,keyword)=>{
  if(Date.now()>stop||blocked)throw Object.assign(Error('collection paused'),{code:'BLOCKED'});
  await wait(900);
  return inspectBody(url,keyword);
 },now,bootstrap?400:18);
 const board={...base,rows};
 const ready=board.rows.filter(r=>r.checkedAt);
 if(!ready.length)throw new Error('AI 브리핑 공개 검색 결과 미확인');
 writeFileSync(path(key)+'.tmp',JSON.stringify(board,null,1)+'\n');
 renameSync(path(key)+'.tmp',path(key));
 console.log('AI 브리핑 검색어',ready.length,'출처 확인',ready.filter(r=>r.sources.length).length,'점검 필요',ready.filter(r=>r.failedAt).length);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await refreshBriefing(process.argv.includes('--initial'));
