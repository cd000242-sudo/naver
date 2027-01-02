import { useState } from 'react';
import type { Selection } from '../../lib/readerNeeds';
import { bestPlan } from '../../lib/bestPlan';
import { WritingPlanView } from './WritingPlanView';
import './ReaderQuestions.css';

type Question = { key: string; label: string; keyword: string; question: string; reason: string; onSelect: () => void };

export function ReaderQuestions({title, questions, selected}: {title:string; questions:Question[]; selected?:string}) {
    if (!questions.length) return null;
    return <section className="rq-block" aria-label={title}>
        <h3>{title}</h3>
        <div className="rq-list">{questions.map(item=><button key={item.key} type="button" className="rq-item"
            aria-pressed={selected === undefined ? undefined : selected === item.key} onClick={item.onSelect}>
            <span className="rq-meta">{item.label}</span>
            <strong>{item.keyword}</strong>
            <span>{item.question}</span>
            <small>{item.reason}</small>
        </button>)}</div>
    </section>;
}

export function PickPlan({item,onAnalyze}: {item:Selection;onAnalyze?:(keyword:string)=>void}) {
    const {row,evidence,topic}=item;
    const numbers=<>월 검색량 {row.searchVolume.toLocaleString('ko-KR')} · 블로그 문서 {row.documentCount.toLocaleString('ko-KR')} · {evidence.label}</>;
    return <WritingPlanView key={row.keyword} keyword={row.keyword} numbers={numbers} onAnalyze={onAnalyze}
        plan={bestPlan({keyword:row.keyword,why:evidence.label,also:[]},topic)}/>;
}

export function PickHighlights({items, dated, onAnalyze}: {items:Selection[];dated:boolean;onAnalyze?:(keyword:string)=>void}) {
    // Keep the displayed set stable after a choice, even if weekly trends finish loading late.
    const [selection,choose]=useState<{items:Selection[]; current:Selection}>();
    const visible=selection?.items ?? items;
    const current=selection?.current ?? visible[0];
    if (!current) return null;
    return <>
        <ReaderQuestions title={(dated?'이 회차에서':'오늘')+' 먼저 볼 질문 · 전체 분야'} selected={current.row.keyword}
            questions={visible.map((item)=>{
                const {topic,row,angle,evidence}=item;
                return {
                    key:row.keyword, keyword:row.keyword,label:topic+' · '+evidence.caption, question:angle.question,
                    reason:evidence.signal ? evidence.label : '월 검색량 '+row.searchVolume.toLocaleString('ko-KR')+' · '+angle.reader,
                    onSelect:()=>choose({items:visible,current:item}),
                };
            })} />
        <PickPlan key={current.row.keyword} item={current} onAnalyze={onAnalyze}/>
    </>;
}
