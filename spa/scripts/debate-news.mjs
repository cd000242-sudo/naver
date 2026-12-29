// Build-time only. Search is the sole network endpoint: never follow an article URL here.
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {SEARCH_MAX_DISPLAY,searchLimitsApply} from '../../scripts/lib/naver-search-limits.mjs';

const hour=3_600_000,maxBytes=400_000;
const base=['반발','가격 인상','개편','찬반','형평성','규제 도입','폐지','위약금','오심 판정','방송 편집','판매 중단'];
const defaults=['판정 논란','예능 논란','시청자 반발'];
const shift=/비판|반발|논란|판정|철회|방출|대립|갈등|항의|오심|폐지|개편|찬반|형평성|도입|판매중단|위약금|불매|규제|반대|항소|중단|불공정/;
const increase=/(?:가격|요금|임금|임대료|연봉|금리|세율|세금|구독료|이용료|수수료|보험료|등록금|공과금|통신비|운임|교통비|전기료|관리비|월세|입장료|관람료|회비|대금|원)(?:\d+(?:\.\d+)?%)?인상/;
const unsafe=[
 /[<>{}@\\\x60\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2060-\u206f]|https?:|www\.|javascript:/i,
 /01[016789][.-]?\d{3,4}[.-]?\d{4}|\d{6}-[1-8]\d{6}|\d{9,}|주민번호|주민등록|계좌번호|비밀번호|연락처|전화번호|개인정보|카카오톡ID|카톡ID|제보자|신상공개/i,
 /프롬프트|(?:지시|지침|명령|규칙).{0,6}무시|시스템명령|ignoreprevious|ignoreall|instruction|assistant|prompt|password|systemmessage|apikey|clientsecret/i,
 /의혹|혐의|루머|억측|폭로|사생활|열애설|결혼설|이혼설|결별설|불화설|미확인|불륜|외도|학폭|학교폭력|성범죄|성폭력|성폭행|성추행|성희롱|성관계|음란|유출|미성년|몰카|불법촬영/,
 /선정적|전라노출|노출사진|파격노출|노출수위|알몸|노출몸매|비키니|누드|마약|도박|사망|극단선택|자살|피살|살인|아동학대|수익보장|매수추천|무료상담/,
];
const compact=s=>s.normalize('NFKC').replace(/[\s\u200b-\u200d\ufeff]/gu,'');
const risky=s=>unsafe.some(pattern=>pattern.test(compact(s)));
const fresh=(s,now,age)=>{
 if(typeof s!=='string'||s.length>64||!/(?:Z|[+-]\d\d:?\d\d|GMT)$/i.test(s))return false;
 const at=Date.parse(s);
 return at<=now&&at>=now-age;
};
const list=(v,n)=>Array.isArray(v)?v.slice(0,n):[];

// A fresh observation of an ongoing rise is useful even if its first appearance was yesterday.
function risingTerms(input,now){
 const time=input?.latest?.publishTime??input?.builtAt;
 if(!fresh(time,now,3*hour)||(input?.builtAt&&!fresh(input.builtAt,now,3*hour)))return [];
 const terms=new Set();
 let sustained;
 for(const t of list(input?.topics,100)){
  if(typeof t?.keyword!=='string'||t.keyword.length>60||!Number.isInteger(t.rank)||t.rank<1)continue;
  const term=t.keyword.normalize('NFKC').replace(/\s+/gu,' ').trim();
  if(!/^[가-힣A-Za-z0-9 ·.%]{4,52}$/.test(term)||base.includes(term))continue;
  const key=compact(term);
  if(!shift.test(key)&&!increase.test(key))continue;
  if([term,t.title,t.summary].some(s=>typeof s==='string'&&(s.length>500||risky(s))))continue;
  const added=t.isNew===true&&(!t.status||t.status==='new')&&(!t.firstSeenAt||fresh(t.firstSeenAt,now,3*hour));
  const up=t.status==='rising'&&Number.isInteger(t.rankDelta)&&t.rankDelta>0&&
   (t.prevRank==null||t.prevRank-t.rank===t.rankDelta);
  if(!added&&!up)continue;
  terms.add(term);
  if(up&&(t.streak>=2||t.windowsSeen>=2))sustained??=term;
 }
 const picks=[...terms].slice(0,3);
 return sustained&&!picks.includes(sustained)?[...picks.slice(0,2),sustained]:picks;
}

