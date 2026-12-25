import {StoryPhotos} from './StoryPhotos';
import {reviewedPhotos} from '../../lib/reviewedPhotos';
import {useEffect,useId,useRef,useState} from 'react';
import './LeadernamGuide.css';

const sections=['소재 선택','글쓰기 예시','발행 루틴'];
const questions=[
    '이미 알려진 내용 중 독자가 굳이 다시 읽을 필요가 없는 부분은?',
    '다른 글이 놓친 조건이나 전후 장면은?',
    '같은 사실을 두고도 의견이 갈릴 선택은?',
    '사진이나 영상에서만 확인할 수 있는 작은 차이는?',
    '독자가 내 상황에 대입하면 오늘 무엇을 바꿀 수 있을까?',
];
const criteria=[
    ['실제 홈판 노출 사례',20],['최근 반응 증가',15],['새로운 발견',20],
    ['의견이 갈리는 지점',15],['사진과 영상 확보 가능성',15],
    ['독자에게 주는 실용 정보',10],['후속 글로 확장할 가능성',5],
] as const;
const routine=[
    ['07:00','전날 홈판 상위 글을 읽고 제목이 던진 질문을 한 줄로 적습니다.'],
    ['08:00','같은 분야에서 공감이나 댓글이 늘어난 후보를 최대 10개 추립니다.'],
    ['09:00','관련 글 5~10개와 최초 발표, 방송 본편 등 원자료를 대조합니다.'],
    ['10:00','여러 글이 지나친 대목에서 독자 질문 하나와 사진 한 장을 고릅니다.'],
    ['11:00','첫 글을 발행하고 제목과 썸네일, 발행 시각을 기록합니다.'],
    ['15:00','새로운 사실이 확인됐는지 살피고 다음 소재를 고릅니다.'],
    ['19:00~22:00','근거가 충분한 글만 추가로 발행하고 기존 글의 유입을 확인합니다.'],
];

function Selection(){
    return <>
        <h4>카드는 이렇게 쓰세요</h4>
        <ol className="lng-steps">
            <li><b>각도를 고르세요.</b> 맨 위 회색 글은 다른 블로그가 이미 쓴 이야기입니다. 그대로 쓰지 말고, 그 아래에서 아직 덜 나온 쪽을 하나만 고릅니다.</li>
            <li><b>제목을 고르세요.</b> 마음에 드는 말이 따로 있으면 ‘눈에 걸리는 말’을 눌러 무슨 사실인지 보고 직접 바꿔도 됩니다.</li>
            <li><b>작성 지시문 복사</b>를 누르고 검색이 되는 AI에 붙여 넣으세요. 올리기 전에는 제목의 숫자와 첫 사진 두 가지를 꼭 맞춰 봅니다.</li>
        </ol>
        <h4>카드에 각도가 없을 때는 직접 찾으세요</h4>
        <p>오늘은 <strong>이미 뜬 글을 읽고도 풀리지 않는 질문 한 가지</strong>를 찾아보세요. 그 질문에 답할 원문과 사진이 있으면 제목을 정하기가 한결 쉽습니다.</p>
        <ol className="lng-steps">
            <li><b>분야별 추천</b>에서 평소 내 독자가 찾는 주제를 고르세요. 전체 추천 순서와 내 블로그에 맞는 순서는 다를 수 있습니다.</li>
            <li><b>실제 홈판 제목과 비교</b>에서 날짜와 원문을 여세요. 같은 소재라면 이미 다룬 내용을 표시하고, 분야가 다르면 제목이 어떤 질문을 남겼는지만 살핍니다.</li>
            <li><b>반응 증가</b>는 같은 글의 두 관측 시각과 증가량을 함께 보세요. 공감 수만으로 홈판 노출이나 클릭 이유를 알 수는 없습니다.</li>
        </ol>
        <h4>원문을 읽으며 던질 다섯 가지 질문</h4>
        <ol className="lng-questions">{questions.map(q=><li key={q}>{q}</li>)}</ol>
        <h4>한 편을 고르는 편집 기준</h4>
        <p>저는 100점 중 80점 이상인 후보를 먼저 검토합니다. 네이버의 공식 배점이나 노출 확률과는 무관한 개인 기준입니다.</p>
        <dl className="lng-points">{criteria.map(([name,score])=>
            <div key={name}><dt>{name}</dt><dd>{score}점</dd></div>)}</dl>
        <p className="lng-fine">확인하지 못한 항목은 ‘미확인’으로 남겨 두세요. 근거가 빠진 채로 만점으로 환산하지 않습니다. 핵심 사실이나 사진 출처가 불분명하면 점수가 높아도 발행을 미룹니다.</p>
    </>;
}

