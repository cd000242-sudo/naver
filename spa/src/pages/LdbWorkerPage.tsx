import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {LdbOffer,LdbShowcase} from '../components/products/LdbOffer';
import {fetchSiteContent} from '../lib/siteOps';
import {applyStoreOverrides} from '../lib/productCatalog';

const tasks=[
    ['대화에서 원고 정리','AI 대화에서 사용할 글과 이미지를 모으고 문단 순서를 살펴보세요. 블로그 앱과 연결해 원고를 이어서 편집할 수 있습니다.'],
    ['사진으로 카드뉴스 구성','소개할 장면을 고른 뒤 카드마다 하나씩 핵심 내용을 담고, 인스타그램 게시물에 함께 쓸 캡션을 만듭니다.'],
    ['블로그 글을 쇼츠로','글의 첫 질문과 답을 짧은 장면으로 나눕니다. 사진과 내용이 맞는지 점검하고 영상으로 만드세요.'],
];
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
            <section className="ldb-work" aria-label="작업 순서">
                {tasks.map(([title,body],n)=><div key={title}><span>0{n+1}</span><h2>{title}</h2><p>{body}</p></div>)}
            </section>
            <LdbOffer detail catalog={catalog}/>
            <section className="ldb-help"><h2>사용 전에 확인하세요</h2>
                <p>PC의 Chrome에서 사용하는 확장 프로그램입니다. 사용하는 기능에 따라 블로그 앱 연결이나 외부 AI 로그인이 필요하고, 외부 서비스 비용이 발생할 수 있습니다.</p>
                <p>게시할 자료의 이용 권한과 개인 정보가 포함됐는지 확인하세요. 계정과 자료의 처리 방법은 <a href="/ldb-worker-privacy/">LDB 워커 개인정보처리방침</a>에서 확인할 수 있습니다.</p>
            </section>
        </div>
    </main>;
}
