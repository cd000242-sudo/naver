import {useEffect,useMemo,useRef,useState} from 'react';
import {articleMatches,categoryProfile,citationPlan,evidence,localStamp,matchesSearch,naverSearch,readCitations,readTopics,verified,type Citation} from '../../lib/citationBoard';
import {canonicalPostUrl} from '../../lib/dailyProof';
import {bodySummary,insightsFor} from '../../lib/citationInsights';
import {citedFacts,citedLine,loadCited,type CitedFacts,type CitedPost} from '../../lib/seatNow.mjs';
import './AiBriefingTab.css';

type Actions={onAnalyze?:(q:string)=>void;onPlan?:(q:string)=>void};
type ViewProps=Actions&{rows:Citation[];topics?:string[];now:number;cited?:Map<string,CitedPost>};
const target=10;
const noTopics:string[]=[];
const noCited=new Map<string,CitedPost>();
const external={target:'_blank',rel:'noreferrer'} as const;
const fmt=(n:number)=>n.toLocaleString('ko-KR');
const filters=[
    ['all','전체 인용',(_r:Citation)=>true],
    ['repeat','여러 날 인용',(r:Citation)=>r.days>1],
    ['single','하루만 인용',(r:Citation)=>r.days===1],
    ['analysis','본문 분석',(r:Citation)=>r.sources.some(s=>!!s.body)],
    ['fresh','이번 주 글이 인용됨',(_r:Citation,f?:CitedFacts|null)=>!!f?.fresh],
    ['small','작은 블로그도 인용됨',(_r:Citation,f?:CitedFacts|null)=>!!f?.small],
] as const;
// Shown in this order; the two measured ones only when the quoted posts were read.
const order=[0,4,5,1,2,3];

function Analysis({row:r}:{row:Citation}){
    const {read,outline,features,hypothesis}=insightsFor(r.sources,r.keyword);
    if(!r.blogs)return null;
    return <section className="ab-guide ab-study">
        <h4>어디에 인용됐고, 무엇을 배울까?</h4>
        <p className="ab-muted">출처 번호로 연결한 답변 항목 · 블로그 한 글이 여러 항목에 인용될 수 있습니다.</p>
        <p>{outline||'세부 인용 위치 미확인'}</p>
        <strong>본문 분석 {read}건 / 블로그 출처 {r.blogs}건</strong>
        {read>0?<><p>편집 가설　{hypothesis}</p>
            {features.map(f=><p className="ab-pattern" key={f.id}><b>{f.label} {f.n}/{read}</b>{f.action}</p>)}
            <p className="ab-muted">확인한 글의 표현과 구성에서 얻은 가설입니다. 네이버의 선정 사유나 필수 조건은 확인할 수 없습니다.</p></>:
            <p>본문 미확인 · 원문을 열어 답변이 연결된 부분과 조건을 먼저 대조하세요.</p>}
    </section>;
}

function Sources({row:r}:{row:Citation}){
    return <section className="ab-sources">
        <div className="ab-line"><h4>AI 브리핑에서 확인한 출처</h4>
            <a href={naverSearch(r.keyword)} {...external}>네이버 검색 ↗</a>
        </div>
        <p className="ab-muted">{r.checked?localStamp(r.checked)+' KST · ':''}{evidence(r)}
            {r.blogs>0&&' · 블로그 '+r.blogs+'건 / 작성 계정 '+r.authors+'개'}</p>
        {!r.fresh&&<p className="ab-alert">최근 유효한 관측이 없습니다. 이전 기록은 현재 인용 여부를 뜻하지 않습니다.</p>}
        {r.sources.length>0?<ol>{r.sources.map((p,i)=><li key={p.url}>
            <a href={p.url} {...external}><span>{i+1}</span>{p.title} ↗</a>
            {p.blog&&<div className="ab-ref">
                <p>인용 위치　{p.sections.length?p.sections.join(' · '):'세부 항목 미확인'}</p>
                <small>{p.body?bodySummary(p.body)+' · '+localStamp(Date.parse(p.body.measuredAt)).slice(5,10)+' 측정':'본문 미확인'}</small>
            </div>}
        </li>)}</ol>:<p>{r.status==='present'?'브리핑은 보였지만 검증할 수 있는 네이버 문서 주소를 찾지 못했습니다.':'확인 가능한 인용 링크가 없습니다. 검색 화면에서 다시 확인하세요.'}</p>}
        {r.blogs>0&&!r.matchTitles&&<p className="ab-alert">제목에서 검색어와 겹치는 단어가 적습니다. 같은 주제인지 먼저 살펴보세요.</p>}
        {r.history.length>0&&<details>
            <summary>최근 30일 중 블로그 인용을 본 날 {r.days}일 / 관측 {r.history.length}일</summary>
            <div className="ab-days">{r.history.map(h=><span key={h.day}>{h.day.slice(5)}　{h.blogs?h.blogs+'건':'링크 미확인'}</span>)}</div>
            <p className="ab-muted">한국 시간으로 같은 날의 마지막 정상 결과만 남깁니다. 같은 글이 계속 인용되는지를 뜻하지 않습니다.</p>
        </details>}
    </section>;
}

