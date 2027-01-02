import { useEffect, useState, type CSSProperties } from 'react';
import { strategyBrief, type StrategyItem, type StrategyPlan } from '../../../lib/strategyBrief.mjs';

type CopyKind = 'title' | 'request';
export type StrategyBriefProps = {
    item: StrategyItem;
    now?: number;
    seed?: string;
    compact?: boolean;
    onCopy?: (kind: CopyKind, keyword: string) => void;
};

const ink = '#172f29', green = '#07684b', muted = '#4b635c';
const line = '1px solid #d6e2da', paper = '#f6f9f6';
const flow: CSSProperties = {display:'flex',alignItems:'center',flexWrap:'wrap',gap:10};
const block: CSSProperties = {display:'grid',gap:8,minWidth:0};
const note: CSSProperties = {fontSize:13,color:muted,lineHeight:1.6};
const tag: CSSProperties = {fontWeight:750,color:green,fontSize:13};
const action: CSSProperties = {
    border:line,borderRadius:9,background:'white',color:ink,fontWeight:650,fontSize:13,padding:'9px 12px',
    maxWidth:'100%',minHeight:40,overflowWrap:'anywhere',lineHeight:1.5,cursor:'pointer',outlineOffset:3,
};
const units = (n:number|null) => n == null ? '미확인' : n.toLocaleString('ko-KR');
const manual: CSSProperties = {
    color:ink,background:paper,width:'100%',minWidth:0,boxSizing:'border-box',fontSize:14,padding:10,
    lineHeight:1.55,border:line,borderRadius:8,
};

function Copy({kind,plan,onCopy}:{kind:CopyKind;plan:StrategyPlan;onCopy:StrategyBriefProps['onCopy']}) {
    const [state,setState]=useState<'ready'|'done'|'manual'>('ready');
    const label=kind==='title'?'제목 복사':'자동화 추가 요청사항 복사';
    const value=plan[kind];
    useEffect(()=>{
        if(state!=='done')return;
        const timer=window.setTimeout(()=>setState('ready'),2200);
        return ()=>window.clearTimeout(timer);
    },[state]);
    async function copy() {
        try { await navigator.clipboard.writeText(value); }
        catch { setState('manual'); return; }
        setState('done');
        onCopy?.(kind,plan.keyword);
    }
    return <>
        <button type="button" style={{...action,...(kind==='request'?{background:green,color:'#fff',borderColor:green}:{})}}
            aria-label={plan.keyword+' '+label} onClick={copy}>
            <span role="status">{state==='done'?'복사했어요':label}</span>
        </button>
        {state==='manual'&&<div style={{...block,width:'100%'}}>
            <span role="alert" style={note}>자동 복사가 차단됐어요. 아래 내용을 눌러 복사하세요.</span>
            <textarea readOnly aria-label={label+'할 내용'} rows={kind==='request'?6:2}
                style={manual} value={value} onFocus={e=>e.currentTarget.select()}/>
        </div>}
    </>;
}

function Facts({plan:p}:{plan:StrategyPlan}){
    return <div style={block}>
        <dl style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(112px,100%),1fr))',
            gap:1,background:'#d6e2da',border:line,margin:0,borderRadius:9,overflow:'hidden'}}>
            {[['월 검색량',units(p.volume)],['블로그 문서',units(p.docs)],['검색량 ÷ 문서',p.ratio]].map(([label,value])=>
                <div key={label} style={{padding:'8px 12px',background:paper}}>
                    <dt style={note}>{label}</dt>
                    <dd style={{margin:0,fontSize:16,fontWeight:750,fontVariantNumeric:'tabular-nums'}}>{value}</dd>
                </div>)}
        </dl>
        <span style={note}>{p.stamp?p.stamp+' 측정 · 한국 시간':'검색량과 문서 수 측정 시각 미확인'}</span>
    </div>;
}

