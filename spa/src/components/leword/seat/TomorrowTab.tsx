import { useEffect, useMemo, useState } from 'react';
import { fetchKeywordDocs, fetchKeywordFrontal, fetchKeywordVolumes } from '../../../lib/keywordApi';
import { mergeSamples, type GoldenSession, type Count } from '../../../lib/goldenSpeed.mjs';
import { LIVE_TTL, type TitleSample } from '../../../lib/goldenGap.mjs';
import { evaluateTomorrow, sortTomorrow, targetDay, titleKeys, type TomorrowResult, type TomorrowSeed } from '../../../lib/goldenTomorrow.mjs';
import { stamp } from './GapCard';
import { arrange, personalize, tomorrowOrder } from '../../../lib/goldenDiversity.mjs';


const kinds={calendar:'고정일',event:'예정 일정',weekday:'같은 요일 반복',weekend:'주말 시즌',trend:'상승세 지속 후보'};
const number=(n?:number|null)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0?n.toLocaleString('ko-KR'):'미확인';
type Samples=Map<string,TitleSample>;
const volumeKey=(s:string)=>s.toUpperCase().replace(/\s+/g,'');
const batchSize=5;

function TomorrowCard({item:r,metric,day}:{item:TomorrowResult;metric?:Count;day:string}){
    const [copied,mark]=useState('');
    const {base,tight,brief,angle}=r;
    const copy=async (text:string)=>{
        try{await navigator.clipboard.writeText(text);mark(text);}
        catch{mark('error');}
    };
    const full=[day+' 유입 준비 · '+r.niche,r.when,r.reason,r.also?'함께 다룰 검색어 · '+r.also:'',brief.copy,r.url||''].filter(Boolean).join('\n');
    const direct=r.state==='open';
    const ratio=metric?.vol&&metric.docs&&metric.docs>0?metric.vol/metric.docs:null;
    const showTitle=r.state!=='pending'&&!r.overlap;
    return <article className="gg-card">
        <header>
            <span className="gg-grade" data-top={direct}>{direct?'제목 빈자리':r.state==='busy'?'경쟁 주의':'판단 보류'}</span>
            <span>{kinds[r.kind]} · {r.topic}</span>
            <span>{base&&tight?'제목 조회 '+stamp(Math.min(base.at,tight.at)):'제목 표본 부족'}</span>
        </header>
        <h3>{r.niche}</h3>
        {r.also&&<p className="gg-caption">같은 질문이 겹치는 ‘{r.also}’도 한 글에 다루세요. 검색량은 합산하지 않았습니다.</p>}
        <p>{r.reason}</p>
        <p className="gg-when">{r.when}</p>
        <dl className="gg-facts">
            <div><dt>틈새어 월 검색량</dt><dd>{metric?number(metric.vol):'조회 중'}</dd></div>
            <div><dt>블로그 문서</dt><dd>{metric?.many?'200개 이상':metric?number(metric.docs):'조회 중'}</dd></div>
            <div><dt>검색량 ÷ 문서 수</dt><dd>{ratio?ratio<.01?'0.01배 미만':ratio.toLocaleString('ko-KR',{maximumFractionDigits:2})+'배':'—'}</dd></div>
            <div><dt>틈새어 정면 경쟁</dt><dd>{tight?tight.facing+' / '+tight.total:'—'}</dd></div>
        </dl>
        <p className="gg-caption">위 수치는 ‘{r.niche}’ 기준{metric?.asOf?' · 문서 수 '+metric.asOf+' 기준':''}
            {r.searchVolume&&r.documentCount&&r.measuredAt?<> · 대표어 ‘{r.keyword}’ 월 {number(r.searchVolume)}회 · 문서 {number(r.documentCount)}개 ({stamp(r.measuredAt)})</>:<> · 대표어 ‘{r.keyword}’</>}</p>
        <div className="gg-compare">
            <section>
                <h4>독자가 결정할 일</h4><strong>{brief.need}</strong>
                <p>{r.origin}</p>{brief.source&&<p>{brief.source}</p>}
                {r.url&&<a href={r.url} target="_blank" rel="noreferrer">{r.checkedBy?r.checkedBy+' 일정 확인':r.kind==='event'?'일정 보도 원문':'관련 질문 원문'} ↗</a>}
            </section>
            <section>
                <h4>상위 제목에서 비어 있는 질문</h4>
                {r.state==='pending'?<p>두 검색어 모두 관련 제목이 충분해야 판단합니다. 이번에는 추천을 보류했어요.</p>:
                    <><p>{brief.focus}</p><p><b>‘{angle.terms}’</b> 관련 표현은 대표어 {angle.mentions}/{base?.total}개, 틈새어 {r.nicheHits}/{tight?.total}개에 나옵니다.</p>
                    {!direct&&<p>비슷한 제목이 있거나 경쟁이 높아 우선 추천에서 제외했습니다.</p>}
                    <ul>{brief.examples.map((t,i)=><li key={i}>{t}</li>)}</ul></>}
            </section>
        </div>
        {showTitle&&<div className="gg-writing">
            {angle.writingFocus&&<p className="gg-caption">추가 비교 · ‘{angle.writingFocus}’ 관련 표현은 대표어 제목 {angle.focusHits?.[0]}개, 틈새어 제목 {angle.focusHits?.[1]}개에 나옵니다.</p>}
            <div className="gg-title">
                <div><small>{direct?'오늘 쓸 제목':'참고용 제목'}</small><strong>{angle.title}</strong></div>
                <button type="button" onClick={()=>copy(angle.title)}>{copied===angle.title?'복사됨':'제목 복사'}</button>
            </div>
            <h4>첫 문단 예시</h4><p className="gg-lead">{brief.lead}</p>
            <h4>이 순서로 쓰세요</h4>
            <ol>{brief.outline.map(({heading,text},i)=><li key={i}><b>{heading}</b><p>{text}</p></li>)}</ol>
            <div className="gg-copy"><small>시간·장소·비용은 오늘 공식 안내에서 확인하세요.</small>
                <button className="gg-go" type="button" onClick={()=>copy(full)}>{copied===full?'복사됨':'글 구성 복사'}</button>
            </div>
            {copied==='error'&&<p role="alert">복사가 차단됐습니다. 글을 직접 선택해 주세요.</p>}
        </div>}
        {[base,tight].map((p,i)=>p&&<details key={i}><summary>‘{i?r.niche:r.keyword}’ 상위 제목 {p.total}개</summary>
            <ol>{p.titles.map((t,j)=><li key={j}>{t}</li>)}</ol></details>)}
        <footer><a href={'https://m.search.naver.com/search.naver?query='+encodeURIComponent(r.niche)} target="_blank" rel="noreferrer">틈새어 검색 결과 ↗</a></footer>
    </article>;
}

