// Revisit a small selection from the existing public collector. No member or browser context.
const minute=60_000;
const valid=n=>Number.isSafeInteger(n) && n>=0;
async function observe(post,fetcher) {
 const query=encodeURIComponent('BLOG['+post.id+']');
 const url='https://blog.like.naver.com/v1/search/contents?suppress_response_codes=true&pool=blogid&isDuplication=false&q='+query;
 try{
  const res=await fetcher(url,{signal:AbortSignal.timeout(3200),redirect:'error',credentials:'omit'});
  if(!res.ok)return null;
  const data=await res.json();
  const hits=Array.isArray(data?.contents)?data.contents.filter(x=>x?.contentsId===post.id):[];
  const item=hits.length===1?hits[0]:null;
  if(!Array.isArray(item?.reactions)||!item.reactions.length||!item.reactions.every(x=>valid(x?.count)))return null;
  const value=item.reactions.reduce((n,x)=>n+x.count,0);
  return valid(value)?value:null;
 }catch{return null}
}

export async function recapture(sources,observations,{now=Date.now(),fetcher=fetch}={}){
 const posts=new Map(sources.filter(s=>s?.platform==='naver-blog').map(s=>[s.url,s]));
 const pool=new Map();
 for(const observation of observations){
  const s=posts.get(observation?.url);
  const m=s&&/^https:\/\/blog\.naver\.com\/([a-z0-9_-]{1,50})\/([1-9]\d{0,19})$/i.exec(s.url);
  const count=observation?.metrics?.likes;
  const taken=Date.parse(observation?.capturedAt),published=Date.parse(s?.publishedAt);
  if(!m||!valid(count)||observation.platform!=='naver-blog'||!(published<=taken && now-published<=36*60*minute &&
    now-taken>=30*minute && now-taken<=23*60*minute))continue;
  const key=m[1].toLowerCase();
  if(!pool.has(key)||count>pool.get(key).count)pool.set(key,{id:m[1]+'_'+m[2],url:s.url,count});
 }
 const list=[...pool.values()].sort((a,b)=>b.count-a.count).slice(0,16);
 const results=[];
 for(let start=0;start<list.length;start+=3){
  const batch=list.slice(start,start+3);
  const values=await Promise.all(batch.map(p=>observe(p,fetcher)));
  values.forEach((value,i)=>{
   if(value!==null)results.push({platform:'naver-blog',url:batch[i].url,capturedAt:new Date(fetcher===fetch?Date.now():now).toISOString(),metrics:{likes:value}});
  });
 }
 return results;
}
