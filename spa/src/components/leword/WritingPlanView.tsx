import { useState, type ReactNode } from 'react';
import type { BestPlan } from '../../lib/bestPlan';
import './ReaderQuestions.css';

type Part = 'title' | 'automation' | 'prompt';
type Props = { keyword:string; plan:BestPlan; numbers?:ReactNode; onAnalyze?:(keyword:string)=>void };
const copied = {
    title: '추천 제목을 복사했습니다.',
    automation: '복사했습니다. Better Life Naver의 ‘추가 요청사항’에 붙여 넣으세요.',
    prompt: '작성 지시문을 복사했습니다. 검색이 가능한 ChatGPT나 Claude에 붙여 넣으세요.',
};
const labels = { title:'제목', automation:'자동화 추가 요청사항', prompt:'작성 지시문' };

function WritingSteps({plan}:{plan:BestPlan}) {
    return <>
        <div className="rq-opening">
            <strong>첫 문단 예시</strong>
            {plan.opening.includes('[') && <small> 대괄호 안은 확인한 내용으로 바꿔 주세요.</small>}
            <p>{plan.opening}</p>
        </div>
        <strong>소제목과 본문 작성 순서</strong>
        <ol className="rq-steps">{plan.steps.map(({heading,body},i)=>
            <li key={i}><b>{heading}</b><p>{body}</p></li>)}</ol>
        <div className="rq-checks">
            <div><strong>반드시 넣을 내용</strong><ul>{plan.include.map(s=><li key={s}>{s}</li>)}</ul></div>
            <div><strong>넣지 말아야 할 내용</strong><ul>{plan.avoid.map(s=><li key={s}>{s}</li>)}</ul></div>
        </div>
        <dl>
            {plan.next.length>0 && <><dt>이어서 다룰 말</dt><dd>{plan.next.join(' · ')}</dd></>}
            {plan.scene && <><dt>홈판 첫 장면</dt><dd>{plan.scene}</dd></>}
            {!plan.steps.some(s=>s.body===plan.check) && <><dt>원문 확인</dt><dd>{plan.check}</dd></>}
            {plan.revisit && <><dt>다시 찾을 정보</dt><dd>{plan.revisit}</dd></>}
        </dl>
    </>;
}

/** Both the short list and full board use the same visible outline and clipboard payloads. */
export function WritingPlanView({keyword, plan, numbers, onAnalyze}:Props) {
    const [result,setResult]=useState<{part:Part; manual:boolean}>();
    async function copy(part:Part) {
        try { await navigator.clipboard.writeText(plan[part]); setResult({part,manual:false}); }
        catch { setResult({part,manual:true}); }
    }
    return <section className="rq-plan tb-plan rq-writing" aria-label={keyword+' 글 방향'}>
        <h4>{keyword} {plan.reader && <span>· {plan.reader}</span>}</h4>
        {numbers && <p className="rq-numbers">{numbers}</p>}
        <div className="rq-headline">
            <div><strong>추천 제목</strong><p>{plan.title}</p></div>
            <button type="button" onClick={()=>copy('title')}>제목 복사</button>
        </div>
        <div className="rq-actions">
            <button type="button" onClick={()=>copy('automation')}>자동화 추가 요청사항 복사</button>
            <button type="button" onClick={()=>copy('prompt')}>작성 지시문 복사</button>
            {onAnalyze && <button type="button" onClick={()=>onAnalyze(keyword)}>검색어 분석</button>}
            <a href={'https://kin.naver.com/search/list.naver?query='+encodeURIComponent(keyword)}
                target="_blank" rel="noopener noreferrer">지식iN 질문 찾아보기 ↗</a>
        </div>
        <div role="status" className="rq-copy-info">{!result ? '자동화 앱에는 추가 요청사항을, ChatGPT·Claude에는 작성 지시문을 붙여 넣으세요.'
            : result.manual ? '자동 복사가 차단됐습니다. 아래 내용을 직접 복사하세요.' : copied[result.part]}</div>
        {result?.manual && <textarea key={result.part} aria-label={'직접 복사할 '+labels[result.part]} readOnly value={plan[result.part]} onFocus={e=>e.currentTarget.select()} />}
        <details className="rq-request"><summary>자동화 추가 요청사항 미리보기</summary><pre>{plan.automation}</pre></details>
        <WritingSteps plan={plan}/>
    </section>;
}
