import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { benchmarkTime, benchmarkView, filterBenchmarks, normalizeBenchmarkBoard, type BenchmarkBoard } from '../../../lib/homefeedBenchmarkModel.mjs';
import { mergeLiveBoardOffThread } from '../../../lib/homefeedLiveOffThread';
import { benchmarkCategories, currentSoloFirst, recentSoloReference, SOLO_TOPIC } from '../../../lib/homefeedTopic.mjs';
import { soloEpisode } from '../../../lib/soloEpisode';
import { fetchLiveFeeds } from '../../../lib/homefeedLiveFetch';
import { withGuides } from '../../../lib/homefeedGuides.mjs';
import { shuffleWithinTiers } from '../../../lib/hourlyShuffle.mjs';
import { useShuffleSeed } from '../../../lib/useShuffleSeed';
import { annotateEvidence, describeEvidence, evidenceSummary } from '../../../lib/homefeedEvidence.mjs';
import { loadAdvisorDaily } from '../../../lib/homefeedEvidenceLoad';
import type { AdvisorDailyView } from '../../../lib/myBlogSync';
import HomefeedBenchmarkCard from './HomefeedBenchmarkCard';
import HomefeedBenchmarkStyles from './HomefeedBenchmarkStyles';
import CountUp from '../../motion/CountUp';
import Reveal from '../../motion/Reveal';
import HomefeedTrendsPanel from './HomefeedTrendsPanel';
import UpcomingTopicsPanel from './UpcomingTopicsPanel';
import HomefeedSpeedPanel from './HomefeedSpeedPanel';
// 그래프 · 활용 순서(2026-10-22) — 검색어 덧붙이기(/data/keyword-enrich.json)를 카드에 넘기고, 판 맨 위에 성과로 바꾸는 순서
import { enrichKey, loadKeywordEnrich, type KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { BenchmarkHowTo } from '../shared/BenchmarkPlaybook';
// Beginner order · today's 3 · written marks (2026-11-15) — rules are in beginnerRank.ts / writtenTopics.ts
import { sortForBeginner, useBoardSort } from './beginnerRank';
import { findFollowUp, isWrittenCard, useWrittenTopics } from './writtenTopics';
import DailyTen from '../DailyTen';
import type { AngleIndex } from '../../../lib/homeAngle';

const FILTERS = [['all','전체'],['recommended','★ 우선 검토'],['review-now','지금 검토'],['verify','추가 확인'],['stale','시점 재검토']];
const SOURCE_STATUS = {ok:'수집 확인',failed:'수집 실패',unavailable:'확인 못함'};
/** 실측 홈판 증거로 거르기(2026-10-01) — 어드바이저 기록이 있을 때만 보인다. */
const PROOF_FILTERS = [['homefeed','실제 홈판 소재'],['mine','내 홈판 소재']];

export default function HomefeedBenchmarkBoard({onAnalyze}:{onAnalyze?:(keyword:string)=>void}) {
 const [data,setData] = useState<BenchmarkBoard|null>(null);
 const [loading,setLoading] = useState(true);
 const [error,setError] = useState('');
 const [category,setCategory] = useState('전체');
 const [activeSeason,setActiveSeason] = useState<number|null>(soloEpisode.season);
 const [angleIndex,setAngleIndex]=useState<AngleIndex|null>(null);
 const [status,setStatus] = useState('all');
 const [query,setQuery] = useState('');
 const [now,setNow] = useState(Date.now());
 const [limit,setLimit] = useState(12);
 const [sort,setSort]=useBoardSort();
 const [enrich,setEnrich] = useState<Map<string,KeywordEnrich>>(()=>new Map());
 useEffect(()=>{let alive=true;void loadKeywordEnrich().then(map=>{if(alive)setEnrich(map);});return()=>{alive=false;};},[]);
 const request = useRef<AbortController|null>(null);
 /** 실시간 수집이 성공한 시각 — 실패하면 CI 판(정기 수집)으로 그리고 그렇다고 적는다. */
 const [liveAt,setLiveAt] = useState<string|null>(null);
 const [liveFailed,setLiveFailed] = useState(false);
 const [livePending,setLivePending] = useState(false);
 /*
  * 실측 홈판 기록(사장님 2026-10-01 "1번 2번 3번 전부") — 앱이 켜져 있으면 앱에서, 아니면 비밀번호로 잠근 동기화본에서.
  * 없으면 판은 그대로 그리고 머리에 '로그인 · 동기화하면 표시된다'고 적는다.
  */
 const [advisor,setAdvisor] = useState<{from:'app'|'sync';daily:AdvisorDailyView}|null>(null);
 const loadAdvisor = useCallback(()=>{ void loadAdvisorDaily().then(setAdvisor).catch(()=>setAdvisor(null)); },[]);
 /*
  * 새로고침 = 벤치마크 원천을 그 자리에서 다시 긁는다(사장님 2026-10-01 "홈판은 시의성 · 속보성이 강력하니까").
  * 워커가 원천 원문을 받아 오고(1분 캐시) 화면이 판을 새로 만든다. 인스타 · 홈판 제목은 CI 판에서 합친다.
  */
 /*
  * 2026-10-06 "벤치마크 자료가 엄청 오래 걸리네" — 실시간 수집이 14초 · 22MB 인데 그걸 다 받은 뒤에야 그렸다.
  * 이제 정기 판(2MB)을 먼저 그리고, 실시간 판은 뒤에서 받아 바꿔 끼운다(livePending 동안 '실시간 수집 중' 표시).
  */
 const load = useCallback(async () => {
  request.current?.abort();
  const controller = new AbortController(); request.current = controller;
  const timeout = window.setTimeout(()=>controller.abort(),25_000);
  setLoading(true);
  let raw: unknown = null;
  try {
   // 작성 안내는 따로 쌓이는 파일(2026-10-10 안내 작업이 카드마다 지음) — 못 받아도 판은 그린다(안내 칸만 빈다).
   const guidesFile = fetch('/data/homefeed-benchmark-guides.json',{cache:'no-store',signal:controller.signal}).then((r)=>r.ok?r.json():null).catch(()=>null);
   const response = await fetch('/data/homefeed-benchmarks.json',{cache:'no-store',signal:controller.signal});
   if (!response.ok) throw new Error('공개 벤치마크 자료를 불러오지 못했습니다.');
   raw = withGuides(await response.json(), await guidesFile);
   if(request.current !== controller) return;
   setData(normalizeBenchmarkBoard(raw)); setError(''); setNow(Date.now());
  } catch (cause) {
   if(request.current === controller) setError(controller.signal.aborted ? '불러오는 시간이 길어졌습니다. 잠시 후 다시 시도해 주세요.' : cause instanceof Error ? cause.message : '자료를 불러오지 못했습니다.');
   window.clearTimeout(timeout); if(request.current === controller) setLoading(false);
   return;
  }
  window.clearTimeout(timeout); setLoading(false); setLivePending(true);
  try {
   const sources = Array.isArray((raw as { sources?: unknown[] })?.sources) ? (raw as { sources: unknown[] }).sources.length : 0;
   const live = await fetchLiveFeeds(Math.ceil(sources / 40));
   if(request.current !== controller) return;
   if (live) {
    const merged = await mergeLiveBoardOffThread(raw, live.feeds, live.fetchedAt);
    if(request.current !== controller) return;
    setData(normalizeBenchmarkBoard(merged)); setLiveAt(live.fetchedAt); setLiveFailed(false); setNow(Date.now());
   }
   else setLiveFailed(true);
  } catch { if(request.current === controller) setLiveFailed(true); }
  finally { if(request.current === controller) setLivePending(false); }
 },[]);
 useEffect(()=>{ loadAdvisor(); },[loadAdvisor]);
 useEffect(()=>{
  void load();
  // 1분마다 시각만 갱신하고, 탭을 보고 있으면 5분마다 원천을 다시 긁는다.
  let ticks=0;
  const timer=window.setInterval(()=>{setNow(Date.now());ticks+=1;if(ticks%5===0 && document.visibilityState==='visible') void load();},60_000);
  return ()=>{window.clearInterval(timer); const active=request.current;request.current=null;active?.abort();};
 },[load]);
 useEffect(()=>setLimit(12),[category,status,query,sort]);
 const view=useMemo(()=>data ? benchmarkView(data,now) : null,[data,now]);
 const [seed,reshuffle]=useShuffleSeed();
 const categoryCounts=useMemo(()=>{
  const counts=new Map<string,number>();
  for(const card of data?.candidates??[]) {
   if(card.category===SOLO_TOPIC&&!recentSoloReference(card,now))continue;
   counts.set(card.category,(counts.get(card.category)??0)+1);
  }
  return counts;
 },[data,now]);
 const categories=benchmarkCategories(categoryCounts,category);
 /*
  * 확인된 홈판 증거가 있는 소재를 맨 앞에(같은 글 → 비슷한 소재 → 내 유입), 그다음 ★ · 나머지 · 시점 재검토.
  * 묶음 안은 매시 정각 새로 섞는다(2026-10-10 사장님 "워낙 많아서 상위만 본다 — 1시간 주기로 섞고 수동 버튼").
  */
 const annotated=useMemo(()=>{
  const cards=annotateEvidence(view?.candidates??[],advisor?.daily??null);
  const rank=(c:typeof cards[number])=>c.evidence.homefeed?.kind==='same-post'?0:c.evidence.homefeed?1:c.evidence.mine?2:3;
  return shuffleWithinTiers(cards,(c)=>rank(c)*4+(c.recommended?0:2)+(c.status==='stale'?1:0),seed);
 },[view,advisor,seed]);
 const written=useWrittenTopics();
 const scoped=useMemo(()=>category==='전체'?annotated:annotated.filter(card=>card.category===category&&
   (category!==SOLO_TOPIC||recentSoloReference(card,now))),[annotated,category,now]);
 const beginnerOrder=useMemo(()=>sortForBeginner(scoped),[scoped]);
 const sorted=sort==='beginner'?beginnerOrder:scoped;
 const ordered=useMemo(()=>category===SOLO_TOPIC&&activeSeason?currentSoloFirst(sorted,activeSeason):sorted,[sorted,category,activeSeason]);
 const followUp=useMemo(()=>view?findFollowUp(written.list,beginnerOrder,now):null,[view,written.list,beginnerOrder,now]);
 const [pendingId,setPendingId]=useState<string|null>(null);
 const proofSummary=useMemo(()=>evidenceSummary(advisor?.daily??null),[advisor]);
 const proofText=useMemo(()=>describeEvidence(proofSummary,{homefeed:annotated.filter(c=>c.evidence.homefeed).length,mine:annotated.filter(c=>c.evidence.mine).length},advisor?.from),[proofSummary,annotated,advisor]);
 const items=useMemo(()=>{
  if(status==='homefeed'||status==='mine') return filterBenchmarks(ordered.filter(c=>status==='homefeed'?c.evidence.homefeed:c.evidence.mine),{category,status:'all',query}) as typeof annotated;
  return filterBenchmarks(ordered,{category,status,query}) as typeof annotated;
 },[ordered,category,status,query]);
 /* [안내 보기] — clear filters, show the card (raise the list limit if needed), then scroll to its "이렇게 쓰세요" block. */
 const showCard=useCallback((id:string)=>{setStatus('all');setQuery('');setSort('beginner');setPendingId(id);},[setSort]);
 useEffect(()=>{
  if(!pendingId) return;
  const index=items.findIndex(c=>c.id===pendingId);
  if(index<0){setPendingId(null);return;}
  if(index>=limit){setLimit(Math.ceil((index+1)/12)*12);return;}
  const card=document.getElementById(`hfb-card-${pendingId}`);
  if(!card) return;
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  (card.querySelector('.hfb-direction')??card).scrollIntoView({behavior:reduce?'auto':'smooth',block:'start'});
  card.focus({preventScroll:true});
  setPendingId(null);
 },[pendingId,items,limit]);
 const healthy=view?.sources.filter(s=>s.status==='ok').length??0;
 return <section className="hf-benchmark" aria-label="리더남 홈판 추천 소재 · 제목">
  <HomefeedBenchmarkStyles />
  <DailyTen mode="feed" advisor={advisor?.daily} onAnalyze={onAnalyze} onSoloSeason={setActiveSeason} onAngleIndex={setAngleIndex}/>
  <header className="hfb-header">
   <div><span className="hfb-eyebrow">BENCHMARK RADAR · 리더남의 채널 리스트</span><h2>분야별 <span>원문과 제목</span></h2><p>최근 48시간 안에 수집한 후보를 별도로 살펴보세요. {sort==='beginner'?'초보용 순서: 경쟁이 적고 작성 안내가 있는 소재가 먼저 나옵니다.':'여러 채널이 함께 다룬 소재가 먼저 나옵니다.'}</p></div>
   <div className="hfb-count"><strong>{view ? <CountUp value={view.candidates.length} format={String} /> : '—'}</strong><span>검토할 소재</span></div>
  </header>
  <div className="hfb-meta"><span>{view ? (livePending ? `정기 수집 ${benchmarkTime(view.generatedAt)} KST 판을 먼저 보여 드립니다 · 실시간 수집 중…` : liveAt && !liveFailed ? `실시간 수집 ${benchmarkTime(liveAt)} KST · 5분마다 다시 긁습니다` : `정기 수집 ${benchmarkTime(view.generatedAt)} KST · 실시간 수집에 실패해 마지막 정기 판을 보여 드립니다`) : '벤치마크 자료 연결 중'}</span><button type="button" onClick={()=>{void load(); loadAdvisor();}} disabled={loading || livePending}>{loading || livePending?'새로 긁는 중…':'지금 새로 긁기'}</button></div>
  {view && followUp && <div className="hfb-meta"><span><b>{followUp.dayLabel} 쓴 소재 이어 쓰기</b>　{followUp.card.homeTitles[0] || followUp.card.title}</span><button type="button" onClick={()=>showCard(followUp.card.id)}>안내 보기</button></div>}
  {/* 미리 써 둘 소재(2026-10-11) — 경기 · 방송 일정의 '처음' 주목 인물. 판이 없으면 칸을 그리지 않는다 */}
  <UpcomingTopicsPanel />
  {/* 속도 실측(2026-11-02) — 앱 공개본의 newsBuckets · lead · 성적표. 새 필드가 없으면 칸을 그리지 않는다 */}
  <HomefeedSpeedPanel />
  <BenchmarkHowTo kind="homefeed" />
  {error && <div className="hfb-alert" role="alert">{error}{view && ' 마지막으로 읽은 자료를 보여드립니다.'}</div>}
  {view?.stale && <div className="hfb-alert" role="status">최근 36시간 안에 확인된 자료가 아닙니다. 우선 추천 별을 내리고 시점 재검토로 표시했습니다.</div>}
  {!view && loading && <div className="lw-skel" aria-hidden="true"><i /><i /><i /></div>}
  {!view && !loading && !error && <p className="hfb-empty">아직 공개된 벤치마크 자료가 없습니다.</p>}
  {view && <>
   <details className="hfb-coverage"><summary>출처 {healthy}/{view.sourceCount}곳 확인 · 게시물 {view.collectedPostCount.toLocaleString('ko-KR')}개 수집 <span>{healthy<view.sourceCount ? `· ${view.sourceCount-healthy}곳 확인 필요` : ''}</span><small>수집 상태 보기</small></summary>
    <p>게시물 수는 수집 범위입니다. 추천 수나 본문·반응 검증 수와 다릅니다.</p>
    <div className="hfb-source-grid">{view.sources.map((s,index)=><div key={`${s.id}-${index}`} className="hfb-channel"><b>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name} ↗</a> : s.name}</b><span data-state={s.status}>{SOURCE_STATUS[s.status]}{s.status==='ok'?` · ${s.postCount}개`:''}</span>{s.reason&&<small>{s.reason}</small>}<small>확인 {benchmarkTime(s.capturedAt)}</small></div>)}</div>
   </details>
   <p className="hfb-proof-summary">{proofSummary ? proofText : 'LEWORD 앱에서 네이버 로그인(어드바이저) 후 로그인 · 동기화하면, 실제 홈판에 오른 소재와 내 블로그 홈판 유입 소재를 카드에 표시합니다.'}</p>
   {/* 오늘의 홈판 흐름(2026-10-06) — 수집기가 판에 실은 trends. 옛 판엔 없어서 그때는 안 그린다. */}
   {view.trends && <HomefeedTrendsPanel trends={view.trends} availableTopics={categories} realTitles={advisor?.daily?.homefeedTitles ?? []} onPickCategory={(name)=>{ setCategory(name); setStatus('all'); setQuery(''); }} />}
   <div className="hfb-filters">
    <div className="hfb-filter-row hfb-sort" role="group" aria-label="보는 순서"><span>보는 순서</span>{([['beginner','초보용'],['popular','전체 인기']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={sort===id} onClick={()=>setSort(id)}>{label}</button>)}</div>
    <div className="hfb-filter-row" role="group" aria-label="검토 상태">{FILTERS.map(([id,label])=><button type="button" key={id} aria-pressed={status===id} onClick={()=>setStatus(id)}>{label} <span>{id==='all'?scoped.length:id==='recommended'?scoped.filter(c=>c.recommended).length:scoped.filter(c=>c.status===id).length}</span></button>)}{proofSummary&&PROOF_FILTERS.map(([id,label])=><button type="button" key={id} className="proof" aria-pressed={status===id} onClick={()=>setStatus(id)}>{label} <span>{scoped.filter(c=>id==='homefeed'?c.evidence.homefeed:c.evidence.mine).length}</span></button>)}</div>
    <div className="hfb-filter-bottom"><div className="hfb-categories" role="group" aria-label="분야">{categories.map(c=><button type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c} <small>{c==='전체'?view.candidates.length:(categoryCounts.get(c)??0)}</small></button>)}</div><input type="search" aria-label="벤치마크 소재 검색" placeholder="키워드·이야기 검색" value={query} onChange={e=>setQuery(e.target.value)}/></div>
   </div>
   {category===SOLO_TOPIC&&<div className="hfb-meta" style={{flexWrap:'wrap'}}>
    <span>{scoped.length?'최근 48시간 내 게시된 본편 관련 글입니다.'+(activeSeason?` ${activeSeason}기 원문을 먼저 보여드립니다.`:''):'최근 48시간 내 수집한 본편 관련 글이 없습니다.'}</span>
    <button type="button" onClick={()=>window.dispatchEvent(new Event('leword:open-solo-feed'))}>나는 솔로 장면별 제목과 사진 보기 ↑</button>
   </div>}
   <div className="hfb-shuffle"><button type="button" onClick={()=>{reshuffle();setLimit(12);}}>순서 섞기</button><small>{sort==='beginner'?'매시 정각 새 순서로 섞입니다 · 함께 쓴 채널이 적고 작성 안내가 있는 소재가 먼저':'매시 정각 새 순서로 섞입니다 · 실제 홈판 증거 · ★ 소재가 먼저'}</small></div>
   <p className="hfb-legend">★는 최근 이틀 안에 벤치마크 채널 두 곳 이상이 함께 다룬 소재입니다. 정기 AI 제목이 없는 카드에는 주제별 제목 초안 3개를 보여줍니다. 검색 순위와 홈판 노출은 보장되지 않습니다.</p>
   <Reveal stagger key={`${category}|${status}|${seed}`} className="hfb-list">{items.slice(0,limit).map(c=><HomefeedBenchmarkCard key={c.id} candidate={c} angleIndex={angleIndex} activeSeason={activeSeason} evidence={c.evidence} enrich={c.searchTargets[0]?enrich.get(enrichKey(c.searchTargets[0])):undefined} written={isWrittenCard(written.list,c)} onToggleWritten={()=>written.toggle(c)}/>)}</Reveal>
   {items.length===0 && <div className="hfb-empty"><strong>이 조건에 맞는 소재가 없습니다.</strong><button type="button" onClick={()=>{setCategory('전체');setStatus('all');setQuery('');}}>전체 소재 보기</button></div>}
   {items.length>limit&&<button type="button" className="hfb-more" onClick={()=>setLimit(n=>n+12)}>소재 더 보기 · {Math.min(limit,items.length)}/{items.length}</button>}
  </>}
 </section>;
}
