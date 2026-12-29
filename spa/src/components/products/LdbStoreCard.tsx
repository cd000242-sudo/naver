import {Link} from 'react-router-dom';
import {FOUNDER,useFounderSeats} from '../../lib/founderOffer';
import {PRODUCTS,won,type Product} from '../../lib/productCatalog';
import './LdbStoreCard.css';

const MAKES=['블로그 글로 쇼츠','쇼핑 쇼츠','카드뉴스','웹툰 영상','여행 쇼츠','스레드 글'];

/** LDB 워커 on /pricing: the real screen, what it makes, and which licence opens it (it is not sold on its own). */
export default function LdbStoreCard({catalog=PRODUCTS}:{catalog?:Product[]}){
    const seats=useFounderSeats();
    const bundle=catalog.find(product=>product.id==='all'&&product.bundle&&product.status==='on');
    const price=(term:'yearly'|'lifetime')=>{const value=bundle?.prices[term];return value&&Number.isSafeInteger(value)&&value>0?won(value):'';};
    const plans=[
        ...(seats.open?[{name:'100명 한정',price:won(FOUNDER.first),note:`다음 달부터 월 ${won(FOUNDER.monthly)}원 · 부가세 포함`}]:[]),
        {name:'올인원 1년',price:price('yearly'),note:'강의 · 시크릿 클래스까지 · 부가세 별도'},
        {name:'올인원 영구제',price:price('lifetime'),note:'한 번 결제로 계속 · 부가세 별도'},
    ].filter(plan=>plan.price);
    return <section className="lsc" id="ldb-worker" aria-labelledby="lsc-title">
        <Link className="lsc-shot" to="/ldb-worker" aria-label="LDB 워커 화면 자세히 보기">
            <img src="/images/ldb-worker/studio.jpg" width="1920" height="1290" loading="lazy" alt="쇼츠, 카드뉴스, 웹툰 등 열두 가지 제작 메뉴가 보이는 LDB 워커 스튜디오"/>
        </Link>
        <div className="lsc-body">
            <p className="lsc-brand"><img src="/images/ldb-worker.svg" width="36" height="36" alt=""/>LDB 워커 <span>크롬 확장 프로그램</span></p>
            <h2 id="lsc-title">글 한 편이 쇼츠와<br/>카드뉴스가 됩니다</h2>
            <ul className="lsc-makes" aria-label="만들 수 있는 것">{MAKES.map(item=><li key={item}>{item}</li>)}</ul>
            <Link className="lsc-more" to="/ldb-worker">실제 화면과 기능 보기 →</Link>
        </div>
        {plans.length>0&&<div className="lsc-plans">
            <h3>이 이용권에 들어 있습니다</h3>
            <ul>{plans.map(plan=><li key={plan.name}><b>{plan.name}</b><strong>{plan.price}<i>원</i></strong><span>{plan.note}</span></li>)}</ul>
            <p>1개월권과 무료 체험에는 들어 있지 않고, 워커만 따로 팔지는 않습니다.</p>
        </div>}
    </section>;
}