function Writing({row:r,rows,fact,onAnalyze,onPlan}:Actions&{row:Citation;rows:Citation[];fact:string}){
    const {angle:a,gap,text}=citationPlan(r,rows);
    const [open,toggle]=useState(false);
    const [message,report]=useState('');
    async function copy(){
        try{await navigator.clipboard.writeText(text);report('지시문을 복사했습니다. 글쓰기 프롬프트에 붙여 넣으세요.');}
        catch{toggle(true);report('자동 복사가 차단됐습니다. 아래 지시문을 선택해 복사하세요.');}
    }
    return <>
        <div className="ab-tag">{r.topic}　/　{r.keyword}</div>
        <p className="ab-frequency">{evidence(r)} · 블로그 출처 {r.blogs}건</p>
        {fact&&<p className="ab-cited">{fact}</p>}
        <h3>{a.title}</h3>
        <p>{a.question}</p>
        <div className="ab-tools">
            <button type="button" className="ab-main" onClick={copy}>작성 지시문 복사</button>
            <button type="button" onClick={()=>toggle(!open)} aria-expanded={open}>{open?'지시문 접기':'미리보기'}</button>
            {onAnalyze&&<button type="button" onClick={()=>onAnalyze(r.keyword)}>검색량 분석</button>}
            {onPlan&&<button type="button" onClick={()=>onPlan(r.keyword)}>글 설계</button>}
        </div>
        {message&&<p role="status">{message}</p>}
        {open&&<textarea readOnly rows={10} value={text} onFocus={e=>e.target.select()} aria-label="AI 브리핑 작성 지시문"/>}
        <Analysis row={r}/>
        <Sources row={r}/>
        <section className="ab-guide">
            <h4>요약을 읽고도 원문을 열 이유</h4>
            <p>{a.extra}</p>
            {gap.length>0&&<p className="ab-muted">확인한 출처 제목에 ‘{gap.join('’, ‘')}’ 표현이 없습니다. 본문에서도 빠졌는지 원문을 대조하세요.</p>}
        </section>
        <dl>
            <div><dt>답변의 근거</dt><dd>{a.verify}</dd></div>
            <div><dt>첫 두 문장</dt><dd>질문에 대한 답을 먼저 쓰고 대상·기준일과 예외를 바로 붙이세요. 확인 가능한 원문을 옆에 연결하세요.</dd></div>
            <div><dt>전환 측정</dt><dd>{a.next}</dd></div>
            <div><dt>다시 볼 때</dt><dd>{a.watch}</dd></div>
        </dl>
        <p className="ab-muted">검색 유입, 자료 이용, 제휴 전환을 따로 기록하세요. 대가 관계는 독자에게 밝히세요.</p>
    </>;
}

function CheckArticle({rows,choose}:{rows:Citation[];choose:(r:Citation)=>void}){
    const [raw,change]=useState('');
    const url=canonicalPostUrl(raw);
    const matches=articleMatches(rows,raw);
    return <details className="ab-check">
        <summary>내 글이 인용됐는지 대조하기</summary>
        <p className="ab-muted">이 기기에서 현재 수집한 주소와만 비교합니다. 같은 블로그의 다른 글은 제외합니다.</p>
        <input type="url" aria-label="내 네이버 블로그 글 주소" maxLength={2048} value={raw} onChange={e=>change(e.target.value)}
            placeholder="https://blog.naver.com/아이디/글번호" autoComplete="off"/>
        {raw&&<div role="status">{!url?'네이버 블로그 글의 전체 주소를 붙여 넣으세요.':matches.length?
            <>주소 일치 {matches.length}건　{matches.map(r=><button type="button" key={r.keyword} onClick={()=>choose(r)}>{r.keyword}</button>)}</>:
            '현재 표본에는 일치한 주소가 없습니다. 다른 검색어나 시각의 인용 여부는 알 수 없습니다.'}</div>}
    </details>;
}

