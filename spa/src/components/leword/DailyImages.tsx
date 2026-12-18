import {useEffect, useRef, useState} from 'react';
import type {DailyStory} from '../../lib/dailyTen';
import {clipTerms, headlinePattern, photoTerms} from '../../lib/dailyMedia';

const external={target:'_blank',rel:'noreferrer'} as const;

export function HeadlineReview({s}:{s:DailyStory}){
    const {example,media}=s;
    const pattern=example&&headlinePattern(example);
    return <section className="dt-review" aria-label="추천 제목 비교">
        <h5>{example?'실제 홈판 제목과 비교':'제목을 이렇게 고친 이유'}</h5>
        {example?<div>
            <span className="dt-kicker">{example.day} · 홈판 {example.rank?example.rank+'위':'노출'} · {s.proof?'같은 원문':'다른 원문 · 구성 참고'}</span>
            <a href={example.url} {...external}>{example.title} ↗</a>
            {pattern&&<p>{pattern}</p>}
        </div>:<p className="dt-note">비교할 홈판 원문을 확인하지 못했습니다. {s.rise?'반응이 늘어난 글을 기준으로 봅니다.':'관련 글을 기준으로 봅니다.'}</p>}
        {media.previous&&<p className="dt-note">기존 제안　{media.previous}</p>}
        <p>{media.weak||s.plan.hook.reason}</p>
    </section>;
}

function paint(canvas:HTMLCanvasElement,img:HTMLImageElement,s:DailyStory,top:boolean){
    const ctx=canvas.getContext('2d');
    if(!ctx)return false;
    ctx.drawImage(img,0,0,800,800);
    const shadow=ctx.createLinearGradient(0,top?0:800,0,top?418:382);
    shadow.addColorStop(0,'rgba(5,12,19,.94)');
    shadow.addColorStop(.58,'rgba(5,12,19,.65)');
    shadow.addColorStop(1,'rgba(5,12,19,0)');
    ctx.fillStyle=shadow;
    ctx.fillRect(0,0,800,800);
    const y=top?92:630;
    const font='px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.font='700 37'+font;
    ctx.fillStyle='#ffdf81';
    ctx.fillText(s.keyword,48,y,690);
    const line=s.plan.hook.thumb;
    let size=94;
    ctx.font='900 '+size+font;
    while(size>36&&ctx.measureText(line).width>704)ctx.font='900 '+(--size)+font;
    ctx.fillStyle='white';
    ctx.fillText(line,44,y+111,710);
    ctx.fillStyle='rgba(6,13,22,.72)';
    ctx.fillRect(640,top?716:36,124,48);
    ctx.fillStyle='#fff';
    ctx.font='600 24'+font;
    ctx.fillText('자료사진',658,top?749:69);
    return true;
}

function Studio({s}:{s:DailyStory}){
    const [pick,select]=useState(0);
    const [top,place]=useState(s.media.photos[0].top);
    const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
    const canvas=useRef<HTMLCanvasElement>(null);
    const source=useRef<HTMLImageElement|null>(null);
    const photo=s.media.photos[pick];
    useEffect(()=>{
        const img=new Image();
        img.crossOrigin='anonymous';
        img.referrerPolicy='no-referrer';
        img.onload=()=>{
            source.current=img;
            setState(canvas.current&&paint(canvas.current,img,s,top)?'ready':'error');
        };
        img.onerror=()=>setState('error');
        img.src=photo.src;
        return ()=>{img.onload=img.onerror=null;source.current=null;};
    },[photo.src,s,top]);

    function save(plain:boolean){
        if(!canvas.current||!source.current||state!=='ready')return;
        const output=plain?document.createElement('canvas'):canvas.current;
        if(plain){
            output.width=output.height=1280;
            const ctx=output.getContext('2d');
            if(!ctx){setState('error');return;}
            ctx.drawImage(source.current,0,0,1280,1280);
        }
        const link=document.createElement('a');
        link.download=s.keyword.replace(/[^\p{L}\p{N} -]/gu,'')+'-'+(pick+1)+(plain?'-자료사진.jpg':'-썸네일.png');
        link.href=output.toDataURL(plain?'image/jpeg':'image/png',.96);
        link.click();
    }
    return <div className="dt-studio">
        <div className="dt-cover">
            <canvas ref={canvas} width={800} height={800} aria-label={s.plan.hook.thumb+' · '+photo.alt} role="img" hidden={state!=='ready'}/>
            {state!=='ready'&&<span role="status">{state==='error'?'사진을 불러오지 못했습니다. 다른 사진이나 원본 링크를 이용하세요.':'썸네일 만드는 중…'}</span>}
        </div>
        <div>
            <div className="dt-samples">
                {s.media.photos.map((p,i)=><button key={p.link} type="button" aria-pressed={pick===i} aria-label={'사진 '+(i+1)+' 선택 · '+p.alt}
                    onClick={()=>{if(i!==pick){setState('loading');select(i);place(p.top);}}}>
                    <img width={54} height={54} referrerPolicy="no-referrer" alt={p.alt} src={p.src} crossOrigin="anonymous"/>
                </button>)}
                <button type="button" onClick={()=>{setState('loading');place(v=>!v);}}>문구 {top?'아래로':'위로'}</button>
            </div>
            <p>{photo.alt}</p>
            <p className="dt-note"><a href={photo.link} {...external}>{photo.by} / Unsplash 원본 ↗</a>　<a href={photoTerms} {...external}>사용 조건 ↗</a></p>
            <div className="dt-actions">
                <button type="button" className="dt-save" disabled={state!=='ready'} onClick={()=>save(false)}>썸네일 저장</button>
                <button type="button" disabled={state!=='ready'} onClick={()=>save(true)}>사진 저장</button>
            </div>
            <small className="dt-note">PNG 800 × 800　/　JPG 1280 × 1280</small>
        </div>
    </div>;
}

