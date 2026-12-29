import {useEffect,useRef,useState} from 'react';
import {Link,useLocation} from 'react-router-dom';
import {PRODUCTS,ebookProducts,productCardAmount,won,type Product} from '../../lib/productCatalog';
import EbookPayDialog from './EbookPayDialog';
import './EbookOffer.css';

/** The two paid books on /pricing: price first, one line about the book, then buy or read the free pages. */
export default function EbookOffer({catalog=PRODUCTS}:{catalog?:Product[]}){
    const books=ebookProducts(catalog);
    const [picked,setPicked]=useState<Product|null>(null);
    const section=useRef<HTMLElement>(null);
    const {hash}=useLocation();
    useEffect(()=>{
        // ScrollToTop moves the page to the top on arrival, so this waits for it.
        if(hash!=='#ebooks')return;
        const timer=window.setTimeout(()=>section.current?.scrollIntoView({block:'start'}),120);
        return ()=>window.clearTimeout(timer);
    },[hash]);
    if(books.length===0)return null;
    return <section className="eb" id="ebooks" ref={section} aria-labelledby="eb-title">
        <header>
            <h2 id="eb-title">유료 전자책</h2>
            <p>한 번 사면 계속 볼 수 있습니다. <b>올인원을 쓰고 계시면 사지 않으셔도 됩니다.</b> <Link to="/classroom?tab=ebooks#paid">강의실에서 바로 열립니다</Link>(무료 체험 기간 제외).</p>
        </header>
        <div className="eb-grid">{books.map(book=><article key={book.id}>
            <img src={book.image} width="700" height="980" loading="lazy" alt={book.name+' 표지'}/>
            <div>
                <h3>{book.name.replace(/^전자책 /,'')}</h3>
                <p className="eb-price"><b>{won(book.prices.lifetime||0)}</b>원</p>
                <p className="eb-tax">카드 {won(productCardAmount(book,'lifetime'))}원 (부가세 포함)</p>
                <p className="eb-line">{book.tagline}</p>
                <div className="eb-actions">
                    <button type="button" onClick={()=>setPicked(book)} aria-label={book.name+' 구매하기'}>구매하기</button>
                    {book.detail&&<a href={book.detail} target="_blank" rel="noopener" aria-label={book.name+' 맛보기 읽기'}>맛보기</a>}
                </div>
            </div>
        </article>)}</div>
        {picked&&<EbookPayDialog book={picked} close={()=>setPicked(null)}/>}
    </section>;
}
