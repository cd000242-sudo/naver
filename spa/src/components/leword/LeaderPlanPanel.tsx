import {frameLabels,type ReadingPlan} from '../../lib/leaderPlan';
import './LeaderPlanPanel.css';
export function LeaderPlanPanel({plan:p,url}:{plan:ReadingPlan;url?:string}){
    return <details className="ln-plan">
        <summary>두 번째 이야기 찾기 <span>다섯 가지 질문 · 사진 순서</span></summary>
        <ol className="ln-steps">
            <li><b>{p.ready?'이미 알려진 내용':'먼저 확인할 질문'}</b><p>{p.before}</p></li>
            <li><b>다시 볼 대목</b><p>{p.turn}</p></li>
            <li><b>의견이 갈릴 선택</b><p>{p.discussion}</p></li>
            <li><b>사진·영상에서 확인할 차이</b><p>{p.frames[0]}</p>
                {p.hints.length>0&&<><p className="ln-source">원문 사진 순서와 주변 문장에서 찾은 단서입니다. 장면은 직접 확인하세요.</p>
                {p.hints.map((h,i)=>url?<a href={url} key={i} target="_blank" rel="noopener noreferrer">{h} ↗</a>:<p key={i}>{h}</p>)}</>}
            </li>
            <li><b>독자가 해 볼 일</b><p>{p.action}</p></li>
        </ol>
        <b>{p.ready?'첫 문단 예시':'원문 확인 전 구성안'}</b><p className="ln-opening">{p.lead}</p>
        <b>사진으로 답을 보여 주는 순서</b>
        <dl>{p.frames.map((line,i)=><div key={i}><dt>{frameLabels[i]}</dt><dd>{line}</dd></div>)}</dl>
        <p className="ln-source">이미지 사용 범위를 확인한 뒤 발행하세요.</p>
        {p.links.length>0&&<div className="ln-reading"><b>더 대조할 원문</b>
            <p className="ln-source">제목에 공통 단어가 있는 글입니다. 같은 사건인지 확인하고, 새로 확인한 내용만 쓰세요.</p>
            {p.links.map((link,i)=><a key={link} href={link} target="_blank" rel="noopener noreferrer">원문 후보 {i+1} ↗</a>)}
        </div>}
        <b>후속 글</b><p>{p.next}</p>
    </details>;
}
