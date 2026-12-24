import {EarlyDebates} from './EarlyDebates';
import {earlyDebates} from '../../lib/earlyDebates';
import {LeadernamGuide} from './LeadernamGuide';
import {leaderInput} from '../../lib/leaderPlan';
import {leaderScore,type LeaderChecks} from '../../lib/leaderScore';
import {createAngleIndex,type AngleIndex} from '../../lib/homeAngle';
import {BENCHMARK_TOPICS} from '../../lib/homefeedTopic.mjs';
import type {PostBrief} from '../../lib/homeBrief';
import {HomeAnglePanel} from './HomeAnglePanel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { kstStamp, selectTen, type DailyStory } from '../../lib/dailyTen';
import {DailyImages,HeadlineReview} from './DailyImages';
import {DailySectionImages} from './DailySectionImages';
import {soloBoard} from '../../lib/soloBoard';
import {SoloPane} from './SoloPane';
import './DailyTen.css';

type Props = {
    mode:'search'|'feed'; onAnalyze?:(keyword:string)=>void;
    advisor?:unknown; loadAdvisor?:()=>Promise<{daily:unknown}|null>;
    onAngleIndex?:(value:AngleIndex)=>void;
    /** Titles and writing notes for single posts, by post address. undefined = still loading, null = none. */
    briefs?:ReadonlyMap<string,PostBrief>|null;
    onTopic?:(topic:string)=>void;
    onSoloSeason?:(season:number|null)=>void;
};
type ListProps = Pick<Props,'mode'|'onAnalyze'> & {items:DailyStory[]};
type Index = {generatedAt:string};

