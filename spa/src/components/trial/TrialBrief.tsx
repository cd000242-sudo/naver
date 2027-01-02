import { useRef,useState } from 'react';
import { trialCall,type TrialItem } from '../../lib/trialApi';
import { dayKey,sanitizeEvidence } from '../../lib/dailyStrategy.mjs';
import { strategyBrief } from '../../lib/strategyBrief.mjs';
import Interest from '../leword/strategy/Interest';
import StrategyBrief from '../leword/strategy/StrategyBrief';
import {action,flow,small,text} from '../leword/strategy/styles';

function ArticlePlan({item,now,seed,count}:{item:TrialItem;now:number;seed:string;count:boolean}){
    const panel=useRef<HTMLDialogElement>(null);
    const [open,show]=useState(false);
    const copied=useRef(false);
    const ratio=item.searchVolume&&item.documentCount&&!item.manyPosts?item.searchVolume/item.documentCount:null;
    return <>
        <Interest item={item} now={now}/>
        <div style={{...flow,...small}}>
            {ratio!==null&&<strong>검색량 ÷ 문서 {ratio.toFixed(2)}배</strong>}
            {typeof item.week==='number'&&<span>첫 화면에 최근 글 {item.week}개</span>}
        </div>
        <button type="button" aria-label={item.keyword+' 작성 전략 보기'} style={{...action,textAlign:'left',background:'#f3f8f4'}} onClick={()=>{
            show(true);panel.current?.showModal();
        }}>제목과 자동화 요청사항 보기 →</button>
        <dialog ref={panel} aria-label={item.keyword+' 작성 안내'} onClose={()=>show(false)}
            style={{padding:'0 14px 14px',border:'1px solid #bacfc3',width:'min(720px,94vw)',maxWidth:'94vw',
                maxHeight:'88dvh',margin:'auto',boxSizing:'border-box',color:text,background:'#f7f9f6',
                borderRadius:16,boxShadow:'0 0 0 100vmax rgba(6,28,19,.55)',overscrollBehavior:'contain'}}>
            {open&&<>
                <header style={{...flow,justifyContent:'space-between',position:'sticky',top:0,zIndex:1,padding:'10px 0',background:'#f7f9f6'}}>
                    <b style={{flex:1}}>{item.keyword}</b>
                    <button type="button" style={action} onClick={()=>panel.current?.close()}>닫기 ×</button>
                </header>
                <StrategyBrief item={item} now={now} seed={seed} onCopy={kind=>{
                    if(kind==='request'&&count&&!copied.current){
                        copied.current=true;
                        void trialCall('copy',{keyword:item.keyword}).then(r=>{if(!r.ok)copied.current=false;})
                          .catch(()=>{copied.current=false;});
                    }
                }}/>
            </>}
        </dialog>
    </>;
}

export function trialPlan(item:TrialItem,now:number,bucket:number,count:boolean) {
    const seed=bucket+'|'+dayKey(now);
    const data=sanitizeEvidence(item,now);
    return {title:strategyBrief(data,now,seed).title,body:<ArticlePlan item={data} now={now} seed={seed} count={count}/>};
}
