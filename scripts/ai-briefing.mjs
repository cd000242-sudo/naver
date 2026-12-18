import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {parseBriefing} from './lib/briefing-parse.mjs';
import {citationPool,TOPICS} from './lib/citation-pool.mjs';
import {rotateCitations} from './lib/citation-rotation.mjs';
import {inspectBody} from './lib/citation-body.mjs';
import {attachBodies} from './lib/citation-enrich.mjs';

const path=file=>fileURLToPath(new URL('../spa/public/data/'+file,import.meta.url));
const load=file=>JSON.parse(readFileSync(path(file),'utf8'));
const key='ai-briefing.json';

export async function collectBriefing({seeds,topics,prior,clock=Date.now,pause=wait,request=fetch,inspect=inspectBody,verbose=false}){
 const now=clock(),stop=now+112000;
 let blocked=false;
 async function read(keyword){
  if(blocked||clock()>stop)return null;
  await pause(1050);
  const res=await request('https://search.naver.com/search.naver?where=nexearch&query='+encodeURIComponent(keyword),
    {signal:AbortSignal.timeout(8000),redirect:'error'});
  if([429,403].includes(res.status))blocked=true;
  if(!res.ok||!res.headers.get('content-type')?.includes('text/html')){
   await res.body?.cancel().catch(()=>{});
   return {status:'unknown'};
  }
  const buf=[];let length=0;
  for await(const chunk of res.body){
   length+=chunk.length;
   if(length>8000000)return {status:'unknown'};
   buf.push(chunk);
  }
  const html=Buffer.concat(buf).toString();
  if(/비정상적인\s*접근|자동입력\s*방지|접근이\s*제한/.test(html))blocked=true;
  const parsed=parseBriefing(html);
  if(verbose)console.log(keyword,parsed.status,parsed.sources.length);
  return parsed;
 }
 const base=await rotateCitations(seeds,prior,now,read,{topics,clock});
 if(!base)return null;
 const rows=await attachBodies(base.rows,prior?.rows??[],async(url,keyword)=>{
  if(clock()>stop||blocked)throw Object.assign(Error('collection paused'),{code:'BLOCKED'});
  await pause(900);
  return inspect(url,keyword);
 },clock(),24);
 return {...base,rows};
}

export async function refreshBriefing(verbose=false){
 const prior=existsSync(path(key))?load(key):null;
 const seeds=citationPool(load('preemption-board.json'),load('today-picks.json'),Date.now());
 const board=await collectBriefing({seeds,topics:TOPICS,prior,verbose});
 if(!board)return;
 const complete=TOPICS.filter(t=>board.rows.filter(r=>r.topic===t).length>=10).length;
 writeFileSync(path(key)+'.tmp',JSON.stringify(board,null,1)+'\n');
 renameSync(path(key)+'.tmp',path(key));
 console.log('AI 브리핑 블로그 인용 검색어',board.rows.length,'10개 이상 확보한 분야',complete,'/',TOPICS.length);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await refreshBriefing(process.argv.includes('--initial'));
