import {leaderInput,readerPlan} from '../../lib/leaderPlan';
import type {LeaderChecks} from '../../lib/leaderScore';
import {LeaderScorePanel} from './LeaderScorePanel';
import {LeaderPlanPanel} from './LeaderPlanPanel';
import {useRef,useState} from 'react';
import {angleText,searchAngleText,writingInput,type HomeAngle} from '../../lib/homeAngle';
import type {HomeAngleProof} from '../../lib/homeAngleProof';
import {StoryPhotos} from './StoryPhotos';
import {HomeSteps} from './HomeSteps';
import './HomeAnglePanel.css';
const external={target:'_blank',rel:'noopener noreferrer'} as const;
const badges={same:'같은 원문',topic:'관련 소재 · 다른 원문',category:'같은 분야 · 다른 소재',structure:'다른 분야 · 제목 구성만 비교',none:'비교 사례 미확인'};

export function AngleComparison({value}:{value:HomeAngleProof}){
    const {reference,match,pattern,lesson,difference}=value;
    return <div className="ha-reference">
        <div><b>{reference?'실제 홈판 제목과 비교':'홈판 비교 사례 미확인'}</b>{reference&&<span>{badges[match]}</span>}</div>
        {reference&&<a href={reference.url} {...external}>{reference.day.slice(5).replace('-','.')} 홈판 {reference.rank?reference.rank+'위':'기록'}　{reference.title} ↗</a>}
        <p>{reference&&<strong>{pattern}　</strong>}{lesson}</p>
        {reference&&<p>{difference}</p>}
    </div>;
}
/** `search` is the 네이버 추천 키워드 tab, which keeps its own instruction; everywhere else the home-feed guide is shown. */
export function HomeAnglePanel({angle:a,baseText='',onAnalyze,visual,checks,onCheck,search=false}:{search?:boolean;angle:HomeAngle;visual?:boolean;checks?:LeaderChecks;onCheck?:(v:LeaderChecks)=>void;baseText?:string;onAnalyze?:()=>void}){
    const [alt,setAlt]=useState(false);
    const [notice,setNotice]=useState('');
    const [preview,setPreview]=useState<'title'|'guide'|null>(null);
    const seq=useRef(0);
    const title=alt?a.alternative:a.title;
    const input=writingInput(a,alt);
    const guide=(search?searchAngleText:angleText)(a,alt)+(baseText?'\n\n'+baseText:'');
    async function copy(kind:'title'|'guide'){
        const n=++seq.current;
        setNotice('');
        try{
            await navigator.clipboard.writeText(kind==='title'?title:guide);
            if(seq.current===n)setNotice(kind==='title'?'선택한 제목을 복사했습니다.':'선택한 제목과 지시문을 복사했습니다.');
        }catch{
            if(seq.current!==n)return;
            setPreview(kind);setNotice('아래 내용을 선택해 직접 복사하세요.');
        }
    }
    return <section className="ha-panel" aria-label="홈판 제목 심층 분석">
        <div className="ha-head"><b>{a.category} · {a.ready||a.written?'홈판 추천 제목':'홈판 제목 초안'}</b>
            <span>{a.basis}{a.paragraphs>0?' · '+a.paragraphs+'문단':''}</span>
        </div>
        <div className="ha-options" role="group" aria-label="작성에 사용할 제목">
            {[a.title,a.alternative].map((text,i)=><button key={i} type="button" aria-pressed={(i===1)===alt}
                onClick={()=>{seq.current++;setAlt(i===1);setNotice('');setPreview(null);}}>
                <span>{i?'다른 각도':'추천 제목'}</span><strong>{text}</strong>
            </button>)}
        </div>
        <div className="ha-actions">
            <button type="button" onClick={()=>copy('guide')}>작성 지시문 복사</button>
            <button type="button" onClick={()=>copy('title')}>제목만 복사</button>
            <button type="button" aria-expanded={!!preview} onClick={()=>{setNotice('');setPreview(preview?null:'guide');}}>{preview?'접기':'미리보기'}</button>
            {onAnalyze&&<button type="button" onClick={onAnalyze}>검색어 분석</button>}
        </div>
        {notice&&<div role="status">{notice}</div>}
        {preview&&<textarea readOnly aria-label="복사할 내용" onFocus={e=>e.currentTarget.select()} rows={preview==='guide'?10:2} value={preview==='guide'?guide:title}/>}
        {search?!a.ready&&<p className="ha-note">제목 속 장면과 숫자가 원문에 있는지 확인하고 쓰세요.</p>:<HomeSteps input={input}/>}
        {a.photo&&<StoryPhotos feature={a.photo}/>}
        <details className="ha-more"><summary>{search?'쓰는 방향과 근거 보기':'평가와 비교 근거 보기'}</summary>
        <LeaderScorePanel input={leaderInput(a,visual)} checks={checks} onChange={onCheck}/>
        {/* Without an editor's check these lines are built from a template, so the home-feed view leaves them out. */}
        {(search||a.ready)&&<><LeaderPlanPanel plan={readerPlan(a,alt)} url={a.url}/>
        <div className="ha-facts">
            <div><b>{a.ready?'먼저 보이는 사실':'독자가 궁금해할 질문'}</b><p>{a.ready?a.before:a.question}</p></div>
            <div><b>{a.ready?'놓치기 쉬운 대목':'원문에서 대조할 내용'}</b><p>{a.turn}</p></div>
        </div>
        {a.focus.length>0&&<p className="ha-note">본문에서 찾은 단서　{a.focus.join(' · ')}</p>}
        <dl>
            <div><dt>읽을 이유</dt><dd>{a.reason}</dd></div>
            <div><dt>첫 문단에서 줄 답</dt><dd>{a.payoff}</dd></div>
            <div><dt>의견이 갈릴 질문</dt><dd>{a.discussion}</dd></div>
            <div><dt>피할 해석</dt><dd>{a.avoid}</dd></div>
        </dl></>}
        <AngleComparison value={alt?a.alternativeComparison:a.comparison}/>
        <p className="ha-note">순위는 관측 기록입니다. 클릭할 이유는 편집 가설이며 실제 클릭률은 알 수 없습니다.</p>
        </details>
        <div className="ha-links">{a.url&&<a href={a.url} {...external}>원문 확인 ↗</a>}
            {a.official&&<a href={a.official} {...external}>추가 근거 확인 ↗</a>}
        </div>
    </section>;
}
