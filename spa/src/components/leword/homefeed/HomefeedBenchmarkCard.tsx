import { useState } from 'react';
import { SOLO_TOPIC, soloSeasonLabel } from '../../../lib/homefeedTopic.mjs';

import { bridgeBenchmarkTitles } from '../../../lib/bridge';
import { countedOn } from '../../../lib/homeKeywordBriefing';
import { benchmarkTime, metricText, type BenchmarkCandidate } from '../../../lib/homefeedBenchmarkModel.mjs';
import type { HomefeedEvidence } from '../../../lib/homefeedEvidence.mjs';
// 그래프 · 성과 내는 순서(2026-10-22 사장님 "홈판 추천에는 그래프가 안 나오네요 · 어떻게 활용해야 성과가 나는지 모르겠다")
import type { AdsenseCard } from '../../../lib/adsenseBenchmarkModel.mjs';
import type { KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { DemandBlock } from '../adsense/AdsenseDemand';
import KeywordGraph from '../shared/KeywordGraph';
import { DemandStep, trackUrl } from '../shared/BenchmarkPlaybook';
import { benchmarkInput, buildArticleGuide, cleanList } from '../../../lib/articleGuide';
import { canonicalPostUrl } from '../../../lib/dailyProof';
import { angleText, homeAngle, type AngleIndex } from '../../../lib/homeAngle';
import { briefOf } from '../../../lib/homeBrief';
import { readDirection } from '../../../lib/homeDirection';
import { homeInstruction, type WritingInput } from '../../../lib/homeWriting';
import { HomeAnglePanel } from '../HomeAnglePanel';
import { HomeSteps } from '../HomeSteps';
import BenchmarkSources from './BenchmarkSources';
import HomefeedCardQuick from './HomefeedCardQuick';
import HomefeedAngleCard from './HomefeedAngleCard';
const monthDay=(day:string)=>{const m=/^\d{4}-(\d{2})-(\d{2})$/.exec(day||'');return m?`${Number(m[1])}/${Number(m[2])}`:day;};
const LABELS = {'review-now':'지금 검토',verify:'추가 확인',stale:'시점 재검토'};
function TitleRow({label,text,editor=false}:{label:string;text:string;editor?:boolean}) {
 const [notice,setNotice]=useState('');
 const copy=async()=>{try {await navigator.clipboard.writeText(text);setNotice('복사됨');} catch {setNotice('제목을 선택해 복사해 주세요');}};
 return <div className={`hfb-title-row${editor?' editor':''}`}><span>{label}</span><p>{text}</p><button type="button" onClick={()=>void copy()} aria-label={`${label} 제목 복사`}>복사</button><small role="status">{notice}</small></div>;
}
/** 카드 맨 위 소재 제목 복사(2026-10-10 사장님 "이 제목도 복사 가능하게"). */
function CopyHeadline({text}:{text:string}) {
 const [notice,setNotice]=useState('');
 const copy=async()=>{try {await navigator.clipboard.writeText(text);setNotice('복사됨');} catch {setNotice('제목을 선택해 복사해 주세요');}};
 return <span className="hfb-headline-copy"><button type="button" onClick={()=>void copy()} aria-label="소재 제목 복사">복사</button><small role="status">{notice}</small></span>;
}
// 소재 1개당 홈판 후킹형 제목 20개. 검색형은 없다 — 홈판은 제목이 멈추게 해야 한다.
/** 앱이 즉석으로 지은 제목은 이 브라우저에만 기억한다 — 새로고침해도 다시 보이게(다음 회차가 붙이면 그쪽이 우선). */
const MADE_KEY=(id:string)=>`leword.hfb.madeTitles.${id}`;
function readMade(id:string):string[] {try {return cleanList(JSON.parse(localStorage.getItem(MADE_KEY(id))||'null'),20,120);} catch {return [];}}
function MakeTitles({c,onMade}:{c:BenchmarkCandidate;onMade:(titles:string[])=>void}) {
 const [state,setState]=useState<'idle'|'loading'>('idle');
 const [note,setNote]=useState('');
 const make=async()=>{
  setState('loading');setNote('');
  const card={id:c.id,keyword:c.keyword,category:c.category||'',title:c.title||'',summary:c.summary||'',sourceTitles:(c.sources||[]).map((s:{title?:string})=>s?.title||'').filter(Boolean).slice(0,6),relatedKeywords:(c.relatedKeywords||[]).slice(0,8)};
  const r=await bridgeBenchmarkTitles(card).catch(()=>null);
  setState('idle');
  if (!r) {setNote('앱 연결을 확인한 뒤 다시 시도해 주세요. 위 초안은 계속 쓸 수 있습니다.');return;}
  const made=r.status==='ok'?cleanList(r.result.titles,20,120):[];
  if (made.length) {try {localStorage.setItem(MADE_KEY(c.id),JSON.stringify(made));} catch { /* 기억 못 해도 화면엔 보인다 */ } onMade(made);return;}
  if (r.status==='ok') {setNote('검사를 통과한 제목이 없었습니다 — 한 번 더 눌러 주세요.');return;}
  if (r.status==='offline') {setNote('PC 에서 LEWORD 앱을 켜 두면 내 구독 AI 로 바로 만듭니다 — 앱을 켠 뒤 다시 눌러 주세요.');return;}
  if (r.status==='outdated') {setNote('LEWORD 앱이 구버전이라 이 기능이 없습니다 — 앱을 최신 버전으로 업데이트해 주세요.');return;}
  setNote(r.message||'만들지 못했습니다 — 잠시 뒤 다시 눌러 주세요.');
 };
 return <div className="hfb-title-empty"><p>정기 수집 때 일부 소재에만 AI 제목이 붙습니다. 위 초안은 소재에서 뽑은 제안입니다. 다른 제목이 필요하면 PC에서 LEWORD 앱을 켜고 내 구독 AI로 만들어 보세요.</p>
  <button type="button" className="hfb-title-make" disabled={state==='loading'} onClick={()=>void make()}>{state==='loading'?'제목 만드는 중… (약 1~2분)':'지금 제목 만들기 · 내 구독 AI'}</button>
  {note&&<small role="status">{note}</small>}</div>;
}
function TitleList({titles,drafts,editorTitle,c,setMade}:{titles:string[];drafts:string[];editorTitle:string;c:BenchmarkCandidate;setMade:(titles:string[])=>void}) {
 const options=titles.length?titles:drafts;
 const [open,setOpen]=useState(false);
 const [notice,setNotice]=useState('');
 const shown=open?options:options.slice(0,5);
 const copyAll=async()=>{try {await navigator.clipboard.writeText(options.join('\n'));setNotice(`${options.length}개 복사됨`);} catch {setNotice('제목을 선택해 복사해 주세요');}};
 return <div className="hfb-title-box">
  <div className="hfb-title-head" style={{flexWrap:'wrap'}}><h4>{titles.length?'홈판 후킹형 제목':'제목 초안'} <span>{options.length}개</span></h4><button type="button" onClick={()=>void copyAll()}>제목 전체 복사</button><small role="status">{notice}</small></div>
  {editorTitle&&<TitleRow label="편집자 제목" text={editorTitle} editor/>}
  {shown.map((text,i)=><TitleRow key={text} label={`${i+1}`} text={text}/>)}
  {titles.length===0&&<MakeTitles c={c} onMade={setMade}/>}
  {titles.length>5&&<button type="button" className="hfb-title-more" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?'접기':`나머지 ${titles.length-5}개 더 보기`}</button>}
  {titles.length>0&&<p className="hfb-caption">따옴표로 시작하는 제목은 독자의 반응·상황을 표현한 초안입니다. 실제 발언 인용 여부는 원문에서 확인해 주세요.</p>}
 </div>;
}
/*
 * 실측 홈판 증거(2026-10-01) — 어드바이저가 잰 실제 홈판 상위 · 내 블로그 홈판 유입과 맞댄 결과. 확률이 아니라 확인된 사실만 단다.
 */
