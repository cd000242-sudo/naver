import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {courses,findEpisodes,lessons,locate,readProgress,timeLabel,videoSource,type Lesson,type Selection} from '../lib/classroom.mjs';
import Books from '../components/classroom/Books';
import {ClassroomArt} from './ClassroomArt';
import {CoverPaint,LessonCover} from '../components/classroom/LessonCover';
import {trackClassroom} from '../lib/classroomTracking';
import './ClassroomMotion.css';
import './ClassroomPage.css';
import './ClassroomJourney.css';

const progressKey='leaderspro.classroom.done.v1';
const recentKey='leaderspro.classroom.recent.v1';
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
    return fallback===2?<LessonCover id={lesson.id}/>:
        <img alt="" src={base+(fallback?'hqdefault.jpg':'maxresdefault.jpg')}
            referrerPolicy="no-referrer" loading={small?'lazy':'eager'} width="1280" height="720"
            onLoad={e=>{if(e.currentTarget.naturalWidth<=120)setFallback(fallback+1);}}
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

function LessonPreview({lesson,pick,tile=false}:{lesson:Lesson;pick:Pick;tile?:boolean}){
    const dialog=useRef<HTMLDialogElement>(null);
    const id='cr-example-'+(tile?'tile-':'hero-')+lesson.id;
    const [open,setOpen]=useState(false);
    useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
    return <>
        <button className={tile?'cr-result-action':'cr-example-action'} type="button" aria-haspopup="dialog"
            aria-label={tile?lesson.outcome+' · 실습 예시 보기':'실습 미리보기'}
            onClick={()=>setOpen(true)}>
            {tile?<><Icon name="pencil"/>{lesson.outcome}<Icon name="right"/></>:<><Icon name="book"/>실습 미리보기</>}
        </button>
        {(!tile||open)&&<dialog ref={dialog} className="cr-example" aria-labelledby={id} onClose={()=>setOpen(false)}
            onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
            <div>
                <div className="cr-example-head">
                    <span><Icon name="pencil"/>실습 미리보기</span>
                    <button type="button" aria-label="미리보기 닫기" onClick={()=>dialog.current?.close()}><Icon name="close"/></button>
                </div>
                <h3 id={id}>{lesson.example[0]}</h3>
                <p>{lesson.example[1]}</p>
                <div className="cr-practice"><b><Icon name="check"/>내 블로그에 적용하기</b><p>{lesson.practice}</p></div>
                <button type="button" className="cr-example-start" onClick={()=>{dialog.current?.close();pick(lesson);}}>
                    <Icon name="play"/>강의 보기 <span>{timeLabel(lesson.seconds)}</span>
                </button>
                <div className="cr-example-name">{lesson.title}</div>
                <Resources lesson={lesson}/>
            </div>
        </dialog>}
    </>;
}

const entryLessons:Record<string,string>={
    basic:'pS6nxY-vTuk',briefing:'2B05Tl9kXSU',prompt:'r3d28xK1GEA',homefeed:'Th7vBIzIUes',
};
function GoalPicks({pick,done}:PickProps){
    return <aside className="cr-goals" aria-label="목표별 추천 강의">
        <h2>지금 어떤 고민이 있으세요?</h2>
        <div>{courses.map(course=>{
            const entry=course.lessons.find(item=>item.id===entryLessons[course.id])??course.lessons[0];
            const lesson=done.includes(entry.id)?course.lessons.find(item=>!done.includes(item.id))??entry:entry;
            return <button key={lesson.id} type="button" data-course={course.id} data-lesson-offer={lesson.id} onClick={()=>pick(lesson)}
                aria-label={lesson.outcome+' · '+course.title+' '+(course.lessons.indexOf(lesson)+1)+'화 재생 · '+timeLabel(lesson.seconds)}>
                <span className="cr-goal-icon"><Icon name={done.includes(lesson.id)?'check':'play'}/></span>
                <span className="cr-goal-copy">
                    <strong>{lesson.outcome}</strong>
                    <small>{course.title}<i/>{timeLabel(lesson.seconds)}</small>
                </span>
                <Icon name="right"/>
            </button>;
        })}</div>
    </aside>;
}
type PickProps={pick:Pick;done:string[]};

