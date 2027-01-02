import {useEffect,useState} from 'react';
import { Link } from 'react-router-dom';
import {fetchKeywordFrontal} from '../../../lib/keywordApi';
import {liveEvidence,LIVE_TTL} from '../../../lib/goldenGap.mjs';
import {cleanStrategyUrl, receipt, strategyWindow, type Lane, type StrategyRow} from '../../../lib/dailyStrategy.mjs';
import StrategyBrief from './StrategyBrief';
import Interest from './Interest';
import {action,card,dt,filled,flow,green,grid,muted,num,small,tag} from './styles';

// Identical public lookups in one mounted session should not consume a second call.
// Never persist a reader's own tracked terms or queries.
type Sample={at:number;titles:string[];facing:number};
const samples=new Map<string,Sample>();

function Earnings(){
    const [values,set]=useState(['','','']);
    const [clicks,orders,revenue]=values.map(x=>x.trim()?Number(x):NaN);
    const result=receipt({clicks,orders,revenue});
    return <details style={{...card,display:'block'}}>
        <summary style={{color:green,cursor:'pointer',fontWeight:750}}>내 실적을 넣어 구매 전환율 계산하기</summary>
        <p style={{...small,margin:'10px 0'}}>같은 글과 기간의 제휴 보고서 수치를 입력하세요. 이 화면에서만 계산하며 저장하지 않습니다.</p>
        <div style={flow}>
            {['상품 클릭','주문 건수','실제 수수료(원)'].map((label,i)=><label key={label} style={{...small,flex:'1 1 105px'}}>
                {label}<input type="number" inputMode="numeric" min="0" value={values[i]} placeholder="직접 입력"
                style={{...action,width:'100%',cursor:'text',boxSizing:'border-box'}} onChange={e=>set(values.map((v,j)=>i===j?e.target.value:v))}/>
            </label>)}
        </div>
        <p role="status" style={{...small,color:green,marginTop:10}}>{!result?'세 항목에 0 이상의 정수를 입력하세요.':
          result.rate===null?'클릭이 0건이면 전환율을 계산할 수 없습니다.':
          '주문 ÷ 클릭 '+result.rate.toFixed(2)+'% · 클릭당 수수료 '+num(Math.round(result.perClick!))+'원'}</p>
    </details>;
}

function SourceLinks({row}:{row:StrategyRow}){
    if(!row.sources?.length)return null;
    return <div style={grid}>
        <span style={{...small,fontWeight:700}}>원문 대조 · 발행 시각은 한국 시간</span>
        {row.sources.map(s=>{
            const url=cleanStrategyUrl(s.url);
            return url&&<a href={url} key={url} target="_blank" rel="noopener noreferrer" style={{...small,color:green}}>
                <b>{s.name} · {dt(Date.parse(s.publishedAt))}</b><br/>{s.title} ↗</a>;
        })}
    </div>;
}

type Props={item:StrategyRow;now:number;seed:string;lane:Lane;connected:boolean;tracking:boolean;busy:boolean;
    onTrack:(keyword:string)=>void;onCopy?:(kind:'request'|'title',keyword:string)=>void};
