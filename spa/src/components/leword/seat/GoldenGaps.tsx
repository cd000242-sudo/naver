import { useEffect, useMemo, useRef, useState } from 'react';
import { parseSeats } from '../../../lib/seatNow.mjs';
import { mergeSamples, type GoldenSession, type Cell } from '../../../lib/goldenSpeed.mjs';
import { fetchKeywordFrontal,fetchKeywordExpansions,searchKinQuestions } from '../../../lib/keywordApi';
import { candidates, reviewOrder, rankGaps, assess, GROUP, LIVE_TTL, shouldExpand } from '../../../lib/goldenGap.mjs';
import { GapCard } from './GapCard';
import { arrange, personalize } from '../../../lib/goldenDiversity.mjs';
import { targetDay } from '../../../lib/goldenTomorrow.mjs';

type Actions = { session:GoldenSession; bucket:number; topic:string; setTopic:(topic:string)=>void };
export default function GoldenGaps({session,bucket,topic,setTopic}:Actions){
    const [initial]=useState(()=>session.peek('gaps'));
    const [shown,setShown]=useState(GROUP);
    const [data,setData]=useState(initial);
    const [reading,setReading]=useState(!initial);
    const [refresh,setRefresh]=useState(0);
    const [clock,setClock]=useState(Date.now);
    const [running,setRunning]=useState(false);
    const [retrying,setRetrying]=useState<{topic:string;count:number}|null>(null);
    const viewed=useRef<string|null>(topic);
    useEffect(()=>{viewed.current=topic;return ()=>{viewed.current=null;};},[topic]);
    const [cells,setCells]=useState<Map<string,Cell>>(()=>initial?.samples??new Map());
    const active=useRef(false);
    const lookup=useRef(new Set<string>());
    useEffect(()=>{
        let alive=true, last=0, pending=false;
        const read=async(first=false)=>{
            const now=Date.now();
            if(!first && document.hidden)return;
            setClock(now);
            if(pending || now-last<5*60000)return;
            pending=true;
            const next=await session.read('gaps',first&&refresh>0);
            if(!alive)return;
            last=Date.now();pending=false;
            setClock(last);setData(next);setReading(false);
            setCells(old=>mergeSamples(old,next.samples,last));
        };
        const tick=()=>void read();
        void read(true);
        const timer=window.setInterval(tick,60000);
        document.addEventListener('visibilitychange',tick);
        return ()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
    },[refresh,session]);

    const all=useMemo(()=>data?candidates(data.rows,parseSeats(data.seats,clock),data.enrich,clock):[],[data,clock]);
    const categories=useMemo(()=>{
        const counts=new Map<string,number>();
        for(const r of all) counts.set(r.topic,(counts.get(r.topic)||0)+1);
        if(topic && !counts.has(topic))counts.set(topic,0);
        return [...counts].sort(([a],[b])=>a.localeCompare(b,'ko'));
    },[all,topic]);
    const order=useMemo(()=>reviewOrder(all,topic),[all,topic]);
    const total=order.length;
    function cell(k:string){
        const c=cells.get(k);
        return c && clock>=c.at && clock-c.at<(c.error?5*60000:LIVE_TTL)?c:undefined;
    }
    const prepared=shown===GROUP && order.slice(GROUP,2*GROUP).some(r=>{
        const c=cell(r.keyword);
        return c?.result && assess({...r,extra:c.extra},c.result,clock)?.angle.confidence;
    });
    const selected=useMemo(()=>order.slice(0,prepared?2*GROUP:shown),[order,shown,prepared]);
    const need=selected.filter(r=>!cell(r.keyword)).slice(0,GROUP);
    const query=need.map(r=>r.keyword).join('\n');
    useEffect(()=>{
        if(!query || running || reading || document.hidden)return;
        if(active.current)return;
        active.current=true;
        setRunning(true);
        void session.scan(need,fetchKeywordFrontal,(batch,count)=>{
            setCells(old=>new Map([...old,...batch]));
            setRetrying(count?{topic,count}:null);
            setClock(Date.now());
        },()=>viewed.current===topic).finally(()=>{
            active.current=false;setRunning(false);setRetrying(null);
        });
    },[query,running,clock,reading,topic,session]);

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
                    const original=cells.get(keyword);
                    if(original?.at===at && viewed.current!==null)session.remember(new Map([[keyword,{...original,extra}]]));
                    setCells(old=>{
                        const c=old.get(keyword);
                        if(!c||c.at!==at)return old;
                        return new Map(old).set(keyword,{...c,extra});
                    });
                });
        }
    },[probe,reading,clock,cells,session]);
    const dateKey=targetDay(clock).key;
    const supported=arrange(results.filter(r=>r.angle.confidence),bucket,dateKey)
        .map(item=>personalize(item,bucket,dateKey));
    const inferred=results.filter(r=>!r.angle.confidence && (r.source==='saved'||r.extra));
    const priority=supported.filter(r=>r.tier==='priority').length;
    const expand=!reading && (prepared || (!query&&!running && shouldExpand(shown,total,checked,supported.filter(r=>r.source==='live').length)));
    useEffect(()=>{ if(expand) setShown(GROUP*2); },[expand]);
    const retry=()=>{
        setCells(new Map());
        setReading(true);setRefresh(x=>x+1);
    };
    return <section className="gg-view" aria-label="리더남 빈자리 추천키워드">
        <div className="gg-head">
            <h2>리더남 빈자리 추천키워드</h2>
            <p>실제 질문과 상위 제목을 대조합니다. 같은 등급 안에서는 회원마다 순서를 나누고, 근거가 충분하면 제목과 글의 방향도 다르게 제안합니다.</p>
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
            {!!data?.missing.length && <p role="alert">{data.missing.join(' · ')} 자료를 불러오지 못했습니다. 다시 확인을 눌러 주세요.</p>}
            <details><summary>5화의 빈자리 확인법과 추천 기준</summary>
              <p>최근 7일 이내 측정한 월 검색량 100 이상, 검색량이 블로그 문서 수보다 큰 말만 후보에 올립니다. 최근 48시간 안에 확인한 모바일 첫 화면에 지난 7일 글이 있어야 합니다.</p>
              <p>실제 질문이나 연관 검색량이 있는 후보부터 10개씩 비교합니다. 다음 10개에 이미 검증한 추천이 있거나 첫 추천이 적으면 함께 보여 줍니다. 상위 제목 8~10개 중 검색어를 모두 담은 제목이 2개 이하이고 제안 소재를 언급한 제목이 1개 이하일 때만 별을 붙입니다. 제목의 절반이 넘게 정면 경쟁하면 제외합니다.</p>
              <p>상위 제목은 30분간 재사용합니다. 조회 전이나 실패 시 24시간 이내에 저장한 상위 제목이 6개 이상 있으면 추가 검토로만 표시합니다. 모바일 첫 화면의 전체 블로그 글 수는 수집된 경우에만 표시합니다. 발행 전후 같은 기기에서 날짜와 순위를 기록해 보세요. 노출 순위를 보장하지 않습니다.</p>
            </details>
        </div>
        {!reading && !query && !expand && !results.length && <p className="gg-empty">{!total?'현재 이 범위에서 수요와 최근 글 노출 조건을 함께 충족한 후보가 없습니다.':!checked?'상위 제목을 충분히 가져오지 못해 판단을 보류했습니다. 잠시 후 다시 확인해 주세요.':'이번 후보에서는 추천할 만한 빈자리를 확인하지 못했습니다.'} {shown<total?'다음 후보를 확인해 보세요.':'다른 카테고리도 확인해 보세요.'}</p>}
        {!reading && !!query && !supported.length && <div className="gg-preview" role="status">
          <b>상위 제목 비교 중</b>
          {need.slice(0,3).map(r=><div key={r.keyword}><strong>{r.keyword}</strong>
            <span>월 검색 {r.searchVolume.toLocaleString('ko-KR')} · 문서 {r.documentCount.toLocaleString('ko-KR')}</span></div>)}
        </div>}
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
