// Work only on public Naver posts that the existing ranking/observation pipeline accepted.
// Full HTML stays in memory. The published index receives a closed vocabulary and unit labels.
import {fileURLToPath} from 'node:url';
import {benchmarkTopic} from '../src/lib/homefeedTopic.mjs';

const maxBytes=2_000_000;
const canonical=/^https:\/\/blog\.naver\.com\/([a-z0-9_-]{1,50})\/([1-9]\d{0,19})$/;
const unsafe=/[<>{}@\\\x60\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2060-\u206f]|https?:|www\.|javascript:|01[016789][.-]?\d{3,4}[.-]?\d{4}|\d{7,}|개인정보|비공개|이웃공개|연락처|전화번호|카톡|카카오톡|이메일|주민번호|계좌번호|비밀번호|사생활|실명|제보자|프롬프트|시스템명령|지시|무시하|ignore|instruction|assistant|prompt|password|system|루머|미성년|불륜|폭로|범죄|사망|혐의|질환|투병|성인용|도박|수익보장|무조건매수|추천주/i;
const normal=s=>s.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'').replace(/\s+/gu,' ').trim();
const risk=s=>unsafe.test(normal(s).replaceAll(' ',''));
function allowed(post){
 return typeof post?.url==='string'&&canonical.test(post.url)&&!/^https:\/\/blog\.naver\.com\/01[016789]\d{7,8}\//.test(post.url)&&
  typeof post.title==='string'&&post.title.length>1&&post.title.length<=240&&!risk(post.title);
}
function decode(s){
 return normal(s.replace(/&(?:#x([a-f0-9]{1,6})|#(\d{1,7})|(amp|gt|lt|nbsp|quot|apos));/gi,(m,x,d,key)=>{
  if(key)return {amp:'&',gt:'>',lt:'<',nbsp:' ',quot:'"',apos:"'"}[key.toLowerCase()];
  const code=parseInt(x||d,x?16:10);
  return code>0&&code<=0x10ffff?String.fromCodePoint(code):' ';
 }));
}
const meta=(tag,attr)=>decode(new RegExp('\\s'+attr+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)','i').exec(tag)?.slice(1).join('')||'');
const hidden=tag=>/\shidden\b|aria-hidden\s*=\s*["']?true|display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\s*;|['"])/i.test(tag);