function Brief({s,index,feed,onAnalyze,checks,onCheck}:{feed:boolean;checks?:LeaderChecks;onCheck?:(v:LeaderChecks)=>void;s:DailyStory;index:number;onAnalyze?:Props['onAnalyze']}){
    const [copied,setCopied]=useState<'ok'|'manual'|'title'|'manualTitle'|null>(null);
    const attempt=useRef(0);
    const [preview,setPreview]=useState(false);
    const plan=s.plan;
    async function copy(titleOnly=false){
        const n=++attempt.current;
        try{
            await navigator.clipboard.writeText(titleOnly?plan.hook.title:plan.text);
            if(n===attempt.current)setCopied(titleOnly?'title':'ok');
        }catch{
            if(n!==attempt.current)return;
            setCopied(titleOnly?'manualTitle':'manual');
            if(!titleOnly)setPreview(true);
        }
    }
    return <>
        {(!s.angle||index<0)&&<div className="dt-kicker">{index<0?'선택한 글':String(index+1).padStart(2,'0')}　홈판 추천 제목　/　{s.angle?.written?s.category:s.keyword}</div>}
        {s.angle?<HomeAnglePanel angle={s.angle} search={!feed} baseText={s.guideExtra} visual={!!s.media.scene} checks={checks} onCheck={onCheck}
            onAnalyze={onAnalyze?()=>onAnalyze(s.measure?.keyword||s.keyword):undefined}/>:<>
        <h4>{plan.hook.title}</h4>
        <p className="dt-note">예상 독자　{plan.reader}</p>
        <div className="dt-actions">
            <button type="button" className="dt-main" onClick={()=>copy()}>작성 지시문 복사</button>
            <button type="button" onClick={()=>copy(true)}>제목만 복사</button>
            <button type="button" onClick={()=>setPreview(v=>!v)} aria-expanded={preview}>{preview?'지시문 접기':'미리보기'}</button>
            {onAnalyze&&<button type="button" onClick={()=>onAnalyze(s.measure?.keyword||s.keyword)}>검색어 분석</button>}
        </div>
        <div role="status">{copied==='ok'?'지시문을 복사했습니다. 글쓰기 프롬프트에 붙여 넣으세요.':copied==='title'?'추천 제목을 복사했습니다.':copied==='manualTitle'?'아래 제목을 선택해 직접 복사하세요.':copied==='manual'&&preview?'아래 지시문을 선택해 직접 복사하세요.':''}</div>
        {copied==='manualTitle'&&<textarea rows={2} readOnly aria-label="복사할 제목" value={plan.hook.title} onFocus={e=>e.target.select()}/>}
        {preview&&<textarea readOnly rows={10} onFocus={e=>e.target.select()} value={plan.text} aria-label="작성 지시문"/>}
        <HeadlineReview s={s}/>
        </>}
        {(!s.angle?.photo||s.media.scene)&&<DailyImages s={s}/>}
        {s.angle?!feed&&<p className="dt-note"><b>눈길을 끌 사진　</b>{s.angle.visual}</p>:<section className="dt-hook" aria-label="홈판 작성 방향">
            <h5>스크롤을 멈추고 읽게 하려면</h5>
            <dl>
                <div><dt>눈길을 끌 사진</dt><dd>{plan.hook.stop}</dd></div>
                {s.media.weak&&<div><dt>클릭할 이유</dt><dd>{plan.hook.reason}</dd></div>}
                <div><dt>첫 문단에서 줄 답</dt><dd>{plan.hook.payoff}</dd></div>
            </dl>
            <p className="dt-note">제목과 사진은 편집 제안입니다. 실제 클릭률은 확인되지 않았습니다.</p>
        </section>}
        <div className="dt-why">
            <b>왜 오늘 쓸까</b>
            <p>{s.why[0]}</p>
            <ul>{s.why.slice(1).map(line=><li key={line}>{line}</li>)}</ul>
            <p className="dt-note">{[!s.proof?'홈판 노출 미확인':'',!s.rise?'반응 증가 미확인':'',!s.measure?'검색량 미측정':''].filter(Boolean).join(' · ')}</p>
            {s.sources.map((src,i)=><a key={src.url} href={src.url} rel="noreferrer" target="_blank">{i?'관련 글':'원문'} ↗　{src.title}</a>)}
        </div>
        {/* The home-feed guide replaces this template outline, except for the posts an editor checked. */}
        {(!feed||!s.angle||s.angle.ready)&&<details className="dt-fold" open={!s.angle}><summary>쓰는 순서와 넣을 내용</summary>
        <div className="dt-titles"><p><b>검색 제목</b>{plan.seoTitle}</p>{!s.angle&&<p><b>홈판 제목 대안</b>{plan.feedTitle}</p>}</div>
        <h5>이렇게 쓰세요</h5>{plan.lead!==plan.hook.payoff&&<p>{plan.lead}</p>}
        <ol>{plan.outline.map(line=><li key={line}>{line}</li>)}</ol>
        {s.angle?.photo?.photos.length!==4&&<DailySectionImages s={s}/>}
        <div className="dt-checks">
            <div><h5>확인하고 넣을 내용</h5>{plan.verify.map(v=><p key={v}>{v}</p>)}</div>
            <div><h5>뺄 내용</h5>{plan.avoid.map(v=><p key={v}>{v}</p>)}</div>
        </div>
        {plan.visual!==plan.hook.stop&&<><h5>대표 이미지 대안</h5><p>{plan.visual}</p></>}
        </details>}
    </>;
}

