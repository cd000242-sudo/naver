import {useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {flowPrompt,type FlowAspect,type FlowDuration} from '../../lib/flowGuide';
import './FlowGuide.css';

const example='창가에 놓인 흰 커피잔 위로 우유가 가늘게 떨어지며 커피 표면에 작은 소용돌이가 생긴다.';
const aspects=['9:16','16:9'] as const;
const durations=[4,6,8] as const;

function ClipIcon(){
    return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10 5H5a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-6"/>
        <path d="m17 13 5-3v9l-5-3M16 1c.5 3.5 1.5 4.5 5 5-3.5.5-4.5 1.5-5 5-.5-3.5-1.5-4.5-5-5 3.5-.5 4.5-1.5 5-5Z"/>
        <path d="m8 10 4 2.5L8 15v-5Z" strokeWidth="1.2" fill="currentColor"/>
    </svg>;
}

function CreditNote(){
    return <aside className="flow-credit">
        <strong>Veo 3.1 Lite · 720p</strong>
        <p>무료 계정은 하루 50크레딧을 받습니다. 영상 한 편에 10크레딧이 들어 이 모델만 쓰면 하루 최대 5회 생성할 수 있습니다.</p>
        <p>혼잡할 때는 생성이 제한될 수 있고 국내 무료 계정에는 워터마크가 표시됩니다.
            생성과 과금은 Google에서 처리하니 먼저 잔액과 차감량을 확인하세요.</p>
        <a href="https://support.google.com/flow/answer/16526234?hl=ko" target="_blank" rel="noopener noreferrer">크레딧 안내 ↗</a>
        <a href="https://support.google.com/flow/answer/16353333?co=GENIE.Platform%3DDesktop&hl=ko" target="_blank" rel="noopener noreferrer">시작 조건과 워터마크 ↗</a>
    </aside>;
}

export function FlowGuide({seed}:{seed?:string}){
    const id=useId();
    const dialog=useRef<HTMLDialogElement>(null);
    const pending=useRef(0);
    const [scene,setScene]=useState(seed?.trim().slice(0,800)||example);
    const [aspect,setAspect]=useState<FlowAspect>('9:16');
    const [duration,setDuration]=useState<FlowDuration>(6);
    const [status,setStatus]=useState<'ready'|'copying'|'copied'|'manual'>('ready');
    const prompt=flowPrompt(scene,aspect,duration);
    function resetStatus(){
        pending.current++;
        setStatus('ready');
    }
    async function copy(){
        if(!prompt||status==='copying')return;
        const token=++pending.current;
        setStatus('copying');
        try{
            await navigator.clipboard.writeText(prompt);
            if(token===pending.current)setStatus('copied');
        }catch{
            if(token===pending.current)setStatus('manual');
        }
    }
    const content=<dialog className="flow-guide" ref={dialog} aria-labelledby={id} onClose={resetStatus}>
        <header>
            <h2 id={id}>Google Flow로 영상 만들기</h2>
            <button type="button" className="flow-close" aria-label="닫기" onClick={()=>dialog.current?.close()}>
                <svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="m3 3 12 12M3 15 15 3"/>
                </svg>
            </button>
        </header>
        <div className="flow-fields">
            <label>어떤 장면을 만들까요?
                <textarea rows={3} maxLength={800} value={scene} placeholder="대상, 장소, 움직임을 적어 주세요."
                    onChange={e=>{setScene(e.currentTarget.value);resetStatus();}}/>
            </label>
            <div className="flow-options">
                <fieldset><legend>화면 비율</legend>
                    {aspects.map(a=><button key={a} type="button" aria-pressed={aspect===a}
                        onClick={()=>{setAspect(a);resetStatus();}}>{a==='9:16'?'쇼츠 9:16':'가로 16:9'}</button>)}
                </fieldset>
                <fieldset><legend>영상 길이</legend>
                    {durations.map(d=><button key={d} type="button" aria-pressed={duration===d}
                        onClick={()=>{setDuration(d);resetStatus();}}>{d+'초'}</button>)}
                </fieldset>
            </div>
            <p>장면과 촬영 지시를 복사하세요. Flow에서 Veo 3.1 Lite를 선택하고 같은 비율과 길이를 설정한 뒤 붙여 넣으세요.</p>
            <div className="flow-actions">
                <button type="button" disabled={!prompt||status==='copying'} onClick={copy}>프롬프트 복사</button>
                <a href="https://flow.google.com/" target="_blank" rel="noopener noreferrer">Google Flow 열기 <span aria-hidden="true">↗</span></a>
            </div>
            <div role="status">{status==='copied'?'복사했습니다. Google Flow에 붙여 넣으세요.':
                status==='manual'?'자동 복사가 차단됐습니다. 아래 내용을 직접 복사하세요.':!prompt?'만들 장면을 입력하세요.':''}</div>
            {status==='manual'&&<textarea aria-label="직접 복사할 영상 프롬프트" readOnly rows={4} autoFocus
                value={prompt} onFocus={e=>e.currentTarget.select()}/>}
            <CreditNote/>
        </div>
    </dialog>;
    return <>
        <button type="button" className="flow-trigger" aria-label="Google Flow로 영상 만들기" aria-haspopup="dialog"
            onClick={()=>dialog.current?.showModal()}>
            <ClipIcon/><span>Google Flow<span className="flow-long">로 영상 만들기</span></span>
        </button>
        {typeof document!=='undefined'&&document.body?createPortal(content,document.body):null}
    </>;
}
