import {Link,useLocation} from 'react-router-dom';
import {EDITION,ebooks,type Ebook} from '../../lib/classroomEbooks';
import {paidBooks} from '../../lib/paidEbooks';
import PaidEbooks,{PAID_ANCHOR} from './PaidEbooks';
import './PaidEbooks.css';

const paths={
    book:'M12 6q-4-3-10-1v14q5-2 10 1 5-3 10-1V5q-6-2-10 1Zm0 0v14',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
    external:'M7 17 18 6M7 6h11v11',
};
function Icon({name}:{name:keyof typeof paths}){
    return <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={paths[name]}/>
    </svg>;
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

export default function Books(){
    // Purchase and sign-in links already point to #paid. The default and legacy #free-books open the free shelf.
    const paid=useLocation().hash==='#'+PAID_ANCHOR;
    return <>
        <nav className="cr-shelves" aria-label="전자책 종류">
            <Link to="/classroom?tab=ebooks#free-books" aria-current={paid?undefined:'location'}>
                무료 전자책 <span>{ebooks.length}권</span>
            </Link>
            <Link to={'/classroom?tab=ebooks#'+PAID_ANCHOR} aria-current={paid?'location':undefined}>
                유료 전자책 <span>{paidBooks.length}권</span>
            </Link>
        </nav>
        {paid?<PaidEbooks/>:<section id="free-books" aria-label="무료 전자책">
            <div className="cr-book-grid">{ebooks.map(book=><BookCard key={book.id} book={book}/>)}</div>
        </section>}
    </>;
}
