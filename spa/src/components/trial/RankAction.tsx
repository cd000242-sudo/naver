import { useState, type CSSProperties } from 'react';
import type { TrialState, TrialRank } from '../../lib/trialApi';
import { measuredPoints, planPost } from '../../lib/trialPerformance.mjs';

const green = '#08664f';
const line: CSSProperties = { margin: '6px 0', fontSize: 13, color: '#425f55', lineHeight: 1.65 };
const inline: CSSProperties = { display:'flex', flexWrap:'wrap', alignItems:'center', gap:'6px 10px' };
const targets = [[.5,'30분'], [3,'3시간'], [6,'6시간'], [24,'1일'], [72,'3일'], [168,'7일']] as const;
export const kstTime = (at:number) =>
    new Date(at + 32400000).toISOString().slice(5,16).replace('-', '.').replace('T',' ');

function CopyUpdate({text}:{text:string}) {
    const [status, setStatus] = useState<'ready'|'done'|'manual'>('ready');
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setStatus('done');
        } catch {
            setStatus('manual');
        }
    };
    return <div style={{marginTop:10}}>
        <button type="button" onClick={copy} style={{fontWeight:700, color:green, background:'#fff',
            border:'1px solid #b4d5c4',borderRadius:8,padding:'8px 12px',cursor:'pointer'}}>
            {status==='done'?'보강 요청 복사됨':'보강 요청 복사'}
        </button>
        {status==='manual' && <label style={{...line,display:'block'}}>아래 내용을 선택해 복사해 주세요.
            <textarea readOnly onFocus={e=>e.currentTarget.select()} value={text}
                style={{display:'block',width:'100%',marginTop:6,minHeight:116,boxSizing:'border-box',fontSize:14}}/>
        </label>}
    </div>;
}

function Timeline({entry,trial}:{entry:TrialRank;trial:TrialState}) {
    const readings=measuredPoints(entry,trial.now);
    const start=entry.startedAt;
    const slots=start?targets.map(([hours,label])=>({time:start+hours*3600000,label})):[];
    const due=slots.filter(s=>s.time<=trial.now).reverse()[0];
    const next=slots.find(s=>s.time>trial.now);
    const late=!!(due && entry.updated<due.time);
    return <>
        <p style={line}>{start?'추적 시작 '+kstTime(start)+' · ':''}실측 기록 {readings.length}회 · 한국 시간</p>
        <ol style={{...inline,margin:'4px 0 10px',padding:0,listStyle:'none'}} aria-label="실제 순위 측정 이력">
            {readings.map(p=><li key={p.at} style={{display:'grid',gap:2,background:'#fff',borderRadius:8,padding:'7px 10px'}}>
                <span style={{fontSize:12,color:'#536a63'}}>{kstTime(p.at)}</span>
                <strong style={{fontSize:14,color:p.rank?green:'#506561'}}>{p.rank?p.rank+'위':p.checked?p.checked+'건 밖':'결과 없음'}</strong>
                {p.switched && <span style={{fontSize:12}}>노출 글 변경</span>}
            </li>)}
        </ol>
        {!!start && <>
            <p style={line}>추적 시작 후 측정 목표{next && !late?' · 다음 목표 '+kstTime(next.time):''}</p>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(100px,1fr))',gap:5}}>
                {slots.map(({time,label},i)=>{
                    const first=readings.find(p=>p.at>=time && p.at<(slots[i+1]?.time??Infinity));
                    const summary=first ? first.rank?first.rank+'위':first.checked?first.checked+'건 밖':'결과 없음'
                        : time>trial.now?'예정':time===due?.time?'측정 대기':'구간 기록 없음';
                    return <div key={label} style={{padding:9,borderRadius:8,border:'1px solid #cfdbd3',fontSize:12,lineHeight:1.5}}>
                        <span style={{color:'#445e54'}}>{label}</span>
                        <strong style={{display:'block',color:first?green:'#56635e'}}>{summary}</strong>
                        {first && <span>{kstTime(first.at)}</span>}
                    </div>;
                })}
            </div>
            <p style={line}>
                {late && <b style={{color:'#874916'}}>{due.label} 목표 이후 기록이 없어요. 수집 대기나 한도 초과로 늦을 수 있어요. </b>}
                {!trial.scheduled && '블로그·순위 다시 측정 버튼으로 기록을 추가할 수 있어요. '}
                각 목표부터 다음 목표 전까지 첫 실측을 표시해요. 최근 기록과 합쳐 최대 14개를 보관합니다.
            </p>
        </>}
    </>;
}