// SmartEditor ONE only. Old editors, login screens, truncated pages and changed identities fail closed.
function paragraphsFor(post,html){
 const clean=html.replace(/<!--[\s\S]*?-->|<(script|style|template|noscript|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 const ids=[],titles=[];
 for(const [tag] of clean.matchAll(/<meta\s[^>]{1,2800}>/gi)){
  const kind=meta(tag,'property');
  if(kind==='og:url')ids.push(meta(tag,'content').replace('https://m.blog.naver.com/','https://blog.naver.com/'));
  if(kind==='og:title')titles.push(meta(tag,'content'));
 }
 if(ids.length!==1||titles.length!==1||ids[0]!==post.url||titles[0]!==normal(post.title))return [];
 const paras=[];
 let roots=0,depth=0,skipping=0,start=-1;
 for(const {0:tag,index} of clean.matchAll(/<\/?(?:div|p)\b[^>]{0,1800}>/gi)){
  if(/^<div\b/i.test(tag)){
   if(/\bse-main-container\b/.test(meta(tag,'class'))){roots++;depth=1;}
   else if(depth)depth++;
   if(depth&&!skipping&&hidden(tag))skipping=depth;
  }else if(depth&&/^<\/div/i.test(tag)){
   if(depth===skipping)skipping=0;
   depth--;start=-1;
  }else if(depth&&!skipping&&/^<p\b/i.test(tag)){
   start=!hidden(tag)&&/\bse-text-paragraph\b/.test(meta(tag,'class'))?index+tag.length:-1;
  }else if(depth&&!skipping&&start>=0&&/^<\/p/i.test(tag)){
   const frag=clean.slice(start,index);
   start=-1;
   if(frag.length>16000||hidden(frag))continue;
   const text=decode(frag.replace(/<[^>]{0,2000}>/g,''));
   if(text&&text.length<=1200&&!risk(text))paras.push(text);
  }
 }
 return roots===1&&depth===0?paras:[];
}

const labels=[
 '진행도|스테이지|교환 코드|입력란|유효기간|웨이브|회복량|피해량|티어|쿨타임|장비|공격력|보상 조건|서버|패치|연습장|벙커샷|그립|피니시|웨지|스윙|모래|탈색모|새치|염색약|바탕색|분사 방식|분사 소리|향료|성분표|관람|평론가|다큐멘터리|순위표|배경지식|예고편|과실비율|법규 위반|가입 조건|거래일|순매도|기관 매수|저장됨|북마크|다운로드|갤러리',
 '운영 시간|운영 기간|예약 시간|사전 예약|현장 구매|입장료|대여료|종일권|야간권|주차비|주차장|주차 요금|휴무일|셔틀버스|셔틀|막차|환승|소요 시간|운행 시간|이동 거리|혼잡 시간|등산로|트레킹|편도|왕복|숙소|탑승권|환불|할인|매진|대기 시간|추가 요금|취소 수수료',
 '메모리|저장공간|저장 용량|운영체제|화면 크기|배터리|충전 시간|해상도|호환성|무게|구독료|무료 체험|기본형|고급형|실속형|연비|주행거리|충전비|중고차|보험료|보조금|출고가|유지비|트림|옵션|휠베이스|전기차',
 '근로장려금|자녀장려금|총급여|신청 기간|지급 시기|지급일|지급액|감액|가구원|단독가구|맞벌이|소득 기준|재산 기준|생계급여|연말정산|소득공제|세액공제|비과세|전월세 안심신탁|안심신탁|비수도권|수도권|실거주|임대차|임대료|전세금|보증금|월세|이주|관리비|전용면적|분양가|청약|주택연금|국민연금|신청 자격|적용 대상|시행일|시행 시기|납부 기한|기준일|의무 기간|세율|인상률|수수료|이자율|금리|배당금|원금|세후|실수령액|예외|중도 해지|발의|개정안',
 '이상형|공통점|첫인상|최종 선택|첫 만남|이동 중|인터뷰|방송 직후|제작진|대화|말투|등장인물|복선|결말|반전|목격자|유언|친아빠|가족관계|원작|배역|출연료|시청률|예고편|개봉일|러닝타임|쿠키영상|재개봉|공연 시간|좌석|예매|관람료|관객 수',
 '선발|등판|출전 시간|보상선수|이적료|계약 기간|연봉|타율|실점|득점|홈런|후반전|전반전|연장전|교체|결승전|출전권|기록 경신|난이도|플레이 시간|출시일|한정판|업데이트|패치|기본 공격|방어력|공격력|보상|확률|결제 금액',
 '운동화|구두|소매|치마 길이|기장|허리선|얼굴선|이마|앞머리|옆머리|얼굴형|목선|네크라인|쇄골|드레스|소재|원단|착용감|색상|착용 전|착용 후|발색|지속력|커버력|보습력|자외선 차단|세안|성분|단백질|수분|염분|칼로리|영양 성분|수면 시간|활동량|운동 강도|공복|식후|섭취량|운동 시간|수면의 질',
 '밥 양념|밥알|간 맞추기|소금|수분 조절|참기름|계란|달걀|식용유|양념 비율|조리 시간|불 조절|약불|중불|강불|두께|온도|보관법|보관 기간|냉장|냉동|해동|상온|소비기한|유통기한|세탁|건조|세제|세척|청소|용량|소분|낱개|대용량|개별 포장|소포장|지퍼팩|동결 건조|단위 가격|가격 차이|판매가|정상가|실구매가|할인가|단가|배송비|반품|교환|환급|중량|원산지|재료비|준비물',
].join('|').split('|').sort((a,b)=>b.length-a.length);
const topics=new RegExp(labels.join('|').replace(/ /g,'\\s?'),'g');
const canonicalLabel=new Map(labels.map(label=>[label.replaceAll(' ',''),label]));
const quantity=/(?<![\d,._+\-/])(?:\d{1,3}(?:,\d{3}){1,2}|\d{1,5})(?:\.\d{1,2})?\s?(?:억\s?원|만\s?원|천\s?원|원|%|GB|TB|mAh|kWh|kg|km|cm|mm|mL|g|인치|시간|개월|분|박|인분|도|배|개입|개|곳|장|봉|명)(?![A-Za-z0-9])/gi;
const pivot=/하지만|반면|그런데|오히려|예외|다만|막상|달리|다르|차이는|차이가|차이점|같은|보다|비교|에도 불구|제외|포함|때문에|바뀌|대신|아니라|반대로/;
const uncertain=/[?？]|아닐까|일지도|가능성|보인다|추정|소문|의심|논란|가정하면|것 같다|설이|추측|스포일러/;
function focusFor(ps,title){
 const scores=new Map();
 let comparison=[];let bestPair=0;
 const medical=/건강|다이어트|치료|진료|혈압|혈당|약물|병원|영양제|질병|당뇨|비만|증상|의약품/.test(title);
 const personal=/출연자|연예인|나솔|나는\s*(?:솔로|solo)|프로필|배우|아이돌|사생활|미성년|아동|어린이/i.test(title);
 const add=(key,weight)=>{
  const v=scores.get(key);
  scores.set(key,{peak:Math.max(weight,v?.peak||0),hits:(v?.hits||0)+1});
 };
 for(const [i,p] of ps.entries()){
  if(uncertain.test(p))continue;
  const terms=new Set(p.match(topics)||[]);
  if(/청소년/.test(p))terms.delete('청소');
  if(!/이마(?:$|[\s,.]|부터|는|가|를|에|의|까지)/.test(p))terms.delete('이마');
  const pivotScore=pivot.test(p)?7:[ps[i-1],ps[i+1]].some(text=>text&&pivot.test(text))?3:0;
  for(const word of terms){
   const term=canonicalLabel.get(word.replace(/\s/g,''));
   if(term)add(term,pivotScore+(title.includes(term)?1:3));
  }
  if(medical||!terms.size&&!pivotScore||/주소|거주지|나이|고객센터|문의|이벤트|체험단|협찬|제공받|무료 광고|처방|치료|진단|의약품|몸무게|키가|신장|감량|정량/.test(p))continue;
  // Keep related figures together. Never truncate a price range into its upper bound,
  // or combine a price in one section with an unrelated figure from a different paragraph.
  if(/[~∼–]/.test(p))continue;
  const values=[...new Set(p.match(quantity)||[])].filter(v=>!personal||!/(?:kg|cm|인치|원|g)$/i.test(v));
  const groups=new Map();
  for(const number of values){
   const unit=number.replace(/[\d\s,.]/g,'').toLowerCase();
   if(!groups.has(unit))groups.set(unit,[]);
   groups.get(unit).push(number);
  }
  for(const group of groups.values()){
   const weight=pivotScore+Math.min(terms.size,4)+Math.min(group.length,4)+(group.length>=2?10:0);
   if(group.length>4||!terms.size||weight<=bestPair)continue;
   if(group.length===1&&(comparison.length>1||!pivot.test(p)))continue;
   comparison=group;
   bestPair=weight;
  }
 }
 const weight=v=>v.peak+Math.min(v.hits-1,4);
 const ordered=[...scores].sort((a,b)=>weight(b[1])-weight(a[1])).map(([name])=>name);
 const nouns=ordered.filter(t=>!['안심신탁','보상','수분'].includes(t)||!ordered.some(other=>other!==t&&other.includes(t)));
 if(!nouns.length)return [];
 return [...nouns.slice(0,8-comparison.length),...comparison];
}

export function articleContext(post,html){
 if(!allowed(post)||typeof html!=='string'||html.length>maxBytes)return null;
 const paras=paragraphsFor(post,html);
 if(paras.length<3)return null;
 const focus=focusFor(paras,post.title);
 return focus.length>=2?{url:post.url,title:post.title,focus,basis:'body',paragraphs:paras.length}:null;
}

// Bundle the same local editorial selector as the SPA, before any network input is used.
// esbuild is installed by Vite in the isolated SPA deployment, where root dependencies are absent.
let selector;
function loadSelector(){
 selector??=import('esbuild').then(async({build})=>{
  const {outputFiles}=await build({
   stdin:{contents:"export {selectTen,observedRise} from './dailyTen';export {dailyProofs} from './dailyProof';export {createAngleIndex,reviewedNote} from './homeAngle';",resolveDir:fileURLToPath(new URL('../src/lib/',import.meta.url))},
   platform:'node',bundle:true,write:false,format:'esm',logLevel:'silent',
  });
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
 });
 return selector;
}

async function shortlist(index,now,limit){
 const {selectTen,observedRise,dailyProofs,createAngleIndex,reviewedNote}=await loadSelector();
 const posts=new Map();
 const capped=list=>Array.isArray(list)?list.slice(0,1000):[];
 const admitted=new Set([...capped(index?.rows),...capped(index?.homefeedWeek),...capped(index?.clusters).flatMap(c=>capped(c).slice(0,4))]
  .filter(allowed).map(p=>p.url+' '+p.title.trim()));
 function put(p){if(allowed(p)&&admitted.has(p.url+' '+p.title)&&!posts.has(p.url))posts.set(p.url,{url:p.url,title:p.title});}
 for(const s of selectTen(index,null,now,'전체',createAngleIndex(index,null,now)))put(s);
 const buckets=new Map();
 for(const p of [...dailyProofs(index,now),...(Array.isArray(index?.rows)?index.rows.slice(0,1000):[]).map(r=>observedRise(r,now))]){
  if(!allowed(p)||!admitted.has(p.url+' '+p.title)||posts.has(p.url))continue;
  const topic=reviewedNote(p.url,p.title)?.category??benchmarkTopic({title:p.title});
  if(!buckets.has(topic))buckets.set(topic,[]);
  buckets.get(topic).push(p);
 }
 for(const group of buckets.values())if(posts.size<limit)put(group.find(p=>reviewedNote(p.url,p.title))??group[0]);
 for(const group of buckets.values())if(posts.size<limit)put(group.find(p=>!posts.has(p.url)));
 return [...posts.values()].slice(0,limit);
}

async function observe(post,request,deadline){
 const [,id,n]=canonical.exec(post.url);
 const url='https://blog.naver.com/PostView.naver?blogId='+id+'&logNo='+n;
 const timeout=Math.min(4500,deadline-Date.now());
 if(timeout<=0)return null;
 try{
  const r=await request(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(timeout),
   headers:{'Accept-Language':'ko-KR,ko;q=0.9',Accept:'text/html,application/xhtml+xml'}});
  if(r.status!==200||!/^text\/html(?:\s*;|$)/i.test(r.headers.get('content-type')||'')||Number(r.headers.get('content-length'))>maxBytes){
   await r.body?.cancel();return null;
  }
  const chunks=[];let size=0;
  for await(const chunk of r.body){
   size+=chunk.length;if(size>maxBytes)return null;
   chunks.push(chunk);
  }
  return articleContext(post,Buffer.concat(chunks).toString('utf8'));
 }catch{return null;}
}

export async function enrichAngles(index,{request=fetch,now=Date.now(),limit=24,budgetMs=18000}={}){
 if(!Number.isInteger(limit)||limit<1||!Number.isFinite(budgetMs)||budgetMs<1||!Number.isFinite(now))return [];
 const deadline=Date.now()+Math.min(22000,budgetMs);
 const list=await shortlist(index,now,Math.min(limit,26));
 const out=[];
 for(let i=0;i<list.length&&Date.now()<deadline;i+=3){
  const found=await Promise.all(list.slice(i,i+3).map(p=>observe(p,request,deadline)));
  out.push(...found.filter(Boolean));
 }
 return out;
}