function Examples(){
    const outfit=reviewedPhotos.find(r=>r.source==='https://blog.naver.com/boksilrabbit/224512958877');
    return <>
        <p>관심을 모은 인물에 독자가 직접 확인할 수 있는 단서 하나를 더합니다.</p>
        <div className="lng-headlines">
            <span>흔한 제목</span>
            <p>고현정 겨울 코트와 운동화 코디</p>
            <span>사진을 대조한 뒤 고른 제목</span>
            <strong>{outfit?.headline}</strong>
        </div>
        <p><a href="https://blog.naver.com/boksilrabbit/224512958877" target="_blank" rel="noreferrer">코트와 운동화를 다룬 원문 보기 ↗</a></p>
        {outfit&&<StoryPhotos feature={outfit}/>}
        <h4>제목에서 꺼낸 이야기를 사진으로 이어 가세요</h4>
        <ul>
            <li><b>썸네일</b>은 인물과 코트, 운동화가 함께 보이는 실제 전신 컷을 고릅니다. 직접 촬영했거나 사용 허락을 받은 사진을 쓰세요.</li>
            <li><b>첫 문단 예시</b>　“고현정의 코트 차림에서 운동화가 먼저 눈에 들어왔어요. 발목 쪽을 보면 아가일 스타킹에도 운동화와 닮은 노란색이 보입니다.”</li>
            <li><b>본문</b>에는 전신 컷과 발목의 색이 잘 보이는 장면을 차례로 배치합니다. 스타일리스트의 의도는 단정하지 마세요.</li>
            <li><b>마무리</b>에는 내 옷장에서 신발과 같은 색을 한 군데 더 넣을 수 있는지 제안합니다. 다음 글에서는 양말과 가방으로 같은 옷의 느낌을 바꿔 보세요.</li>
        </ul>
        <h4>나는 솔로라면 무엇을 볼까요?</h4>
        <p>같은 기수와 회차에서 첫인상 선택, 대화, 인터뷰를 시간순으로 적어 보세요. 누가 누구에게 무엇을 물었는지 확인하고, 이름이 달라졌다면 어느 대화가 그사이에 있었는지 짚어 주세요. 편집된 표정만으로 속마음을 지어내지 않습니다.</p>
        <p className="lng-tip"><b>발행 전</b>　추천 카드에서 제목 두 개를 비교하고 하나를 선택한 뒤 <b>작성 지시문 복사</b>를 누르세요. 글쓰기 프롬프트에 붙여 넣고 확인한 장면과 출처를 덧붙입니다. 제목의 질문에 첫 문단이 실제로 답하는지 마지막으로 읽어 보세요.</p>
    </>;
}

const dailyKey='leaderspro:homefeed:leadernam-checks:v1';
const hour=3600000;

export function guideDay(now=Date.now()){
    return new Date(now+9*hour).toISOString().slice(0,10);
}

export function restoreChecks(raw:string|null,day:string):number[]{
    if(!raw)return [];
    try{
        const saved=JSON.parse(raw);
        if(saved?.day!==day||!Array.isArray(saved.checks))return [];
        return routine.map((_,i)=>i).filter(i=>saved.checks.includes(i));
    }catch{
        // Ignore broken local data. Saving the next choice will replace it.
        return [];
    }
}

