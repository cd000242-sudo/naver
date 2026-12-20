import {useId,useRef,useState} from 'react';
import {isPhotoUrl,type PhotoFeature} from '../../lib/photoFeature';
import './StoryPhotos.css';

type Shot = PhotoFeature['photos'][number] & {role:string};

export function StoryPhotos({feature}:{feature:PhotoFeature}){
    if(!/^https:\/\/blog\.naver\.com\/[\w-]{1,50}\/[1-9]\d{0,19}$/.test(feature.source))return null;
    const shots=feature.photos.slice(0,4)
        .map((photo,i)=>({...photo,role:i===0?'썸네일':'소제목 '+i}))
        .filter(photo=>Number.isInteger(photo.order)&&photo.order>0&&photo.order<=200&&isPhotoUrl(photo.src));
    if(!shots.length)return null;
    return <PhotoGrid key={JSON.stringify([feature.source,...shots.map(p=>p.src)])} feature={feature} shots={shots}/>;
}

function PhotoGrid({feature,shots}:{feature:PhotoFeature;shots:Shot[]}){
    const dialog=useRef<HTMLDialogElement>(null);
    const dialogId=useId();
    const [index,setIndex]=useState<number|null>(null);
    const current=index===null?null:shots[index];
    const move=(step:number)=>setIndex(i=>i===null?null:(i+step+shots.length)%shots.length);
    const credit=(shot:Shot)=><a href={feature.source} target="_blank" rel="noopener noreferrer">
        원문 사진 {shot.order} <span aria-hidden="true">↗</span>
    </a>;
    return <section className="spg" aria-label="썸네일과 소제목 사진">
        <div className="spg-title">
            <strong>{feature.reviewed?'사진에서 찾은 포인트':feature.ai?'AI가 찾은 사진 속 단서':'원문 사진 후보'}</strong>
            <span>{feature.reviewed?'사진을 누르면 크게 볼 수 있어요.':feature.ai?'AI가 고른 썸네일과 본문 후보입니다. 확대해 원문과 대조하세요.':'글에 맞는 장면인지 원문에서 직접 확인하세요.'}</span>
        </div>
        {feature.detail&&<p className="spg-detail">{feature.detail}</p>}
        <div className="spg-grid">
            {shots.map((shot,i)=><figure key={shot.role}>
                <b>{shot.role}</b>
                <Photo shot={shot} dialogId={dialogId} open={()=>{
                    setIndex(i);
                    dialog.current?.showModal();
                }}/>
                <figcaption>
                    <strong>{shot.heading}</strong>
                    <span>{shot.caption}</span>
                    {credit(shot)}
                </figcaption>
            </figure>)}
        </div>
        <p className="spg-note">원문이 수정되면 사진 순서가 바뀔 수 있어요. 게시 전 출처와 사진 사용 허락을 확인하세요.</p>
        <dialog id={dialogId} ref={dialog} aria-label="원문 사진 크게 보기" onClose={()=>setIndex(null)}
            onKeyDown={event=>{
                if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
                    event.preventDefault();
                    move(event.key==='ArrowLeft'?-1:1);
                }
            }}>
            <div className="spg-bar">
                <span aria-live="polite" aria-atomic="true">{current&&index!==null&&current.role+' · '+(index+1)+' / '+shots.length}</span>
                <button type="button" onClick={()=>dialog.current?.close()}>닫기</button>
            </div>
            {current&&<>
                <Photo key={current.src} shot={current}/>
                <div className="spg-bar">
                    {shots.length>1&&<button type="button" aria-label="이전 사진" onClick={()=>move(-1)}>이전</button>}
                    {credit(current)}
                    {shots.length>1&&<button type="button" aria-label="다음 사진" onClick={()=>move(1)}>다음</button>}
                </div>
                <strong>{current.heading}</strong>
                <p>{current.caption}</p>
            </>}
        </dialog>
    </section>;
}

function Photo({shot,dialogId,open}:{shot:Shot;dialogId?:string;open?:()=>void}){
    const [failed,setFailed]=useState(false);
    if(failed)return <div className="spg-failed">
        <span role="status">사진을 불러오지 못했어요. 원문에서 확인하세요.</span>
        <button type="button" onClick={()=>setFailed(false)}>다시 시도</button>
    </div>;
    const image=<img src={shot.src} alt={shot.heading} loading="lazy" decoding="async"
        referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>;
    if(!open)return image;
    return <button type="button" className="spg-preview" onClick={open} aria-haspopup="dialog"
        aria-controls={dialogId} aria-label={shot.role+' '+shot.heading+' 크게 보기'}>{image}</button>;
}