function timecode(seconds:number){
    return [Math.floor(seconds/60),seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
}

type Scene=NonNullable<DailyStory['media']['scene']>;

function SceneSources({s,scene}:{s:DailyStory;scene:Scene}){
    const clips=scene.clips.filter(c=>Number.isSafeInteger(c.seconds)&&c.seconds>=0);
    const watch=s.media.watch.filter(w=>![...scene.photos,...clips].some(item=>item.link===w.link));
    return <section className="dt-images dt-scene" aria-label="실제 사진과 영상 출처">
        <header>
            <span className="dt-kicker">사진·영상 원문</span>
            <h5>{scene.subject}</h5>
            <p><span>썸네일 문구</span> <strong>{s.plan.hook.thumb}</strong></p>
        </header>
        <div className="dt-scene-links">
            {scene.photos.map(p=><a key={p.link} href={p.link} {...external}>
                <span><strong>{p.label}</strong><span>{p.detail}</span></span>
                <b>사진 원문 보기 <span aria-hidden="true">↗</span></b>
            </a>)}
            {clips.map(c=><a key={c.link} href={c.link} {...external}>
                <span><strong>{c.label}</strong><span>{c.detail}</span></span>
                <b>{timecode(c.seconds)} 재생 <span aria-hidden="true">↗</span></b>
            </a>)}
        </div>
        <p className="dt-note">{clips.length?'영상이 처음부터 재생되면 표시된 시각으로 직접 이동하세요.':'정확한 영상 재생 시점은 아직 확인되지 않았습니다.'}</p>
        {watch.length>0&&<div className="dt-scene-watch">
            <span className="dt-note">추가 자료 · 재생 시점 미확인</span>
            {watch.map(w=><a key={w.link} href={w.link} {...external}>{w.label} ↗</a>)}
        </div>}
        <footer>
            {scene.note&&<p>{scene.note}</p>}
            <strong>참고용 · 캡처 게시 허락 미확인</strong>
            <p className="dt-note">게시할 때는 직접 촬영했거나 사용 허락을 받은 이미지만 쓰세요.</p>
        </footer>
    </section>;
}

export function DailyImages({s}:{s:DailyStory}){
    const {photos,clip,use,watch,scene}=s.media;
    if(scene)return <SceneSources s={s} scene={scene}/>;
    return <section className="dt-images" aria-label="썸네일과 사진">
        <h5>추천 썸네일과 자료사진</h5>
        {photos.length?<><Studio s={s}/><p>{use}</p></>:<p>이 소재에 맞는 무료 사진은 아직 확인하지 못했습니다. 직접 촬영할 때는 ‘{s.plan.hook.thumb}’를 문구로 써 보세요.</p>}
        {clip&&<div className="dt-clip">
            <a href={clip.link} {...external}>캡처 후보 영상 열기 ↗</a>　<b>00:02</b>
            <p>{clip.scene}</p>
            <p className="dt-note">Mixkit 원본에서 장면을 확인하세요. 게시 전 <a href={clipTerms} {...external}>무료 사용 조건 ↗</a>과 인물·상표 노출을 확인하세요.</p>
        </div>}
        {!!watch.length&&<div className="dt-clip">
            <b>영상·기사 참고용</b>　<span className="dt-note">캡처 게시 허락 미확인</span>
            {watch.map(w=><p key={w.link}><a href={w.link} {...external}>{w.label} ↗</a></p>)}
        </div>}
    </section>;
}
