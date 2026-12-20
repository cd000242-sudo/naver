import {Fragment,useRef,useState} from 'react';
import {tour,type TourStep} from '../../lib/workerTour';
import './WorkerTour.css';
import {StudioTour} from './StudioTour';

const num=(index:number)=>String(index+1).padStart(2,'0');
function Shot({step}:{step:TourStep}){
    return <img width={step.size[0]} height={step.size[1]} alt={step.alt}
        src={'/images/ldb-worker/'+step.id+'.jpg'} loading="lazy" decoding="async"/>;
}
export function WorkerTour(){
    const dialog=useRef<HTMLDialogElement>(null);
    const [active,setActive]=useState<number|null>(null);
    const [zoom,setZoom]=useState(false);
    function select(index:number){
        setActive((index+tour.length)%tour.length);
        setZoom(false);
    }
    const view=active===null?null:tour[active];
    return <section className="wt" id="worker-tour" aria-labelledby="worker-tour-title">
        <header>
            <span>화면으로 보는 사용법</span>
            <h2 id="worker-tour-title">원고 한 편이 블로그와 영상으로 이어지는 과정</h2>
            <p>버전 2.29.304의 공식 미리보기와 제품 교육용 화면입니다. 예시 글과 계정을 사용했습니다. 화면을 눌러 확대하고, 원본 크기 버튼으로 세부 내용을 확인하세요.</p>
        </header>
        <nav aria-label="LDB 워커 기능별 바로가기">
            {tour.map(({id,label},i)=><a key={id} href={'#worker-'+id}><span>{num(i)}</span>{label}</a>)}
        </nav>
        {tour.map((step,i)=><Fragment key={step.id}><article id={'worker-'+step.id} aria-labelledby={'worker-title-'+step.id}>
            <div>
                <span className="wt-label">{num(i)}　{step.label}</span>
                <h3 id={'worker-title-'+step.id}>{step.title}</h3>
                <p>{step.intro}</p>
                <ol>{step.steps.map(text=><li key={text}>{text}</li>)}</ol>
                <aside><b>확인할 점</b> {step.check}</aside>
            </div>
            <figure>
                <button type="button" onClick={()=>{select(i);dialog.current?.showModal();}} aria-haspopup="dialog"
                    aria-label={step.label+' 화면 확대'}>
                    <Shot step={step}/>
                    <span>{step.label} 화면 확대 <span aria-hidden="true">↗</span></span>
                </button>
            </figure>
        </article>{step.id==='studio'&&<StudioTour/>}</Fragment>)}
        <footer><a href="#worker-tour">↑ 기능 목차로</a><a href="#ldb-terms">이용 조건과 요금 ↓</a></footer>
        <dialog ref={dialog} onClose={()=>setActive(null)} aria-label="워커 화면 확대 보기" onKeyDown={e=>{
            if(zoom||active===null)return;
            if(e.key==='ArrowRight')select(active+1);
            if(e.key==='ArrowLeft')select(active-1);
        }}>
            {view&&active!==null&&<>
                <div className="wt-bar">
                    <b aria-live="polite">{num(active)} / {tour.length}　{view.label}</b>
                    <button type="button" onClick={()=>setZoom(!zoom)} aria-pressed={zoom}>{zoom?'화면에 맞추기':'원본 크기'}</button>
                    <button type="button" onClick={()=>dialog.current?.close()}>닫기</button>
                </div>
                <div className={zoom?'wt-view wt-zoom':'wt-view'} key={view.id+zoom} tabIndex={0} aria-label={view.label}>
                    <Shot step={view}/>
                </div>
                <div className="wt-bar">
                    <button type="button" onClick={()=>select(active-1)}>← 이전</button>
                    <button type="button" onClick={()=>select(active+1)}>다음 →</button>
                </div>
            </>}
        </dialog>
    </section>;
}