function TomorrowView({now,session,bucket}:{now:number;session:GoldenSession;bucket:number}){
    const day=targetDay(now);
    const [initial]=useState(()=>session.peek('tomorrow'));
    const prepare=(items:TomorrowSeed[],sample:Samples)=>tomorrowOrder(items,bucket,day.key,r=>{
        const base=sample.get(r.keyword)?.result,tight=sample.get(r.niche)?.result;
        if(!base||!tight)return 'unknown';
        const result=evaluateTomorrow(r,base,tight);
        return result.overlap?'pending':result.state;
    });
    const [pool,setPool]=useState<TomorrowSeed[]>(()=>initial?prepare(initial.pool,initial.samples):[]);
    const [missing,setMissing]=useState<string[]>(initial?.missing??[]);
    const [reading,setReading]=useState(!initial);
    const [filter,setFilter]=useState('');
    const [topic,setTopic]=useState('');
    const [shown,setShown]=useState(batchSize);
    const [samples,setSamples]=useState<Samples>(()=>initial?.samples??new Map());
    const [metrics,setMetrics]=useState<Map<string,Count>>(()=>new Map([...session.metrics].filter(([,v])=>now>=v.at&&now-v.at<LIVE_TTL)));
    const [round,setRound]=useState(0);
    const [resume,setResume]=useState(0);
    const [retrying,setRetrying]=useState(0);
    const [reload,setReload]=useState(0);

    useEffect(()=>{
        let alive=true,last=0,pending=false;
        const read=async(first=false)=>{
            if(pending||!first&&document.hidden)return;
            const time=Date.now();
            if(!first&&time-last<5*60000){
                setSamples(old=>{
                    const next=mergeSamples(old,new Map(),time);
                    return next.size===old.size?old:next;
                });
                setRound(v=>v+1);
                return;
            }
            pending=true;
            const result=await session.read('tomorrow',first&&reload>0);
            if(!alive)return;
            last=Date.now();pending=false;
            setPool(prepare(result.pool,result.samples));setMissing(result.missing);setReading(false);
            setSamples(old=>mergeSamples(old,result.samples,last));
            setMetrics(old=>new Map([...old].filter(([key])=>{
                const m=session.metrics.get(key);
                return m&&last>=m.at&&last-m.at<LIVE_TTL;
            })));
        };
        const tick=()=>void read();
        const onVisibility=()=>{if(!document.hidden){tick();setResume(v=>v+1);}};
        void read(true);
        const timer=window.setInterval(tick,60000);
        document.addEventListener('visibilitychange',onVisibility);
        return ()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',onVisibility);};
    },[reload,session]);
    useEffect(()=>{
        if(!reading&&pool.length&&!pool.some(r=>(!filter||r.kind===filter)&&(!topic||r.topic===topic))){
            setTopic('');setFilter('');
        }
    },[pool,filter,topic,reading]);

    const matching=useMemo(()=>pool.filter(r=>!filter||filter===r.kind),[pool,filter]);
    const selected=useMemo(()=>matching.filter(r=>!topic||topic===r.topic),[matching,topic]);
    const visible=useMemo(()=>selected.slice(0,shown),[selected,shown]);
    const titleQuery=titleKeys(visible).filter(k=>!samples.has(k)).slice(0,10).join('\n');
    const countQuery=visible.filter(r=>!metrics.has(r.niche)).map(r=>r.niche).slice(0,10).join('\n');
    // Queries are keyed independently so the title scan does not wait for a count service.
    useEffect(()=>{
        if(reading||!titleQuery||document.hidden)return;
        let alive=true;
        const batch=titleQuery.split('\n').map(keyword=>({keyword}));
        void session.scan(batch,fetchKeywordFrontal,(part,n)=>{
            setRetrying(n);
            setSamples(old=>new Map([...old,...part]));
        },()=>alive).finally(()=>{
            // A manual refresh after "more" can have several batches of ten.
            if(alive)setRound(v=>v+1);
        });
        return ()=>{alive=false;};
    // Only advance after an entire batch, including its partial retries.
    },[visible,reading,round,session]);

    useEffect(()=>{
        if(!countQuery||reading||document.hidden)return;
        let alive=true;
        const keys=countQuery.split('\n');
        void Promise.all([fetchKeywordVolumes(keys).catch(()=>null),fetchKeywordDocs(keys).catch(()=>null)]).then(([v,d])=>{
                if(!alive)return;
                const part=new Map<string,Count>();
                for(const k of keys){
                    const many=d?.data?.many?.includes(k);
                    part.set(k,{vol:v?.data?.volumes?.[volumeKey(k)],docs:many?undefined:d?.data?.docs?.[k],many,asOf:d?.data?.countedAt?.[k]});
                }
                for(const [key,value] of part){
                    if(value.vol!=null||value.docs!=null||value.many)session.metrics.set(key,{...value,at:Date.now()});
                }
                setMetrics(old=>new Map([...old,...part]));
        });
        return ()=>{alive=false;};
    },[countQuery,reading,session,resume]);
    const results=arrange(sortTomorrow(visible.filter(r=>samples.has(r.keyword)&&samples.has(r.niche))
        .map(r=>evaluateTomorrow(r,samples.get(r.keyword)?.result,samples.get(r.niche)?.result))),bucket,day.key)
        .map(item=>personalize(item,bucket,day.key));
    const open=results.filter(r=>r.state==='open'), busy=results.filter(r=>r.state==='busy'), pending=results.filter(r=>r.state==='pending');
    const render=(r:TomorrowResult)=><TomorrowCard key={r.keyword+'|'+r.niche} item={r} metric={metrics.get(r.niche)} day={day.display}/>;
    const allKinds=[...new Set(pool.map(r=>r.kind))];
    function retry(){
        setReading(true);setRetrying(0);setSamples(new Map());setMetrics(new Map());setReload(x=>x+1);
    }
    return <section className="gg-view gg-tomorrow" aria-label="내일 유입 선점">
        <div className="gg-head">
            <h2>{day.display} 유입을 노린다면</h2>
            <p>대표어와 틈새어의 상위 제목을 따로 비교합니다. 검증한 글감부터 보여주고, 같은 판정 안에서 날짜가 확실한 일정을 우선해 회원별로 순서를 나눕니다.</p>
            <div className="gg-tools">
              <label>근거<select disabled={reading} value={filter} onChange={e=>{setFilter(e.target.value);setTopic('');setShown(batchSize);setRetrying(0);}}>
                <option value="">전체 후보 · {pool.length}개</option>
                {allKinds.map(k=><option key={k} value={k}>{kinds[k]} · {pool.filter(r=>r.kind===k).length}개</option>)}
              </select></label>
              <label>카테고리<select disabled={reading} value={topic} onChange={e=>{setTopic(e.target.value);setShown(batchSize);setRetrying(0);}}>
                <option value="">전체 분야 · {matching.length}개</option>
                {[...new Set(matching.map(r=>r.topic))].sort().map(t=><option key={t} value={t}>{t} · {matching.filter(r=>r.topic===t).length}개</option>)}
              </select></label>
              <button type="button" disabled={reading||!!titleQuery} onClick={retry}>다시 확인</button>
            </div>
            <div className="gg-status" role="status">
                {reading?'내일 일정과 날짜별 검색 추이를 확인하고 있습니다.':
                    <>제목 빈자리 {open.length}개 · 경쟁 주의 {busy.length}개 · 판단 보류 {pending.length}개 · 비교 {results.length}/{visible.length}
                    {titleQuery?(retrying?' · 빠진 제목 재확인 중':' · 상위 제목 확인 중'):countQuery?' · 검색량 확인 중':''}</>}
            </div>
            {missing.length>0&&<p role="alert">{missing.join(' · ')} 자료를 불러오지 못했습니다. 확인된 범위만 표시합니다.</p>}
            <details><summary>내일을 고르는 기준과 한계</summary><p>한국 시간으로 내일과 날짜가 맞는 일정, 고정 기념일, 최근 두 번 모두 요일 검색 지수가 각 7일 평균보다 15% 이상 높았던 주제를 구분합니다. 주말 나들이는 이달 시즌과 최근 4주 상승을, 상승세 지속 후보는 최근 7일과 직전 7일을 비교합니다. 주간 상승만으로 내일의 급등을 단정할 수 없습니다.</p>
            <p>두 검색어에서 각각 상위 제목 8개 이상을 확인하고, 제안한 내용을 내건 제목이 양쪽 각각 2개 이하이며 틈새어의 모든 단어를 넣은 제목이 2개 이하일 때 빈자리로 표시합니다. 실제 글 본문과 순위는 다를 수 있습니다. 월 검색량은 내일 방문자 예측치가 아닙니다.</p></details>
        </div>
        {!reading&&!visible.length&&<p className="gg-empty">다음 날과 연결할 근거가 충분한 후보가 없습니다. 다른 근거나 새 자료를 확인해 주세요.</p>}
        {titleQuery&&!open.length&&!busy.length&&<div className="gg-preview" role="status">
            <b>상위 제목 비교 중</b>
            {visible.filter(r=>!samples.has(r.keyword)||!samples.has(r.niche)).slice(0,3).map(r=>
                <div key={r.keyword+'|'+r.niche}><strong>{r.niche}</strong><span>{kinds[r.kind]} · {r.topic}</span></div>)}
        </div>}
        {open.map(render)}
        {busy.length>0&&<details className="gg-hold" open={!open.length}><summary>경쟁이 많은 주제 {busy.length}개 · 다른 작성 방향 보기</summary>{busy.map(render)}</details>}
        {pending.length>0&&<details className="gg-hold"><summary>표본이 부족한 주제 {pending.length}개</summary>{pending.map(render)}</details>}
        {shown<selected.length&&<button className="gg-more" type="button" disabled={!!titleQuery} onClick={()=>setShown(n=>n+batchSize)}>다음 후보 {Math.min(batchSize,selected.length-shown)}개 비교</button>}
    </section>;
}
export default function TomorrowTab({session,bucket}:{session:GoldenSession;bucket:number}){
    const [now,setNow]=useState(Date.now);
    useEffect(()=>{
        const tick=()=>{if(!document.hidden)setNow(Date.now());};
        const timer=window.setInterval(tick,30000);
        document.addEventListener('visibilitychange',tick);
        return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
    },[]);
    return <TomorrowView key={targetDay(now).key} now={now} session={session} bucket={bucket}/>;
}
