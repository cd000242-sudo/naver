import { useEffect, useMemo, useRef, useState } from 'react';
import { parseSeats } from '../../../lib/seatNow.mjs';
import { loadKeywordEnrich, type KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { fetchKeywordFrontal } from '../../../lib/keywordApi';
import { candidates, shortlist, rankGaps, assess, liveEvidence, GROUP, LIVE_TTL, shouldExpand, type Proof } from '../../../lib/goldenGap.mjs';
import { GapCard } from './GapCard';

type Data = { rows: unknown[]; seats: unknown; problems: string[] };
type Cell = { at:number; result:Proof|null; error:boolean };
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

type Actions = { onAnalyze:(keyword:string)=>void; onPlan?:(keyword:string)=>void; enrich:Map<string,KeywordEnrich> };
export default function GoldenGaps({onAnalyze,onPlan,enrich,topic,setTopic}:Actions & {topic:string; setTopic:(topic:string)=>void}){
    const [shown,setShown]=useState(GROUP);
    const [data,setData]=useState<Data>(emptyData);
    const [detail,setDetail]=useState(enrich);
    const [reading,setReading]=useState(true);
    const [refresh,setRefresh]=useState(0);
    const [clock,setClock]=useState(Date.now);
    const [running,setRunning]=useState(false);
    const [cells,setCells]=useState<Map<string,Cell>>(()=>new Map());
    const active=useRef(false);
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
        const keys=query.split('\n');
        const timer=window.setTimeout(async()=>{
            if(active.current || document.hidden)return;
            active.current=true;
            setRunning(true);
            const res=await fetchKeywordFrontal(keys).catch(()=>null);
            const at=Date.now();
            setCells(old=>{
                const next=new Map(old);
                for(const item of need){
                    const titles=res?.data?.titles?.[item.keyword];
                    const result=liveEvidence(item,titles,at);
                    next.set(item.keyword,{at,result,error:!res?.ok || !result});
                }
                return next;
            });
            active.current=false;setClock(at);setRunning(false);
        },300);
        return ()=>clearTimeout(timer);
    },[query,running,clock,reading]);

    const checked=selected.filter(r=>cell(r.keyword)?.result).length;
    const failed=selected.filter(r=>cell(r.keyword)?.error).length;
    const results=rankGaps(selected.map(r=>{
        const c=cell(r.keyword);
        return assess(r,c?.error?undefined:c?.result,clock);
    }));
    const priority=results.filter(r=>r.tier==='priority').length;
    const expand=!query && !reading && !running && shouldExpand(shown,total,checked,results.filter(r=>r.source==='live').length);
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
            <p>월 검색량이 문서 수보다 많고 모바일 통합검색에 최근 글이 보인 키워드부터 살펴봅니다. 블로그 탭 상위 제목을 다시 읽고 경쟁이 적은 소재를 찾습니다.</p>
            <div className="gg-tools">
                <label>카테고리<select value={topic} onChange={e=>{setTopic(e.target.value);setShown(GROUP);}}>
                    <option value="">전체 카테고리 · 후보 {all.length}개</option>
                    {categories.map(([name,n])=><option key={name} value={name}>{name} · 후보 {n}개</option>)}
                </select></label>
                <button type="button" disabled={running||reading} onClick={retry}>다시 확인</button>
            </div>
            <div className="gg-status" role="status">
                {reading?'검색 수요와 모바일 첫 화면을 확인하고 있습니다.':
                    <><b>★ 먼저 검토 {priority}개</b> · 추가 검토 {results.length-priority}개 · 후보 {selected.length}개 중 상위 제목 조회 {checked}개
                        {failed>0 && ' · 표본 부족 또는 조회 실패 '+failed+'개'}
                        {query && ' · 조회 중…'}</>}
            </div>
            {data.problems.length>0 && <p role="alert">{data.problems.join(' · ')} 자료를 불러오지 못했습니다. 다시 확인을 눌러 주세요.</p>}
            <details><summary>5화의 빈자리 확인법과 추천 기준</summary>
              <p>최근 7일 이내 측정한 월 검색량 100 이상, 검색량이 블로그 문서 수보다 큰 말만 후보에 올립니다. 최근 48시간 안에 확인한 모바일 첫 화면에 지난 7일 글이 있어야 합니다.</p>
              <p>카테고리마다 수요·황금비율·최근 글과 소규모 블로그의 진입 사례로 순서를 정하고 10개씩 조회합니다. 첫 조회에서 추천이 적으면 최대 10개를 더 살펴봅니다. 제목 표본 8~10개 중 검색어를 모두 담은 제목이 2개 이하이고 제안 소재가 1개 이하이면 먼저 검토합니다. 절반을 넘는 제목이 정면 경쟁하면 제외합니다.</p>
              <p>상위 제목은 30분간 재사용합니다. 조회 전이나 실패 시 24시간 이내에 저장한 상위 제목이 6개 이상 있으면 추가 검토로만 표시합니다. 모바일 첫 화면의 전체 블로그 글 수는 수집된 경우에만 표시합니다. 발행 전후 같은 기기에서 날짜와 순위를 기록해 보세요. 노출 순위를 보장하지 않습니다.</p>
            </details>
        </div>
        {!reading && !query && !expand && !results.length && <p className="gg-empty">{!total?'현재 이 범위에서 수요와 최근 글 노출 조건을 함께 충족한 후보가 없습니다.':!checked?'상위 제목을 충분히 가져오지 못해 판단을 보류했습니다. 잠시 후 다시 확인해 주세요.':'이번 후보에서는 추천할 만한 빈자리를 확인하지 못했습니다.'} {shown<total?'다음 후보를 확인해 보세요.':'다른 카테고리도 확인해 보세요.'}</p>}
        {results.map(item=><GapCard key={item.keyword+item.at} item={item} onAnalyze={onAnalyze} onPlan={onPlan}/>)}
        {shown<total && <button type="button" className="gg-more" disabled={running || !!query} onClick={()=>setShown(n=>n+GROUP)}>
            다음 후보 {Math.min(total-shown,GROUP)}개 분석 · {selected.length} / {total}
        </button>}
    </section>;
}
