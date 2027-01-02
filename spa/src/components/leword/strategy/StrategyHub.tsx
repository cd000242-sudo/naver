import {useEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {dayKey,strategyLanes,type Lane,type StrategyData,type StrategyRow} from '../../../lib/dailyStrategy.mjs';
import {trialCall,type TrialState} from '../../../lib/trialApi';
import {loadCommunitySession} from '../../../lib/communitySession';
import StrategyFocus from './StrategyFocus';
import StrategyList from './StrategyList';
import StrategyNav,{lanes} from './StrategyNav';
import {action,card,dt,flow,green,grid,small,text} from './styles';

let last:{at:number;data:StrategyData}|undefined;
const empty:StrategyRow[]=[];
const label=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,'');
const account=(id:string)=>{
    const c=loadCommunitySession();
    return c?.userId.toLowerCase()===id.toLowerCase()?c.communityToken:null;
};
function useSignals(){
    const [data,setData]=useState<StrategyData|null>(()=>last&&Date.now()-last.at<300000?last.data:null);
    const [clock,setClock]=useState(Date.now);
    const [error,setError]=useState(false);
    const [retry,setRetry]=useState(0);
    useEffect(()=>{
        let alive=true,pending=false,seen=0;
        let ctl:AbortController|undefined;
        const tick=async()=>{
            const now=Date.now();
            if(document.hidden)return;
            setClock(now);
            if(pending||now-seen<300000)return;
            seen=now;
            if(!retry&&last&&now-last.at<280000&&dayKey(now)===dayKey(last.at)){setData(last.data);return;}
            pending=true;
            ctl=new AbortController();
            const timer=window.setTimeout(()=>ctl?.abort(),15000);
            try{
                const response=await fetch('/data/leword-strategy.json',{cache:'no-cache',signal:ctl.signal});
                if(!response.ok)throw Error();
                const json=await response.json();
                if(!Array.isArray(json.pool)||!Number.isFinite(Date.parse(json.generatedAt)))throw Error();
                if(alive){last={at:Date.now(),data:json};setData(json);setError(false);}
            }catch{if(alive)setError(true);}
            finally{window.clearTimeout(timer);pending=false;}
        };
        void tick();
        const id=window.setInterval(tick,60000);
        document.addEventListener('visibilitychange',tick);
        return ()=>{alive=false;ctl?.abort();window.clearInterval(id);document.removeEventListener('visibilitychange',tick);};
    },[retry]);
    return {data,clock,error,reload:()=>setRetry(x=>x+1)};
}
function useProfile(id:string,personal:boolean,day:string){
    const [state,setState]=useState<TrialState|null>(null);
    const [mine,setMine]=useState<{day:string;items:StrategyRow[]}|null>(null);
    const [busy,setBusy]=useState(false);
    const [checking,setChecking]=useState(true);
    const [message,say]=useState('');
    const [version,refresh]=useState(0);
    const pending=useRef(false);
    useEffect(()=>{
        const token=account(id);
        setState(null);setMine(null);
        if(!token){setChecking(false);return;}
        let alive=true;
        setChecking(true);
        void trialCall('status').then(r=>{
            if(!alive||account(id)!==token)return;
            if(r.ok&&r.trial.state==='paid')setState(r.trial);
            else {setState(null);setMine(null);say('연결 정보를 확인하지 못했습니다. 내 블로그 화면에서 로그인 상태를 확인하세요.');}
        }).catch(()=>{if(alive)say('블로그 연결 정보를 불러오지 못했어요.');})
          .finally(()=>{if(alive)setChecking(false);});
        return ()=>{alive=false;};
    },[day,id,version]);
    useEffect(()=>{
        if(!personal||!state?.blog||mine?.day===day)return;
        const token=account(id);
        if(!token)return;
        let alive=true;
        void trialCall('feed',{board:'golden'}).then(r=>{
            if(alive&&r.ok&&r.trial.state==='paid'&&account(id)===token)
                setMine({day,items:r.recommendations||[]});
        }).catch(()=>{if(alive)say('회원별 추천 집계를 받지 못해 공개 글과 일치하는 후보만 표시합니다.');});
        return ()=>{alive=false;};
    },[personal,state?.blog?.id,mine?.day,id,day]);
    async function track(keyword:string){
        const token=account(id);
        if(!token||pending.current||!state?.blog)return;
        pending.current=true;setBusy(true);say('');
        try{
            const result=await trialCall('track',{keyword});
            if(account(id)!==token)return;
            if(result.ok&&result.trial.state==='paid'){
                setState(result.trial);say(result.notice||'‘'+keyword+'’ 순위 추적을 시작했어요.');
            } else say(result.ok?'이용권을 확인해 주세요.':result.message);
        }catch{say('순위 측정에 실패했습니다. 내 성과 화면에서 다시 확인하세요.');}
        finally{pending.current=false;setBusy(false);}
    }
    return {state,busy,checking,track,message,again:()=>{say('');refresh(n=>n+1);},mine:mine?.day===day?mine.items:empty};
}
export default function StrategyHub({id,bucket}:{id:string;bucket:number}){
    const {clock,data,error,reload}=useSignals();
    const [lane,choose]=useState<Lane>('live');
    const [query,search]=useState('');
    const [category,filter]=useState('');
    const [selected,pick]=useState('');
    const day=dayKey(clock);
    const seed=String(bucket);
    const {state,checking,busy,message,again,mine,track}=useProfile(id,lane==='personal',day);
    const all=useMemo(()=>strategyLanes(data,{now:clock,seed,posts:state?.blog?.posts,tracked:state?.tracked}),
        [data,clock,state,seed]);
    const groups=useMemo(()=>{
        if(!mine.length)return all;
        const ready=mine.filter(x=>!state?.tracked.some(t=>label(t.keyword)===label(x.keyword)));
        const shown=new Set(ready.map(x=>label(x.keyword)));
        return {...all,personal:[...ready,...all.personal.filter(x=>!shown.has(label(x.keyword)))].slice(0,20)};
    },[all,mine,state]);
    const source=groups[lane];
    const topics=Array.from(new Set(source.map(r=>r.category))).sort((a,b)=>a.localeCompare(b,'ko'));
    const items=source.filter(r=>(!category||category===r.category)&&label(r.keyword).includes(label(query)));
    const item=items.find(r=>r.keyword===selected)||items[0];
    const reset=()=>{pick('');filter('');search('');};
    const pickCard=(word:string)=>{
        pick(word);
        if(window.matchMedia('(max-width: 880px)').matches)
            window.requestAnimationFrame(()=>document.getElementById('strategy-focus')?.scrollIntoView({block:'start'}));
    };
    const role=lane==='personal'||lane==='repair';
    const needLink=role&&!checking&&!state?.blog;
    const counts=Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,v.length])) as Record<Lane,number>;
    return <div style={{...grid,color:text,wordBreak:'keep-all',overflowWrap:'anywhere',letterSpacing:'-.012em'}}>
        <header style={{...card,background:'#103e33',border:0,color:'#fff',gap:8}}>
            <div style={{...flow,justifyContent:'space-between'}}>
                <span style={{color:'#bbedd1',fontWeight:750,fontSize:13}}>{day.replace(/-/g,'.')}　·　LEWORD</span>
                <Link style={{...action,background:'#dff8e8',color:'#164738'}} to={state?.blog?'/leword?trial=1#trial-results':'/leword?trial=1'}>
                    {checking?'내 블로그와 성과':state?.blog?'내 성과 · '+state.tracked.length+'개 추적 중':'내 블로그 연결'} ↗
                </Link>
            </div>
            <h1 style={{fontSize:'clamp(22px,3vw,30px)',letterSpacing:'-.055em',color:'white',margin:0}}>오늘의 블로그 전략</h1>
            <p style={{...small,color:'#d6ede2'}}>{state?.blog?state.blog.id+' · 최근 공개 글 '+state.blog.posts.length+'편 · ':''}
                {data?dt(Date.parse(data.generatedAt))+' 자료 취합 · 항목별 측정 시각은 아래에서 확인하세요.':'글감과 경쟁 자료를 불러오고 있습니다.'}</p>
        </header>
        {error&&<div role="alert" style={card}>{data?'최신 목록을 받지 못해 직전 자료를 표시합니다.':'목록을 불러오지 못했습니다.'}
            <div style={flow}><button type="button" style={action} onClick={reload}>다시 불러오기</button>
                <Link style={action} to="/leword?tab=golden&view=gaps">실시간 빈자리 보기</Link></div></div>}
        {message&&<div role="status" style={{...flow,...small,justifyContent:'space-between'}}>
            <span>{message}</span><button type="button" style={action} onClick={again}>연결 정보 다시 확인</button></div>}
        {data&&<>
            <StrategyNav active={lane} counts={counts} onPick={k=>{reset();choose(k);}}/>
            <div style={{...flow,justifyContent:'space-between'}}>
                <p style={{...small,flex:'2 1 340px'}}>{lanes[lane][1]}</p>
                <div style={{...flow,flex:'1 1 310px'}}>
                    <select aria-label="추천 분야" value={category} onChange={e=>{filter(e.target.value);pick('');}}
                        style={{...action,flex:'1 1 130px',maxWidth:'100%',minWidth:0,fontSize:15}}>
                        <option value="">전체 분야</option>{topics.map(k=><option key={k} value={k}>{k}</option>)}
                    </select>
                    <input type="search" placeholder="키워드 검색" aria-label="추천 키워드 검색" maxLength={80}
                        style={{...action,flex:'1 1 135px',minWidth:0,fontSize:16,cursor:'text'}} value={query} onChange={e=>{search(e.target.value);pick('');}}/>
                </div>
            </div>
            {role&&checking&&<span role="status" style={small}>연결된 블로그를 확인하고 있습니다…</span>}
            {needLink?<div style={card}>
                <b>최근에 쓴 글부터 확인할게요.</b>
                <span style={small}>블로그 주소를 한 번 연결하면 주제가 맞는 글과 다시 손볼 글을 따로 볼 수 있어요.</span>
                <div><Link style={action} to="/leword?trial=1">블로그 연결하기 →</Link></div>
            </div>:item?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,370px),1fr))',
                gap:14,minWidth:0,alignItems:'start'}}>
                <div style={{...grid,alignContent:'start'}}>
                    <b style={{fontSize:15,color:green}}>{lanes[lane][0]} · {items.length}개</b>
                    <StrategyList key={[lane,category,query,day].join('|')} items={items} active={item.keyword} now={clock} onPick={pickCard}/>
                </div>
                <StrategyFocus key={lane+'|'+item.keyword} item={item} now={clock} seed={seed+'|'+day} lane={lane}
                    connected={!!state?.blog} tracking={state?.tracked.some(x=>label(x.keyword)===label(item.keyword))??false}
                    busy={busy||checking} onTrack={word=>void track(word)} onCopy={(kind,key)=>{
                        if(kind==='request'&&account(id)&&mine.some(r=>r.keyword===key))void trialCall('copy',{keyword:key}).catch(()=>undefined);
                    }}/>
            </div>:!(role&&checking)&&<div style={card}>
                {query||category?'이 조건에 맞는 글감이 없습니다.':lane==='next'?'다음 일정과 내일의 신호가 확인되면 표시합니다.':
                    role?'최근 글이나 순위 기록과 일치하는 후보가 아직 없습니다.':'최근 자료와 조건을 모두 충족한 후보가 없습니다.'}
                <div style={flow}>
                    {(query||category)&&<button type="button" style={action} onClick={reset}>조건 지우기</button>}
                    <Link style={action} to={role?'/leword?trial=1#trial-results':'/leword?tab=golden'}>{role?'추적할 글 등록':'기본 황금키워드 보기'}</Link>
                </div>
            </div>}
        </>}
    </div>;
}