function Evidence({plan:p}:{plan:StrategyPlan}) {
    const term=encodeURIComponent(p.keyword);
    return <div style={block}>
        <strong style={tag}>발행 시점과 경쟁 글</strong>
        <span>{p.timing}</span>
        {p.seat&&<span>{p.seat}</span>}
        <span>{p.proof}</span>
        {!!p.titles.length&&<details>
            <summary style={{...note,cursor:'pointer',padding:'4px 0'}}>비교한 상위 제목 {p.titles.length}개</summary>
            <ol style={{...note,margin:'6px 0',paddingLeft:22}}>{p.titles.map(t=><li key={t}>{t}</li>)}</ol>
        </details>}
        <div style={flow}>
            {[[p.source?.href,p.source?.host+' 원문'],['https://m.search.naver.com/search.naver?query='+term,'모바일 통합검색'],
                ['https://search.naver.com/search.naver?where=blog&query='+term,'블로그 검색']].map(([href,name])=>href&&
                <a key={name} href={href} rel="noopener noreferrer" target="_blank"
                    style={{...tag,textDecoration:'underline',textUnderlineOffset:3}}>{name} ↗</a>)}
        </div>
    </div>;
}

export function StrategyBrief({item,now,seed,onCopy,compact}:StrategyBriefProps) {
    const p=strategyBrief(item,now,seed);
    return <section aria-label={p.keyword+' 작성 전략'} style={{...block,gap:16,padding:'clamp(12px,2vw,20px)',
        color:ink,background:'#fff',fontSize:14,lineHeight:1.65,border:line,borderRadius:12,
        overflowWrap:'anywhere',wordBreak:'keep-all',textAlign:'left'}}>
        <div style={{...flow,justifyContent:'space-between'}}>
            <div style={{...block,flex:'1 1 240px',gap:4}}>
                <span style={tag}>추천 제목</span>
                <strong style={{fontSize:18,lineHeight:1.5,letterSpacing:'-.025em'}}>{p.title}</strong>
            </div>
            <Copy key={p.title} kind="title" plan={p} onCopy={onCopy}/>
        </div>
        {!compact&&<Facts plan={p}/>}
        <Evidence plan={p}/>
        <div style={{...block,padding:'12px 14px',background:'#eff8f3',borderLeft:'3px solid '+green}}>
            <strong style={tag}>{p.question?'지식iN에 올라온 질문':'예상 검색 의도'}</strong>
            <span>{p.question||p.need}</span>
            {!!p.related.length&&<span style={note}>함께 확인할 검색어 · {p.related.join(' · ')}</span>}
        </div>
        <div style={block}>
            <strong style={tag}>첫 문단 예시</strong>
            <span>{p.lead}</span>
            {p.lead.includes('[')&&<span style={note}>대괄호 안은 원문에서 확인한 값으로 바꾸고, 확인할 수 없는 문장은 빼세요.</span>}
        </div>
        <ol style={{...block,gap:12,margin:0,padding:0,listStyle:'none'}}>
            {p.steps.map((s,i)=><li key={i} style={{display:'flex',gap:10,alignItems:'baseline'}}>
                <span aria-hidden style={{...tag,flexShrink:0,fontVariantNumeric:'tabular-nums'}}>0{i+1}</span>
                <div style={{...block,gap:2}}><b>{s.heading}</b><span>{s.text}</span></div>
            </li>)}
        </ol>
        <div style={{...block,borderTop:line,paddingTop:12}}>
            {!p.steps.some(s=>s.text===p.evidence)&&<div><b style={tag}>근거 자료　</b>{p.evidence}</div>}
            <div><b style={{...tag,color:'#874d16'}}>주의할 점　</b>{p.caution}</div>
            <div><b style={tag}>다음 행동　</b>{p.action}</div>
            {p.bid!=null&&<span style={note}>네이버 파워링크 3위 예상 입찰가 {units(p.bid)}원 · 광고주의 입찰 참고값이며 예상 수익과 다릅니다.</span>}
        </div>
        <div style={{...flow,justifyContent:'space-between'}}>
            <Copy key={p.request} kind="request" plan={p} onCopy={onCopy}/>
            <span style={note}>자동화 앱의 ‘추가 요청사항’에 붙여 넣으세요.</span>
        </div>
        <details style={{minWidth:0}}>
            <summary style={{...note,cursor:'pointer'}}>요청사항 미리 보기 · {units(p.request.length)}자</summary>
            <pre style={{...manual,margin:'6px 0 0',fontFamily:'inherit',whiteSpace:'pre-wrap'}}>{p.request}</pre>
        </details>
    </section>;
}
export default StrategyBrief;
