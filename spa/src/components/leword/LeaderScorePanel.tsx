import {useState} from 'react';
import {LEADER_THRESHOLD,leaderScore,type LeaderInput,type LeaderChecks} from '../../lib/leaderScore';
import './LeaderScorePanel.css';

type Props={input:LeaderInput;checks?:LeaderChecks;onChange?:(next:LeaderChecks)=>void};
const states={yes:'충족',no:'미충족',unknown:'미확인'};

function Assessment({input,checks,onChange}:Props){
    const [local,setLocal]=useState<LeaderChecks>({});
    const current=checks??local;
    const {score,unknown,priority,label,rows}=leaderScore(input,current);
    const change=(key:keyof LeaderChecks,answer:string)=>{
        const {[key]:previous,...rest}=current;
        const next=answer==='auto'?rest:{...rest,[key]:answer==='yes'};
        if(!checks)setLocal(next);
        onChange?.(next);
    };
    return <details className="ln-score">
        <summary>
            <span className="ln-score-title">리더남 평가표</span>
            <span className="ln-score-result" aria-live="polite" aria-atomic="true">
                <strong>{score}점 / 100점</strong>
                <span data-priority={priority}>{label}</span>
                {unknown>0&&<small>미확인 {unknown}개</small>}
            </span>
        </summary>
        <div className="ln-score-body">
            <p>리더남의 편집 기준으로 {LEADER_THRESHOLD}점부터 먼저 검토합니다. 네이버의 공식 점수나 노출 확률을 뜻하지 않습니다.</p>
            <p>처음 두 항목은 관측 자료로만 채점합니다. 아래 다섯 항목은 직접 판단해 바꿀 수 있습니다. 미확인 항목은 점수에서 제외합니다.</p>
            <ul>
                {rows.map(({key,name,state,reason,points,weight})=><li key={key}>
                    <div className="ln-score-row">
                        <b>{name}</b>
                        <span>{states[state]} · {points}/{weight}점</span>
                        {key!=='proof'&&key!=='rise'&&
                            <select aria-label={name+' 직접 판단'} value={current[key]===undefined?'auto':current[key]?'yes':'no'}
                                onChange={e=>change(key,e.target.value)}>
                                <option value="auto">기본 판단</option>
                                <option value="yes">직접 충족 확인</option>
                                <option value="no">미충족</option>
                            </select>}
                    </div>
                    <p>{reason}</p>
                </li>)}
            </ul>
            <div className="ln-score-foot">
                <span>직접 판단한 내용은 이 화면에서만 반영됩니다. 사진·영상의 게시 권한은 별도로 확인하세요.</span>
                <button type="button" disabled={!Object.keys(current).length} onClick={()=>{if(!checks)setLocal({});onChange?.({});}}>기본값 복원</button>
            </div>
        </div>
    </details>;
}
export function LeaderScorePanel(props:Props){
    // A new source must never inherit the previous article's reader decisions.
    return <Assessment key={props.input.id} {...props}/>;
}
