import {Fragment,useId,useState} from 'react';
import {debateText,type Debate} from '../../lib/earlyDebates';
import './EarlyDebates.css';

function ReportTime({at,now}:{at:number;now:number}){
    const stamp=(ms:number)=>new Date(ms+9*3600000).toISOString().slice(0,16).replace('T',' ');
    const date=stamp(at);
    const sameDay=date.slice(0,10)===stamp(now).slice(0,10);
    return <time dateTime={new Date(at).toISOString()} title={date+' 한국 시간'}>
        {sameDay?date.slice(11):date.slice(5).replace('-','.')}
    </time>;
}

function validLink(source:Debate['sources'][number]){
    try{
        const url=new URL(source.url);
        return /^https?:$/.test(url.protocol)&&!url.username&&!url.password;
    }catch{return false;}
}

function DebateGuide({item,now}:{item:Debate;now:number}){
    const [status,setStatus]=useState<'idle'|'busy'|'copied'|'manual'>('idle');
    const sources=item.sources.filter(validLink);
    const prompt=()=>debateText({...item,sources});
    async function copy(){
        setStatus('busy');
        try{
            await navigator.clipboard.writeText(prompt());
            setStatus('copied');
        }catch{setStatus('manual');}
    }
    return <>
        <div className="ed-evidence">
            <span>수집 기사 중 첫 보도 <ReportTime at={item.firstAt} now={now}/></span>
            <span>최근 보도 <ReportTime at={item.lastAt} now={now}/></span>
            <span>{item.basis}</span>
        </div>
        <p>{item.reason}</p>
        <div className="ed-angles">
            <div>
                <b>두 관점에서 본 독자 질문</b>
                <p className="ed-note">글을 구성하기 위한 편집 제안입니다. 여론으로 단정하지 마세요.</p>
                <ul><li>{item.left}</li><li>{item.right}</li></ul>
                <b>쓰기 전에 확인할 사실</b>
                <p>{item.check}</p>
            </div>
            <dl>
                <dt>제안 제목</dt><dd>{item.headline}</dd>
                <dt>첫 문단</dt><dd>{item.opening}</dd>
                <dt>추천 사진</dt><dd>{item.photo}</dd>
            </dl>
        </div>
        <div className="ed-actions">
            <button type="button" disabled={status==='busy'} onClick={copy}>작성 지시문 복사</button>
            <span role="status">{status==='copied'?'복사했습니다. 글쓰기 프롬프트에 붙여 넣으세요.':status==='manual'?'아래 지시문을 선택해 직접 복사하세요.':''}</span>
        </div>
        {status==='manual'&&<textarea rows={7} aria-label="복사할 작성 지시문" readOnly value={prompt()} onFocus={e=>e.target.select()}/>}
        <div className="ed-sources">
            <b>관련 보도</b>
            {sources.map(source=><a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">
                <span>{source.outlet} · <ReportTime at={source.at} now={now}/></span>
                <span>{source.title} ↗</span>
            </a>)}
        </div>
    </>;
}

export function EarlyDebates({items,now}:{items:Debate[];now:number}){
    const prefix=useId();
    const [selected,setSelected]=useState<string|null>(null);
    const visible=items.slice(0,3);
    if(!visible.length)return <div className="ed-empty">
        <b>지금 먼저 볼 쟁점</b>　매체 2곳 이상이 다룬 쟁점 중 최근 6시간 안에 새 보도가 나온 주제를 표시합니다.
    </div>;
    return <section className="ed-panel" aria-labelledby={prefix+'-title'}>
        <div className="ed-header">
            <h4 id={prefix+'-title'}>지금 먼저 볼 쟁점</h4>
            <span>매체 수와 최근 보도 기준 · 한국 시간</span>
        </div>
        <div className="ed-items" data-count={visible.length}>
            {visible.map((item,i)=>{
                const expanded=selected===item.id;
                const latest=item.sources.find(source=>source.at===item.lastAt&&validLink(source));
                const id=prefix+'-'+i;
                return <Fragment key={item.id}>
                    <button type="button" className="ed-topic" id={id} aria-expanded={expanded}
                        aria-controls={id+'-detail'} onClick={()=>setSelected(expanded?null:item.id)}>
                        <span className="ed-meta">
                            <b data-stage={item.stage}>{item.stage}</b>
                            <span>{item.category}</span>
                            <ReportTime at={item.lastAt} now={now}/>
                        </span>
                        <strong>{item.topic}</strong>
                        {latest&&<span className="ed-article"><span>기사 제목 </span>{latest.title}</span>}
                        <span className="ed-summary">{item.basis}</span>
                        <span className="ed-more"><span>{expanded?'접기':'작성 방향 보기'}</span><span aria-hidden="true">{expanded?'−':'＋'}</span></span>
                    </button>
                    <div className="ed-detail" hidden={!expanded} id={id+'-detail'} role="region" aria-labelledby={id}>
                        <DebateGuide item={item} now={now} key={item.lastAt}/>
                    </div>
                </Fragment>;
            })}
        </div>
    </section>;
}
