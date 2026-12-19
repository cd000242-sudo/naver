import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {LdbOffer,LdbShowcase} from '../components/products/LdbOffer';
import {WorkerTour} from '../components/products/WorkerTour';
import {fetchSiteContent} from '../lib/siteOps';
import {applyStoreOverrides} from '../lib/productCatalog';

export default function LdbWorkerPage(){
    const [catalog,setCatalog]=useState(()=>applyStoreOverrides());
    useEffect(()=>{
        const old=document.title;
        document.title='LDB 워커 | 리더스프로 Chrome 확장 프로그램';
        let current=true;
        void fetchSiteContent().then(site=>{if(current&&site?.store?.products)setCatalog(applyStoreOverrides(site.store.products));});
        return ()=>{current=false;document.title=old;};
    },[]);
    return <main className="ldb-page">
        <div className="ldb-wrap">
            <Link className="ldb-back" to="/products#product-ldb-worker">← 전체 제품 소개</Link>
            <LdbShowcase detail/>
            <WorkerTour/>
            <LdbOffer detail catalog={catalog}/>
            <section className="ldb-help"><h2>사용 전에 확인하세요</h2>
                <p>PC의 Chrome에서 사용하는 확장 프로그램입니다. 사용하는 기능에 따라 블로그 앱 연결이나 외부 AI 로그인이 필요하고, 외부 서비스 비용이 발생할 수 있습니다.</p>
                <p>게시할 자료의 이용 권한과 개인 정보가 포함됐는지 확인하세요. 계정과 자료의 처리 방법은 <a href="/ldb-worker-privacy/">LDB 워커 개인정보처리방침</a>에서 확인할 수 있습니다.</p>
            </section>
        </div>
    </main>;
}