export function BriefingView({rows:input,topics:names=noTopics,cited=noCited,now,onAnalyze,onPlan}:ViewProps){
    const rows=useMemo(()=>input.filter(r=>verified(r)&&r.checked<=now&&now-r.checked<48*3600000),[input,now]);
    const facts=useMemo(()=>new Map(rows.map(r=>[r.keyword,citedFacts(r.sources,cited,now)] as const)),[rows,cited,now]);
    const factOf=(r:Citation)=>facts.get(r.keyword);
    const [query,setQuery]=useState('');
    const [picked,pick]=useState<number|null>(null);
    const [selection,select]=useState('');
    const pane=useRef<HTMLDivElement>(null), search=useRef<HTMLInputElement>(null);
    const [category,setCategory]=useState('');
    const topics=useMemo(()=>[...new Set([...names,...rows.map(r=>r.topic)])].sort((a,b)=>a.localeCompare(b,'ko'))
        .map(t=>categoryProfile(rows,t)),[rows,names]);
    const reached=topics.filter(p=>p.cited>=target).length;
    const profile=topics.find(p=>p.topic===category);
    function changeTopic(t:string){setCategory(t);setQuery('');pick(null);select('');}
    const scope=rows.filter(r=>!profile||r.topic===profile.topic);
    const counts=filters.map(([, ,test])=>scope.filter(r=>test(r,factOf(r))).length);
    // Before the reader picks: searches that quoted a post of this week, when there are enough of them.
    const group=picked??(counts[4]>=5?4:0);
    const matched=scope.filter(r=>filters[group][2](r,factOf(r))).filter(r=>matchesSearch(r,query));
    const visible=filters[group][0]==='fresh'?[...matched].sort((a,b)=>(factOf(a)?.newest??999)-(factOf(b)?.newest??999)):matched;
    const active=visible.find(r=>r.keyword===selection)||visible[0];
    function choose(r:Citation,reset=false){
        if(reset){pick(0);setQuery('');setCategory('');}
        select(r.keyword);
        requestAnimationFrame(()=>{
            if(!pane.current)return;
            pane.current.focus({preventScroll:true});
            if(pane.current.getBoundingClientRect().top<45||pane.current.getBoundingClientRect().top>innerHeight*.45)
                pane.current.scrollIntoView({block:'start'});
        });
    }
    const newest=Math.max(0,...rows.map(r=>r.checked));
    return <div className="ab-board">
        <p className="ab-tag">네이버 통합검색　/　{newest?'최근 관측 '+localStamp(newest)+' KST':'관측 대기'}</p>
        <h2>AI 브리핑 인용 키워드</h2>
        <p>최근 48시간에 네이버 블로그 인용을 확인한 검색어만 표시합니다. 여러 날 인용된 검색어를 먼저 보여줍니다.</p>
        {!rows.length&&<p className="ab-alert">최근 48시간에 확인한 블로그 인용이 없습니다. 새 관측을 기다리고 있습니다.</p>}
        <div className="ab-category">
            <label>카테고리 <select value={profile?.topic??''} onChange={e=>changeTopic(e.target.value)}>
                <option value="">전체 {topics.length}개 분야 · 인용 {rows.length}개</option>
                {topics.map(p=><option key={p.topic} value={p.topic}>{p.topic} · 인용 {p.cited}개 / 여러 날 {p.repeat}개</option>)}
            </select></label>
            <p className="ab-muted">분야별 최소 {target}개 목표 · {topics.length}개 분야 중 {reached}개 달성<br/>15분 이상 간격으로 최대 32개씩 확인합니다. 수집이 지연될 수 있습니다.</p>
        </div>
        <details className="ab-compare">
            <summary>카테고리별 인용 현황 한눈에 보기</summary>
            <p className="ab-muted">‘여러 날’은 서로 다른 날짜에 블로그 인용을 확인한 검색어 수입니다. 10개 미만인 분야는 계속 탐색합니다.</p>
            <div>{topics.map(p=><button key={p.topic} type="button" aria-pressed={category===p.topic} onClick={e=>{
                changeTopic(p.topic);
                const details=e.currentTarget.closest('details');
                if(details){details.open=false;details.querySelector('summary')?.focus();}
            }}><b>{p.topic}</b><span>인용 {p.cited}개 · 여러 날 {p.repeat}개</span>
                {p.cited<target&&<span className="ab-progress">{target-p.cited}개 추가 탐색 중</span>}</button>)}</div>
        </details>
        {profile&&<p className="ab-profile" role="status">{profile.summary}{profile.cited<target&&' · '+(target-profile.cited)+'개 추가 탐색 중'}</p>}
        <div className={'ab-filters'+(cited.size?' has-cited':'')}>{order.filter(i=>cited.size>0||i<4).map(i=>
            <button key={filters[i][0]} type="button" aria-pressed={group===i} onClick={()=>{pick(i);select('');}}>{filters[i][1]}<b>{counts[i]}</b></button>)}
        </div>
        {scope.length>0&&!counts[1]&&<p className="ab-muted">아직 각 검색어의 인용을 하루씩만 확인했습니다. 다른 날에도 인용되면 목록 상단으로 올라옵니다.</p>}
        <details className="ab-info">
            <summary>인용 지속성순 정렬 기준</summary>
            <p>네이버 통합검색 AI 답변의 출처 번호와 블로그 글 주소가 일치하는 검색어를 고릅니다. 다른 날에 어느 블로그 글이든 인용되면 반복 관측으로 셉니다. 같은 글이 계속 인용됐다고 볼 수는 없습니다.</p>
            <p>최근 30일간 한국 시간으로 날짜별 마지막 정상 기록을 사용합니다. 확인하지 못한 날은 계산에서 뺍니다. 수집 전체가 지연되면 48시간 이내에 확인한 기존 결과를 표시합니다.</p>
            <p>여러 날 인용된 검색어를 앞에 두고, 인용일 수에 실제 관측일 중 인용된 날의 비율을 곱한 값이 큰 순으로 정렬합니다. 동점이면 최근 연속 인용일이 길고 확인 시각이 최신인 순입니다. 관측 공백은 연속 기록을 끊습니다.</p>
            <p>정렬에 검색량과 원문 수는 사용하지 않습니다. 분야별 관측 결과만으로 네이버 전체의 인용 확률이나 수익을 예측하기 어렵습니다.</p>
            <p>공개 본문은 최근 7일 이내에 확인된 글만 분석합니다. 글자 수는 본문 문단 기준이며 표 안의 글, 제목, 인용구와 캡션은 제외합니다. 공식 자료 언급 등은 글에 나타난 표현을 센 결과입니다. 출처의 진위와 규정은 별도로 확인하세요.</p>
            <a href="https://help.naver.com/service/5626/contents/24120" {...external}>네이버의 AI 브리핑 출처 안내 ↗</a>
        </details>
        <details className="ab-info">
            <summary>인용과 수익 확인하기</summary>
            <p>네이버 서비스 프로필의 <a href="https://help.naver.com/service/30056/contents/25217" {...external}>AI 브리핑 인용수 ↗</a>에서 내 콘텐츠의 누적 실적을 확인하세요. 이 탭은 수집한 검색어의 출처 링크만 비교합니다.</p>
            <p><a href="https://help.naver.com/service/30056/contents/25200" {...external}>네이버 메이트 ↗</a> 선정자에게는 활동 지원금이 지급됩니다. 네이버는 전전월 인용수와 전문성·신뢰도·활동 등을 <a href="https://help.naver.com/service/30056/contents/25203?lang=ko&amp;osType=COMMONOS&amp;ostype=commonos" {...external}>함께 심사합니다 ↗</a>. 인용 건당 고정 수입을 가정하지 마세요.</p>
            <p>발행 전과 7일·30일 뒤에 인용수 변화, 검색 유입, 원문의 자료 이용과 실제 전환을 각각 기록하세요. 계정 전체의 증가분을 한 글의 성과로 계산하지 마세요.</p>
        </details>
        <CheckArticle rows={rows} choose={r=>choose(r,true)}/>
        <div className="ab-grid">
            <div className="ab-menu">
                <input ref={search} type="search" value={query} maxLength={60} placeholder="키워드·주제 찾기" aria-label="키워드 또는 주제 검색"
                    onChange={e=>{setQuery(e.target.value);select('');}}/>
                <div className="ab-line"><b>{visible.length}개 검색어</b><span>{filters[group][0]==='fresh'?'최근 글순':'인용 지속성순'}</span></div>
                <div className="ab-list" aria-label="인용 키워드 목록" key={JSON.stringify([category,group,query])}>
                    {visible.map(r=><button key={r.keyword} type="button" aria-pressed={r===active} onClick={()=>choose(r)}>
                        <span className="ab-line"><strong>{r.keyword}</strong><em>블로그 {r.blogs}건</em></span>
                        <span className="ab-frequency">{evidence(r)}</span>
                        {citedLine(factOf(r))&&<span className="ab-cited">{citedLine(factOf(r))}</span>}
                        <small>{r.topic}{r.volume!==null?' · 월 '+fmt(r.volume)+'회 ('+localStamp(r.measured).slice(2,10).replace(/-/g,'.')+')':''}</small>
                    </button>)}
                </div>
            </div>
            <div className="ab-pane" tabIndex={-1} ref={pane}>
                {active?<Writing key={active.keyword+active.checked} row={active} rows={rows} fact={citedLine(factOf(active))} onAnalyze={onAnalyze} onPlan={onPlan}/>:
                    <div className="ab-blank"><h4>{filters[group][0]==='repeat'&&!query?'다른 날의 관측이 더 필요합니다.':'조건에 맞는 검색어가 없습니다.'}</h4>
                        <p>{filters[group][0]==='repeat'?'서로 다른 날에 블로그 출처가 확인되면 이 목록에 표시합니다.':'수집되지 않은 검색어의 인용 여부는 단정할 수 없습니다.'}</p>
                        <button type="button" onClick={()=>changeTopic('')}>전체 인용 보기</button>
                        {!!query.trim()&&<a href={naverSearch(query.trim())} {...external}>네이버 검색 ↗</a>}
                    </div>}
                {active&&<button type="button" className="ab-return" onClick={()=>{search.current?.focus({preventScroll:true});search.current?.scrollIntoView({block:'center'});}}>검색어 목록으로</button>}
            </div>
        </div>
    </div>;
}

