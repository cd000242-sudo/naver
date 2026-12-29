import {useState} from 'react';
import {Link} from 'react-router-dom';
import {PRODUCTS,TERMS,won,type Product} from '../../lib/productCatalog';
import {FOUNDER} from '../../lib/founderOffer';
import './LdbOffer.css';

const formats=[
    {name:'블로그 원고',heading:'같은 원피스, 벨트 하나로 달라지는 허리선',lines:['같은 위치에서 찍은 전신 사진 두 장을 놓습니다.','벨트가 있는 사진에서 허리선과 옷의 주름이 어떻게 바뀌는지 짚습니다.']},
    {name:'카드뉴스',heading:'원피스 한 벌로 만드는 두 가지 실루엣',lines:['첫 장에 두 착장을 나란히 보여 주세요.','다음 장은 허리선만 확대하고, 마지막 장에는 거울 앞에서 비교할 위치를 표시하세요.']},
    {name:'쇼츠',heading:'원피스를 갈아입은 걸까요?',lines:['첫 장면은 벨트 없이 전신을 보여 줍니다.','카메라를 그대로 두고 벨트를 매는 컷을 연결한 뒤 두 모습을 동시에 보여 주세요.']},
];
function WorkSample({detail}:{detail:boolean}){
    const [index,setIndex]=useState(-1);
    const picked=formats[index];
    const studio=<img src="/images/ldb-worker/studio.jpg" width="1920" height="1290" alt="쇼츠, 카드뉴스, 웹툰 등 제작 메뉴를 한눈에 보는 LDB 워커 스튜디오"/>;
    return <div className="ldb-sample">
        <div className="ldb-sample-label">사용 예시 <span>같은 소재, 세 가지 형식</span></div>
        <div className="ldb-switch" role="group" aria-label="예시 형식">
            <button type="button" aria-pressed={index<0} onClick={()=>setIndex(-1)}>실제 화면</button>
            {formats.map((f,i)=><button type="button" key={f.name} aria-pressed={index===i} onClick={()=>setIndex(i)}>{f.name}</button>)}
        </div>
        {picked?<div aria-live="polite" className="ldb-result">
            <b>{picked.heading}</b>
            {picked.lines.map(line=><p key={line}>{line}</p>)}
        </div>:detail?<a className="ldb-studio-link" href="#worker-studio-tools" aria-label="워커 스튜디오 기능 자세히 보기">{studio}</a>:
            <Link className="ldb-studio-link" to="/ldb-worker" aria-label="워커 스튜디오 화면 자세히 보기">{studio}</Link>}
    </div>;
}
export function LdbShowcase({detail=false}:{detail?:boolean}){
    const Heading=detail?'h1':'h2';
    return <section id="product-ldb-worker" className="ldb-show" aria-label="LDB 워커 소개">
        <div>
            <div className="ldb-brand"><img src="/images/ldb-worker.svg" width="44" height="44" alt=""/>LDB 워커 <span>Chrome 확장 프로그램</span></div>
            <Heading>글 한 편과 사진으로<br/>카드뉴스부터 쇼츠까지</Heading>
            <p>AI와 나눈 대화에서 원고와 사진을 모아 정리하고, 블로그 글을 인스타그램 카드뉴스와 캡션, 짧은 영상으로 바꿔 보세요.</p>
            <strong>올인원 1년 이상 이용권과 100명 한정에 포함</strong>
            {detail?<><a href="#worker-tour">기능별 화면 ↓</a> <a href="#worker-studio-tools">스튜디오 12종 ↓</a> <a href="#ldb-terms">요금표 ↓</a></>:<Link to="/ldb-worker">LDB 워커 자세히 보기 →</Link>}
        </div>
        <WorkSample detail={detail}/>
    </section>;
}

export function LdbOffer({catalog=PRODUCTS,detail=false}:{catalog?:Product[];detail?:boolean}){
    const bundle=catalog.find(p=>p.id==='all'&&p.bundle&&p.status==='on');
    return <section className="ldb-terms" id="ldb-terms" aria-label="LDB 워커 이용권과 요금">
        <div>
            <h3>LDB 워커 이용 조건</h3>
            <p>올인원 1년 이상 이용권과 100명 한정으로 사용할 수 있습니다. 체험권과 1개월 이용권에는 포함되지 않습니다.</p>
            {!detail&&<Link to="/ldb-worker">제품 소개 보기 →</Link>}
        </div>
        <div><table>
            <caption>올인원 이용권 요금 · 부가세 별도</caption>
            <thead><tr><th scope="col">이용 기간</th><th scope="col">워커</th><th scope="col">올인원 금액</th></tr></thead>
            <tbody>{TERMS.map(t=>{
                const included=t.id==='yearly'||t.id==='lifetime';
                const price=bundle?.prices[t.id];
                return <tr key={t.id}><th scope="row">{t.label}</th><td>{included?'포함':'미포함'}</td>
                    <td>{!included?'—':price&&Number.isSafeInteger(price)&&price>0?won(price)+'원':'판매가 확인 필요'}</td></tr>;
            })}<tr><th scope="row">100명 한정</th><td>포함</td><td>첫 결제 {won(FOUNDER.first)}원 · 이후 월 {won(FOUNDER.monthly)}원 (부가세 포함)</td></tr></tbody>
        </table>
        <small>워커 단독 가격은 별도로 공지되지 않았습니다.</small></div>
    </section>;
}