function Feature({selection,done,pick,browse,recent}:ListProps & {browse:(id:string)=>void;recent:boolean}){
    const {course,lesson,number}=selection;
    const index=courses.indexOf(course);
    const turn=(step:number)=>browse(courses[(index+step+courses.length)%courses.length].id);
    const action=done.includes(lesson.id)?'다시 보기':recent?'최근 강의 열기':done.length?'이어서 학습하기':'무료로 보기';
    return <div className="cr-discover">
        <section className="cr-stage" aria-label="추천 강의" data-art={course.id}>
            <ClassroomArt key={course.id} course={course.id}/>
            <div className="cr-copy" key={lesson.id} aria-live="polite">
                <div className="cr-kicker">
                    <span><Icon name="layers"/>{course.title} {number}화</span>
                    <i/>{timeLabel(lesson.seconds)}
                    {recent&&<b>최근 본 강의</b>}
                </div>
                <h2 className={lesson.cover.some(line=>line.length>13)?'cr-long':''}>
                    {lesson.cover[0]} <em>{lesson.cover[1]}</em>
                </h2>
                <p>{lesson.goal}</p>
                <div className="cr-hero-actions">
                    <button type="button" onClick={()=>pick(lesson)} data-lesson-offer={lesson.id}
                        aria-label={action+' · '+course.title+' '+number+'화 재생'}>
                        <Icon name="play"/>{action}
                    </button>
                    <LessonPreview lesson={lesson} pick={pick}/>
                </div>
            </div>
            <div className="cr-pager">
                <span aria-label={courses.length+'개 과정 중 '+(index+1)+'번째'}><b>0{index+1}</b> / 0{courses.length}</span>
                <button type="button" onClick={()=>turn(-1)} aria-label="이전 과정"><Icon name="left"/></button>
                <button type="button" onClick={()=>turn(1)} aria-label="다음 과정"><Icon name="right"/></button>
            </div>
        </section>
        <GoalPicks pick={pick} done={done}/>
    </div>;
}
function Watch({selection,done,pick,close,complete,saved}:ListProps & {close:()=>void;complete:()=>void;saved:boolean}){
    const {lesson,course,number}=selection;
    const next=selection.next??lessons.find(item=>item.id!==lesson.id&&!done.includes(item.id));
    const upcoming=next&&locate('?lesson='+next.id);
    const player=useRef<HTMLDivElement>(null);
    const completed=done.includes(lesson.id);
    const src=videoSource(lesson.id);
    useEffect(()=>{
        player.current?.focus({preventScroll:true});
        player.current?.scrollIntoView({block:'nearest'});
    },[lesson.id]);
    return <section className="cr-watch" aria-label="강의 시청">
        <div className="cr-screen" ref={player} tabIndex={-1}>
            {src&&<iframe src={src+'&enablejsapi=1&origin='+encodeURIComponent(window.location.origin)} data-lesson-frame={lesson.id}
                id={'classroom-video-'+lesson.id} key={lesson.id} title={course.title+' '+number+'화 · '+lesson.title}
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
                <button type="button" aria-pressed={completed} onClick={complete}><Icon name="check"/>{completed?'수강 완료됨':'수강 완료'}</button>
                {next&&<button type="button" onClick={()=>pick(next)} title={next.title}>{selection.next?'다음 강의':'남은 강의'}<Icon name="next"/></button>}
            </div>
            <small role="status">
                {!saved?'저장할 수 없어 현재 화면에만 표시됩니다.':done.length===lessons.length?'모든 강의를 완료했습니다.':'수강 기록은 이 브라우저에 저장됩니다.'}
            </small>
            {upcoming&&next&&<div className="cr-up-next">
                <span>{selection.next?'다음':'남은 강의'} · {upcoming.course.title} {upcoming.number}화 · {timeLabel(next.seconds)}</span>
                <strong>{next.title}</strong>
            </div>}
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
                    <button type="button" onClick={()=>pick(lesson)} data-lesson-offer={lesson.id}
                    className="cr-episode" aria-current={selected?'true':undefined}
                    aria-label={course.title+' '+number+'화 '+lesson.title+(completed?' · 수강 완료':'')+' 재생 · '+timeLabel(lesson.seconds)}>
                    <span className="cr-thumb">
                        <Poster lesson={lesson} small={!selected}/>
                    </span>
                    <span className="cr-card-copy">
                        <span className="cr-caption">
                            {course.title}<i/>{number}화
                            {playing&&selected?<span className="cr-watching">시청 중</span>:
                                completed&&<span className="cr-done"><Icon name="check"/>완료</span>}
                            <small><Icon name="play"/>{timeLabel(lesson.seconds)}</small>
                        </span>
                        <strong>{lesson.title}</strong>
                    </span>
                    </button>
                    <LessonPreview lesson={lesson} tile pick={pick}/>
                </li>;
            })}
        </ul>
    </section>;
}