function readToday(){
    const day=guideDay();
    if(typeof window==='undefined')return {day,checks:[] as number[],local:true};
    try{
        return {day,checks:restoreChecks(window.localStorage.getItem(dailyKey),day),local:true};
    }catch{
        return {day,checks:[] as number[],local:false};
    }
}

function Checklist(){
    const [today,setToday]=useState(readToday);
    useEffect(()=>{
        function refresh(){
            if(today.day!==guideDay())setToday(readToday());
        }
        function sync(event:StorageEvent){
            if(event.key===dailyKey||event.key===null)setToday(readToday());
        }
        // Timers may sleep in a background tab. Also check the date when it wakes.
        const midnight=Date.parse(today.day+'T00:00:00+09:00')+24*hour;
        const timer=window.setTimeout(refresh,Math.max(0,midnight-Date.now())+100);
        document.addEventListener('visibilitychange',refresh);
        window.addEventListener('storage',sync);
        return ()=>{
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange',refresh);
            window.removeEventListener('storage',sync);
        };
    },[today.day]);
    function change(i?:number){
        const day=guideDay();
        const prev=today.day===day?today.checks:[];
        const checks=i===undefined?[]:prev.includes(i)?prev.filter(n=>n!==i):[...prev,i];
        try{
            if(checks.length)window.localStorage.setItem(dailyKey,JSON.stringify({day,checks}));
            else window.localStorage.removeItem(dailyKey);
            setToday({day,checks,local:true});
        }catch{
            setToday({day,checks,local:false});
        }
    }
    return <>
        <div className="lng-row">
            <strong role="status">{today.day.replace(/-/g,'.')} KST · {today.checks.length}/{routine.length} 완료</strong>
            <button type="button" disabled={!today.checks.length} onClick={()=>change()}>오늘 체크 초기화</button>
        </div>
        <p className="lng-fine" role="status">{today.local?
            '이 브라우저에 날짜와 체크한 항목만 저장합니다. 한국 시간 자정에 새 목록으로 바뀝니다.':
            '저장할 수 없어 이 화면에서만 체크를 유지합니다. 새로고침하면 변경 내용이 사라질 수 있습니다.'}</p>
        <div className="lng-time" role="group" aria-label="오늘 발행 루틴">
            {routine.map(([time,task],i)=><label key={time}>
                <input type="checkbox" checked={today.checks.includes(i)} onChange={()=>change(i)}/>
                <b>{time}</b><span>{task}</span>
            </label>)}
        </div>
    </>;
}

const mix=[
    ['숨은 스타일링',40,'숨은 스타일링을 짚는 글'],['착장 비교',25,'하객룩·공항 패션·사복 비교'],
    ['대체 상품',20,'따라 입기 좋은 대체 상품'],['연예 소식과 패션',15,'새로 화제가 된 연예 소식과 패션'],
] as const;
const total=(counts:number[])=>counts.reduce((sum,n)=>sum+n,0);

export function nextTopic(counts:number[]){
    if(counts.length!==mix.length||counts.some(n=>!Number.isInteger(n)||n<0))return null;
    const n=total(counts);
    if(!n||n>10)return null;
    const gaps=mix.map(([,share],i)=>share*(n+1)-100*counts[i]);
    return mix[gaps.indexOf(Math.max(...gaps))][0];
}

