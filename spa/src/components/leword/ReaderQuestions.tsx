import { useState } from 'react';
import { pickPrompt, type Selection } from '../../lib/readerNeeds';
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

/** Copy the writing instruction, or show it when the browser refuses the clipboard. */
export function PromptActions({prompt,keyword,onAnalyze}: {prompt:string;keyword:string;onAnalyze?:(keyword:string)=>void}) {
    const [state,setState]=useState<'idle'|'copied'|'manual'>('idle');
    const copy=async()=>{
        try { await navigator.clipboard.writeText(prompt); setState('copied'); }
        catch { setState('manual'); }
    };
    return <>
        <div className="rq-actions">
            <button type="button" onClick={()=>void copy()}>작성 지시문 복사</button>
            {onAnalyze && <button type="button" onClick={()=>onAnalyze(keyword)}>검색어 분석</button>}
            <a href={'https://kin.naver.com/search/list.naver?query='+encodeURIComponent(keyword)}
                target="_blank" rel="noopener noreferrer">지식iN 질문 찾아보기 ↗</a>
            <span role="status">{state==='copied'?'복사했습니다. 인터넷 검색이 되는 챗GPT나 클로드에 붙여 넣으세요.':state==='manual'?'아래 내용을 직접 복사하세요.':''}</span>
        </div>
        {state==='manual' && <textarea aria-label="직접 복사할 작성 지시문" readOnly value={prompt} onFocus={e=>e.currentTarget.select()} />}
    </>;
}

export function PickPlan({item,onAnalyze}: {item:Selection;onAnalyze?:(keyword:string)=>void}) {
    const {angle, row, evidence}=item;
    return <section className="rq-plan" aria-label={row.keyword+' 글 방향'}>
        <h4>{row.keyword} <span>· {angle.reader}</span></h4>
        <p className="rq-numbers">월 검색량 {row.searchVolume.toLocaleString('ko-KR')} · 블로그 문서 {row.documentCount.toLocaleString('ko-KR')} · {evidence.label}</p>
        <dl>
            <dt>첫 문단</dt><dd>{angle.question}</dd>
            <dt>홈판 첫 장면</dt><dd>{angle.scene}</dd>
            <dt>원문 확인</dt><dd>{angle.check}</dd>
            <dt>다시 찾을 정보</dt><dd>{angle.revisit}</dd>
        </dl>
        <PromptActions prompt={pickPrompt(item)} keyword={row.keyword} onAnalyze={onAnalyze} />
    </section>;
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