export function DailyList({items:source,mode,onAnalyze}:ListProps){
    const [manual,setManual]=useState<Record<string,LeaderChecks>>({});
    const [ordered,setOrdered]=useState(false);
    // On a phone the first five are shown with a button for the rest; a wide screen always shows ten.
    const [all,setAll]=useState(false);
    const keyFor=(s:DailyStory)=>s.url+'|'+s.title;
    const assess=(s:DailyStory)=>s.angle?leaderScore(leaderInput(s.angle,!!s.media.scene),manual[keyFor(s)]):null;
    const points=(s:DailyStory)=>assess(s)?.score??-1;
    const scored=mode==='feed'&&source.some(s=>s.angle);
    const items=ordered?[...source].sort((a,b)=>points(b)-points(a)):source;
    const [view,setView]=useState<'feed'|'search'|'question'>(mode);
    const [selected,setSelected]=useState<DailyStory|null>(null);
    const detail=useRef<HTMLDivElement>(null);
    const list=useRef<HTMLOListElement>(null);
    // Never change the chosen post or clipboard text on a background refresh.
    const index=selected?items.findIndex(item=>item.url===selected.url):0;
    const chosen=selected||items[0];
    function open(s:DailyStory){
        setSelected(s);
        if(!list.current||!detail.current)return;
        const top=detail.current.getBoundingClientRect().top;
        if(top<60||list.current.getBoundingClientRect().bottom<=top+4){
            detail.current.focus({preventScroll:true});
            detail.current.scrollIntoView({block:'start'});
        }
    }
    const controls=<div className="dt-controls">
            <div className="dt-tabs">{(['feed','search','question'] as const).map(v=><button type="button" key={v} aria-pressed={view===v} onClick={()=>setView(v)}>{v==='feed'?'홈판 제목으로 보기':v==='search'?'검색어로 보기':'독자 질문으로 보기'}</button>)}</div>
            {scored&&<div className="dt-tabs ln-order"><button type="button" aria-pressed={ordered} onClick={()=>{setOrdered(!ordered);setSelected(null);}}>평가점수순</button>
                <span className="dt-note">80점 이상 {items.filter(s=>assess(s)?.priority).length}건</span></div>}
            <span className="dt-note">홈판 원문 일치 {items.filter(s=>s.proof).length} · 반응 증가 {items.filter(s=>s.rise).length} · 검색량 확인 {items.filter(s=>s.measure).length}</span>
        </div>;
    return <>
        {mode==='feed'?<details className="dt-fold plain"><summary>보는 방법 바꾸기</summary>{controls}</details>:controls}
        <div className="dt-grid">
            <div><ol className={'dt-list'+(mode==='feed'?' feed'+(all?'':' short'):'')} ref={list} aria-label="오늘 쓸 글 목록">
                {items.map((s,i)=><li key={s.url}><button type="button" aria-pressed={index===i} onClick={()=>open(s)}>
                    <span className="dt-num">{String(i+1).padStart(2,'0')}</span>
                    <span>{view==='feed'&&<span className="dt-subject">{s.angle?.written?s.category:s.keyword}</span>}
                    <strong>{view==='search'?s.keyword:view==='question'?s.plan.question:s.plan.hook.title}</strong>
                    {scored&&ordered&&s.angle&&<small className="ln-priority">{points(s)}점 · {assess(s)?.label}</small>}
                    <small>{[view==='question'?s.keyword:'',s.angle&&!s.angle.ready&&!s.angle.written?'제목 초안':'',s.proof?'홈판 '+(s.proof.rank?s.proof.rank+'위':'기록'):'',s.rise?s.rise.label+' +'+s.rise.change.toLocaleString('ko-KR'):'',
                        !s.rise&&!s.proof?'관련 글 '+s.sources.length+'곳':'',view==='search'&&s.measure?'「'+s.measure.keyword+'」 월 '+s.measure.volume.toLocaleString('ko-KR')+'회':''].filter(Boolean).join(' · ')}</small></span>
                </button></li>)}
            </ol>
            {mode==='feed'&&!all&&items.length>5&&<button type="button" className="dt-rest" onClick={()=>setAll(true)}>나머지 {items.length-5}개 보기</button>}</div>
            <div ref={detail} className="dt-detail" tabIndex={-1}>
                {selected&&items[index]?.plan.text!==selected.plan.text&&<button type="button" onClick={()=>setSelected(items[index]||null)}>선택 당시 자료입니다 · 최신 추천 보기</button>}
                {chosen&&<Brief key={chosen.plan.text} s={chosen} index={index} feed={mode==='feed'} onAnalyze={onAnalyze} checks={manual[keyFor(chosen)]??{}}
                    onCheck={next=>{setSelected(chosen);setManual(prev=>({...prev,[keyFor(chosen)]:next}));}}/>}
                <button type="button" className="dt-return" onClick={()=>{list.current?.scrollIntoView({block:'start'});list.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});}}>↑ 목록으로</button>
            </div>
        </div>
    </>;
}