export default function AiBriefingTab(props:Actions){
    const [payload,store]=useState<unknown>(null);
    const [now,tick]=useState(Date.now);
    const [round,reload]=useState(0);
    const [state,set]=useState<'loading'|'ok'|'error'>('loading');
    const [cited,setCited]=useState(noCited);
    useEffect(()=>{let alive=true;void loadCited().then(posts=>{if(alive)setCited(posts);});return ()=>{alive=false;};},[]);
    const rows=useMemo(()=>readCitations(payload,now),[payload,now]);
    const topics=useMemo(()=>readTopics(payload),[payload]);
    useEffect(()=>{
        const request=new AbortController();
        let alive=true;
        const timeout=window.setTimeout(()=>request.abort(),12000);
        const timer=window.setInterval(()=>tick(Date.now()),60000);
        set('loading');
        fetch('/data/ai-briefing.json',{cache:'no-cache',signal:request.signal}).then(async res=>{
            if(!res.ok)throw Error();
            const data=await res.json();
            if(!readTopics(data).length&&!readCitations(data).length)throw Error();
            if(alive){store(data);tick(Date.now());set('ok');}
        }).catch(()=>{if(alive)set('error');}).finally(()=>clearTimeout(timeout));
        return ()=>{alive=false;request.abort();clearInterval(timer);clearTimeout(timeout);};
    },[round]);
    return <section className="ab-root" aria-label="네이버 AI 브리핑">
        {(rows.length>0||topics.length>0)&&<BriefingView {...props} rows={rows} topics={topics} cited={cited} now={now}/>}
        {state==='loading'?<p role="status">인용 출처를 읽고 있습니다…</p>:<div className="ab-retry">
            {state==='error'&&<p role="alert">새 자료를 불러오지 못했습니다. 기존 기록이 있으면 그대로 표시합니다.</p>}
            <button type="button" onClick={()=>reload(n=>n+1)}>최신 수집 자료 다시 읽기</button>
        </div>}
    </section>;
}