/** [썼어요] mark (2026-11-15) — kept in this browser only; the board uses it for the next-day follow-up line. */
function WrittenToggle({written,onToggle}:{written:boolean;onToggle:()=>void}) {
 return <button type="button" className="hfb-written" aria-pressed={written} onClick={onToggle}>{written?'썼어요 표시됨':'썼어요'}</button>;
}
const keyTitle=(text:string)=>text.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/gu,'').replace(/\s+/gu,' ').trim();
function cardStory(c:BenchmarkCandidate){
 // Related posts share a cluster. Only an unambiguous matching headline identifies the main article.
 const title=keyTitle(c.title);
 const exact=new Map<string,string>();
 for(const item of c.sources){
  if(!title||!item.url||keyTitle(item.title)!==title)continue;
  const url=canonicalPostUrl(item.url)||(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(item.url)?item.url:'');
  if(url&&!/^01[016789]\d{7,8}$/.test(url.split('/')[3]))exact.set(url,item.summary);
 }
 const url=exact.size===1?[...exact.keys()][0]:'';
 // The brief drops contact details and sentences that try to give orders, before anything reaches the screen or the clipboard.
 const brief=briefOf(c,exact.get(url)||c.summary);
 return {title:c.title,category:c.category,keyword:c.keyword,url,summary:brief.summary,brief};
}