function lessonPath(id:string,filter:string){
    return '/classroom?lesson='+id+(filter?'&course='+filter:'');
}
function useRecommendation(search:string,done:string[]){
    const [last,setLast]=useState(()=>{
        try{return localStorage.getItem(recentKey);}
        catch{return null;}
    });
    const params=new URLSearchParams(search);
    const direct=params.has('lesson')||params.has('course');
    const pending=lessons.filter(item=>!done.includes(item.id));
    const recent=pending.find(item=>item.id===last);
    const series=courses.find(course=>course.lessons.some(item=>item.id===last))?.lessons??[];
    const nextInSeries=series.slice(series.findIndex(item=>item.id===last)+1).find(item=>!done.includes(item.id));
    const suggestion=recent??nextInSeries??pending[0];
    const selection=locate(direct||!suggestion?search:'?lesson='+suggestion.id);
    return {selection,recent:!direct&&!!recent,setLast,params};
}
function Classes({done,setDone}:{
    done:string[];setDone:(value:string[])=>void;
}){
    const navigate=useNavigate();
    const {search}=useLocation();
    const {selection,recent,setLast,params}=useRecommendation(search,done);
    const {lesson,course}=selection;
    const [playingId,setPlaying]=useState('');
    // Browsing the list during playback must not navigate or scroll away from the list.
    const [watchFilter,setWatchFilter]=useState<string|null>(null);
    // Playback is tied to an explicit lesson. Browser history alone must never autoplay.
    const playing=playingId===lesson.id&&params.get('lesson')===playingId;
    const routeFilter=params.get('course')===course.id?course.id:'';
    const courseId=(playing?watchFilter:null)??routeFilter;
    const filteredCourse=courses.find(c=>c.id===courseId);
    const filter=filteredCourse?.id??'';
    const [saved,setSaved]=useState(true);
    const stage=useRef<HTMLDivElement>(null);
    // Returning through browser history must never restart a previously open video.
    useEffect(()=>{if(!playing){setPlaying('');setWatchFilter(null);}},[playing]);
    function pick(item:Lesson){
        if(item.id!==params.get('lesson')){
            setWatchFilter(null);
            navigate(lessonPath(item.id,filteredCourse?.lessons.includes(item)?filter:''));
        }
        else if(playing){
            const screen=stage.current?.querySelector<HTMLDivElement>('.cr-screen');
            screen?.focus({preventScroll:true});
            screen?.scrollIntoView({block:'nearest'});
        }
        setPlaying(item.id);
        setLast(item.id);
        try{localStorage.setItem(recentKey,item.id);}
        catch{setSaved(false);}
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
        <div className="cr-lead" ref={stage}>
            {playing?<Watch {...shared} close={close} saved={saved} complete={complete}/>:<Feature {...shared} browse={browse} recent={recent}/>}
        </div>
        <Catalog {...shared} filter={filter} choose={choose} playing={playing}/>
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
    const root=useRef<HTMLDivElement>(null);
    useEffect(()=>root.current?trackClassroom(root.current):undefined,[]);
    const {search}=useLocation();
    const [done,setDone]=useState<string[]>(()=>{
        try{return readProgress(localStorage.getItem(progressKey));}catch{return [];}
    });
    const selection=locate(search);
    const {tab}=selection;
    useEffect(()=>{
        const old=document.title;
        const title=tab==='ebooks'?'전자책':tab==='free'&&search.includes('lesson=')?selection.lesson.title:'';
        document.title=(title?title+' | ':'')+'강의실 | 리더스프로';
        return ()=>{document.title=old;};
    },[selection.lesson,tab,search]);
    return <div className="classroom" ref={root}>
        <header className="cr-head">
            <h1>강의실</h1>
            <nav aria-label="강의실 메뉴">{tabs.map(([id,label])=>
                <Link key={id} aria-current={tab===id?'page':undefined} to={id==='free'?'/classroom':'/classroom?tab='+id}>
                    {label}
                </Link>)}
            </nav>
            {tab==='free'&&<Progress count={done.length}/>}
        </header>
        {tab==='free'&&<Classes done={done} setDone={setDone}/>}
        {tab==='free'&&<small className="cr-measure-note">강의 개선을 위해 강의 노출과 시청 구간, 마지막 재생 위치를 방문별로 집계합니다. 계정 정보는 함께 보내지 않습니다.</small>}
        {tab==='paid'&&<PaidCourses/>}
        {tab==='ebooks'&&<Books/>}
    </div>;
}
