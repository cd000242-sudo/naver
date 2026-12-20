import {useRef,useState,type KeyboardEvent} from 'react';
import {studioTools,type StudioTool} from '../../lib/studioTour';
import {studioScenes} from '../../lib/flowGuide';
import {FlowGuide} from './FlowGuide';
import './StudioTour.css';

const count=studioTools.length;
const number=(index:number)=>String(index+1).padStart(2,'0');
const wrap=(index:number)=>(index+count)%count;

function StudioImage({tool}:{tool:StudioTool}){
    const [width,height]=tool.size??[1920,1290];
    return <img src={'/images/ldb-worker/studio/'+tool.id+'.jpg'} width={width} height={height}
        loading="lazy" decoding="async" alt={tool.alt}/>;
}

export function StudioTour(){
    const tabs=useRef<HTMLDivElement>(null);
    const panel=useRef<HTMLDivElement>(null);
    const dialog=useRef<HTMLDialogElement>(null);
    const [index,setIndex]=useState(0);
    const [viewing,setViewing]=useState(false);
    const [zoom,setZoom]=useState(false);
    const tool=studioTools[index];
    function select(next:number){
        setIndex(wrap(next));
        setZoom(false);
    }
    function navigate(event:KeyboardEvent<HTMLDivElement>){
        const columns=getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ').length;
        const keys:Record<string,number>={
            ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index-columns,ArrowDown:index+columns,
            Home:0,End:count-1,
        };
        if(typeof keys[event.key]!=='number')return;
        event.preventDefault();
        const next=wrap(keys[event.key]);
        select(next);
        tabs.current?.querySelectorAll('button')[next]?.focus();
    }
    function showPanel(next:number){
        select(next);
        panel.current?.focus({preventScroll:true});
        panel.current?.scrollIntoView({block:'start'});
    }
    return <section className="st-tour" id="worker-studio-tools" aria-labelledby="st-title">
        <div className="st-tour-heading">
            <h3 id="st-title">제작 스튜디오의 {count}가지 메뉴</h3>
            <FlowGuide key={tool.id} seed={studioScenes[tool.id]}/>
        </div>
        <p>메뉴를 고르면 교육용 화면과 함께 준비할 자료, 만드는 순서, 완성 후 확인할 점을 볼 수 있습니다.</p>
        <div className="st-tabs" ref={tabs} role="tablist" aria-label="제작 스튜디오 메뉴" onKeyDown={navigate}>
            {studioTools.map((item,i)=><button type="button" key={item.id} role="tab" id={'st-tab-'+item.id}
                tabIndex={index===i?0:-1} aria-selected={index===i} aria-controls="st-panel"
                onClick={()=>{
                    select(i);
                    if(panel.current&&panel.current.getBoundingClientRect().top>window.innerHeight*0.65)
                        panel.current.scrollIntoView({block:'start'});
                }}>
                <span aria-hidden="true">{number(i)}</span>{item.label}
            </button>)}
        </div>
        <div id="st-panel" ref={panel} className="st-panel" role="tabpanel" tabIndex={0} aria-labelledby={'st-tab-'+tool.id}>
            <div className="st-content">
                <h4>{tool.label}</h4>
                <p>{tool.example}</p>
                <figure>
                    <button type="button" aria-label={tool.label+' 예시 화면 확대'} aria-haspopup="dialog"
                        onClick={()=>{setViewing(true);dialog.current?.showModal();}}>
                        <StudioImage key={tool.id} tool={tool}/>
                        <span>화면 확대 <span aria-hidden="true">↗</span></span>
                    </button>
                </figure>
                <ol>{tool.steps.map(step=><li key={step}>{step}</li>)}</ol>
                <dl>
                    <dt>결과</dt><dd>{tool.result}</dd>
                    <dt>확인할 점</dt><dd>{tool.check}</dd>
                </dl>
            </div>
            <div className="st-move">
                <button type="button" onClick={()=>showPanel(index-1)}>← 이전</button>
                <button type="button" onClick={()=>tabs.current?.querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus()}>
                    메뉴로 ↑
                </button>
                <button type="button" onClick={()=>showPanel(index+1)}>다음 →</button>
            </div>
        </div>
        <dialog ref={dialog} aria-label="스튜디오 화면 확대 보기" onClose={()=>{setViewing(false);setZoom(false);}}
            onKeyDown={event=>{
                if(zoom||!['ArrowLeft','ArrowRight'].includes(event.key))return;
                event.preventDefault();
                select(index+(event.key==='ArrowLeft'?-1:1));
            }}>
            <div className="st-bar">
                <b aria-live="polite">{number(index)} / {count}　{tool.label}</b>
                <button type="button" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom?'화면에 맞추기':'원본 크기'}</button>
                <button type="button" onClick={()=>dialog.current?.close()}>닫기</button>
            </div>
            {viewing&&<div className={zoom?'st-view st-zoom':'st-view'} key={tool.id+zoom} tabIndex={0} aria-label={tool.label}>
                <StudioImage tool={tool}/>
            </div>}
            <div className="st-bar">
                <button type="button" onClick={()=>select(index-1)}>← 이전</button>
                <button type="button" onClick={()=>select(index+1)}>다음 →</button>
            </div>
        </dialog>
    </section>;
}
