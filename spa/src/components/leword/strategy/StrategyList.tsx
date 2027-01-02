import {useState} from 'react';
import {strategyWindow,type StrategyRow} from '../../../lib/dailyStrategy.mjs';
import {flow,action,grid,pale,text,green,small,muted,num,rule} from './styles';

function Primary({item:r,now}:{item:StrategyRow;now:number}){
    const ratio=r.searchVolume&&r.documentCount?r.searchVolume/r.documentCount:0;
    const trend=r.trend?.recentChangePct;
    const before=r.starts?strategyWindow(r.starts,now):null;
    return <>
        <div style={{...flow,justifyContent:'space-between',fontSize:12,fontWeight:650,color:muted}}>
            <span>{r.category}</span>
            {before?<b style={{color:green}}>{before}시간 이내</b>:r.overlap?<b>{r.channel} · {r.overlap}곳</b>:
                typeof trend==='number'?<span style={{color:trend>0?green:muted}}>4주 {trend>0?'+':''}{trend}%</span>:r.target?<span>내일</span>:
                  typeof r.week==='number'?<span>최근 글 {r.week}개</span>:null}
        </div>
        <strong style={{fontSize:16,lineHeight:1.4}}>{r.keyword}</strong>
        <div style={{...flow,...small,fontVariantNumeric:'tabular-nums'}}>
            <span>월 {num(r.searchVolume)}</span><span>문서 {num(r.documentCount)}</span>
            {ratio>0&&<b style={{color:ratio>1?green:'#875111'}}>{ratio.toFixed(2)}배</b>}
        </div>
    </>;
}
export default function StrategyList({items,active,onPick,now}:{items:StrategyRow[];active:string;onPick:(key:string)=>void;now:number}){
    const [selected,setPage]=useState(0);
    const count=Math.ceil(items.length/6);
    const page=Math.max(0,Math.min(selected,count-1));
    const turn=(index:number)=>{setPage(index);onPick(items[index*6].keyword);};
    return <div style={{...grid,gap:7,alignContent:'start'}}>
        {count>1&&<div style={{...flow,justifyContent:'space-between'}}>
            <button type="button" style={action} disabled={!page} onClick={()=>turn(page-1)}>← 이전</button>
            <b style={small}>{page+1} / {count}</b>
            <button type="button" style={action} disabled={page+1===count} onClick={()=>turn(page+1)}>다음 →</button>
        </div>}
        {items.slice(page*6,page*6+6).map(r=>{
            const on=r.keyword===active;
            return <button type="button" key={r.keyword} aria-pressed={on} onClick={()=>onPick(r.keyword)}
                style={{...action,...grid,gap:5,padding:13,background:on?pale:'#fff',color:text,
                border:on?'1px solid '+green:rule,boxShadow:on?'inset 4px 0 '+green:'none',textAlign:'left',fontWeight:500}}>
                <Primary item={r} now={now}/>
            </button>;
        })}
        <span style={small}>황금비 = 월 검색량 ÷ 블로그 문서 수<br/>4주 변화는 직전 8주 대비 검색 관심도입니다.</span>
    </div>;
}