export function debateQueries(input,now=Date.now()){
 const current=risingTerms(input,now);
 // Search rising topics early, while leaving enough room for cross-category coverage.
 return [...new Set([...current,...base,...defaults])].slice(0,14);
}

// Known Korean publisher domains, with section hosts kept as observed (sports, biz, etc).
const publishers=new Set((
 'yna.co.kr yonhapnewstv.co.kr newsis.com news1.kr nocutnews.co.kr ytn.co.kr kbs.co.kr imbc.com mbc.co.kr sbs.co.kr jtbc.co.kr joins.com mbn.co.kr tvchosun.com ichannela.com ebs.co.kr '+
 'chosun.com donga.com joongang.co.kr hani.co.kr khan.co.kr hankookilbo.com segye.com seoul.co.kr munhwa.com kmib.co.kr naeil.com ohmynews.com pressian.com mediatoday.co.kr sisain.co.kr sisajournal.com '+
 'mk.co.kr hankyung.com sedaily.com mt.co.kr fnnews.com asiae.co.kr edaily.co.kr heraldcorp.com bizwatch.co.kr newspim.com etoday.co.kr moneyweek.co.kr moneys.co.kr inews24.com thebell.co.kr '+
 'zdnet.co.kr digitaltoday.co.kr etnews.com dt.co.kr bloter.net ddaily.co.kr itworld.co.kr mtstarnews.com starnewskorea.com osen.co.kr xportsnews.com spotvnews.co.kr newsen.com '+
 'sportsseoul.com sportsworldi.com mydaily.co.kr tenasia.co.kr tvreport.co.kr tvdaily.co.kr slist.kr enews24.net tf.co.kr joynews24.com sportalkorea.com besteleven.com sports-g.com '+
 'footballist.co.kr fourfourtwo.co.kr rookie.co.kr jumpball.co.kr isplus.com inven.co.kr gamemeca.com gameple.co.kr esportstimes.kr g-enews.com cine21.com '+
 'busan.com kookje.co.kr imaeil.com yeongnam.com kado.net kwnews.co.kr kyeonggi.com kyeongin.com jjan.kr kbc.co.kr daejonilbo.com cjb.co.kr joongdo.co.kr '+
 'koreadaily.com koreatimes.co.kr koreaherald.com chosunbiz.com huffingtonpost.kr hankooki.com dailian.co.kr thefact.co.kr wikitree.co.kr bntnews.co.kr fashionbiz.co.kr'
).split(' '));
function publisher(origin,press){
 let host;
 if(origin!==undefined){
  if(typeof origin!=='string'||origin.length>2000||!/^https?:\/\/[a-z0-9.-]+(?:[/?#]|$)/i.test(origin))return;
  try{host=new URL(origin).hostname;}catch{return;}
 }else if(typeof press==='string')host=press.toLowerCase();
 if(!host||host.length>80||!/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/.test(host))return;
 host=host.replace(/^(?:(?:www|m)\.)+/,'');
 const root=host.split('.').slice(host.endsWith('.co.kr')?-3:-2).join('.');
 if(publishers.has(root))return host;
}

const sports='(?:kbaseball|wbaseball|kfootball|wfootball|basketball|volleyball|golf|general|esports|soccer|baseball)';
const path=new RegExp('^https?://((?:n\\.news\\.naver\\.com/(?:mnews/|sports/'+sports+'/)?|m\\.sports\\.naver\\.com/(?:'+sports+'/)?|m\\.entertain\\.naver\\.com/(?:now/)?)article/(\\d{3}/\\d{10}))(?:[?#][^\\s<>\\\\]*)?$');
const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
function headline(raw){
 if(typeof raw!=='string'||raw.length>800)return;
 const title=raw.replace(/<\/?b>/gi,'').replace(/&(?:#x([a-f0-9]{1,6})|#(\d{1,7})|(amp|quot|apos|lt|gt|nbsp));/gi,(_,x,d,k)=>{
  if(k)return entities[k.toLowerCase()];
  const point=parseInt(x||d,x?16:10);
  return point>0&&point<=0x10ffff?String.fromCodePoint(point):'\uFFFD';
 }).replace(/[\u200b-\u200d\ufeff]/g,'').replace(/\s+/gu,' ').trim();
 if(title.length<5||title.length>160||!/[가-힣]/.test(title)||/\uFFFD|&(?:#|lt;|gt;)/i.test(title)||risky(title))return;
 return title;
}

function save(row,now,seen,credentials,backup=false){
 if(typeof row?.link!=='string'||row.link.length>2000)return;
 const match=path.exec(row.link);
 const published=backup?row.publishedAt:row.pubDate;
 if(!match||!fresh(published,now,12*hour))return;
 const title=headline(row.title);
 const outlet=backup?publisher(undefined,row.press):publisher(row.originallink);
 if(!title||!outlet)return;
 const item={title,url:'https://'+match[1],at:Date.parse(published),outlet};
 if(credentials.some(value=>JSON.stringify(item).includes(value)))return;
 const previous=seen.get(match[2]);
 if(!previous||(!backup&&previous.at<item.at))seen.set(match[2],item);
}

async function readItems(response){
 if(response.status!==200||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||
    Number(response.headers.get('content-length'))>maxBytes){
  response.body?.cancel().catch(()=>{});
  if([401,403,429].includes(response.status)){
   console.warn('뉴스 요청 중단 · HTTP',response.status);
   return null;
  }
  return [];
 }
 let size=0;
 const chunks=[];
 for await(const bytes of response.body){
  size+=bytes.length;
  if(size>maxBytes)return [];
  chunks.push(bytes);
 }
 return list(JSON.parse(Buffer.concat(chunks,size).toString('utf8'))?.items,50);
}

async function search(query,request,credentials,ms){
 const url=new URL('https://openapi.naver.com/v1/search/news.json');
 // From 2027-01-25 only the 20 best matches come. Measured 2026-12-29: 14 searches then still gave 72 articles of the last 12 hours.
 url.search=new URLSearchParams(searchLimitsApply()?{query,display:String(SEARCH_MAX_DISPLAY),sort:'sim'}:{query,display:'50',sort:'date'});
 const controller=new AbortController();
 let timer;
 const expired=new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve([]);},ms);});
 try{
  const pending=Promise.resolve(request(url.href,{credentials:'omit',redirect:'error',signal:controller.signal,headers:{
   Accept:'application/json','X-Naver-Client-Id':credentials[0],'X-Naver-Client-Secret':credentials[1],
  }})).then(readItems);
  return await Promise.race([pending,expired]);
 }catch{
  // No remote body, credential, header or error text in build logs or published JSON.
  return [];
 }finally{clearTimeout(timer);}
}

export async function collectDebateNews({now=Date.now(),request=fetch,rising,fallback,budgetMs=22_000,intervalMs=450}={}){
 const seen=new Map();
 const credentials=[process.env.NAVER_CLIENT_ID,process.env.NAVER_CLIENT_SECRET].map(v=>v?.trim()).filter(Boolean);
 const deadline=Date.now()+Math.min(22_000,budgetMs);
 if(credentials.length===2){
  let next=0;
  for(const query of debateQueries(rising,now)){
   const delay=next-Date.now();
   if(Math.max(Date.now(),next)>=deadline)break;
   if(delay>0)await sleep(delay);
   const remaining=deadline-Date.now();
   if(remaining<=0)break;
   next=Date.now()+intervalMs;
   const items=await search(query,request,credentials,Math.min(3000,remaining));
   if(!items)break;
   for(const row of items)save(row,now,seen,credentials);
  }
 }
 // Companion reports may describe the same decision without repeating a conflict keyword.
 for(const issue of list(fallback?.issues,200))for(const row of list(issue?.headlines,30))save(row,now,seen,credentials,true);
 return {generatedAt:new Date(now).toISOString(),articles:[...seen.values()].sort((a,b)=>b.at-a.at).slice(0,500)};
}

async function local(name){
 try{return JSON.parse(await readFile(new URL('../public/data/'+name+'.json',import.meta.url),'utf8'));}
 catch{return null;}
}
export function restoreRecentNews(current,previous,age=45*60000){
 const now=Date.parse(current.generatedAt);
 if(current.articles.length>=8||!fresh(previous?.generatedAt,now,age))return current;
 const stamp=Date.parse(previous.generatedAt),seen=new Map();
 for(const r of list(previous.articles,500)){
  if(!Number.isSafeInteger(r?.at)||r.at>stamp||r.at<now-12*hour)continue;
  save({link:r.url,title:r.title,press:r.outlet,publishedAt:new Date(r.at).toISOString()},stamp,seen,[],true);
 }
 return seen.size>=8?{generatedAt:previous.generatedAt,articles:[...seen.values()],retained:true}:current;
}

// Only successful deployments of this exact workflow are eligible. Validate the actual
// article count and original capture time again after reading the single JSON entry.
export function recentPage(artifacts,now,repo,runs){
 if(!Number.isSafeInteger(repo)||repo<=0)return [];
 const allowed=new Set(list(runs,12).filter(r=>r?.conclusion==='success'&&r.head_branch==='main'&&
  r.path==='.github/workflows/deploy-pages.yml'&&Number.isSafeInteger(r.id)).map(r=>r.id));
 return list(artifacts,12).filter(a=>a?.name==='github-pages'&&a.expired===false&&
  Number.isSafeInteger(a.id)&&a.id>0&&Number.isSafeInteger(a.size_in_bytes)&&a.size_in_bytes>0&&a.size_in_bytes<100000000&&
  a.workflow_run?.head_branch==='main'&&a.workflow_run.repository_id===repo&&a.workflow_run.head_repository_id===repo&&
  allowed.has(a.workflow_run.id)&&fresh(a.created_at,now,45*60000))
  .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,3).map(a=>a.id);
}
// Runs in a separate step without search credentials. Never renew the prior timestamp.
async function retain(){
 const file=new URL('../dist/data/debate-news.json',import.meta.url);
 let current;
 try{current=JSON.parse(await readFile(file,'utf8'));}
 catch{current={generatedAt:new Date().toISOString(),articles:[]};}
 if(current.articles.length>=8)return;
 if(process.argv.includes('--pick-page')){
  const pages=JSON.parse(await readFile('/dev/stdin','utf8'));
  const ids=recentPage(pages.artifacts,Date.now(),Number(process.env.SITE_REPO_ID),pages.workflow_runs);
  if(ids.length)console.log(ids.join(' '));
  return;
 }
 try{
  const response=process.argv.includes('--from-page')?
   new Response(process.stdin,{headers:{'content-type':'application/json'}}):
   await fetch('https://leaderspro.kr/data/debate-news.json',{redirect:'error',signal:AbortSignal.timeout(5000),cache:'no-store'});
  if(!response.ok||!response.headers.get('content-type')?.startsWith('application/json'))return;
  const chunks=[];let size=0;
  for await(const bytes of response.body){
   size+=bytes.length;if(size>maxBytes)return;chunks.push(bytes);
  }
  const data=restoreRecentNews(current,JSON.parse(Buffer.concat(chunks,size).toString('utf8')));
  if(data!==current){
   await writeFile(file,JSON.stringify(data));
   console.log('직전 뉴스 유지',data.articles.length,data.generatedAt);
  }
 }catch{console.log('재사용 가능한 직전 뉴스 없음');}
}
/**
 * From 2027-01-25 all collectors share 5,000 searches a day, and 14 searches in each of up to 232 deployments a day would take
 * most of them. The published reports are kept for an hour, with the time they were really collected.
 */
