import {LeaderScorePanel} from './LeaderScorePanel';
import {LeaderPlanPanel} from './LeaderPlanPanel';
import {soloInput,soloPlan,planText} from '../../lib/leaderPlan';
import {leaderScore,type LeaderChecks} from '../../lib/leaderScore';
import type {AngleIndex} from '../../lib/homeAngle';
import {compareHomeAngle} from '../../lib/homeAngleProof';
import {AngleComparison} from './HomeAnglePanel';
import {useRef,useState} from 'react';
import {momentUrl,offset,riseText,soloHeadline,soloText,type SoloBoard,type SoloPick,type SoloSelection} from '../../lib/soloBoard';
import type {SoloShot} from '../../lib/soloEpisode';
import './SoloPane.css';

const external={target:'_blank',rel:'noopener noreferrer'} as const;

function Photo({shot,index}:{shot:SoloShot;index:number}){
    const [failed,setFailed]=useState(false);
    return <figure>
        <a href={failed?shot.url:shot.image} {...external} className="solo-frame">
            {failed?<span>원문에서 사진 보기 ↗</span>:<img src={shot.image} alt={shot.caption} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}
        </a>
        <figcaption>
            <b>{index?'본문 '+index:'썸네일'}</b>　<a href={shot.url} {...external}>{shot.credit} ↗</a>
            <p>{shot.caption}</p>
        </figcaption>
    </figure>;
}

function CopyActions({board,item,alternate,comparison}:{board:SoloBoard;item:SoloPick;alternate:SoloSelection;comparison:string}){
    const headline=soloHeadline(item,alternate);
    const [message,setMessage]=useState('');
    const [preview,setPreview]=useState<'title'|'guide'|null>(null);
    const guide=soloText(board,item,alternate)+comparison;
    const manual=preview==='title'?headline:preview==='guide'?guide:'';
    const seq=useRef(0);
    async function copy(title:boolean){
        const text=title?headline:guide;
        const request=++seq.current;
        setPreview(null);setMessage('');
        try{
            await navigator.clipboard.writeText(text);
            if(seq.current===request)setMessage(title?'제목을 복사했습니다.':'지시문과 사진 출처를 복사했습니다.');
        }catch{
            if(seq.current===request){setMessage('아래 내용을 선택해 직접 복사하세요.');setPreview(title?'title':'guide');}
        }
    }
    return <>
        <div className="dt-actions">
            <button type="button" className="dt-main" onClick={()=>copy(false)}>{item.hook?'작성 지시문 복사':'장면 확인용 지시문 복사'}</button>
            {(item.hook||item.vision)&&<button type="button" onClick={()=>copy(true)}>제목만 복사</button>}
            <button type="button" aria-expanded={!!manual} onClick={()=>{setMessage('');setPreview(preview?null:'guide');}}>{manual?'닫기':'지시문 미리보기'}</button>
        </div>
        <div role="status">{message}</div>
        {manual&&<textarea readOnly rows={manual===headline?2:10} value={manual} onFocus={e=>e.target.select()} aria-label="복사할 내용"/>}
    </>;
}

function Headline({board,item,angleIndex,checks,onCheck}:{checks:LeaderChecks;onCheck:(v:LeaderChecks)=>void;board:SoloBoard;item:SoloPick;angleIndex?:AngleIndex}){
    const [alternate,setAlternate]=useState<SoloSelection>(false);
    const {hook,vision}=item;
    const visual=alternate?undefined:vision;
    const lead=visual?.opening??item.lead;
    const plan=soloPlan({...item,lead});
    const options:{choice:SoloSelection;label:string}[]=[{choice:false,label:vision?'사진으로 여는 제목':'추천 제목'}];
    if(vision&&hook)options.push({choice:'scene',label:'장면 중심 제목'});
    if(hook)options.push({choice:true,label:'다른 각도'});
    const comparison=angleIndex&&hook&&compareHomeAngle(angleIndex.pool,{category:'나는 솔로',title:item.sceneTitle,
        keyword:'나는 솔로 '+board.season+'기 '+item.terms.join(' ')},soloHeadline(item,alternate));
    const extra=comparison?.reference?'\n\n홈판 비교 · '+comparison.reference.day+' '+(comparison.reference.rank?comparison.reference.rank+'위 ':'')+
        comparison.reference.url+'\n'+comparison.lesson+'\n'+comparison.difference+'\n순위만으로 클릭 원인을 단정하지 마세요.':'';
    return <>
        <div className="dt-kicker">{hook?'홈판용 제목':'장면 확인용'}　/　{item.focus}</div>
        {hook?<div className="solo-options" role="group" aria-label="복사할 제목 선택">
            {options.map(({choice,label})=><button key={label} type="button"
                aria-pressed={alternate===choice} onClick={()=>setAlternate(choice)}>
                <span>{label}</span>
                <strong>{soloHeadline(item,choice)}</strong>
            </button>)}
        </div>:<h4>{item.title}</h4>}
        {visual&&<div className="dt-why">
            <b>AI 사진 분석 · SBS 공식 표지</b>
            <p>{visual.detail}</p>
            <p><b>{hook?'첫 문장':'본방과 대조할 첫 문장'}</b>　{visual.opening}</p>
            <a href={visual.src} {...external}>표지 사진 확대 ↗</a>
            <a href={visual.source} {...external}>공식 영상 확인 ↗</a>
        </div>}
        <p className="solo-seo"><b>검색용 제목</b>　{item.seo}</p>
        <CopyActions key={String(alternate)} board={board} item={item} alternate={alternate} comparison={extra+(plan?'\n\n'+planText(plan):'')}/>
        {plan&&<><LeaderScorePanel input={soloInput(item)} checks={checks} onChange={onCheck}/><LeaderPlanPanel plan={plan} url={item.source}/></>}
        {comparison&&<AngleComparison value={comparison}/>}
        {hook?<div className="solo-hook">
            <h5>독자가 궁금해할 질문</h5>
            <p>{hook.question}</p>
            <div className="solo-flow">
                <div><b>앞 장면</b><p>{hook.before}</p></div>
                <div><b>이어진 장면</b><p>{hook.turn}</p></div>
            </div>
            <h5>첫 문단에서 줄 답</h5>
            <p>{hook.payoff}</p>
            {!visual&&<details><summary>첫 문단 예시 보기</summary><p>{lead}</p></details>}
        </div>:<p className="dt-note">{vision?'사진으로 제안한 임시 제목입니다. 발행 전에 앞뒤 장면을 확인하세요.':'장면의 앞뒤가 확인되면 제목을 작성하세요.'} 확인용 지시문에 본방 대화와 행동을 함께 붙여 넣으세요.</p>}
    </>;
}

