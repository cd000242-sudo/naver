import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {courses,lessons,locate,readProgress,timeLabel,videoSource,type Lesson,type Selection} from '../lib/classroom.mjs';
import {EDITION,ebooks,type Ebook} from '../lib/classroomEbooks';
import PaidEbooks,{PAID_ANCHOR} from '../components/classroom/PaidEbooks';
import {paidBooks} from '../lib/paidEbooks';
import {ClassroomArt} from './ClassroomArt';
import './ClassroomMotion.css';
import './ClassroomPage.css';

const progressKey='leaderspro.classroom.done.v1';
const tabs=[['free','무료 강의'],['paid','유료 강의'],['ebooks','전자책']] as const;
const shapes={
    play:'M8 5v14l11-7Z',next:'M4 12h16m-7-7 7 7-7 7',
    link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    external:'M7 17 18 6M7 6h11v11',check:'m5 12 4 4 10-10',
    left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',close:'M6 6l12 12M18 6 6 18',
    clock:'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
    layers:'M2 7 12 2l10 5-10 5Zm0 5 10 5 10-5M2 17l10 5 10-5',
    pencil:'m4 16 12-12 4 4-12 12H4Zm9-9 4 4M4 20h16',
    book:'M12 6q-4-3-10-1v14q5-2 10 1 5-3 10-1V5q-6-2-10 1Zm0 0v14',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
    course:'m2 9 10-5 10 5-10 5Zm4 3v5q6 5 12 0v-5m4-3v7',
};
function Icon({name}:{name:keyof typeof shapes}){
    return <svg width="18" height="18" viewBox="0 0 24 24" fill={name==='play'?'currentColor':'none'}
        stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={shapes[name]}/>
    </svg>;
}
function Poster({lesson,small=false}:{lesson:Lesson;small?:boolean}){
    const [fallback,setFallback]=useState(0);
    const base='https://i.ytimg.com/vi/'+lesson.id+'/';
    return fallback===2?<span className="cr-no-picture">{lesson.title}</span>:
        <img alt="" src={base+(fallback?'hqdefault.jpg':small?'mqdefault.jpg':'maxresdefault.jpg')}
            referrerPolicy="no-referrer" loading={small?'lazy':'eager'} width="1280" height="720"
            onError={()=>setFallback(fallback+1)}/>;
}
type Pick=(lesson:Lesson)=>void;
type ListProps={selection:Selection;done:string[];pick:Pick};
function Share({id}:{id:string}){
    const [status,setStatus]=useState<'ready'|'ok'|'manual'>('ready');
    const url='https://leaderspro.kr/classroom?lesson='+id;
    useEffect(()=>{
        if(status!=='ok')return;
        const timeout=window.setTimeout(()=>setStatus('ready'),2200);
        return ()=>window.clearTimeout(timeout);
    },[status]);
    async function copy(){
        try{await navigator.clipboard.writeText(url);setStatus('ok');}
        catch{setStatus('manual');}
    }
    return <div className="cr-share">
        <button type="button" onClick={copy} aria-live="polite"><Icon name={status==='ok'?'check':'link'}/>{status==='ok'?'복사했어요':'링크 복사'}</button>
        {status==='manual'&&<input readOnly aria-label="강의 링크 직접 복사" value={url} autoFocus onFocus={e=>e.target.select()}/>}
    </div>;
}
function Resources({lesson}:{lesson:Lesson}){
    return <div className="cr-links">
        <a href={'https://www.youtube.com/watch?v='+lesson.id} target="_blank" rel="noopener noreferrer">YouTube에서 보기<Icon name="external"/></a>
        <Share key={lesson.id} id={lesson.id}/>
    </div>;
}

function Progress({count}:{count:number}){
    return <div className="cr-progress" aria-live="polite">
        <svg width="29" height="29" viewBox="0 0 32 32" fill="none" strokeWidth="4" aria-hidden="true">
            <circle cx="16" cy="16" r="13" stroke="#dfe6df"/>
            <circle cx="16" cy="16" r="13" stroke="currentColor" strokeLinecap="round" pathLength="100"
                strokeDasharray={100*count/lessons.length+' 100'} transform="rotate(-90 16 16)"/>
        </svg>
        <span>수강 완료</span><strong>{count}</strong> / {lessons.length}편
    </div>;
}