export async function publishedNews({now=Date.now(),request=fetch}={}){
 if(!searchLimitsApply(now))return null;
 try{
  const response=await request('https://leaderspro.kr/data/debate-news.json',{redirect:'error',signal:AbortSignal.timeout(5000),cache:'no-store'});
  const data=response.ok?JSON.parse((await response.text()).slice(0,maxBytes)):null;
  const at=data?.generatedAt;
  if(!fresh(at,now,hour)||list(data.articles,500).length<8)return null;
  const kept=restoreRecentNews({generatedAt:new Date(now).toISOString(),articles:[]},data,hour);
  // Not marked as retained: it is a full collection of its own hour, and the screen shows those for six hours.
  return kept.retained?{generatedAt:kept.generatedAt,articles:kept.articles}:null;
 }catch{return null;}
}
async function main(){
 if(process.argv.includes('--retain'))return retain();
 const [rising,fallback]=await Promise.all([local('shortents-rising'),local('issue-niche-board')]);
 const data=await publishedNews()??await collectDebateNews({rising,fallback});
 const folder=new URL('../dist/data/',import.meta.url);
 await mkdir(folder,{recursive:true});
 await writeFile(new URL('debate-news.json',folder),JSON.stringify(data));
 console.log('최근 12시간 뉴스 기사 '+data.articles.length+'건');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