function Guidance({entry}:{entry:TrialRank}) {
    if(entry.switched)return <>같은 검색어로 다른 글이 잡혔어요. 이전 글과 순위를 직접 비교하지 않고 새로 노출된 글부터 살펴보세요.</>;
    if(entry.rank===null)return <>발행 직후라면 먼저 글이 전체 공개인지, 검색 허용 상태인지 확인하세요. 검색 결과에 없다는 이유만으로 비슷한 글을 다시 올리지 마세요.</>;
    if(entry.rank && entry.previousRank && entry.previousRank>0 && entry.rank>entry.previousRank)
        return <>한 번의 하락으로 원인을 확정할 수 없어요. 다음 기록과도 비교한 뒤 바뀐 조건부터 고치세요.</>;
    if(entry.rank && entry.rank<=10)return <>이미 상위 10건에 든 글이에요. 제목을 크게 바꾸기 전에 정보가 달라진 부분부터 확인하세요.</>;
    return <>같은 검색어로 새 글을 쓰기 전에 이미 노출되는 글에서 독자가 원하는 답을 더 빨리 찾을 수 있게 해보세요.</>;
}

export default function RankAction({entry,trial}:{entry:TrialRank;trial:TrialState}) {
    const plan=planPost(entry,trial.blog,trial.now);
    if(!plan)return !entry.available && entry.attempted ? <p style={{...line,width:'100%'}}>측정에 실패해 이전 값을 순위로 표시하지 않았습니다. 30분 간격과 남은 횟수를 확인하고 다시 측정해 주세요.</p> : null;
    const c=entry.comparison;
    const sample=!!(c && c.size>=3 && c.size<=10);
    const guide=!!entry.rank||!!plan.href;
    const warmer=plan.label==='하락 원인 점검'||plan.label==='기존 글 보강';
    return <div style={{width:'100%',minWidth:0,marginTop:5,borderRadius:12,background:warmer?'#fff7e6':'#f2f7f4',padding:'13px 15px',boxSizing:'border-box',wordBreak:'keep-all',overflowWrap:'anywhere'}}>
        <div style={{...inline,fontSize:14,lineHeight:1.55}}>
            <strong style={{color:warmer?'#874916':green}}>{plan.label}</strong>
            {entry.rank && plan.title && <span>{plan.title}</span>}
            {plan.prior && <span>이전 측정 {plan.prior}위</span>}
        </div>
        {!entry.rank && plan.href && <p style={line}>제목이 겹치는 공개 글 · <a href={plan.href} style={{color:green}}
            target="_blank" rel="noopener noreferrer">{plan.title} ↗</a> · 노출을 확인한 글은 아닙니다.</p>}
        {sample && <p style={line}>상위 10건 중 내 글과 중복을 제외하고 읽은 제목 {c.size}개
            {c.dated>0 && <> · 발행일 확인 {c.dated}개 중 최근 7일 글 {c.recent}개</>}
            {plan.signal && <><br/>{plan.signal}</>}
        </p>}
        <p style={line}><Guidance entry={entry}/></p>
        {guide && <p style={{...line,marginTop:7,color:'#163f34',fontWeight:600}}>{plan.edit}</p>}
        <details style={{marginTop:8}}>
            <summary style={{fontSize:13,color:green,fontWeight:700,cursor:'pointer',padding:'4px 0'}}>
                {guide?'보강 요청과 실측 이력':'실측 이력 보기'}</summary>
            {guide && <CopyUpdate key={plan.request} text={plan.request}/>}
            <Timeline entry={entry} trial={trial}/>
        </details>
    </div>;
}
