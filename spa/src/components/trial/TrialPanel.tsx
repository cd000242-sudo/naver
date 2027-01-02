import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { trialBoards, trialCall, type TrialBoard, type TrialItem, type TrialOperation, type TrialReply, type TrialState } from '../../lib/trialApi';
import TrialCards from './TrialCards';
import {trialPlan} from './TrialBrief';
import {memberBucket} from '../../lib/goldenDiversity.mjs';
import {dayKey} from '../../lib/dailyStrategy.mjs';
import TrialResults from './TrialResults';
import TrialWelcome, {action, box, hint, line, row, trialPrice} from './TrialWelcome';
import { clearCommunitySession, loadCommunitySession } from '../../lib/communitySession';
import { isSessionFailure } from '../../lib/siteAuthModel.mjs';

const inputStyle: CSSProperties={...line, fontWeight:500, textAlign:'left', cursor:'text', flex:'1 1 225px', minWidth:0, maxWidth:'100%',fontSize:16};
const stack: CSSProperties={display:'grid',gap:16,minWidth:0,gridTemplateColumns:'minmax(0,1fr)'};
const heading:CSSProperties={fontSize:20,letterSpacing:'-.04em',margin:0,lineHeight:1.45,fontWeight:800};
const DAY=86400000;
const canUse=(t:TrialState)=>t.state==='active'||t.state==='paid';