function evidence(item:SoloPick){
    const {rises,proofs,channels}=item.signals;
    const rise=rises[0],rank=proofs[0];
    return [rise?(item.shared?'같은 글에서 ':'관련 글 ')+rise.label+' +'+rise.change:'',rank?'홈판 '+(rank.rank?rank.rank+'위':'기록'):'',
        !rise&&!rank?(channels?'관련 블로그 '+channels+'곳':item.hook?'방송 장면 추천':'장면 확인용'):''].filter(Boolean).join(' · ');
}

type Props={board:SoloBoard;angleIndex?:AngleIndex;onAnalyze?:(keyword:string)=>void};
export function SoloPane({board,onAnalyze,angleIndex}:Props){
    const {season,episode,day,ideas:original,overview,cast}=board;
    const [manual,setManual]=useState<Record<string,LeaderChecks>>({});
    const [ordered,setOrdered]=useState(false);
    const score=(a:SoloPick)=>leaderScore(soloInput(a),manual[a.id]);
    const ideas=ordered?[...original].sort((a,b)=>Number(!!b.hook)-Number(!!a.hook)||score(b).score-score(a).score):original;
    const [selected,setSelected]=useState('');
    const list=useRef<HTMLOListElement>(null);
    const detail=useRef<HTMLDivElement>(null);
    const item=ideas.find(a=>a.id===selected)??ideas[0];
    if(!item)return <p role="status">최근 본방의 기수와 장면을 확인 중입니다. 아래 분야별 원문에서 ‘나는 솔로’를 선택해 보세요.</p>;
    function open(id:string){
        setSelected(id);
        requestAnimationFrame(()=>{
            if(!detail.current||!list.current)return;
            if(detail.current.getBoundingClientRect().top<0||Math.abs(list.current.getBoundingClientRect().top-detail.current.getBoundingClientRect().top)>40){
                detail.current.scrollIntoView({block:'start'});
            }
            detail.current.focus({preventScroll:true});
        });
    }
    const {rises,proofs,posts}=item.signals;
    return <div className="solo-pane">
        <header>
            <strong>{season}기 · {episode}회</strong> {day.replace(/-/g,'.')} 방송
            <span>관련 글 {overview.posts.length}건 · 블로그 {overview.channels}곳</span>
            <span>반응 증가 {overview.rises.length}건 · {overview.proofs.length?'홈판 기록 '+overview.proofs.length+'건':'홈판 기록 미확인'}</span>
        </header>
        {cast.length>0&&<div className="solo-cast">
            <b>제목에 자주 나온 출연자</b>
            {cast.slice(0,6).map(({name,signals})=><a key={name} href={signals.rises[0]?.url??signals.posts[0].url} {...external}
                title={name+' 관련 글 한 건 열기'}>{name} <b>{signals.posts.length}건</b> ↗</a>)}
        </div>}
        <div className="dt-tabs"><button type="button" aria-pressed={ordered} onClick={()=>{setOrdered(!ordered);setSelected('');}}>평가점수순</button></div>
        <p className="dt-note">{ordered?'편집 점수가 높은 소재를 먼저 보여드립니다.':'반응이 늘어난 관련 글이 많은 소재를 먼저 보여드립니다.'} 관련 글의 반응은 장면 자체의 점수에 포함하지 않습니다. 장면에 직접 연결된 원문 기록이 없을 때는 편집 항목 65점까지만 평가합니다. 한 글에 여러 장면이 나오면 같은 수치가 표시됩니다. 언급 건수는 득표수와 별개입니다.</p>
        {overview.rises.length>0&&<details className="solo-evidence">
            <summary>반응이 늘어난 글 {overview.rises.length}건 확인하기</summary>
            {overview.rises.map(r=><a key={r.url} href={r.url} {...external}>{r.title} ↗<br/>{riseText(r)}</a>)}
        </details>}
        {board.episode===284&&<div className="solo-editor">
            <button type="button" onClick={()=>open('ride')}>편집 추천 · 같은 차에 탄 정숙과 순자 보기 ↓</button>
            <span className="dt-note">첫인상 결과를 아는 독자도 같은 사람을 고른 두 여자가 왜 다르게 느꼈는지 궁금해할 수 있습니다.</span>
        </div>}
        <div className="dt-grid">
            <ol className="dt-list" ref={list} aria-label="방송 장면별 추천 제목">
                {ideas.map((a,i)=><li key={a.id}><button type="button" aria-pressed={item.id===a.id} onClick={()=>open(a.id)}>
                    <span className="dt-num">{String(i+1).padStart(2,'0')}</span>
                    <span><span className="dt-subject">{!a.hook&&'장면 확인용 · '}{a.focus}</span><strong>{a.title}</strong><small>{a.vision&&'AI 사진 분석 · '}{a.hook&&score(a).score+'점 · '}{evidence(a)}</small></span>
                </button></li>)}
            </ol>
            <div className="dt-detail" tabIndex={-1} ref={detail}>
                <Headline key={item.id+item.title} board={board} item={item} angleIndex={angleIndex} checks={manual[item.id]??{}} onCheck={next=>{setSelected(item.id);setManual(prev=>({...prev,[item.id]:next}));}}/>
                <div className="dt-why">
                    <b>{item.hook?'이 장면을 고른 이유':'더 확인할 내용'}</b>
                    <p>{item.reason}</p>
                    {item.facts?.map(f=><p key={f}>공식 회차 소개 · {f}</p>)}
                    {item.shared&&<p className="dt-note">다른 소재와 같은 글의 반응입니다. 어떤 장면이 영향을 줬는지는 알 수 없습니다.</p>}
                    {rises.slice(0,2).map(r=><a key={r.url} href={r.url} {...external}>{r.title} ↗<br/>{riseText(r)}</a>)}
                    {proofs.slice(0,2).map(p=><a key={p.url} href={p.url} {...external}>{p.day} 홈판 {p.rank?p.rank+'위':'기록'} · 원문 ↗</a>)}
                    {!rises.length&&!proofs.length&&<p className="dt-note">이 소재의 반응 증가나 홈판 순위는 확인되지 않았습니다.</p>}
                    {!rises.length&&!proofs.length&&posts.length>0&&<a href={posts[0].url} {...external}>관련 블로그 글 확인 ↗</a>}
                    <a href={item.source} {...external}>{episode}회 장면 자료 ↗</a>
                    {board.url&&<a href={board.url} {...external}>SBS 공식 회차 보기 ↗</a>}
                </div>
                <h5>실제 사진 후보 · 썸네일 문구 “{item.thumb}”</h5>
                <div className="solo-photos">{item.shots.map((shot,i)=><Photo key={shot.image} shot={shot} index={i}/>)}</div>
                {!!item.moments?.length&&<div className="solo-clips">
                    <h5>공식 영상에서 장면 바로 보기</h5>
                    {item.moments.map(m=><a key={m.seconds} href={momentUrl(m)} {...external}><b>{offset(m)} ↗</b><span>{m.caption}</span></a>)}
                </div>}
                <p className="dt-note">사진을 누르면 크게 볼 수 있습니다. 게시 전 사진과 캡처의 이용 권한을 확인하세요.</p>
                <h5>{item.hook?'이 순서로 쓰세요':'이 순서로 확인하세요'}</h5>
                <ol>{item.steps.map(step=><li key={step}>{step}</li>)}</ol>
                {item.hook&&<div className="solo-end">
                    <h5>독자와 이야기할 질문</h5><p>{item.hook.discussion}</p>
                    <h5>피할 해석</h5><p>{item.hook.avoid}</p>
                </div>}
                <p className="dt-note">예고는 본방과 구분하고, 사생활이나 현재 교제 여부는 추측하지 마세요.</p>
                <div className="dt-actions">
                    {onAnalyze&&<button type="button" onClick={()=>onAnalyze('나는솔로 '+season+'기 '+item.terms.join(' '))}>키워드 분석</button>}
                    <button type="button" onClick={()=>{
                        list.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({preventScroll:true});
                        list.current?.scrollIntoView({block:'start'});
                    }}>↑ 장면 목록으로</button>
                </div>
            </div>
        </div>
    </div>;
}
