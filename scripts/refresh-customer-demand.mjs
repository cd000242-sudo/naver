import { readFile, writeFile, rename } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { industries } from './lib/needs-seeds.mjs';
import { runBatch } from './lib/needs-demand.mjs';
import { queryAutocomplete, queryKin, queryVolume } from './lib/needs-fetch.mjs';

const destination = new URL('../spa/public/data/customer-demand.json', import.meta.url);
const temp = new URL('./customer-demand.next',destination);
const previous = await readFile(destination,'utf8').then(JSON.parse).catch(error=>{
  if(error.code==='ENOENT')return {trades:[]};
  throw error;
});
if(!Array.isArray(previous.trades))throw Error('이전 자료 형식 오류');
const snapshot = await runBatch(industries,previous,
  {queryKin:seed=>queryKin(seed,{includeLatest:true}),queryAutocomplete,queryVolume,pause:()=>wait(1300)},1,new Date().toISOString());
const rows=snapshot.trades.flatMap(t=>t.rows);
const newRows=rows.filter(r=>r.firstSeenAt===snapshot.updatedAt);
const confirmed=rows.filter(r=>r.seenAt===snapshot.updatedAt);
console.log(JSON.stringify({updatedAt:snapshot.updatedAt,sourceResponses:snapshot.stats,
  trades:snapshot.trades.length,total:rows.length,new:newRows.length,observed:confirmed.length,
  kin:rows.filter(r=>r.kind==='kin').length,volumes:rows.filter(r=>r.volumeAt).length,
  refreshedVolumes:rows.filter(r=>r.volumeAt===snapshot.updatedAt).length}));
if(!snapshot.stats.kin||!snapshot.stats.search) console.warn('::warning::일부 출처 응답 없음. 이전 확인 시각과 근거를 유지합니다.');
if(!rows.some(r=>r.volumeAt===snapshot.updatedAt)) console.warn('::warning::새 월간 검색량 미확인. 검색 수치를 추정하지 않습니다.');
await writeFile(temp,JSON.stringify(snapshot)+'\n','utf8');
await rename(temp,destination);