function Feature({selection,done,pick,browse}:ListProps & {browse:(id:string)=>void}){
    const {course,lesson,number}=selection;
    const index=courses.indexOf(course);
    const turn=(step:number)=>browse(courses[(index+step+courses.length)%courses.length].id);
    const again=done.includes(lesson.id);
    return <section className="cr-stage" aria-label="추천 강의" data-art={course.id}>
        <ClassroomArt key={course.id} course={course.id}/>
        <div className="cr-copy" key={lesson.id} aria-live="polite">
            <div className="cr-kicker"><span><Icon name="layers"/>{course.title}</span><i/>{number}화</div>
            <h2 className={lesson.cover.some(line=>line.length>13)?'cr-long':''}>
                {lesson.cover[0]} <em>{lesson.cover[1]}</em>
            </h2>
            <p>{lesson.goal}</p>
            <div className="cr-hero-actions">
                <button type="button" onClick={()=>pick(lesson)}
                    aria-label={(again?'다시 보기':'무료 강의 시작하기')+' · '+course.title+' '+number+'화 재생'}>
                    <Icon name="play"/>{again?'다시 보기':'무료 강의 시작하기'}
                </button>
                <span><Icon name="clock"/>{timeLabel(lesson.seconds)}</span>
            </div>
        </div>
        <div className="cr-pager">
            <span aria-label={courses.length+'개 과정 중 '+(index+1)+'번째'}><b>0{index+1}</b> / 0{courses.length}</span>
            <button type="button" onClick={()=>turn(-1)} aria-label="이전 과정"><Icon name="left"/></button>
            <button type="button" onClick={()=>turn(1)} aria-label="다음 과정"><Icon name="right"/></button>
        </div>
    </section>;
}