function MixTracker(){
    const [counts,setCounts]=useState(()=>mix.map(()=>0));
    const n=total(counts),suggestion=nextTopic(counts);
    return <>
        <ul>{mix.map(([label,share,description])=>
            <li key={label}>{description} {share/5}편 · {share}%</li>)}</ul>
        <details className="lng-mix">
            <summary>최근 10편으로 다음 글 정하기</summary>
            <p className="lng-fine">최근 글을 각 한 분야에만 세어 최대 10편까지 입력하세요. 편수는 이 화면에서만 사용합니다.</p>
            {mix.map(([label,share],i)=><label key={label} className="lng-row">
                <span>{label} · 목표 {share}%</span>
                <select aria-label={label+' 발행 편수'} value={counts[i]} onChange={e=>{
                    const value=Number(e.target.value);
                    setCounts(current=>current.map((c,j)=>i===j?value:c));
                }}>
                    {Array.from({length:11-n+counts[i]},(_,j)=><option key={j} value={j}>{j}편</option>)}
                </select>
            </label>)}
            <div className="lng-row">
                <strong>입력 {n}/10편</strong>
                <button type="button" disabled={!n} onClick={()=>setCounts(mix.map(()=>0))}>편수 초기화</button>
            </div>
            <div role="status">{suggestion?
                <>다음 한 편은 <b>‘{suggestion}’</b>을 시도해 보세요. 한 편을 더 쓸 때 목표 편수와 차이가 가장 큰 분야입니다.</>:
                '편수를 입력하면 위 예시 비중에 맞춰 다음 글의 분야를 제안합니다.'}</div>
        </details>
    </>;
}

function Routine(){
    return <>
        <p>하루 두 편까지 준비하는 날의 예시입니다. 발행 시각은 내 독자의 활동 시간에 맞춰 실험해 보세요.</p>
        <Checklist/>
        <h4>같은 독자가 다음 글도 읽을 수 있게</h4>
        <p>예를 들어 연예 패션 블로그에 20편을 쓴다면 이런 비중으로 시작할 수 있습니다.</p>
        <MixTracker/>
        <h4>반응이 좋았던 이유는 다음 글에서 검증하세요</h4>
        <p>발행 후 같은 시간이 지난 글끼리 홈판 유입, 검색 유입, 재방문과 댓글 질문을 비교하세요. 확인 가능한 지표만 기록하고, 비슷한 주제에서 제목이나 썸네일 중 한 가지를 바꿔 다시 살핍니다. 여러 번 나온 질문이 후속 글의 출발점입니다.</p>
    </>;
}

const contents=[Selection,Examples,Routine];

export function LeadernamGuide(){
    const id=useId();
    const opener=useRef<HTMLButtonElement>(null);
    const dialog=useRef<HTMLDialogElement>(null);
    const body=useRef<HTMLDivElement>(null);
    const title=useRef<HTMLHeadingElement>(null);
    function open(){
        if(!dialog.current||dialog.current.open)return;
        dialog.current.showModal();
        if(body.current)body.current.scrollTop=0;
        title.current?.focus({preventScroll:true});
    }
    function jump(i:number){
        const heading=document.getElementById(id+'-'+i);
        heading?.focus({preventScroll:true});
        heading?.scrollIntoView({block:'start'});
    }
    return <>
        <button className="lng-open" type="button" ref={opener} aria-haspopup="dialog" aria-controls={id} onClick={open}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/>
            </svg>
            리더남 활용법 보기
        </button>
        <dialog ref={dialog} id={id} className="lng-guide" aria-labelledby={id+'-title'}
            onClose={event=>{if(event.target===event.currentTarget)opener.current?.focus({preventScroll:true});}}>
            <header>
                <h2 tabIndex={-1} ref={title} id={id+'-title'}>리더남 활용법</h2>
                <button type="button" aria-label="활용법 닫기" onClick={()=>dialog.current?.close()}>
                    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m3 3 12 12M3 15 15 3"/></svg>
                </button>
            </header>
            <nav aria-label="활용법 목차">
                {sections.map((text,i)=><button key={text} type="button" aria-controls={id+'-'+i} onClick={()=>jump(i)}>{text}</button>)}
            </nav>
            <div className="lng-body" ref={body} tabIndex={0} role="region" aria-label="활용법 본문">
                {contents.map((Content,i)=><section key={sections[i]}>
                    <h3 tabIndex={-1} id={id+'-'+i}><span aria-hidden="true">0{i+1}</span>{sections[i]}</h3>
                    <Content/>
                </section>)}
            </div>
        </dialog>
    </>;
}
