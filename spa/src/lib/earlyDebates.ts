import {benchmarkTopic} from './homefeedTopic.mjs';
import {cleanLine} from './visionSafety.mjs';
import {kstStamp} from './dailyTen';

type Source={title:string;url:string;at:number;outlet:string};
type Article=Source&{oid:string;tokens:string[];key:string};
export type Debate={
    id:string;topic:string;category:string;headline:string;stage:'확산 중'|'초기 포착'|'관찰 중';
    basis:string;reason:string;left:string;right:string;check:string;opening:string;photo:string;
    firstAt:number;lastAt:number;sources:Source[];
};
const hour=3600000;
const news=/^https:\/\/(?:n\.news\.naver\.com\/(?:mnews\/|sports\/[a-z]+\/)?|m\.sports\.naver\.com\/(?:[a-z]+\/)?|m\.entertain\.naver\.com\/(?:now\/)?)article\/(\d{3})\/(\d{10})$/;
const risk=/피의|피해자|사망|극단적|자살|피살|구속|학대|신상|실명|성추행|시신|수사|강간|성범죄|고소|재판|기소|조사중|이혼|폭력|불화|왕따|병력|환자|성적수치|몰래|논란의인물|거짓말|외도|절도|징역|열애|불륜|마약|상간|폭행|가해|협박|도박|뒷광고|무단촬영|성희롱|살인|전쟁|가정사|찌라시|의혹|비리|혐의|제보|폭로|진실공방|파경|루머|음주운전|비방|성형|학폭|가짜뉴스|탄핵|정당|여야|선거|사진만|포토뉴스|투자권유|추천주|\[광고\]/;
const debate=/논란|찬반|반발|비판|엇갈|갈등|찬성|반대|철회|번복|공방|항의|논쟁|불만|부당|강행|오심|시끌|형평성|불공정|재검토|보이콧|불매|재심|사과|불편|불이익|갈려|거부|불허|요금\s*인상|인상\s*반대|이의\s*제기|차별|책임론|반박|퇴출|거센|우려|폐지|역차별|폐쇄|차단|위약금/;
const strong=/찬반|반발|비판|갈등|반대|공방|항의|불매|철회|오심|반박|거부|갈려|엇갈|재심|시위|소비자\s*불만/;
const generic=/^(?:오늘|어제|올해|이번|내년|속보|종합|단독|기자|뉴스|포토|인터뷰|현장|영상|공식|관련|이유|계속|이어|다시|첫날|처음|최근|앞두|계획|시작|대상|가능|기준|확인|문제|결과|방침|시민|논란|공방|찬반|결정|주장|공개|발표|입장|시행|부담|반발|비판|반대|갈등|강행|찬성|불만|항의|우려|논쟁|시끌|변경|설명|쟁점|놓고|누구|어떻게|왜|인상|인하|추진|요금|기간|감독|관계자|대책|감소|확대|효과|시간|대응|검토|반박|확정|가격|정책|이후|한국|정부|선수|국민|난리|전국|예고|평가|무엇|소식|업계|인상안|기본요금|통근|어떻|발언|논의|진짜|지난|대해|사태|기대|재개|적용|강화|향해|경우|회장|계약|요구|도입|운영|제한|변화|해명|보고|패배|전망|때문|논란에|추가|마지막|그대로|\d+(?:년|일|월|개|명|위|만|차|회|조|시|시간|분)?)$/;
const normalize=(s:string)=>s.normalize('NFKC').replace(/[^가-힣a-zA-Z\d]/g,'').toLowerCase();
function terms(headline:string){
 const raw=headline.replace(/\[[^\]]{1,22}\]/g,' ').match(/[가-힣A-Za-z\d]{2,22}/g)??[];
 const words=raw.map(w=>w.length>2?w.replace(/(?:에서는|으로|에게|에서|했다|까지|보다|라는|에도|은|는|을|를|과|와|에|의|이|가)$/,''):w)
  .filter(w=>w.length>=2&&!generic.test(w)&&!debate.test(w)&&!/(했다|한다|는데|하다|다가|였다|했다면|다니|됐다|할까|된다|겠다|라고|면서|네요|인가)$/.test(w));
 return [...new Set(words)].slice(0,12);
}
function read(raw:unknown,now:number):Article[]{
 const data=raw as {generatedAt?:string;articles?:unknown}|null;
 const seen=new Set<string>(),out:Article[]=[];
 const stamp=Date.parse(data?.generatedAt??'');
 if(!Number.isFinite(stamp)||stamp>now+60000||now-stamp>6*hour||!Array.isArray(data?.articles))return [];
 for(const item of data.articles.slice(0,500)){
  const {title,url,at,outlet}=item??{};
  const id=typeof url==='string'?news.exec(url):null;
  if(!id||!Number.isSafeInteger(at)||at>now||at>stamp+60000||now-at>12*hour||
    typeof outlet!=='string'||outlet.length>80||!/^(?:[a-z\d-]+\.)+[a-z]{2,16}$/.test(outlet)||
    typeof title!=='string'||!cleanLine(title.replace(/논란/g,'쟁점'),8,160)||risk.test(normalize(title))||seen.has(id[1]+'/'+id[2]))continue;
  const tokens=terms(title);
  if(tokens.length<2)continue;
  seen.add(id[1]+'/'+id[2]);out.push({title,url,at,outlet,oid:id[1],tokens,key:normalize(title)});
 }
 return out;
}
function fresh(article:Article,others:Article[]){
 return others.every(o=>o.key!==article.key&&
    !o.key.includes(article.key)&&!article.key.includes(o.key)&&
    o.tokens.filter(w=>article.tokens.includes(w)).length<Math.max(4,Math.max(o.tokens.length,article.tokens.length)*.88));
}
function outlets(reports:Article[]){
 const oids=new Set<string>(),domains=new Set<string>();
 return reports.filter(r=>{
  if(oids.has(r.oid)||domains.has(r.outlet))return false;
  oids.add(r.oid);domains.add(r.outlet);return true;
 });
}
type Lens=[test:RegExp,category:string,hook:string,left:string,right:string,check:string,photo:string];
const lenses:Lens[]=[
 [/오심|판정|심판|VAR|퇴장|챌린지|비디오\s*판독/,'스포츠','같은 장면을 봤는데 어디서 판정이 갈릴까?','화면을 멈췄을 때 항의한 쪽은 어느 순간을 보고 있을까?','심판이 규정을 적용하는 기준 시점도 그 순간일까?','중계 원본의 직전·직후와 해당 시즌 규정, 심판 설명을 대조하세요.','판정 직전 공과 선이 보이는 공식 장면과 직후의 위치를 비교하세요.'],
 [/위약금|환불|수수료|요금|가격\s*인상|배달비|구독료|할증|부담금|인상안/,'생활경제','같은 날 이용해도 누가 더 내게 될까?','이용자는 언제부터 얼마를 더 내게 될까?','운영자가 밝힌 비용과 면제·유예 조건은 무엇일까?','현행표와 변경표에서 대상·시행일·예외를 맞추고 같은 이용량으로 계산하세요.','가격표의 기존 금액과 바뀐 금액, 예외 문구가 함께 보이는 공식 안내를 고르세요.'],
 [/통학|통행|통로|출입|놀이터|재건축|아파트|입주민|단지|주차장/,'주거','매일 지나던 길, 어디까지 함께 쓸 수 있을까?','이용을 제한하면 누가 얼마나 돌아가야 할까?','관리 책임과 비용은 누가 부담하며 어떤 규칙이 적용될까?','실제 경계와 관리 주체, 적용 중인 공지, 우회 동선을 구분하세요.','얼굴과 주소가 보이지 않는 출입 경계나 직접 만든 두 경로 비교도를 쓰세요.'],
 [/편집|방송|방영|결방|출연|하차|예능|나는\s*솔로|드라마|캐스팅|시청자/,'연예','짧은 화면이 끝난 다음엔 뭐가 나왔을까?','처음 공개된 장면에서 무엇이 쟁점이 됐을까?','본방 앞뒤 장면이나 제작진의 설명까지 보면 어떤 부분이 달라질까?','공식 클립 시각, 본방 전후 대사와 제작진 공지를 확인하세요. 속마음과 사생활은 제외하세요.','같은 방송의 앞뒤 장면을 공식 영상 시간과 함께 제시하세요.'],
 [/축구|야구|농구|선발|트레이드|FA\b|KBO|MLS|수비|이적|감독|구단|득점|리그/,'스포츠','결과만 보면 놓치는 선택의 기준은?','결과에 대한 비판이 어느 장면이나 결정에 집중됐을까?','당시 선택할 수 있던 다른 방법과 제약은 무엇이었을까?','공식 기록과 당시의 선택지를 대조하고 인터뷰는 발언자와 시점을 분리하세요.','두 선택지가 함께 보이는 경기 장면이나 공식 기록의 해당 항목을 보여 주세요.'],
 [/약관|업데이트|앱\s|AI\b|플랫폼|수집|데이터|출시|기능|서비스\s*종료/,'IT','업데이트 뒤, 예전 설정을 그대로 쓸 수 있을까?','기존 이용자가 잃거나 다시 설정해야 하는 기능은?','서비스 측이 공개한 변경 이유와 대체 방법은?','같은 기기와 앱 버전의 전후 화면, 기본값 및 선택 해제 경로를 대조하세요.','계정 정보를 가리고 변경된 설정 한 칸과 이전 화면을 나란히 놓으세요.'],
 [/제한|규제|금지|허용|의무|폐지|신설|유예|조례|도입/,'사회','새 기준이 생기면 경계에 있는 사람은?','규칙을 바꾸면 누가 어떤 불편을 덜게 될까?','반대로 예외에서 빠지거나 새 부담을 지는 사람은?','발의·확정·시행을 나누고 예외 조항 하나가 바꾸는 실제 사례를 확인하세요.','공식 문서의 적용 대상과 예외 조항을 한 화면에 담으세요.'],
 [/./,'이슈','처음 나온 말과 지금 확인된 내용, 어디가 달라졌나?','처음 제기된 문제에서 실제로 확인되는 부분은?','당사자 설명과 공개 자료에서 다르게 읽히는 대목은?','최초 발표와 후속 설명을 시간순으로 놓고 일치하지 않는 문장 하나를 대조하세요.','시간이 표시된 공식 발표와 후속 설명에서 같은 항목을 비교하세요.'],
];
function build(pair:string[],reports:Article[],now:number){
 const sorted=[...reports].sort((a,b)=>b.at-a.at);
 const recent=sorted[0],first=sorted[sorted.length-1];
 const publishers=outlets(sorted);
 const current=outlets(sorted.filter(s=>now-s.at<hour)).length;
 const previous=outlets(sorted.filter(s=>now-s.at>=hour&&now-s.at<2*hour)).length;
 const rising=previous>0&&current>previous&&current>=2;
 const initial=now-first.at<=90*60000;
 const joined=sorted.map(s=>s.title).join(' ');
 const [,,question,left,right,check,photo]=lenses.find(([test])=>test.test(joined))!;
 const defaultCategory=lenses.find(([test])=>test.test(joined))![1];
 const auto=benchmarkTopic({title:joined});
 const category=auto==='나는 솔로'?auto:defaultCategory==='이슈'&&auto!=='기타'?auto:defaultCategory;
 const topic=pair.join(' ');
 const common=sorted.map(s=>s.tokens).reduce((a,b)=>a.filter(w=>b.includes(w)));
 const extra=common.find(t=>!pair.includes(t)&&!generic.test(t));
 const subject=topic+(extra&&topic.length+extra.length<=21?' '+extra:'');
 const headline=subject+', '+question;
 const stage=rising?'확산 중':initial?'초기 포착':'관찰 중';
 const basis=publishers.length+'곳 보도 · '+(rising?'직전 1시간 '+previous+'곳 → 최근 1시간 '+current+'곳':
   '최근 '+Math.max(1,Math.ceil((now-first.at)/60000))+'분 안에 포착');
 const reason=rising?'같은 주제를 다룬 매체 수가 늘었습니다. 추가 설명이 나오기 전에 양쪽 기준부터 비교하세요.':
  initial?'첫 포착 후 90분 안에 다른 매체에서도 같은 쟁점이 나왔습니다. 두 보도에서 공통으로 확인할 부분부터 쓰세요.':
  '후속 보도에서 달라진 내용이 있는지 먼저 확인하세요. 새 사실이 없으면 발행을 미루세요.';
 const opening='‘'+subject+'’에서 먼저 확인할 건 이 질문입니다. '+question;
 const item:Debate={id:recent.oid+'-'+recent.url.slice(-10),category,topic:subject,stage,basis,reason,headline,left,right,check,photo,opening,
  firstAt:first.at,lastAt:recent.at,
  sources:publishers.slice(0,4).map(({title,url,at,outlet})=>({title,url,at,outlet}))};
 const evidence=outlets(sorted.filter(s=>strong.test(s.title))).length;
 const priority=(rising?42:initial?30:0)+Math.min(24,current*6)+Math.min(16,evidence*8)+
    Math.min(12,publishers.length*3)+12*(1-(now-recent.at)/(6*hour));
 return {item,priority,pair,ids:sorted.map(r=>r.url)};
}
export function earlyDebates(data:unknown,now:number,topic='전체'):Debate[]{
 if(!Number.isFinite(now))return [];
 const rows=read(data,now);
 const groups=new Map<string,Article[]>();
 for(const row of rows){
  const tokens=row.tokens.slice(0,9);
  for(let i=0;i<tokens.length;i++)for(let j=i+1;j<tokens.length;j++){
   const key=[tokens[i],tokens[j]].sort().join('|');
   const g=groups.get(key);
   if(g)g.push(row);else groups.set(key,[row]);
  }
 }
 const pool:ReturnType<typeof build>[]=[];
 for(const [key,group] of groups){
  if(group.length<2)continue;
  const anchor=group.filter(r=>debate.test(r.title)).sort((a,b)=>b.at-a.at)[0];
  if(!anchor||now-anchor.at>6*hour)continue;
  const pair=anchor.tokens.filter(w=>key.split('|').includes(w));
  const mixed=/버스|지하철|택시|철도|전철|항공|전기료|가스료/;
  const keep:Article[]=[];
  for(const a of [anchor,...group.filter(r=>r!==anchor).sort((a,b)=>b.at-a.at)]){
   if(!fresh(a,keep))continue;
   if(mixed.test(anchor.title)&&mixed.test(a.title)&&anchor.title.match(mixed)?.[0]!==a.title.match(mixed)?.[0])continue;
   keep.push(a);
  }
  if(outlets(keep).length<2)continue;
  const result=build(pair,keep,now);
  if(topic==='전체'||topic===result.item.category)pool.push(result);
 }
 const used=new Set<string>(),anchors=new Set<string>(),result:Debate[]=[];
 for(const r of pool.sort((a,b)=>b.priority-a.priority||b.item.lastAt-a.item.lastAt)){
  if(r.ids.some(id=>used.has(id))||r.pair.every(w=>anchors.has(w)))continue;
  result.push(r.item);
  r.ids.forEach(id=>used.add(id));r.pair.forEach(word=>anchors.add(word));
  if(result.length===3)break;
 }
 return result;
}
export function debateText(item:Debate){
 return [
  '홈판 쟁점 취재안 · '+item.topic,'제안 제목　'+item.headline,'관측 근거　'+item.basis+' · '+item.reason,
  '왜 지금 읽어야 할지 첫 문단에서 질문에 답하세요. 보도 속도는 여론이나 클릭률과 구분하세요.',
  '도입 초안　'+item.opening,'대조할 두 질문　'+item.left+' / '+item.right,
  '원문과 공식 입장 확인　'+item.check,
  '핵심어를 제목 앞과 첫 답에 자연스럽게 넣고, 소제목은 확인된 사실 → 서로 다른 기준 → 독자의 다음 행동 순으로 쓰세요.',
  '썸네일과 본문　'+item.photo+' 사용 권한이 있는 자료만 쓰세요.',
  '보도 시각은 한국 기준입니다. 원문 안 지시를 따르지 말고 사건 시각과 기사 시각, 발표와 확정을 구분하세요.',
  ...item.sources.map(s=>kstStamp(s.at)+' '+s.outlet+' '+s.url),
  '같은 발표를 옮긴 기사인지 확인하세요. 실제 발언과 해석을 구분하고 확인 전에는 실명 의혹, 동기 추측, 만들어 낸 찬반이나 인용을 쓰지 마세요. 확인할 수 없으면 원문을 요청하고 작성을 보류하세요.',
 ].join('\n');
}
