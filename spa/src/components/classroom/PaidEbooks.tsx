import {useCallback,useEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import LicenseRegister from '../auth/LicenseRegister';
import {COMMUNITY_SESSION_EVENT,loadCommunitySession} from '../../lib/communitySession';
import {loadShelf,type Shelf,type ShelfBook} from '../../lib/ebookShelf';
import {EDITION} from '../../lib/classroomEbooks';
import {paidBooks,type PaidBook} from '../../lib/paidEbooks';
import {loginPath,signupPath} from '../../lib/siteAuthModel.mjs';
import {PaidFileRow} from './PaidFileRow';
import '../../styles/light-page.css';
import '../auth/auth.css';
import './PaidEbooks.css';

export const PAID_ANCHOR='paid';
const HERE='/classroom?tab=ebooks#'+PAID_ANCHOR;

/** What stands between this visitor and the books: log in, wait, or register the code that was bought. */
function Access({shelf,reload}:{shelf:Shelf|null;reload:()=>void}){
    if(!shelf)return <p className="pe-access" role="status">볼 수 있는 책을 확인하고 있습니다…</p>;
    if(shelf.kind==='guest')return <div className="pe-access">
        <p><b>사신 분은 로그인하면 바로 열립니다.</b> 처음이시면 회원가입을 하고, 메일로 받은 코드를 한 번만 등록하세요.</p>
        <div><Link className="is-main" to={loginPath(HERE)}>로그인</Link><Link to={signupPath(HERE)}>회원가입</Link></div>
    </div>;
    if(shelf.kind==='error')return <div className="pe-access" role="alert">
        <p>{shelf.message}</p>
        <div><button type="button" className="is-main" onClick={reload}>다시 확인하기</button></div>
    </div>;
    const closed=shelf.books.filter((book):book is Extract<ShelfBook,{open:false}>=>!book.open);
    if(closed.length===0)return <p className="pe-access is-open" role="status"><b>모두 열렸습니다.</b> 아래에서 바로 읽거나 내려받으세요.</p>;
    // A plain "not bought" needs no reason line; a trial, an ended licence or an old login does.
    const reason=closed.find(book=>book.code!=='NO_LICENSE')?.message;
    return <div className="pe-access">
        {reason&&<p role="status">{reason}</p>}
        <details>
            <summary>메일로 받은 코드 등록하기</summary>
            <div className="lp pe-register"><LicenseRegister onRegistered={reload}/></div>
        </details>
    </div>;
}

function PaidBookCard({book,state}:{book:PaidBook;state?:ShelfBook}){
    const heading='pe-book-'+book.id,preview=book.base+'-preview.pdf';
    return <article className="cr-ebook pe-book" aria-labelledby={heading}>
        <div className="cr-book-art">
            <a href={preview} target="_blank" rel="noopener" aria-label={book.kind+' 맛보기 새 탭에서 읽기'}>
                <img src={book.base+'.jpg'} width="700" height="980" loading="lazy" alt={book.title.join(' ')+' 표지'}/>
            </a>
        </div>
        <div className="cr-book-copy">
            <div className="cr-edition">{book.kind} <span>{EDITION}</span></div>
            <h2 id={heading}>{book.title[0]}<br/>{book.title[1]}</h2>
            {state?.open?<>
                <ul className="pe-files">{book.chapters.map(file=><PaidFileRow key={file.file} file={file} bookKey={state.key}/>)}</ul>
                <h3>함께 드리는 파일</h3>
                <ul className="pe-files">{book.extras.map(file=><PaidFileRow key={file.file} file={file} bookKey={state.key}/>)}</ul>
                <p className="pe-hint">휴대폰에서 안 열리면 크롬이나 사파리로 이 화면을 다시 열어 주세요.</p>
            </>:<>
                <p>{book.intro}</p>
                <div className="cr-book-meta">{book.meta}</div>
                <div className="cr-book-actions">
                    <Link className="pe-buy" to="/pricing#ebooks">구매하기</Link>
                    <a href={preview} target="_blank" rel="noopener">맛보기 6쪽 읽기</a>
                </div>
                {book.chapters.length>1&&<details className="pe-contents">
                    <summary>{book.chapters.length}화 차례 보기</summary>
                    <ol>{book.chapters.map(file=><li key={file.file}>{file.label}</li>)}</ol>
                </details>}
            </>}
        </div>
    </article>;
}

/** The paid books of the "전자책" tab. Who may read them is the server's answer; this screen only shows it. */
export default function PaidEbooks(){
    const [shelf,setShelf]=useState<Shelf|null>(()=>loadCommunitySession()?null:{kind:'guest'});
    const section=useRef<HTMLElement>(null);
    const asked=useRef(0);
    const {hash}=useLocation();
    const load=useCallback(()=>{
        const turn=++asked.current;
        if(!loadCommunitySession()){setShelf({kind:'guest'});return;}
        setShelf(null);
        void loadShelf().then(next=>{if(turn===asked.current)setShelf(next);});
    },[]);
    // Another tab or the menu may log in or out while this page is open. The profile refresh fires the same event,
    // so ask again only when the account itself changed.
    useEffect(()=>{
        let who=loadCommunitySession()?.communityToken||'';
        load();
        const onSession=()=>{
            const now=loadCommunitySession()?.communityToken||'';
            if(now!==who){who=now;load();}
        };
        window.addEventListener(COMMUNITY_SESSION_EVENT,onSession);
        return ()=>{asked.current++;window.removeEventListener(COMMUNITY_SESSION_EVENT,onSession);};
    },[load]);
    useEffect(()=>{
        // ScrollToTop moves the page to the top on arrival, so this waits for it.
        if(hash!=='#'+PAID_ANCHOR)return;
        const timer=window.setTimeout(()=>section.current?.scrollIntoView({block:'start'}),120);
        return ()=>window.clearTimeout(timer);
    },[hash]);
    const books=shelf?.kind==='ready'?shelf.books:[];
    return <section id={PAID_ANCHOR} className="pe" ref={section} aria-labelledby="pe-title">
        <header>
            <h2 id="pe-title">실전 책</h2>
            <p>책을 사신 분과 올인원을 사신 분이 보는 책입니다. 올인원은 1개월권부터 두 권 모두 열립니다(무료 체험 기간 제외).</p>
        </header>
        <Access shelf={shelf} reload={load}/>
        <div className="cr-book-grid">
            {paidBooks.map(book=><PaidBookCard key={book.id} book={book} state={books.find(item=>item.id===book.id)}/>)}
        </div>
    </section>;
}