function Watch({selection,done,pick,close,complete,saved}:ListProps & {close:()=>void;complete:()=>void;saved:boolean}){
    const {lesson,course,number,next}=selection;
    const player=useRef<HTMLDivElement>(null);
    const completed=done.includes(lesson.id);
    const src=videoSource(lesson.id);
    useEffect(()=>{
        player.current?.focus({preventScroll:true});
        player.current?.scrollIntoView({block:'nearest'});
    },[lesson.id]);
    return <section className="cr-watch" aria-label="강의 시청">
        <div className="cr-screen" ref={player} tabIndex={-1}>
            {src&&<iframe src={src} key={lesson.id} title={course.title+' '+number+'화 · '+lesson.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"/>}
        </div>
        <div className="cr-study">
            <div className="cr-study-head">
                <b>{course.title} · {number}화</b>
                <button type="button" onClick={close}><Icon name="close"/>시청 닫기</button>
            </div>
            <h2 aria-live="polite">{lesson.title}</h2>
            <Resources lesson={lesson}/>
            <div className="cr-practice"><b><Icon name="pencil"/>오늘의 실습</b><p>{lesson.practice}</p></div>
            <div className="cr-study-actions">
                <button type="button" aria-pressed={completed} onClick={complete}><Icon name="check"/>수강 완료</button>
                {next&&<button type="button" onClick={()=>pick(next)} title={next.title}>다음 강의<Icon name="next"/></button>}
            </div>
            <small role="status">
                {!saved?'저장할 수 없어 현재 화면에만 표시됩니다.':
                    completed&&next?<span className="cr-next-title">다음은 ‘{next.title}’입니다.</span>:
                    '수강 기록은 이 브라우저에 저장됩니다.'}
            </small>
        </div>
    </section>;
}

function Catalog({selection,done,pick,playing,filter,choose}:ListProps & {playing:boolean;filter:string;choose:(value:string)=>void}){
    const groups=filter?courses.filter(c=>c.id===filter):courses;
    return <section className="cr-catalog" id="course-list" aria-label="강의 목록" tabIndex={-1}>
        <div className="cr-tools">
            <div className="cr-filters" role="group" aria-label="과정 선택">
                {[{id:'',title:'전체'},...courses].map(c=><button type="button" key={c.id}
                    aria-pressed={filter===c.id} aria-label={c.title} onClick={()=>choose(c.id)}>
                    {c.id==='basic'?<><span>블로그 </span>기초</>:c.id==='briefing'?<>AI 브리핑<span> 인용</span></>:c.title}
                </button>)}
            </div>
            <span aria-live="polite">총 <b>{groups.flatMap(c=>c.lessons).length}</b>편</span>
        </div>
        <div className="cr-grid" key={filter}>
            {groups.map(course=>course.lessons.map((lesson,n)=>{
                const selected=lesson.id===selection.lesson.id;
                const completed=done.includes(lesson.id);
                return <button key={lesson.id} type="button" onClick={()=>pick(lesson)}
                    className="cr-episode" aria-current={selected?'true':undefined}
                    aria-label={course.title+' '+(n+1)+'화 '+lesson.title+(completed?' · 수강 완료':'')+' 재생'}>
                    <span className="cr-thumb">
                        <Poster lesson={lesson} small={!selected}/>
                        <span className="cr-preview"><Icon name="play"/></span>
                        {completed&&<span className="cr-done"><Icon name="check"/>완료</span>}
                        <small>{timeLabel(lesson.seconds)}</small>
                    </span>
                    <span className="cr-caption" data-course={course.id}>
                        {playing&&selected?<span className="cr-watching"><Icon name="play"/>시청 중</span>:course.title}
                        <i/>{n+1}화
                    </span>
                    <strong>{lesson.title}</strong>
                </button>;
            }))}
        </div>
    </section>;
}

function Classes({selection,done,setDone}:{
    selection:Selection;done:string[];setDone:(value:string[])=>void;
}){
    const navigate=useNavigate();
    const {lesson,course}=selection;
    const [playingId,setPlaying]=useState('');
    const [filter,setFilter]=useState('');
    const [saved,setSaved]=useState(true);
    const playing=playingId===lesson.id;
    const stage=useRef<HTMLDivElement>(null);
    useEffect(()=>{
        if(!playing){
            setPlaying('');
            setFilter(value=>value===course.id?value:'');
        }
    },[playing,course.id]);
    function pick(item:Lesson){
        if(filter&&!courses.find(c=>c.id===filter)?.lessons.includes(item))setFilter('');
        if(item.id!==lesson.id)navigate('/classroom?lesson='+item.id);
        else if(playing){
            const screen=stage.current?.querySelector<HTMLDivElement>('.cr-screen');
            screen?.focus({preventScroll:true});
            screen?.scrollIntoView({block:'nearest'});
        }
        setPlaying(item.id);
    }
    function browse(id:string){
        setPlaying('');
        setFilter('');
        navigate('/classroom?course='+id);
    }
    function choose(id:string){
        setFilter(id);
        if(id&&!playing&&course.id!==id)navigate('/classroom?course='+id);
    }
    function close(){
        setPlaying('');
        requestAnimationFrame(()=>stage.current?.querySelector<HTMLButtonElement>('.cr-hero-actions button')?.focus({preventScroll:true}));
    }
    function complete(){
        const result=done.includes(lesson.id)?done.filter(id=>id!==lesson.id):[...done,lesson.id];
        setDone(result);
        try{localStorage.setItem(progressKey,JSON.stringify(result));setSaved(true);}
        catch{setSaved(false);}
    }
    const shared={selection,done,pick};
    return <>
        <div ref={stage}>
            {playing?<Watch {...shared} close={close} saved={saved} complete={complete}/>:<Feature {...shared} browse={browse}/>}
        </div>
        <Catalog {...shared} filter={filter} choose={choose} playing={playing}/>
        {!playing&&<section className="cr-exercise" aria-label="추천 강의 실습">
            <div><b><Icon name="pencil"/>{course.title} {selection.number}화 실습</b>
                <p>{lesson.practice}</p></div>
            <Resources lesson={lesson}/>
        </section>}
    </>;
}
function BookCard({book}:{book:Ebook}){
    const pdf=book.base+'.pdf',heading='cr-ebook-'+book.id,edition=book.edition??EDITION;
    return <article className="cr-ebook" aria-labelledby={heading}>
        <div className="cr-book-art">
            <a href={pdf} target="_blank" rel="noopener" aria-label={book.kind+' '+edition+' PDF 새 탭에서 읽기'}>
                <img src={book.base+'.jpg'} width="700" height="980" alt={book.title.join(' ')+' 표지'}/>
            </a>
        </div>
        <div className="cr-book-copy">
            <div className="cr-edition"><Icon name="book"/>{book.kind} <span>{edition}</span></div>
            <h2 id={heading}>{book.title[0]}<br/>{book.title[1]}</h2>
            <p>{book.intro}</p>
            <div className="cr-book-meta">{book.meta}</div>
            <div className="cr-book-actions">
                <a href={pdf} download={book.download}><Icon name="download"/>무료 PDF 다운로드</a>
                <a href={pdf} target="_blank" rel="noopener">바로 읽기<Icon name="external"/></a>
            </div>
            {book.extras.length>0&&<div className="cr-book-extras">
                {book.extras.map(x=><a key={x.href} href={x.href} download={x.download}><Icon name="download"/>{x.label}</a>)}
            </div>}
        </div>
    </article>;
}
function Books(){
    return <>
        <nav className="cr-shelves" aria-label="책 종류">
            <a href="#free-books">무료 책 {ebooks.length}권</a>
            <a href={'#'+PAID_ANCHOR}>실전 책 {paidBooks.length}권</a>
        </nav>
        <h2 className="cr-shelf-title" id="free-books">무료 책</h2>
        {ebooks.map(book=><BookCard key={book.id} book={book}/>)}
        <PaidEbooks/>
    </>;
}
function PaidCourses(){
    return <section className="cr-upcoming">
        <Icon name="course"/>
        <h2>유료 강의 준비 중</h2>
        <p>과정별 커리큘럼과 수강 방법은 강의가 준비되는 대로 공개합니다.</p>
        <p><b>올인원 1년 이상 이용권에는 강의가 포함돼 있습니다.</b></p>
        <Link to="/pricing">올인원 보러 가기 <Icon name="next"/></Link>
        <Link to="/classroom">무료 강의 보러 가기 <Icon name="next"/></Link>
    </section>;
}
export default function ClassroomPage(){
    const {search}=useLocation();
    const [done,setDone]=useState<string[]>(()=>{
        try{return readProgress(localStorage.getItem(progressKey));}catch{return [];}
    });
    // Freeze the landing recommendation so marking a lesson done never interrupts its player.
    const [firstUnfinished]=useState(()=>lessons.find(l=>!done.includes(l.id))?.id);
    const selection=locate(search||(!firstUnfinished?'':'?lesson='+firstUnfinished));
    const {tab}=selection;
    useEffect(()=>{
        const old=document.title;
        const title=tab==='ebooks'?'전자책':tab==='free'&&search.includes('lesson=')?selection.lesson.title:'';
        document.title=(title?title+' | ':'')+'강의실 | 리더스프로';
        return ()=>{document.title=old;};
    },[selection.lesson,tab,search]);
    return <div className="classroom">
        <header className="cr-head">
            <h1>강의실</h1>
            <nav aria-label="강의실 메뉴">{tabs.map(([id,label])=>
                <Link key={id} aria-current={tab===id?'page':undefined} to={id==='free'?'/classroom':'/classroom?tab='+id}>
                    {label}{id==='free'&&<span>{lessons.length}</span>}
                </Link>)}
            </nav>
            {tab==='free'&&<Progress count={done.length}/>}
        </header>
        {tab==='free'&&<Classes selection={selection} done={done} setDone={setDone}/>}
        {tab==='paid'&&<PaidCourses/>}
        {tab==='ebooks'&&<Books/>}
    </div>;
}
