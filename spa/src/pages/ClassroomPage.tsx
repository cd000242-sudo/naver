import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {courses,findEpisodes,lessons,locate,readProgress,timeLabel,videoSource,type Lesson,type Selection} from '../lib/classroom.mjs';
import {EDITION,ebooks,type Ebook} from '../lib/classroomEbooks';
import PaidEbooks,{PAID_ANCHOR} from '../components/classroom/PaidEbooks';
import {paidBooks} from '../lib/paidEbooks';
import {ClassroomArt} from './ClassroomArt';
import {CoverPaint,LessonCover} from '../components/classroom/LessonCover';
import './ClassroomMotion.css';
import './ClassroomPage.css';

const progressKey='leaderspro.classroom.done.v1';
const tabs=[['free','무료 강의'],['paid','유료 강의'],['ebooks','전자책']] as const;
const shapes={
    search:'M17 17l5 5M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z',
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
    return fallback===2?null:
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
        <span>수강 완료</span>
        <span className="cr-track" aria-hidden="true"><i style={{width:100*count/lessons.length+'%'}}/></span>
        <strong>{count}</strong> / {lessons.length}편
    </div>;
}

function Feature({selection,done,pick,browse}:ListProps & {browse:(id:string)=>void}){
    const {course,lesson,number}=selection;
    const index=courses.indexOf(course);
    const turn=(step:number)=>browse(courses[(index+step+courses.length)%courses.length].id);
    const action=done.includes(lesson.id)?'다시 보기':done.length?'이어서 학습하기':'무료 강의 시작하기';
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
                    aria-label={action+' · '+course.title+' '+number+'화 재생'}>
                    <Icon name="play"/>{action}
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
    const [search,setSearch]=useState('');
    const results=findEpisodes(filter,search);
    const field=useRef<HTMLInputElement>(null);
    function reset(){
        setSearch('');
        choose('');
        field.current?.focus();
    }
    return <section className="cr-catalog" id="course-list" aria-label="강의 목록" tabIndex={-1}>
        <CoverPaint/>
        <div className="cr-tools">
            <div className="cr-search">
                <Icon name="search"/>
                <input type="search" aria-label="강의 검색" placeholder="강의 검색" ref={field}
                    value={search} onChange={e=>setSearch(e.target.value)}/>
                {search&&<button type="button" aria-label="검색어 지우기" onClick={()=>{setSearch('');field.current?.focus();}}>
                    <Icon name="close"/>
                </button>}
            </div>
            <div className="cr-filters" role="group" aria-label="과정 선택">
                {[{id:'',title:'전체'},...courses].map(c=><button type="button" key={c.id}
                    aria-pressed={filter===c.id} aria-label={c.title} onClick={()=>choose(c.id)}>
                    {c.id==='basic'?<><span>블로그 </span>기초</>:c.id==='briefing'?<>AI 브리핑<span> 인용</span></>:c.title}
                    {!c.id&&<b>{lessons.length}</b>}
                </button>)}
            </div>
        </div>
        <div className="cr-result" role="status">{search.trim()&&'검색 결과 '+results.length+'편'}</div>
        {results.length===0&&<div className="cr-empty">
            <strong>조건에 맞는 강의가 없습니다.</strong>
            <button type="button" onClick={reset}>전체 강의 보기</button>
        </div>}
        <ul className="cr-grid" key={filter}>
            {results.map(({course,lesson,number})=>{
                const selected=lesson.id===selection.lesson.id;
                const completed=done.includes(lesson.id);
                return <li key={lesson.id} data-course={course.id}>
                    <button type="button" onClick={()=>pick(lesson)}
                    className="cr-episode" aria-current={selected?'true':undefined}
                    aria-label={course.title+' '+number+'화 '+lesson.title+(completed?' · 수강 완료':'')+' 재생 · '+timeLabel(lesson.seconds)}>
                    <span className="cr-thumb">
                        <LessonCover id={lesson.id}/>
                        <Poster lesson={lesson} small={!selected}/>
                        <span className="cr-preview"><Icon name="play"/></span>
                        {completed&&<span className="cr-done"><Icon name="check"/>완료</span>}
                        <small><Icon name="play"/>{timeLabel(lesson.seconds)}</small>
                    </span>
                    <span className="cr-card-copy">
                        <span className="cr-caption">
                            {course.title}<i/>{number}화
                            {playing&&selected&&<span className="cr-watching">시청 중</span>}
                        </span>
                        <strong>{lesson.title}</strong>
                    </span>
                    </button>
                </li>;
            })}
        </ul>
    </section>;
}

function lessonPath(id:string,filter:string){
    return '/classroom?lesson='+id+(filter?'&course='+filter:'');
}
function Classes({selection,done,setDone}:{
    selection:Selection;done:string[];setDone:(value:string[])=>void;
}){
    const navigate=useNavigate();
    const {lesson,course}=selection;
    const [playingId,setPlaying]=useState('');
    const {search}=useLocation();
    // Browsing the list during playback must not navigate or scroll away from the list.
    const [watchFilter,setWatchFilter]=useState<string|null>(null);
    const playing=playingId===lesson.id;
    const routeFilter=new URLSearchParams(search).get('course')===course.id?course.id:'';
    const courseId=(playing?watchFilter:null)??routeFilter;
    const filteredCourse=courses.find(c=>c.id===courseId);
    const filter=filteredCourse?.id??'';
    const [saved,setSaved]=useState(true);
    const stage=useRef<HTMLDivElement>(null);
    // Returning through browser history must never restart a previously open video.
    useEffect(()=>{if(!playing){setPlaying('');setWatchFilter(null);}},[playing]);
    function pick(item:Lesson){
        if(item.id!==lesson.id){
            setWatchFilter(null);
            navigate(lessonPath(item.id,filteredCourse?.lessons.includes(item)?filter:''));
        }
        else if(playing){
            const screen=stage.current?.querySelector<HTMLDivElement>('.cr-screen');
            screen?.focus({preventScroll:true});
            screen?.scrollIntoView({block:'nearest'});
        }
        setPlaying(item.id);
    }
    function browse(id:string){
        setPlaying('');
        navigate(id?'/classroom?course='+id:'/classroom');
    }
    function choose(id:string){
        if(id===filter)return;
        if(playing)setWatchFilter(id);
        else browse(id);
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
        <div className="cr-book-grid">{ebooks.map(book=><BookCard key={book.id} book={book}/>)}</div>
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
                    {label}
                </Link>)}
            </nav>
            {tab==='free'&&<Progress count={done.length}/>}
        </header>
        {tab==='free'&&<Classes selection={selection} done={done} setDone={setDone}/>}
        {tab==='paid'&&<PaidCourses/>}
        {tab==='ebooks'&&<Books/>}
    </div>;
}
