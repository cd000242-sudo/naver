import { useEffect, useMemo, useRef, useState } from 'react';
import { parseSeats } from '../../../lib/seatNow.mjs';
import { loadKeywordEnrich, type KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { fetchKeywordFrontal,fetchKeywordExpansions,searchKinQuestions } from '../../../lib/keywordApi';
import { candidates, shortlist, rankGaps, assess, loadTitleSamples, GROUP, LIVE_TTL, shouldExpand, type TitleSample, type Extra } from '../../../lib/goldenGap.mjs';
import { GapCard } from './GapCard';

type Data = { rows: unknown[]; seats: unknown; problems: string[] };
type Cell = TitleSample & {extra?:Extra};
const FEEDS = ['preemption-board','today-picks','seat-now'];
const emptyData:Data = { rows:[], seats:null, problems:[] };

async function fetchBoard(signal:AbortSignal):Promise<Data> {
    const problems:string[]=[];
    const [board,picks,seats]=await Promise.all(FEEDS.map(async(name,i)=>{
        try {
            const r=await fetch('/data/'+name+'.json',{ cache:'no-cache',signal });
            if (!r.ok) throw Error('HTTP');
            const data=await r.json();
            if(i===0 && !Array.isArray(data.rows) || i===1 && !Array.isArray(data.topics) || i===2 && !data.seats) throw Error('schema');
            return data;
        } catch {
            problems.push(['기본 황금','오늘의 추천','모바일 검색 결과'][i]);
            return null;
        }
    }));
    const more=(picks?.topics||[]).flatMap((t:{topic:string;rows:object[]})=>
        Array.isArray(t?.rows)?t.rows.map(r=>({...r,topic:t.topic})):[]);
    return {rows:[...(board?.rows||[]),...more],seats,problems};
}

type Actions = { enrich:Map<string,KeywordEnrich> };
export default function GoldenGaps({enrich,topic,setTopic}:Actions & {topic:string; setTopic:(topic:string)=>void}){
    const [shown,setShown]=useState(GROUP);
    const [data,setData]=useState<Data>(emptyData);
    const [detail,setDetail]=useState(enrich);
    const [reading,setReading]=useState(true);
    const [refresh,setRefresh]=useState(0);
    const [clock,setClock]=useState(Date.now);
    const [running,setRunning]=useState(false);
    const [retrying,setRetrying]=useState<{topic:string;count:number}|null>(null);
    const viewed=useRef<string|null>(topic);
    useEffect(()=>{viewed.current=topic;return ()=>{viewed.current=null;};},[topic]);
    const [cells,setCells]=useState<Map<string,Cell>>(()=>new Map());
    const active=useRef(false);
    const lookup=useRef(new Set<string>());
    useEffect(()=>setDetail(enrich),[enrich]);
    useEffect(()=>{
        let alive=true, last=0, pending=false;
        let controller:AbortController|undefined;
        const read=async(force=false)=>{
            const now=Date.now();
            if(!force && document.hidden)return;
            setClock(now);
            if(pending || now-last<10*60000)return;
            pending=true;
            const request=new AbortController();
            controller=request;
            const timer=window.setTimeout(()=>request.abort(),25000);
            const [next,extra]=await Promise.all([fetchBoard(request.signal),last || refresh ?
                loadKeywordEnrich((url,opts)=>fetch(url,{...opts,signal:request.signal})):null]);
            window.clearTimeout(timer);
            if(!alive)return;
            setData(next);setReading(false);last=now;pending=false;
            if(extra?.size)setDetail(extra);
        };
        const tick=()=>void read();
        void read(true);
        const timer=window.setInterval(tick,60000);
        document.addEventListener('visibilitychange',tick);
        return ()=>{alive=false;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
    },[refresh]);

    const all=useMemo(()=>candidates(data.rows,parseSeats(data.seats,clock),detail,clock),[data,detail,clock]);
    const categories=useMemo(()=>{
        const counts=new Map<string,number>();
        for(const r of all) counts.set(r.topic,(counts.get(r.topic)||0)+1);
        if(topic && !counts.has(topic))counts.set(topic,0);
        return [...counts].sort(([a],[b])=>a.localeCompare(b,'ko'));
    },[all,topic]);
    const total=topic?all.filter(r=>r.topic===topic).length:all.length;
    const selected=useMemo(()=>Array.from({length:shown/GROUP},(_,n)=>shortlist(all,topic,n*GROUP)).flat(),[all,topic,shown]);
    function cell(k:string){
        const c=cells.get(k);
        return c && clock-c.at<(c.error?5*60000:LIVE_TTL)?c:undefined;
    }
    const need=selected.filter(r=>!cell(r.keyword)).slice(0,GROUP);
    const query=need.map(r=>r.keyword).join('\n');
    useEffect(()=>{
        if(!query || running || reading || document.hidden)return;
        const timer=window.setTimeout(async()=>{
            if(active.current || document.hidden)return;
            active.current=true;
            setRunning(true);
            try{
                await loadTitleSamples(need,fetchKeywordFrontal,(batch,count)=>{
                    setCells(old=>new Map([...old,...batch]));
                    setRetrying(count?{topic,count}:null);
                    setClock(Date.now());
                },()=>!document.hidden && viewed.current===topic);
            }finally{
                active.current=false;setRunning(false);setRetrying(null);
            }
        },300);
        return ()=>clearTimeout(timer);
    },[query,running,clock,reading,topic]);

    const checked=selected.filter(r=>cell(r.keyword)?.result).length;
    const failed=selected.filter(r=>cell(r.keyword)?.error).length;
    const results=rankGaps(selected.map(r=>{
        const c=cell(r.keyword);
        return assess({...r,extra:c?.extra},c?.error?undefined:c?.result,clock);
    }));
    // Keep the first result readable while we check the missing evidence. A late
    // lookup may only update the same sample, never a newer check or another topic.
    const pending=results.filter(g=>g.source==='live' && !g.extra && !g.angle.confidence);
    const probe=pending.map(g=>g.keyword).join('\n');
    useEffect(()=>{
        if(!probe || reading || document.hidden)return;
        const timer=window.setTimeout(()=>{
            for(const {keyword,at} of pending){
                if(lookup.current.size>=2)break;
                if(lookup.current.has(keyword))continue;
                lookup.current.add(keyword);
                void Promise.all([
                    searchKinQuestions(keyword,false).catch(()=>null),
                    fetchKeywordExpansions(keyword).catch(()=>null)
                ]).then(([q,x])=>{
                    lookup.current.delete(keyword);
                    const extra={questions:q?.data?.questions||[],items:x?.data?.items||[]};
                    setCells(old=>{
                        const c=old.get(keyword);
                        if(!c||c.at!==at)return old;
                        return new Map(old).set(keyword,{...c,extra});
                    });
                });
            }
        },350);
        return ()=>window.clearTimeout(timer);
    },[probe,reading,clock,cells]);
    const supported=results.filter(r=>r.angle.confidence);
    const inferred=results.filter(r=>!r.angle.confidence && (r.source==='saved'||r.extra));
    const priority=supported.filter(r=>r.tier==='priority').length;
    const expand=!query && !reading && !running && shouldExpand(shown,total,checked,supported.filter(r=>r.source==='live').length);
    useEffect(()=>{ if(expand) setShown(GROUP*2); },[expand]);
    const retry=()=>{
        setCells(old=>{
            const next=new Map(old);
            for(const r of selected) next.delete(r.keyword);
            return next;
        });
        setReading(true);setRefresh(x=>x+1);
    };
    return <section className="gg-view" aria-label="리더남 빈자리 추천키워드">
        <div className="gg-head">
            <h2>리더남 빈자리 추천키워드</h2>
            <p>사람들이 실제로 묻거나 함께 검색하는 말과 상위 글 제목을 대조합니다. 독자가 결정해야 할 것부터 제목과 본문 순서까지 한 번에 확인하세요.</p>
            <div className="gg-tools">
                <label>카테고리<select value={topic} onChange={e=>{setTopic(e.target.value);setShown(GROUP);}}>
                    <option value="">전체 카테고리 · 후보 {all.length}개</option>
                    {categories.map(([name,n])=><option key={name} value={name}>{name} · 후보 {n}개</option>)}
                </select></label>
                <button type="button" disabled={running||reading} onClick={retry}>다시 확인</button>
            </div>
            <div className="gg-status" role="status">
                {reading?'검색 수요와 모바일 첫 화면을 확인하고 있습니다.':
                    <><b>★ 먼저 검토 {priority}개</b> · 추가 검토 {supported.length-priority}개 · 후보 {selected.length}개 중 상위 제목 조회 {checked}개
                        {failed>0 && ' · 표본 부족 또는 조회 실패 '+failed+'개'}
                        {query && (retrying?.topic===topic?' · 부족한 제목 표본 '+retrying.count+'개 재확인 중…':' · 조회 중…')}</>}
                {!!pending.length && ' · 독자 질문과 관련 검색어 확인 중 '+pending.length+'개'}
            </div>
            {data.problems.length>0 && <p role="alert">{data.problems.join(' · ')} 자료를 불러오지 못했습니다. 다시 확인을 눌러 주세요.</p>}
            <details><summary>5화의 빈자리 확인법과 추천 기준</summary>
              <p>최근 7일 이내 측정한 월 검색량 100 이상, 검색량이 블로그 문서 수보다 큰 말만 후보에 올립니다. 최근 48시간 안에 확인한 모바일 첫 화면에 지난 7일 글이 있어야 합니다.</p>
              <p>10개씩 살펴보고 추천이 적으면 10개를 더 조회합니다. 실제 질문 또는 월 검색량이 확인된 관련어로 독자의 고민을 뒷받침하고, 상위 제목 8~10개 중 검색어를 모두 담은 제목이 2개 이하이고 제안 소재를 언급한 제목이 1개 이하일 때만 별을 붙입니다. 제목의 절반이 넘게 정면 경쟁하면 제외합니다.</p>
              <p>상위 제목은 30분간 재사용합니다. 조회 전이나 실패 시 24시간 이내에 저장한 상위 제목이 6개 이상 있으면 추가 검토로만 표시합니다. 모바일 첫 화면의 전체 블로그 글 수는 수집된 경우에만 표시합니다. 발행 전후 같은 기기에서 날짜와 순위를 기록해 보세요. 노출 순위를 보장하지 않습니다.</p>
            </details>
        </div>
        {!reading && !query && !expand && !results.length && <p className="gg-empty">{!total?'현재 이 범위에서 수요와 최근 글 노출 조건을 함께 충족한 후보가 없습니다.':!checked?'상위 제목을 충분히 가져오지 못해 판단을 보류했습니다. 잠시 후 다시 확인해 주세요.':'이번 후보에서는 추천할 만한 빈자리를 확인하지 못했습니다.'} {shown<total?'다음 후보를 확인해 보세요.':'다른 카테고리도 확인해 보세요.'}</p>}
        {supported.map(item=><GapCard key={item.keyword+item.at+item.angle.title} item={item}/>)}
        {pending.length>0&&<p role="status">질문과 연관 검색량을 대조하고 있습니다. {pending.map(g=>g.keyword).join(' · ')}</p>}
        {inferred.length>0&&<details className="gg-hold">
            <summary>추천 보류 {inferred.length}개 · 실제 질문이나 관련 검색량 근거가 부족합니다</summary>
            <p>아래 소재는 검색어를 보고 추정한 초안입니다. 우선 추천 수에 포함하지 않았습니다.</p>
            {inferred.map(item=><GapCard key={item.keyword+item.at} item={item}/>)}
        </details>}
        {shown<total && <button type="button" className="gg-more" disabled={running || !!query} onClick={()=>setShown(n=>n+GROUP)}>
            다음 후보 {Math.min(total-shown,GROUP)}개 분석 · {selected.length} / {total}
        </button>}
    </section>;
}
