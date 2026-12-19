import {useRef,useState} from 'react';
import {momentUrl,offset,riseText,soloText,type SoloBoard,type SoloPick} from '../../lib/soloBoard';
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

function CopyActions({board,item}:{board:SoloBoard;item:SoloPick}){
    const [message,setMessage]=useState('');
    const [manual,setManual]=useState('');
    const seq=useRef(0);
    async function copy(title:boolean){
        const text=title?item.title:soloText(board,item);
        const request=++seq.current;
        setManual('');setMessage('');
        try{
            await navigator.clipboard.writeText(text);
            if(seq.current===request)setMessage(title?'제목을 복사했습니다.':'작성 지시문과 사진 출처를 복사했습니다.');
        }catch{
            if(seq.current===request){setMessage('아래 내용을 선택해 직접 복사하세요.');setManual(text);}
        }
    }
    return <>
        <div className="dt-actions">
            <button type="button" className="dt-main" onClick={()=>copy(false)}>작성 지시문 복사</button>
            <button type="button" onClick={()=>copy(true)}>제목만 복사</button>
            <button type="button" aria-expanded={!!manual} onClick={()=>{setMessage('');setManual(manual?'':soloText(board,item));}}>{manual?'닫기':'지시문 미리보기'}</button>
        </div>
        <div role="status">{message}</div>
        {manual&&<textarea readOnly rows={manual===item.title?2:10} value={manual} onFocus={e=>e.target.select()} aria-label="복사할 내용"/>}
    </>;
}

function evidence(item:SoloPick){
    const {rises,proofs,channels}=item.signals;
    const rise=rises[0],rank=proofs[0];
    return [rise?'관련 글 '+rise.label+' +'+rise.change:'',rank?'홈판 '+(rank.rank?rank.rank+'위':'기록'):'',
        !rise&&!rank?(channels?'관련 블로그 '+channels+'곳':'방송 장면 추천'):''].filter(Boolean).join(' · ');
}

type Props={board:SoloBoard;onAnalyze?:(keyword:string)=>void};
export function SoloPane({board,onAnalyze}:Props){
    const {season,episode,day,ideas,overview,cast}=board;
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
        <p className="dt-note">관련 글에서 반응이 늘어난 소재를 먼저 보여드립니다. 한 글에 여러 이름이 나올 수 있습니다. 언급 건수는 득표수와 별개입니다.</p>
        {overview.rises.length>0&&<details className="solo-evidence">
            <summary>반응이 늘어난 글 {overview.rises.length}건 확인하기</summary>
            {overview.rises.map(r=><a key={r.url} href={r.url} {...external}>{r.title} ↗<br/>{riseText(r)}</a>)}
        </details>}
        <div className="dt-grid">
            <ol className="dt-list" ref={list} aria-label="방송 장면별 추천 제목">
                {ideas.map((a,i)=><li key={a.id}><button type="button" aria-pressed={item.id===a.id} onClick={()=>open(a.id)}>
                    <span className="dt-num">{String(i+1).padStart(2,'0')}</span>
                    <span><span className="dt-subject">{a.focus}</span><strong>{a.title}</strong><small>{evidence(a)}</small></span>
                </button></li>)}
            </ol>
            <div className="dt-detail" tabIndex={-1} ref={detail}>
                <div className="dt-kicker">홈판용 제목　/　{item.focus}</div>
                <h4>{item.title}</h4>
                <p className="solo-seo"><b>검색용 제목</b>　{item.seo}</p>
                <CopyActions key={item.id} board={board} item={item}/>
                <div className="dt-why">
                    <b>왜 이 장면을 쓸까요?</b>
                    <p>{item.reason}</p>
                    {rises.slice(0,2).map(r=><a key={r.url} href={r.url} {...external}>관련 글 한 건 · {riseText(r)} ↗</a>)}
                    {proofs.slice(0,2).map(p=><a key={p.url} href={p.url} {...external}>{p.day} 홈판 {p.rank?p.rank+'위':'기록'} · 원문 ↗</a>)}
                    {!rises.length&&!proofs.length&&<p className="dt-note">이 소재의 반응 증가나 홈판 순위는 확인되지 않았습니다.</p>}
                    {!rises.length&&!proofs.length&&posts.length>0&&<a href={posts[0].url} {...external}>관련 블로그 글 확인 ↗</a>}
                    <a href={item.source} {...external}>{episode}회 내용 확인 ↗</a>
                </div>
                <h5>실제 사진 후보 · 썸네일 문구 “{item.thumb}”</h5>
                <div className="solo-photos">{item.shots.map((shot,i)=><Photo key={shot.image} shot={shot} index={i}/>)}</div>
                {!!item.moments?.length&&<div className="solo-clips">
                    <h5>공식 영상에서 장면 바로 보기</h5>
                    {item.moments.map(m=><a key={m.seconds} href={momentUrl(m)} {...external}><b>{offset(m)} ↗</b><span>{m.caption}</span></a>)}
                </div>}
                <p className="dt-note">사진을 누르면 크게 볼 수 있습니다. 게시 전 사진과 캡처의 이용 권한을 확인하세요.</p>
                <h5>첫 문단 예시</h5>
                <p>{item.lead}</p>
                <h5>이 순서로 쓰세요</h5>
                <ol>{item.steps.map(step=><li key={step}>{step}</li>)}</ol>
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