/*
 * Closed by default on the board (2026-12-24 owner: tidy up). One closed card is a photo, a title and two copy buttons;
 * the rest is built only when the reader opens it. Without `open` the whole card is shown.
 */
export default function HomefeedBenchmarkCard({candidate:c,angleIndex,activeSeason,evidence,enrich,written=false,onToggleWritten,open=true,onToggle}:{open?:boolean;onToggle?:()=>void;candidate:BenchmarkCandidate;angleIndex?:AngleIndex|null;activeSeason?:number|null;evidence?:HomefeedEvidence|null;enrich?:KeywordEnrich;written?:boolean;onToggleWritten?:()=>void}) {
 const proof=evidence?.homefeed;
 // 그래프 검색어 = 작성 안내의 노릴 검색어 첫 번째(카드 keyword 는 기사 제목 조각이라 데이터랩 기록이 없다 — 2026-10-22 실측)
 const searchQuery=c.searchTargets[0]||'';
 const demandCard={id:c.id,keyword:searchQuery,metrics:{query:searchQuery},demand:enrich?.demand} as unknown as AdsenseCard;
 const [made,setMade]=useState<string[]>(()=>readMade(c.id));
 const titles=c.homeTitles.length?cleanList(c.homeTitles,20,120):made;
 const drafts=buildArticleGuide(benchmarkInput(c,titles)).drafts;
 const story=cardStory(c);
 const angle=angleIndex?homeAngle(angleIndex,story):null;
 // The guide does not wait for the evidence index: without an angle it is built from the card alone.
 const bestTitle=angle?.ready||angle?.written?angle.title:titles[0]||'';
 const own:WritingInput={...story.brief,category:c.category,headline:c.title||c.keyword,url:story.url,title:bestTitle,written:!!bestTitle};
 const instruction=angle?angleText(angle):homeInstruction(own);
 const toggle=onToggle&&<button type="button" className="hfb-open" aria-expanded={open} onClick={onToggle}>{open?'접기':'쓰는 순서 보기'}</button>;
 const pack=c.anglePack;
 // Titles made on the reader's own PC are kept; the pack's own titles are already on the card.
 const spare=pack?made:titles;
 const quick=pack?<HomefeedAngleCard c={c} pack={pack} input={own} open={open}/>:<HomefeedCardQuick c={c} instruction={instruction} title={bestTitle} direction={readDirection(story.brief.direction)} enrich={enrich}/>;
 return <article id={`hfb-card-${c.id}`} tabIndex={-1} className={`hfb-card ${c.recommended?'recommended':''}${open?' is-open':pack?' has-title has-angle':bestTitle?' has-title':''}`}>
  <div className="hfb-card-top"><span className={`hfb-status ${c.status}`}>{LABELS[c.status]}</span>{c.recommended&&<span className="hfb-star" aria-label="우선 검토 추천">★ 추천</span>}{proof&&<span className={`hfb-proof ${proof.kind}`}>{proof.kind==='same-post'?'이 글이 실제 홈판':'비슷한 소재가 실제 홈판'} {proof.rank?`${proof.rank}위`:''} · {monthDay(proof.day)}</span>}{evidence?.mine&&<span className="hfb-proof mine">내 블로그 홈판 유입 소재 · {evidence.mine.count.toLocaleString('ko-KR')}회</span>}<span className="hfb-category">{c.category}{c.category===SOLO_TOPIC&&' · '+soloSeasonLabel(c,activeSeason??0)}</span><span className="hfb-timing">{c.freshnessLabel||'작성 시점 확인 필요'}</span></div>
  <div className="hfb-headline"><h3>{c.title||c.keyword}</h3><CopyHeadline text={c.title||c.keyword}/></div>
  {(!open||!angle||pack)&&quick}
  <div className="hfb-card-tools">{toggle}{onToggleWritten&&<WrittenToggle written={written} onToggle={onToggleWritten}/>}</div>
  {open&&<>
  {!pack&&(angle?<HomeAnglePanel key={angle.title} angle={angle}/>:<HomeSteps input={own}/>)}
  <p className="hfb-summary">{c.summary||'원문을 확인한 뒤 사건 내용을 정리해 주세요.'}</p>
  {c.summaryAttribution&&<p className="hfb-attribution">{c.summaryAttribution}</p>}
  <BenchmarkSources sources={c.sources} />
  {(proof||evidence?.mine)&&<div className="hfb-proof-box">{proof&&<p><b>실제 홈판 {proof.rank?`${proof.rank}위`:''} ({monthDay(proof.day)})</b> {proof.url?<a href={proof.url} target="_blank" rel="noopener noreferrer">{proof.title} ↗</a>:proof.title}</p>}{evidence?.mine&&<p><b>내 글 홈판 유입 {evidence.mine.count.toLocaleString('ko-KR')}회 ({monthDay(evidence.mine.day)})</b> {evidence.mine.title}</p>}<small>어드바이저 실측과 맞댄 결과입니다. 같은 소재라도 이번 글의 홈판 노출을 보장하지는 않습니다.</small></div>}
  <details className="hfb-reference" open={!onToggle&&!pack}>
   <summary>{spare.length?`다른 제목 ${spare.length}개 보기`:'내 구독 AI로 제목 더 만들기'}</summary>
   <TitleList key={bestTitle} titles={spare} drafts={drafts} editorTitle={c.homeTitle} c={c} setMade={setMade}/>
  </details>
  <details className="hfb-reference" open={!onToggle}><summary>지금 쓸지 · 검색 추이</summary>
  <p className="hfb-now"><DemandStep demand={enrich?.demand} fallback="원문 발행일과 사건일을 비교하고 후속 보도나 정정이 있는지 먼저 확인하세요." /></p>
  {/* 키워드 줄 = 노릴 검색어(2026-10-27 비평 3번) — 카드 keyword 는 기사 제목 조각(1,000장 중 975장)이라 검색량을 잴 수 없었다.
      작성 안내의 자동완성 검색어가 있을 때만 그리고, 수치는 검색어 덧붙이기(keyword-enrich)가 잰 실측만 쓴다. */}
  {searchQuery&&<div className="hfb-keyword"><span>같이 찾는 말</span><strong>{searchQuery}</strong><span>월 검색량 <b>{metricText(enrich?.measure?.searchVolume)}</b></span><span>블로그 문서 <b>{metricText(enrich?.measure?.documentCount)}</b>{enrich?.measure?.docsAt&&` (${countedOn(enrich.measure)})`}</span></div>}
  {enrich?.demand?<DemandBlock c={demandCard}/>:searchQuery&&<div style={{margin:'2px 0 12px'}}><KeywordGraph keyword={searchQuery}/></div>}
  <p className="hfb-caption"><a href={trackUrl(searchQuery||c.keyword)}>검색 순위 추적에 등록</a> · 검색 순위만 잽니다. 홈판 유입은 내 블로그 통계에서 확인하세요.</p>
  </details>
  <details className="hfb-reference"><summary>고른 까닭 · 사진 원문 · 공식 자료</summary>
   {c.why.length>0&&<div className="hfb-why"><ul>{c.why.map((reason,i)=><li key={i}>{reason}</li>)}</ul></div>}
   <div className="hfb-image-guide"><p>{c.imageGuide.instruction||'원출처의 이미지 재사용 조건을 확인하고 직접 촬영·제작한 이미지를 준비해 주세요.'}</p>{c.imageGuide.url&&<a href={c.imageGuide.url} target="_blank" rel="noopener noreferrer">캡처할 원문 열기 ↗</a>}</div>
   {c.officialSources.length>0&&<div className="hfb-image-guide"><h4>공식 자료</h4><ul className="hfb-source-list">{c.officialSources.map((s,i)=><li key={`${s.url}-${i}`}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title||s.url} ↗</a></li>)}</ul></div>}
  </details>
  <footer className="hfb-card-footer"><span>원글 발행 {benchmarkTime(c.publishedAt)}</span><span>사건 시점 {benchmarkTime(c.eventAt)}</span><span>수집 {benchmarkTime(c.capturedAt)} KST</span><span>홈판 노출 {c.homefeedExposure==='confirmed'?'확인 기록 있음':'미확인'}</span></footer>
  {onToggle&&<div className="hfb-card-tools end">{toggle}</div>}
  </>}
 </article>;
}
