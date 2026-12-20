import {useEffect,useRef,useState} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {courses,lessons,locate,readProgress,timeLabel,videoSource,type Lesson,type Selection} from '../lib/classroom.mjs';
import {FlowGuide} from '../components/products/FlowGuide';
import './ClassroomPage.css';

const progressKey='leaderspro.classroom.done.v1';
const tabs=[['free','무료 강의'],['paid','유료 강의'],['ebooks','전자책']] as const;
const shapes={
    play:'M8 5v14l11-7Z',next:'M4 12h16m-7-7 7 7-7 7',down:'m6 9 6 6 6-6',
    link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    external:'M7 17 18 6M7 6h11v11',check:'m5 12 4 4 10-10',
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
    return fallback===2?<span className="cr-no-picture">{lesson.title}</span>:
        <img alt="" src={base+(fallback?'hqdefault.jpg':small?'mqdefault.jpg':'maxresdefault.jpg')}
            referrerPolicy="no-referrer" loading={small?'lazy':'eager'} width="1280" height="720"
            onError={()=>setFallback(fallback+1)}/>;
}
type Pick=(lesson:Lesson)=>void;
type ListProps={selection:Selection;done:string[];pick:Pick};
function Curriculum({selection,done,pick}:ListProps){
    const [expanded,setExpanded]=useState(selection.course.id);
    useEffect(()=>{setExpanded(selection.course.id);},[selection.lesson.id,selection.course.id]);
    return <aside className="cr-index" id="course-list" tabIndex={-1} aria-label="과정별 무료 강의">
        <div className="cr-meter">
            <div><h2>강의 목록</h2><span aria-live="polite"><b>{done.length}</b> / {lessons.length}편 완료</span></div>
            <progress aria-label="전체 무료 강의 수강 완료" max={lessons.length} value={done.length}/>
        </div>
        {courses.map((course,i)=>{
            const open=expanded===course.id;
            return <div key={course.id} className="cr-group">
                <h3><button type="button" className="cr-course" aria-expanded={open} aria-controls={'cr-'+course.id}
                    onClick={()=>setExpanded(open?'':course.id)}>
                    <span>{String(i+1).padStart(2,'0')}</span>{course.title}
                    <small>{course.lessons.length}편</small><Icon name="down"/>
                </button></h3>
                <div hidden={!open} id={'cr-'+course.id}>
                    {course.lessons.map((lesson,n)=>{
                        const selected=selection.lesson.id===lesson.id;
                        const completed=done.includes(lesson.id);
                        return <button key={lesson.id} type="button" onClick={()=>pick(lesson)}
                            className="cr-episode" aria-current={selected?'true':undefined}
                            aria-label={course.title+' '+(n+1)+'화 '+lesson.title+(completed?' · 수강 완료':'')+' 재생'}>
                            <span data-done={completed}>{completed?<Icon name="check"/>:selected?<Icon name="play"/>:(n+1)+'화'}</span>
                            <span>{lesson.title}</span><small>{timeLabel(lesson.seconds)}</small>
                        </button>;
                    })}
                    {course.planned===5&&<p className="cr-soon">4·5화 공개 예정 <span>총 5화 구성</span></p>}
                </div>
            </div>;
        })}
    </aside>;
}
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
function Player({selection,playing,start}:{selection:Selection;playing:boolean;start:()=>void}){
    const {lesson,course,number}=selection;
    const screen=useRef<HTMLDivElement>(null);
    const name=course.title+' '+number+'화';
    const src=videoSource(lesson.id);
    useEffect(()=>{
        if(!playing)return;
        screen.current?.focus({preventScroll:true});
        screen.current?.scrollIntoView({block:'nearest'});
    },[playing,lesson.id]);
    return <>
        <div className="cr-screen" ref={screen} tabIndex={-1} role="region" aria-label={name+' 동영상'}>
            {playing&&src?<iframe src={src} key={lesson.id} title={name+' · '+lesson.title}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"/>:
                <button className="cr-poster" type="button" onClick={start} aria-label={name+' 재생'}>
                    <Poster key={lesson.id} lesson={lesson}/>
                    <span><Icon name="play"/>강의 재생</span><small>{timeLabel(lesson.seconds)}</small>
                </button>}
        </div>
        <div className="cr-video-meta">
            <strong>{course.title} <i/> {number}화</strong>
            <a href={'https://www.youtube.com/watch?v='+lesson.id} target="_blank" rel="noopener noreferrer">YouTube에서 보기<Icon name="external"/></a>
            <Share key={lesson.id} id={lesson.id}/>
        </div>
        <h2 className="cr-lesson-name" aria-live="polite">{lesson.title}</h2>
    </>;
}
function Classes({selection}:{selection:Selection}){
    const navigate=useNavigate();
    const {lesson,course,next}=selection;
    const [playing,setPlaying]=useState('');
    const [done,setDone]=useState<string[]>(()=>{
        try{return readProgress(localStorage.getItem(progressKey));}catch{return [];}
    });
    const [saved,setSaved]=useState(true);
    const completed=done.includes(lesson.id);
    const current=useRef<HTMLDivElement>(null);
    const pick=(item:Lesson)=>{
        if(item.id!==lesson.id)navigate('/classroom?lesson='+item.id);
        else if(playing===item.id){
            const player=current.current?.querySelector<HTMLDivElement>('.cr-screen');
            player?.focus({preventScroll:true});
            player?.scrollIntoView({block:'nearest'});
        }
        setPlaying(item.id);
    };
    function complete(){
        const result=completed?done.filter(id=>id!==lesson.id):[...done,lesson.id];
        setDone(result);
        try{localStorage.setItem(progressKey,JSON.stringify(result));setSaved(true);}
        catch{setSaved(false);}
    }
    return <>
        <div className="cr-view">
            <div className="cr-player" ref={current}>
                <Player selection={selection} playing={playing===lesson.id} start={()=>setPlaying(lesson.id)}/>
                <div className="cr-practice"><b><Icon name="pencil"/>오늘의 실습</b><p>{lesson.practice}</p></div>
                <div className="cr-complete">
                    <button type="button" aria-pressed={completed} onClick={complete}><Icon name="check"/>수강 완료</button>
                    <small role="status">{saved?'이 브라우저에 기록됩니다.':'저장할 수 없어 현재 화면에만 표시됩니다.'}</small>
                    {next&&<button type="button" onClick={()=>pick(next)} title={next.title}>다음 강의<Icon name="next"/></button>}
                </div>
            </div>
            <Curriculum selection={selection} done={done} pick={pick}/>
        </div>
        <section className="cr-related" aria-label="다른 무료 강의">
            <h2>다른 과정 둘러보기</h2>
            <div>{courses.filter(c=>c!==course).map(c=><button type="button" key={c.id}
                onClick={()=>pick(c.lessons[0])} aria-label={c.title+' 1화 재생'}>
                <span className="cr-thumb"><Poster small lesson={c.lessons[0]}/><small>{timeLabel(c.lessons[0].seconds)}</small></span>
                <strong>{c.title}<span>{c.lessons.length}편</span></strong>
                {c.lessons[0].title}
            </button>)}</div>
        </section>
    </>;
}
function ComingSoon({paid}:{paid:boolean}){
    return <section className="cr-upcoming">
        <Icon name={paid?'course':'book'}/>
        <h2>{paid?'유료 강의':'전자책'} 준비 중</h2>
        <p>{paid?'과정별 커리큘럼과 수강 방법은 강의가 준비되는 대로 공개합니다.':'전자책이 출간되면 이곳에서 책 소개와 목차를 확인할 수 있습니다.'}</p>
        <Link to="/classroom">무료 강의 보러 가기 <Icon name="next"/></Link>
    </section>;
}
export default function ClassroomPage(){
    const {search}=useLocation();
    const selection=locate(search);
    const {tab}=selection;
    useEffect(()=>{
        const old=document.title;
        document.title=(tab==='free'&&search.includes('lesson=')?selection.lesson.title+' | ':'')+'강의실 | 리더스프로';
        return ()=>{document.title=old;};
    },[selection.lesson,tab,search]);
    return <div className="classroom">
        <header className="cr-head">
            <h1>강의실</h1>
            <nav aria-label="강의실 메뉴">{tabs.map(([id,label])=>
                <Link key={id} aria-current={tab===id?'page':undefined} to={id==='free'?'/classroom':'/classroom?tab='+id}>
                    {label}{id==='free'&&<span>{lessons.length}</span>}
                </Link>)}
                {tab==='free'&&<a className="cr-jump" href="#course-list">목록<Icon name="down"/></a>}
            </nav>
            <FlowGuide/>
        </header>
        {tab==='free'?<Classes selection={selection}/>:<ComingSoon paid={tab==='paid'}/>}
    </div>;
}