function TrialPeriod({trial}:{trial:TrialState}){
    const days=Math.max(0,Math.ceil((trial.ends-trial.now)/DAY));
    const paid=trial.state==='paid';
    const end=new Date(trial.ends).toLocaleString('ko-KR',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Seoul'});
    return <header style={{...box,color:'#fff',background:'linear-gradient(116deg,#113f33,#07634d)',border:0}}>
        <div style={{...row, justifyContent:'space-between'}}>
            <strong style={{color:'#c3f7cc',letterSpacing:'.04em'}}>{paid?'LEWORD  ·  내 블로그':'LEWORD  ·  30일 무료체험'}</strong>
            <Link to={paid?'/leword':trialPrice} style={{...action,color:'#103a2d',background:'#ffe397',borderColor:'#ffe397'}}>{paid?'전체 기능 열기':'월 이용권 보기'}</Link>
        </div>
        <h1 style={{fontSize:'clamp(23px,4vw,32px)',letterSpacing:'-.05em',margin:'12px 0 8px',color:'white'}}>
            {trial.blog?trial.blog.id+' · 맞춤 추천과 성과':'첫 글감, 내 블로그부터 살펴볼까요?'}</h1>
        {!paid&&<>
            <div style={{...row,justifyContent:'space-between',color:'#e3f6ef',fontSize:15}}>
                <b>{days}일 남음</b><span>{end} 종료 · 한국 시간</span>
            </div>
            <div style={{background:'#ffffff35',margin:'12px 0 0',height:6,borderRadius:9}}>
                <div style={{height:'100%',width:Math.min(100,days/30*100)+'%',background:'#ade9a9',borderRadius:9}}/>
            </div>
            {days<=7&&<p role="status" style={{margin:'12px 0 0',lineHeight:1.6}}>
                {days<=1?'오늘 체험이 끝납니다.':days<=3?'체험이 곧 끝납니다.':'체험 종료까지 일주일 이내입니다.'} 지금까지 열어 본 추천 {trial.shown}건 · 추적 중인 검색어 {trial.tracked.length}개. 종료 후 자동으로 결제되지 않습니다.
            </p>}
        </>}
    </header>;
}
type Request = (op:TrialOperation,params?:Record<string,string>)=>Promise<TrialReply|null>;

function BlogSetup({trial,busy,run}:{trial:TrialState;busy:boolean;run:Request}){
    const [id,setId]=useState('');
    if(trial.blog)return <section style={{...box,...row,justifyContent:'space-between'}}>
        <div style={{minWidth:0}}><h2 style={heading}>내 블로그 · {trial.blog.id}</h2>
            <p style={hint}>{trial.blog.postsAvailable?'공개 글 '+trial.blog.posts.length+'편 확인':'공개 글 갱신 지연'} · {new Date(trial.blog.updated).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p>
            <p style={{...hint,margin:0}}>{trial.scheduled?'공개 글과 방문자는 하루 한 번, 순위는 추적 시작 후 30분·3시간·6시간·1일·3일·7일을 목표로 확인합니다. 한도와 대기 상황에 따라 측정이 늦거나 일부 시점을 건너뛸 수 있어요.':'블로그와 순위를 다시 측정해 최신 상태를 확인하세요.'}</p>
            {trial.refreshLeft!=null&&<p style={{...hint,margin:'5px 0 0'}}>오늘 수동 측정 {trial.refreshLeft}회 남음 · 30분 간격
                {trial.refreshAfter&&trial.refreshAfter>trial.now?' · '+new Date(trial.refreshAfter).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Seoul'})+' 이후 가능':''}</p>}
        </div>
        <div style={row}><a href={'https://blog.naver.com/'+encodeURIComponent(trial.blog.id)} target="_blank" rel="noopener noreferrer" style={line}>블로그 열기 ↗</a>
            <button type="button" disabled={busy||trial.refreshLeft===0} style={line} onClick={()=>void run('refresh')}>블로그·순위 다시 측정</button></div>
    </section>;
    return <section style={box}>
        <h2 style={heading}>네이버 블로그 연결</h2>
        <p style={hint}>최근 공개 글의 제목을 읽고 검색량이 문서 수보다 많은 키워드부터 골라요. 같은 계정에는 블로그 한 개만 연결할 수 있으니 주소를 확인해 주세요.</p>
        <form style={row} onSubmit={e=>{e.preventDefault();if(id.trim())void run('blog',{blogId:id.trim()});}}>
            <input style={inputStyle} value={id} onChange={e=>setId(e.target.value)} aria-label="네이버 블로그 주소" placeholder="blog.naver.com/아이디 또는 아이디" required maxLength={240}/>
            <button type="submit" style={action} disabled={busy}>맞춤 추천 받기</button>
        </form>
        <p style={{...hint,marginBottom:0}}>연결하면 공개 글 제목과 주소, 공개 방문자 수, 선택한 검색어의 순위를 계정에 저장합니다. 네이버 비밀번호는 입력하지 마세요.</p>
    </section>;
}

export default function TrialPanel({fallback}:{fallback?:ReactNode}){
    const [trial,setTrial]=useState<TrialState|null>(null);
    const [data,setData]=useState<TrialReply|null>(null);
    const [analysis,setAnalysis]=useState<TrialItem|null>(null);
    const [keyword,setKeyword]=useState('');
    const [tracking,setTracking]=useState('');
    const [busy,setBusy]=useState(false);
    const [message,setMessage]=useState('');
    const [error,setError]=useState(false);
    const [board,setBoard]=useState<TrialBoard>('golden');
    const version=useRef(0);
    const pending=useRef(false);
    const checkedAt=useRef(0);
    const deadline=useRef(Infinity);
    const selected=useRef<TrialBoard|null>(null);
    const feedDay=useRef<number|null>(null);
    const reset=useCallback(()=>{
        ++version.current;
        pending.current=false;
        deadline.current=Infinity;
        selected.current=null;
        feedDay.current=null;
        setTrial(null);setData(null);setAnalysis(null);setKeyword('');setTracking('');setBusy(false);
    },[]);
    const ensureSession=useCallback((expected?:string,code?:string)=>{
        const current=loadCommunitySession()?.communityToken;
        if(current && (!expected||current===expected) && !isSessionFailure(code))return true;
        reset();
        // Local expiration removes storage silently. Wake the gate without clearing a newer login.
        if(!current||current===expected)clearCommunitySession();
        return false;
    },[reset]);
    const run:Request=useCallback(async(op,params={})=>{
        if(pending.current)return null;
        const session=loadCommunitySession()?.communityToken;
        if(!session){ensureSession();return null;}
        pending.current=true;
        const sequence=++version.current;
        checkedAt.current=Date.now();
        setBusy(true);setMessage('');setError(false);
        const receive=(reply:TrialReply)=>{
            const t=reply.trial;
            checkedAt.current=Date.now();
            deadline.current=t.state==='active'?Date.now()+Math.max(0,t.ends-t.now):Infinity;
            setTrial(t);
            if(!canUse(t)){setData(null);setAnalysis(null);selected.current=null;return;}
            const day=Math.floor((t.now+9*3600000)/DAY);
            if(feedDay.current!==null && feedDay.current!==day){setData(null);setAnalysis(null);selected.current=null;}
            feedDay.current=day;
            if(reply.board){selected.current=reply.board;setData(reply);setBoard(reply.board);}
            if(reply.analysis)setAnalysis(reply.analysis);
            if(reply.notice)setMessage(reply.notice);
        };
        try{
            if(op==='analyze')setAnalysis(null);
            const result=await trialCall(op,params);
            if(sequence!==version.current||!ensureSession(session,result.ok?undefined:result.code))return null;
            if(!result.ok)throw new Error(result.message);
            receive(result);
            // A background status check must not replace the chosen board or charge another list.
            const loadPersonal=op==='blog'||(op==='status'&&!selected.current)||
                (op==='refresh'&&(!selected.current||selected.current==='golden'));
            if(canUse(result.trial)&&result.trial.blog&&loadPersonal){
                const feed=await trialCall('feed',{board:'golden'});
                if(sequence!==version.current||!ensureSession(session,feed.ok?undefined:feed.code))return null;
                if(!feed.ok)throw new Error(feed.message);
                receive(feed);
            }
            if(op==='track')setMessage('성과 추적 목록에 추가했어요. 아래에서 순위를 확인하세요.');
            if(op==='remove')setMessage('검색어 추적을 종료했어요.');
            return result;
        }catch(e){
            if(sequence===version.current){setError(true);setMessage(e instanceof Error?e.message:'요청을 처리하지 못했어요. 다시 시도해 주세요.');}
            return null;
        }finally{
            if(sequence===version.current){pending.current=false;setBusy(false);}
        }
    },[ensureSession]);
    useEffect(()=>{
        void run('status');
        const check=()=>{
            if(!ensureSession())return;
            if(Date.now()>=deadline.current){
                reset();void run('status');
            }else if(!document.hidden && Date.now()-checkedAt.current>300000)void run('status');
        };
        const timer=window.setInterval(check,15000);
        document.addEventListener('visibilitychange',check);
        return ()=>{++version.current;pending.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',check);};
    },[run,reset,ensureSession]);
    const linked=!!trial?.blog;
    useEffect(()=>{
        if(!linked||window.location.hash!=='#trial-results')return;
        const frame=window.requestAnimationFrame(()=>document.getElementById('trial-results')?.scrollIntoView());
        return ()=>window.cancelAnimationFrame(frame);
    },[linked,!!data]);
    const tracked=trial?.tracked.map(t=>t.keyword)||[];
    const bucket=memberBucket(loadCommunitySession()?.userId);
    const strategy=(item:TrialItem,count=true)=>trialPlan(item,trial?.now??Date.now(),bucket,count);
    const cardProps={busy,blogConnected:linked,onTrack:(key:string)=>void run('track',{keyword:key}),tracked,strategy};
    const personal=data?.recommendations||[];
    const items=(data?.items||[]).filter(item=>!personal.some(p=>p.keyword===item.keyword) &&
        (data?.board!=='tomorrow'||!item.target||item.target===dayKey((trial?.now??Date.now())+DAY)));
    const load=(name:TrialBoard,category='')=>void run('feed',{board:name,category});
    const reload=useCallback(()=>void run('status'),[run]);
    const controls=<div style={{...row,justifyContent:'space-between'}}>
        <b>키워드 분석 · 오늘 {trial?.analysisLeft}회 남음</b>
        <span style={hint}>한국 시간 자정에 초기화</span></div>;
    return <main className="lp" style={{background:'#f5f8f5',color:'#142d26',padding:'clamp(12px,3vw,32px) 12px 84px',minHeight:'75vh',overflowWrap:'anywhere'}}>
      <div style={{...stack,maxWidth:1080,margin:'0 auto'}}>
        {busy&&<div role="status" style={{...box,padding:'13px 18px',position:'sticky',top:80,zIndex:4}}>정보를 확인하고 있습니다…</div>}
        {message&&<div role={error?'alert':'status'} style={{...box,...row,padding:14,color:error?'#993d13':'#175742',justifyContent:'space-between'}}>
            {message}{error&&<button type="button" style={line} onClick={reload}>다시 확인</button>}</div>}
        {trial&&!canUse(trial)&&<TrialWelcome trial={trial} busy={busy} onStart={()=>void run('start')} onReload={reload}/>}
        {trial&&canUse(trial)&&<>
            <TrialPeriod trial={trial}/>
            <BlogSetup trial={trial} run={run} busy={busy}/>
            <nav aria-label="내 블로그 바로가기" style={row}>
                {trial.blog&&<button type="button" style={action} onClick={()=>document.getElementById('trial-results')?.scrollIntoView()}>내 성과 보기 · {tracked.length}개 추적 중 ↓</button>}
                <button type="button" style={line} onClick={()=>document.getElementById('trial-analysis')?.scrollIntoView()}>키워드 분석 · {trial.analysisLeft}회 남음 ↓</button>
            </nav>
            {personal.length>0&&<section style={stack}><h2 style={heading}>내 블로그에 맞는 오늘의 글감 · {personal.length}개</h2>
                <TrialCards {...cardProps} items={personal} compact/></section>}
            {trial.blog && data?.board==='golden'&&!personal.length&&<p style={hint}>최근 글과 주제가 겹치면서 황금 조건까지 맞는 후보가 아직 없어요. 아래 목록은 전체 주제 추천입니다.</p>}
            <section style={box}>
              <h2 style={heading}>{trial.state==='paid'?'글감 살펴보기':'오늘의 체험 목록'}</h2>
              <p style={hint}>분야와 자료에 따라 표시되는 개수가 달라질 수 있습니다. 숫자는 하루 최대 수량입니다.</p>
              <div style={row}>{(Object.keys(trialBoards) as TrialBoard[]).map(k=>
                <button key={k} type="button" aria-pressed={data?.board===k} style={data?.board===k?action:line} onClick={()=>load(k)} disabled={busy}>
                    {trialBoards[k][0]} {k==='naver'?'주제별 ':''}{trialBoards[k][1]}</button>)}</div>
              {board==='naver'&&!!data?.categories?.length&&<select style={{...inputStyle,marginTop:12}} aria-label="네이버 추천 주제"
                value={data.category} disabled={busy} onChange={e=>load('naver',e.target.value)}>{data.categories.map(c=><option key={c}>{c}</option>)}</select>}
            </section>
            {data?.board&&<section style={stack}>
                <h2 style={heading}>{trialBoards[board][0]} · {items.length}개</h2>
                {items.length>0?<TrialCards {...cardProps} items={items}/>:<p style={hint}>{personal.length?'맞춤 추천에 표시한 글감입니다.':'확인된 후보가 없습니다. 다른 목록을 살펴보세요.'}</p>}
            </section>}
            <section id="trial-analysis" style={{...box,scrollMarginTop:110}}>{controls}
                <form style={row} onSubmit={e=>{e.preventDefault();void run('analyze',{keyword:keyword.trim()});}}>
                    <input required maxLength={40} style={inputStyle} aria-label="분석할 키워드" placeholder="검색량과 문서 수가 궁금한 키워드" value={keyword} onChange={e=>setKeyword(e.target.value)}/>
                    <button type="submit" disabled={busy} style={action}>키워드 분석</button>
                </form>
                {analysis&&<div style={{marginTop:16}}><TrialCards items={[analysis]} {...cardProps} strategy={item=>strategy(item,false)}/></div>}
            </section>
            {trial.blog&&<>
                <section id="trial-results" style={{...box,scrollMarginTop:110}}><h2 style={heading}>검색 순위 추적 · {tracked.length}/10</h2>
                <p style={hint}>네이버 블로그 검색 API 상위 20건에서 내 블로그 글을 찾습니다. 통합검색 순위와는 다를 수 있습니다.</p>
                <form style={row} onSubmit={e=>{e.preventDefault();void run('track',{keyword:tracking.trim()}).then(ok=>{if(ok)setTracking('');});}}>
                  <input required maxLength={40} style={inputStyle} aria-label="추적할 키워드" placeholder="작성한 글의 핵심 키워드" value={tracking} onChange={e=>setTracking(e.target.value)}/>
                  <button type="submit" disabled={busy} style={action}>순위 추적 시작</button>
                </form></section>
                <TrialResults trial={trial} busy={busy} onRemove={key=>void run('remove',{keyword:key})}/>
            </>}
        </>}
        {trial?.state!=='paid'&&fallback&&<details style={box}><summary style={{fontWeight:750,cursor:'pointer'}}>이미 구매하셨나요? 이용권 코드 등록</summary>{fallback}</details>}
      </div>
    </main>;
}
