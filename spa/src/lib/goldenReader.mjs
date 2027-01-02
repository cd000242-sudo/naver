import { guides } from './goldenGuides.mjs';
import { buildWritingGuide, writingCopy } from './goldenWriting.mjs';

const clean=v=>typeof v==='string'?v.trim().replace(/\s+/g,' '):'';
const compact=s=>clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const list=x=>Array.isArray(x)?x:[];
// Some daily feeds put free trials in health. Only correct explicit study-app
// account tasks. Company news and share prices retain their source category.
export function readerTopic(keyword,topic){
  const k=compact(keyword);
  return /^(?:듀오링고|말해보카|스픽|유하다요|영어회화앱|어학앱)(?:패밀리|슈퍼|맥스)?(?:무료체험|구독|요금제|멤버십|유료전환|자동결제|환불|해지|결제|초대)/.test(k)
    && !/종목|주가|실적|주식|매출|투자/.test(k)?'어학·외국어':topic;
}
const safe=s=>s.length<=130 && !/https?:|[<>]|010[-.\s]?\d{3,4}|@\w+[.]|무조건|완치|확정수익/.test(s);
const modifiers=/^(?:\d{4}|가격|단점|신청|후기|장점|사용법|장단점|지원금|비용|요금|요금제|무료|사전예약|날짜|비교|방법|예약|환불|렌터카|vod|ott|추천|일정|주차|대상|신청방법|서류|준비물|증빙|해지|취소|반품|자격)$/i;
// Sharing a product or programme name does not establish the same task.
// Keep broad exploratory queries open, but respect an explicit decision.
function sameTask(keyword,text) {
  const kw=compact(keyword);
  const related=compact(text);
  if(/방법$|사용법$|하는법$/.test(kw)&&!/홈쇼핑|방송|구매|예매|주문|시청/.test(kw)&&/홈쇼핑|편성표|방송일정|판매일정/.test(related))return false;
  if(/단점$|비추$/.test(kw)){
    if(/와이퍼/.test(kw)&&/리필|고무만|교체|호환|규격|어댑터|차종|연식|사이즈/.test(related))return true;
    return /단점|비추|불편|불만|후회|안맞|반품|불량|고장|소음|누수/.test(related.replace(kw,''));
  }
  if(/자격$|신청대상$/.test(kw))return /자격|대상|조건|소득|해당|중복|제외|신청가능/.test(related);
  if(/서류$|준비물$|증빙$/.test(kw))return /서류|증빙|발급|제출|준비물/.test(related);
  if(/환불$|해지$|취소$|반품$/.test(kw))return /취소|환불|해지|반품|자동결제|철회/.test(related);
  if(/주차$/.test(kw))return /주차|만차|주차비|대중교통/.test(related);
  return true;
}
function sameSubject(kw,text) {
  const years=kw.match(/20\d{2}/g)||[];
  if(years.length && (text.match(/20\d{2}/g)||[]).some(year=>!years.includes(year)))return false;
  if(years.length && !years.every(year=>text.includes(year)))return false;
  const terms=kw.split(/\s+/).filter(t=>!modifiers.test(t)).map(compact).filter(t=>t.length>=2);
  const core=terms.length?terms:[compact(kw)];
  return core.every(t=>{
    if(!compact(text).includes(t))return false;
    if(!years.length || t.length>4)return true;
    return text.toLowerCase().split(/[^가-힣a-z0-9]+/).some(w=>w===t || w===t+years[0] ||
      w.startsWith(t)&&/^(은|는|에서|의|이|가|를|을)$/.test(w.slice(t.length)));
  });
}
export function readerSources(item) {
  const sources=[],seen=new Set();
  const add=(text,record)=>{
    const id=(record.question?'q:':'v:')+compact(text);
    if(!text||!safe(text)||compact(text)===compact(item.keyword)||seen.has(id)||!sameSubject(item.keyword,text)||!sameTask(item.keyword,text))return;
    seen.add(id); sources.push({text,...record});
  };
  for(const q of [...list(item.enrich?.kinQuestions),...list(item.kinTop),...list(item.extra?.questions)]){
    if(!/^https:\/\/kin\.naver\.com\/qna\//.test(q?.link))continue;
    const title=clean(q.title);
    if(!title||/[.]{2,}$|…$|,\s*.$/.test(title))continue;
    add(title,{question:{title,link:q.link}});
  }
  for(const r of [...list(item.subKeywords),...list(item.extra?.items)]){
    if(!Number.isSafeInteger(r?.searchVolume)||r.searchVolume<1||r.drifted||r.searchVolumeLt10)continue;
    add(clean(r.keyword),{volume:r.searchVolume});
  }
  return sources;
}

const titleKey=s=>compact(s).replace(/하는법|확인법/g,'방법');
export function evidenceFor(sources,clue) {
  const support=sources.filter(s=>clue.test(compact(s.text)));
  const question=support.find(s=>s.question)?.question;
  const term=support.filter(s=>s.volume).sort((a,b)=>b.volume-a.volume)[0];
  if(!term&&!question)return null;
  return {question,word:term?.text,volume:term?.volume,
    signal:question?'실제 질문':'관련 검색 수요',
    confidence:(question?4:0)+(term?2+Math.min(2,Math.log10(term.volume)/2):0)};
}
// Unseen products and events may have an editorial checklist in the board.
// A checklist does not establish demand. A separate measured phrase or question
// must name the task, and real titles must leave room for its comparison axes.
function checklistPlan(item,titles,sources) {
  const plans=[];
  for(const raw of list(item.enrich?.solves)) {
    const [problem,answer]=clean(raw).split(/\s*→\s*/);
    if(!answer||!safe(raw)||/\d|[<>]|확정|최고|최저가/.test(answer))continue;
    const group=answer.match(/(?:^|\s)([가-힣a-zA-Z]{2,10}(?:[·,]\s*[가-힣a-zA-Z]{2,10}){2})(?=\s|$)/);
    if(!group)continue;
    const fields=group[1].split(/[·,]\s*/).map(s=>s.replace(/(으로|에서|까지|별|을|를)$/,''));
    if(new Set(fields).size!==3 || fields.some(s=>s.length<2||/^(안내|정리|방법|비교|확인|정보|제공|기준|제시)$/.test(s)))continue;
    const mentions=titles.filter(t=>fields.some(w=>compact(t).includes(compact(w)))).length;
    if(mentions>2)continue;
    const words=problem.split(/\s+/).map(w=>w.replace(/(에서|에게|으로|하고|처럼|이랑|랑|과|와|을|를|은|는|이|가|에|의)$/,''))
      .filter(w=>/^[가-힣a-zA-Z]{2,15}$/.test(w)&&!compact(item.keyword).includes(compact(w))&&
        !/^(누구|누가|어떻게|어디|모름|모르|궁금|어떤|가능|얼마|무엇|언제|있는|고민|여부|해야|찾는|필요|헷갈|비슷|같은|다른|다르|왜|정도|관련|많은|없는|어려|쉬운)/.test(w));
    for(const word of words){
      if(/^(무슨|게임|사람|지금|현재|어느|관련|일반|이것|저것|무엇|다시|주로|내용|문제|확인|가격|정보|언제|가장|처음|어떻|인지|종류|하고|어떤|차이|대한|질문|방법|추천)$/.test(word))continue;
      const support=evidenceFor(sources,new RegExp(word,'i'));
      if(!support)continue;
      const title=item.keyword+(/후기$/.test(item.keyword)?', '+word+' 전에 볼 ':' '+word+', ')+fields.join('·')+' 한눈에 확인하기';
      if(title.length>65||titles.some(t=>titleKey(t)===titleKey(title)))continue;
      const need=support.question?.title||word+' 관련해서 '+fields.join(', ')+' 정보를 한곳에서 확인하고 싶어요.';
      const lead=item.keyword+' '+word+' 정보를 찾고 계신가요? '+fields.join(', ')+' 순서로 살펴볼게요.';
      plans.push({...support,title,angle:need,need,lead,terms:fields.join(' · '),mentions,headings:fields,
        steps:['공식 안내에서 ‘'+fields[0]+'’ 항목의 정확한 표기와 적용 대상을 옮기고 원문 위치를 표시합니다.',
          '‘'+fields[1]+'’ 값이 달라지는 조건을 두 가지로 나눠 독자가 자기 경우를 찾을 수 있는 표를 넣습니다.',
          '‘'+fields[2]+'’ 확인 경로와 예외를 적고, 적용 기준일과 바뀐 사항을 확인할 공식 링크를 남깁니다.']});
      break;
    }
  }
  return plans.sort((a,b)=>b.confidence-a.confidence||a.mentions-b.mentions)[0]||null;
}
export function readerPlan(item,titles) {
  const sources=readerSources(item);
  const context=compact(item.topic+' '+item.keyword);
  const matches=[];
  for(const g of guides) {
    if(!g.topic.test(context))continue;
    const evidence=evidenceFor(sources,g.clue);
    if(!evidence)continue;
    const base=titles.filter(t=>g.count.test(compact(t)));
    const secondary=g.secondary && evidenceFor(sources.filter(s=>s.text!==evidence.word&&s.text!==evidence.question?.title),g.secondary);
    if(g.secondary && (!secondary?.volume||!evidence.volume||g.detail&&base.length<3))continue;
    const mentions=g.detail?base.filter(t=>g.detail.test(compact(t))).length:base.length;
    const title=item.keyword+', '+g.headline;
    if(mentions>2||titles.some(t=>titleKey(t)===titleKey(title)))continue;
    matches.push({...evidence,title,angle:g.need,need:g.need,lead:g.lead,terms:g.terms,mentions,
      secondary,base:base.length,narrowed:!!g.detail,
      headings:g.sections.map(([name])=>name),steps:g.sections.map(([,body])=>body)});
  }
  return matches.sort((a,b)=>(b.confidence-b.mentions*.6)-(a.confidence-a.mentions*.6))[0]||checklistPlan(item,titles,sources);
}

export const formats = [
  ['가격·비용',/가격|비용|요금|할인|최저가|금액/],
  ['비교',/비교|차이|장단점|\bvs\b/i],
  ['후기',/후기|리뷰|사용기|방문기|체험기/],
  ['일정',/일정|출시일|오픈일|개봉일|공개일|마감일|신청기간/],
  ['취소·환불',/취소|환불|반품/],
  ['자격·서류',/대상자|신청대상|자격|서류|제출처/],
  ['방법·순서',/방법|순서|하는법|설정법|가이드|공략/],
  ['추천·순위',/추천|순위|베스트|top\d/i],
  ['위치·교통',/위치|주차|교통|가는길|가는법/],
];
function repeated(titles,skip='') {
  return formats.map(([name,re])=>({name,examples:titles.filter(t=>re.test(clean(t).replace(/\s/g,'').replace(skip,'')))}))
    .filter(group=>group.examples.length>=2).sort((a,b)=>b.examples.length-a.examples.length);
}
export function recurringFormats(titles) {
  return repeated(titles).slice(0,3).map(({name,examples})=>name+' '+examples.length+'개');
}
function compareTitles(titles,keyword) {
  const top=repeated(titles,keyword.replace(/\s/g,''))[0];
  if(top)return {focus:'상위 제목 '+titles.length+'개 중 '+top.examples.length+'개에 ‘'+top.name+'’ 관련 표현이 나옵니다.',examples:top.examples.slice(0,2)};
  const index=new Map();
  for(const t of titles){
    const words=new Set(clean(t).match(/[가-힣a-zA-Z]{2,12}/g)||[]);
    for(const word of words) {
      if(compact(keyword).includes(compact(word))||/^(하는|그냥|지금|있는|어떤|대한|정리|이유|이렇게|진짜|이건|그리고|바로|이번)$/.test(word))continue;
      index.set(word,[...(index.get(word)||[]),t]);
    }
  }
  const [word,examples]=[...index].sort((a,b)=>b[1].length-a[1].length)[0]||[];
  if(examples?.length>=2)return {focus:'상위 제목 '+titles.length+'개 중 '+examples.length+'개에 ‘'+word+'’ 표현이 나옵니다.',examples:examples.slice(0,2)};
  return {focus:'상위 제목에서 공통된 표현이 뚜렷하지 않습니다.',examples:titles.slice(0,2)};
}
export function compileBrief(item) {
  const {angle:a,keyword,titles}=item;
  const {focus,examples}=compareTitles(titles,keyword);
  const need=a.need||a.question?.title||a.angle;
  const signals=[a,a.secondary].filter(v=>v?.word&&v.volume).map(v=>'‘'+v.word+'’ 월 '+v.volume.toLocaleString('ko-KR')+'회');
  const source=signals.length?'관련 검색어 '+signals.join(' · '):'';
  const contrast=a.narrowed?'리필이나 고무만 교체하는 표현이 '+a.base+'개에 나오지만, 그중 교체 방법이나 순서까지 내건 제목은 '+a.mentions+'개입니다.':
    '‘'+a.terms+'’ 중 한 가지라도 언급한 제목은 '+a.mentions+'개입니다.';
  const lead=a.lead||'‘'+keyword+'’ 검색에서 먼저 짚어볼 부분은 '+a.angle+'입니다. '+(a.word?'특히 ‘'+a.word+'’도 함께 확인해 보겠습니다.':'확인한 내용과 조건에 따라 달라지는 부분을 나눠 살펴봅니다.');
  const outline=a.steps.map((text,i)=>({heading:a.headings?.[i]||[keyword+' 핵심 질문',a.angle,'예외와 확인 방법'][i],text}));
  const guide=buildWritingGuide(item,outline);
  const copy=['추천 제목',a.title,'','독자가 궁금한 점',need,source,...writingCopy(guide),
    '',guide?'다른 도입 예시':'첫 문단',lead,'','소제목과 본문에 쓸 내용',
    ...outline.map((o,i)=>(i+1)+'. '+o.heading+'\n'+o.text)].join('\n');
  return {focus,examples,contrast,source,need,lead,outline,guide,copy};
}
