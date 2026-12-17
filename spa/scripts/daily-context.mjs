// Search volume belongs to the exact phrase only. Related coverage is not a second proof of an event.
const hour=3600000;
const norm=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const list=v=>Array.isArray(v)?v:[];
const tokens=s=>new Set(s.toLowerCase().match(/[가-힣a-z0-9]{2,}/g)?.filter(t=>!/^(이유|정리|총정리|방법|지금|오늘|올해|요즘|정보|실제|하는|많은|직접|공개|언제|결국|202\d)$/.test(t))||[]);
function group(candidate,now){
 if(candidate?.status==='stale')return [];
 const peers=[],seen=new Set();
 for(const row of list(candidate?.sources).slice(0,12)){
  const title=row?.title,age=now-Date.parse(row?.publishedAt);
  if(!(age>=0 && age<=48*hour)||typeof title!=='string'||title.length>200||!title.trim()||
    /@|01[016789][ -]?\d{3,4}[ -]?\d{4}|<[/!a-z]|https?:\/\//i.test(title))continue;
  const url=typeof row.url==='string'&&/^https:\/\/(?:m\.)?blog\.naver\.com\/([a-z0-9_-]{1,50})\/([1-9]\d{0,19})$/i.exec(row.url);
  if(!url||seen.has(url[1].toLowerCase()))continue;
  if(peers.length){
   const words=tokens(title);
   const overlap=[...tokens(peers[0].title)].filter(t=>words.has(t));
   if(overlap.length<2&&!overlap.some(t=>t.length>=5&&/[가-힣]/.test(t)))continue;
  }
  seen.add(url[1].toLowerCase());
  peers.push({url:'https://blog.naver.com/'+url[1].toLowerCase()+'/'+url[2],title,publishedAt:row.publishedAt});
  if(peers.length===4)break;
 }
 return peers;
}
export function storyContext(candidates,observed,picks,enrichment,now){
 const clusters=list(candidates).map(c=>group(c,now)).filter(g=>g.length>1).slice(0,250);
 const titles=[...observed,...clusters.flat()].map(s=>norm(s.title)).join('\n');
 const terms=new Map();
 function accept(keyword,measure,date,ttl){
  if(typeof keyword!=='string'||keyword.length>45||/[\r\n<>@]/.test(keyword))return;
  const clean=norm(keyword),at=Date.parse(date);
  if(clean.length<3||!/^[a-z가-힣0-9·+&.\-]+$/.test(clean)||!titles.includes(clean)||
    !Number.isSafeInteger(measure?.searchVolume)||measure.searchVolume<=0||!(now-at>=0 && now-at<=ttl*hour))return;
  if(terms.has(clean)&&Date.parse(terms.get(clean).asOf)>=at)return;
  const docs=measure.documentCount;
  terms.set(clean,{keyword:keyword.trim(),volume:measure.searchVolume,documents:Number.isSafeInteger(docs)&&docs>=0?docs:null,asOf:new Date(at).toISOString()});
 }
 for(const topic of list(picks?.topics))for(const row of list(topic?.rows))accept(row?.keyword,row,picks.builtAt,48);
 for(const [term,v] of Object.entries(enrichment?.entries||{}))accept(term,v?.measure,v?.measureAt,14*24);
 return {clusters,terms:[...terms.values()]};
}