export default function StrategyFocus({item,now,lane,seed,tracking,connected,busy,onTrack,onCopy}:Props){
    const [revision,setRevision]=useState(0);
    const [read,setRead]=useState<Sample|null>(null);
    const [state,setState]=useState<'loading'|'empty'|'done'>('loading');
    const word=item.keyword;
    const active=read&&read.at<=now+60000&&now-read.at<LIVE_TTL?read:null;
    useEffect(()=>{
        let valid=true;
        const cached=lane!=='repair'&&lane!=='personal'?samples.get(word):undefined;
        if(!revision&&cached&&Date.now()>=cached.at&&Date.now()-cached.at<LIVE_TTL){
            setRead(cached);setState('done');return;
        }
        setState('loading');
        const timer=window.setTimeout(async()=>{
            const reply=await fetchKeywordFrontal([word]).catch(()=>null);
            if(!valid)return;
            const result=reply?.ok?liveEvidence({keyword:word},reply.data?.titles?.[word],Date.now()):null;
            if(lane!=='repair'&&lane!=='personal'){
                if(result)samples.set(word,result);
                else samples.delete(word);
                if(samples.size>50)samples.delete(Array.from(samples.keys())[0]);
            }
            setRead(result);
            setState(result?'done':'empty');
        },350);
        return ()=>{valid=false;window.clearTimeout(timer);};
    },[word,revision,lane]);
    const data=active?{...item,at:active.at,titles:active.titles}:item;
    const ok=word.length<=40&&/[가-힣a-z0-9]/i.test(word)&&!/[<>,\\/]/.test(word);
    const own=cleanStrategyUrl(item.ownUrl);
    const channel=lane==='watch'?item.channel:lane==='money'?item.affiliate?'제휴 상품':item.bid&&item.bid>=1000?'광고 입찰 수요':'비교·구매 의도':null;
    return <section aria-label="선택한 글감" style={{...grid,alignContent:'start',scrollMarginTop:100}} id="strategy-focus">
        <div style={{...card,background:'#fcfdfb'}}>
            <div style={flow}>
                <span style={tag}>{item.category}</span>
                {channel&&<span style={{...tag,color:'#794b04',background:'#fff2d4'}}>{channel}</span>}
                {item.starts&&<b style={small}>{strategyWindow(item.starts,now)}시간 이내 · {dt(item.starts)} 예정</b>}
                {item.target&&<b style={small}>목표일 {item.target}</b>}
            </div>
            <div style={{...flow,justifyContent:'space-between'}}>
                <h3 style={{margin:0,fontSize:23,letterSpacing:'-.04em'}}>{word}</h3>
                {!connected?<Link style={action} to="/leword?trial=1">내 블로그 연결 ↗</Link>:
                  tracking?<Link style={action} to="/leword?trial=1#trial-results">추적 중 · 성과 보기</Link>:
                  ok?<button type="button" style={filled} disabled={busy} onClick={()=>onTrack(word)}>＋ 순위 추적</button>:
                  <Link style={action} to="/leword?trial=1#trial-results">검색어를 줄여 등록</Link>}
            </div>
            {item.reason&&<p style={{...small,fontSize:14}}>{active?item.reason.replace(/상위 글의 제목과 겹치는지 추가 확인이 필요합니다\.|저장된 제목 표본을 비교했습니다\./g,''):item.reason}</p>}
            {item.cadence&&<strong style={small}>{item.cadence}</strong>}
            {lane==='repair'&&item.matchedTitle&&<b style={{fontSize:15}}>{item.matchedTitle}</b>}
            {own&&<a href={own} target="_blank" rel="noopener noreferrer" style={{...small,color:green}}>기존 글 열기 ↗</a>}
            <SourceLinks row={item}/>
            <Interest item={item} now={now}/>
            <div style={{...flow,justifyContent:'space-between'}}>
                <span role="status" style={{...small,flex:'1 1 200px',color:active?green:muted}}>
                    {state==='loading'?'현재 블로그 검색 상위 제목을 비교하고 있어요…':
                        active?dt(active.at)+' · 상위 '+active.titles.length+'개 중 검색어 전체를 담은 제목 '+active.facing+'개':
                        state==='done'?'비교한 지 30분이 지났습니다. 다시 확인하세요.':'현재 제목을 충분히 확인하지 못했습니다. 아래는 확보한 자료 기준입니다.'}
                </span>
                <button type="button" disabled={state==='loading'} style={action} onClick={()=>setRevision(x=>x+1)}>제목 다시 비교</button>
            </div>
            {active&&active.facing>active.titles.length/2&&<div style={{...small,color:'#7f4800',fontWeight:700}}>
                같은 검색어를 내세운 제목이 절반을 넘습니다. 아래 질문의 답까지 겹치면 다른 후보를 선택하세요.</div>}
        </div>
        <StrategyBrief item={data} now={Math.max(now,active?.at??0)} seed={seed} onCopy={onCopy}/>
        {lane==='money'&&<Earnings/>}
    </section>;
}
