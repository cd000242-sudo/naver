const signalNames=new Set(['steps','comparison','exception','official','date','example','cost','faq']);
export function publicBody(body){
 if(typeof body?.measuredAt!=='string'||!Number.isFinite(Date.parse(body.measuredAt))||
    typeof body.introMatch!=='boolean'||!Array.isArray(body.signals))return null;
 const {paragraphs,chars,tables,images,headings,introMatch}=body;
 if(![paragraphs,chars,tables,images,headings].every(n=>Number.isSafeInteger(n)&&n>=0)||
   paragraphs<2||paragraphs>20000||chars<80||chars>2000000||tables>2000||images>5000||headings>5000)return null;
 return {paragraphs,chars,tables,images,headings,introMatch,
  signals:[...new Set(body.signals.filter(v=>signalNames.has(v)))],
  measuredAt:new Date(body.measuredAt).toISOString()};
}

// Carry structural measurements forward only for an identical cited URL AND query.
export async function attachBodies(rows,priorRows,inspect,now,limit=18){
 const key=(r,s)=>r.keyword+'|'+s.url;
 const known=new Map(),retry=new Map();
 for(const r of priorRows)for(const s of r.sources??[]){
  const last=Date.parse(s.bodyAttemptedAt);
  if(last<=now&&now-last<24*3600000)retry.set(key(r,s),last);
  const body=publicBody(s.body),age=now-Date.parse(body?.measuredAt);
  if(body&&age>=0&&age<7*86400000)known.set(key(r,s),body);
 }
 const pending=[];
 for(const r of rows){
  if(r.failedAt||r.status==='absent'||!r.checkedAt)continue;
  let rank=0;
  for(const s of r.sources??[]){
   if(!s.url.startsWith('https://blog.naver.com/'))continue;
   const id=key(r,s),last=retry.get(id)??0;
   const measured=Date.parse(known.get(id)?.measuredAt)||0;
   if((!measured||now-measured>=6*86400000)&&(!last||now-last>=6*3600000))
    pending.push({r,s,rank,last,measured});
   rank++;
  }
 }
 // A transient failure on one post must not erase the rest of the batch.
 for(const {r,s} of pending.sort((a,b)=>a.last-b.last||a.measured-b.measured||a.rank-b.rank).slice(0,limit)){
  const id=key(r,s);
  try{
   const body=publicBody({...await inspect(s.url,r.keyword),measuredAt:new Date(now).toISOString()});
   if(body){
    known.set(id,body);
    retry.delete(id);
    continue;
   }
  }catch(err){if(err?.code==='BLOCKED')break;}
  retry.set(id,now);
 }
 return rows.map(r=>!r.sources?r:{...r,sources:r.sources.map(s=>{
  const {body:discard,bodyAttemptedAt:oldAttempt,...ref}=s;
  const last=retry.get(key(r,s));
  if(last)ref.bodyAttemptedAt=new Date(last).toISOString();
  const body=known.get(key(r,s));
  return body?{...ref,body}:ref;
 })});
}