export default function DailyTen({mode,advisor,loadAdvisor,onAnalyze,onSoloSeason,onAngleIndex,briefs,onTopic}:Props){
    const [topic,setTopic]=useState(()=>{
        const value=mode==='feed'&&typeof window!=='undefined'?new URLSearchParams(window.location.search).get('topic'):'';
        return value==='solo'?'나는 솔로':value&&BENCHMARK_TOPICS.includes(value)?value:'전체';
    });
    const solo=topic==='나는 솔로';
    const [clips,setClips]=useState<unknown>(null);
    const top=useRef<HTMLButtonElement>(null);
    function chooseTopic(value:string){
        setTopic(value);
        onTopic?.(value);
        const url=new URL(window.location.href);
        if(!/^https?:$/.test(url.protocol))return;
        if(value!=='전체')url.searchParams.set('topic',value==='나는 솔로'?'solo':value);
        else url.searchParams.delete('topic');
        window.history.replaceState(window.history.state,'',url);
    }
    useEffect(()=>{
        if(mode!=='feed')return;
        function jump(){
            chooseTopic('나는 솔로');
            top.current?.scrollIntoView({block:'center'});
            top.current?.focus({preventScroll:true});
        }
        window.addEventListener('leword:open-solo-feed',jump);
        return ()=>window.removeEventListener('leword:open-solo-feed',jump);
    },[mode]);
    const [index,setIndex]=useState<Index|null>(null);
    const [local,setLocal]=useState<unknown>(null);
    const [now,setNow]=useState(Date.now);
    const [round,reload]=useState(0);
    const [state,setState]=useState<'loading'|'ok'|'error'>('loading');
    useEffect(()=>{
        const timer=window.setInterval(()=>{
            const t=Date.now();
            if(document.visibilityState==='visible'||kstStamp(t).slice(11)==='00:00')reload(n=>n+1);
        },600000);
        const onVisible=()=>{if(document.visibilityState==='visible')reload(n=>n+1);};
        document.addEventListener('visibilitychange',onVisible);
        return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
    },[]);
    useEffect(()=>{
        const controller=new AbortController();
        let alive=true;
        const timeout=window.setTimeout(()=>controller.abort(),12000);
        setNow(Date.now());
        void loadAdvisor?.().then(result=>{if(alive)setLocal(result?.daily??null);}).catch(()=>{if(alive)setLocal(null);});
        fetch('/data/reader-daily.json',{cache:'no-store',signal:controller.signal})
            .then(r=>r.ok?r.json():Promise.reject())
            .then(data=>{
                if(!alive)return;
                if(!Number.isFinite(Date.parse(data?.generatedAt)))throw new Error();
                setIndex(data);setState('ok');setNow(Date.now());
            }).catch(()=>{if(alive)setState('error');}).finally(()=>window.clearTimeout(timeout));
        return ()=>{alive=false;controller.abort();window.clearTimeout(timeout);};
    },[round,loadAdvisor]);
    useEffect(()=>{
        if(mode!=='feed')return;
        const controller=new AbortController();
        const timeout=window.setTimeout(()=>controller.abort(),12000);
        fetch('/data/solo-clips.json',{cache:'no-store',signal:controller.signal})
            .then(r=>r.ok?r.json():null).then(data=>{if(data&&!controller.signal.aborted)setClips(data);})
            .catch(()=>{}).finally(()=>window.clearTimeout(timeout));
        return ()=>{controller.abort();window.clearTimeout(timeout);};
    },[mode,round]);
    const board=useMemo(()=>mode==='feed'?soloBoard(clips,index,advisor??local,now):null,[mode,clips,index,advisor,local,now]);
    const season=board?.ideas.length?board.season:null;
    useEffect(()=>{onSoloSeason?.(season);},[season,onSoloSeason]);
    const [news,setNews]=useState<{retained?:boolean;generatedAt?:string}|null>(null);
    useEffect(()=>{
        if(mode!=='feed')return;
        const controller=new AbortController();
        const timeout=window.setTimeout(()=>controller.abort(),10000);
        fetch('/data/debate-news.json',{cache:'no-store',signal:controller.signal})
            .then(response=>response.ok?response.json():null)
            .then(value=>{if(!controller.signal.aborted)setNews(value);})
            .catch(()=>{if(!controller.signal.aborted)setNews(null);})
            .finally(()=>window.clearTimeout(timeout));
        return ()=>{controller.abort();window.clearTimeout(timeout);};
    },[mode,round]);
    const debates=useMemo(()=>mode==='feed'?earlyDebates(news,now,topic):[],[news,now,topic,mode]);
    const newsAt=Date.parse(news?.generatedAt??'');
    const angles=useMemo(()=>createAngleIndex(index,advisor??local,now,briefs??undefined),[index,advisor,local,now,briefs]);
    useEffect(()=>{onAngleIndex?.(angles);},[angles,onAngleIndex]);
    // Wait for the written titles, so the list does not change under the reader a second later.
    const waiting=mode==='feed'&&briefs===undefined;
    const items=useMemo(()=>solo||waiting?[]:selectTen(index,advisor??local,now,topic,mode==='feed'?angles:undefined),
        [index,advisor,local,now,solo,waiting,topic,mode,angles]);
    const count=solo&&board?board.ideas.filter(item=>item.hook).length:items.length;
    const leads=solo&&board?board.ideas.length-count:0;
    const day=kstStamp(now).slice(0,10);
    const legend=<p className="dt-note">홈판은 어드바이저 상위 글과 주소가 일치한 경우, 반응은 같은 원문의 두 시점에서 증가한 수치입니다. 두 항목은 겹칠 수 있습니다. 검색량은 표시된 측정어 기준이며 제안한 글의 노출을 보장하지 않습니다.</p>;
    return <section className="dt-board" aria-label="오늘 쓸 글">
        <div className="dt-top"><div><div className="dt-kicker">{day.replace(/-/g,'.')}　/　{mode==='feed'?'홈판 추천 소재와 제목':'네이버 추천 키워드'}</div>
            <h3>{topic!=='전체'?topic+' · ':''}{count?'오늘 쓸 글 '+count+'개':leads?'공식 클립':'오늘 쓸 글'}</h3>
            {leads>0&&<p className="dt-note">장면 확인용 {leads}개 · 본방에서 앞뒤 상황을 확인한 뒤 작성하세요.</p>}</div>
            <div className="dt-note">{index&&'자료 기준 '+kstStamp(Date.parse(index.generatedAt)).slice(5)+' KST'} <button type="button" onClick={()=>reload(n=>n+1)}>새로고침</button></div>
        </div>
        {board&&<div className="dt-controls"><div className="dt-tabs" role="group" aria-label="홈판 추천 카테고리">
            <button type="button" aria-pressed={topic==='전체'} onClick={()=>chooseTopic('전체')}>전체 추천</button>
            <button type="button" ref={top} aria-pressed={solo} onClick={()=>chooseTopic('나는 솔로')}>나는 솔로{season?' · '+season+'기':''}</button>
            <label className="dt-category">분야별 추천
                <select aria-label="추천 분야 선택" value={topic} onChange={e=>chooseTopic(e.target.value)}>
                    {['전체',...BENCHMARK_TOPICS].map(t=><option key={t} value={t}>{t}</option>)}
                </select>
            </label>
        </div><LeadernamGuide/></div>}
        {state==='error'&&<p role="alert">최신 공개 자료를 읽지 못했습니다. 남은 근거로만 추렸습니다. 새로고침으로 다시 시도하세요.</p>}
        {mode==='feed'&&news!=null&&(topic==='전체'||debates.length>0)&&<>
            {Number.isFinite(newsAt)&&debates.length>0&&<div className="dt-note">{news.retained?'수집 지연 · 직전 자료':'기사 수집'} {kstStamp(newsAt).slice(5)} KST</div>}
            <EarlyDebates items={debates} now={now}/>
        </>}
        {solo&&board?<SoloPane key={board.episode} board={board} angleIndex={angles} onAnalyze={onAnalyze}/>:!items.length?<p role="status">{state==='loading'||waiting?'오늘 쓸 글을 고르고 있습니다…':'지금은 이 분야에서 추천할 근거가 부족합니다. 아래 분야별 자료도 살펴보세요.'}</p>:<>
            {items.length<10&&<p>근거가 확인된 {items.length}개만 표시합니다. 최대 10개까지 선정합니다.</p>}
            <DailyList key={day+topic} mode={mode} items={items} onAnalyze={onAnalyze}/>
            {mode==='feed'?<details className="dt-fold plain"><summary>수치 읽는 법</summary>{legend}</details>:legend}
        </>}
    </section>;
}
