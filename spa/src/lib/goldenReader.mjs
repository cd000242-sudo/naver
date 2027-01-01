import { guides } from './goldenGuides.mjs';

const clean=v=>typeof v==='string'?v.trim().replace(/\s+/g,' '):'';
const compact=s=>clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const list=x=>Array.isArray(x)?x:[];
const safe=s=>s.length<=130 && !/https?:|[<>]|010[-.\s]?\d{3,4}|@\w+[.]|무조건|완치|확정수익/.test(s);
const modifiers=/^(?:\d{4}|가격|단점|신청|후기|장점|사용법|장단점|지원금|비용|요금|요금제|무료|사전예약|날짜|비교|방법|예약|환불|렌터카|vod|ott|추천|일정|주차|대상|신청방법)$/i;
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
    if(!text||!safe(text)||compact(text)===compact(item.keyword)||seen.has(id)||!sameSubject(item.keyword,text))return;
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
    if(g.secondary && (base.length<3||!secondary?.volume||!evidence.volume))continue;
    const mentions=g.detail?base.filter(t=>g.detail.test(compact(t))).length:base.length;
    const title=item.keyword+', '+g.headline;
    if(mentions>2||titles.some(t=>titleKey(t)===titleKey(title)))continue;
    matches.push({...evidence,title,angle:g.need,need:g.need,lead:g.lead,terms:g.terms,mentions,
      secondary,base:base.length,
      headings:g.sections.map(([name])=>name),steps:g.sections.map(([,body])=>body)});
  }
  return matches.sort((a,b)=>(b.confidence-b.mentions*.6)-(a.confidence-a.mentions*.6))[0]||null;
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
export function compileBrief({angle:a,keyword,titles}) {
  const {focus,examples}=compareTitles(titles,keyword);
  const need=a.need||a.question?.title||a.angle;
  const signals=[a,a.secondary].filter(v=>v?.word&&v.volume).map(v=>'‘'+v.word+'’ 월 '+v.volume.toLocaleString('ko-KR')+'회');
  const source=signals.length?'관련 검색어 '+signals.join(' · '):'';
  const contrast=a.secondary?'리필이나 고무만 교체하는 표현이 '+a.base+'개에 나오지만, 그중 교체 방법이나 순서까지 내건 제목은 '+a.mentions+'개입니다.':
    '‘'+a.terms+'’ 중 한 가지라도 언급한 제목은 '+a.mentions+'개입니다.';
  const lead=a.lead||'‘'+keyword+'’ 검색에서 먼저 짚어볼 부분은 '+a.angle+'입니다. '+(a.word?'특히 ‘'+a.word+'’도 함께 확인해 보겠습니다.':'확인한 내용과 조건에 따라 달라지는 부분을 나눠 살펴봅니다.');
  const outline=a.steps.map((text,i)=>({heading:a.headings?.[i]||[keyword+' 핵심 질문',a.angle,'예외와 확인 방법'][i],text}));
  const copy=['추천 제목',a.title,'','독자가 궁금한 점',need,source,'','첫 문단',lead,'',...outline.map((o,i)=>(i+1)+'. '+o.heading+'\n'+o.text)].join('\n');
  return {focus,examples,contrast,source,need,lead,outline,copy};
}
