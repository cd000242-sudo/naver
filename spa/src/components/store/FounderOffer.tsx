import {useState} from 'react';
import {FOUNDER,useFounderSeats} from '../../lib/founderOffer';
import {won} from '../../lib/productCatalog';
import FounderPayDialog from './FounderPayDialog';
import './FounderOffer.css';

const INCLUDED=['Better Life Naver','Leadernam Orbit','LEWORD','LDB 워커','유료 전자책 2권'];

/** The 100-seat offer on /pricing: what is paid today, what is paid every month, what is in it, one button. */
export default function FounderOffer(){
    const seats=useFounderSeats();
    const [open,setOpen]=useState(false);
    return <section className="fo" id="all100" aria-labelledby="fo-title">
        <div className="fo-what">
            <p className="fo-flag">{seats.open?FOUNDER.seats+'명 한정':'마감'}{seats.open&&seats.left!==null&&<b>남은 자리 {seats.left}</b>}</p>
            <h2 id="fo-title">올인원, 첫 결제 뒤에는<br/>월 {won(FOUNDER.monthly)}원</h2>
            <ul>{INCLUDED.map(item=><li key={item}>{item}</li>)}</ul>
        </div>
        <div className="fo-pay">
            <dl>
                <div><dt>오늘 <span>프로그램 개발비 · 첫 달 이용료 포함</span></dt><dd>{won(FOUNDER.first)}<i>원</i></dd></div>
                <div><dt>다음 달부터 <span>월 구독료 · 30일마다</span></dt><dd>{won(FOUNDER.monthly)}<i>원</i></dd></div>
            </dl>
            <button type="button" disabled={!seats.open} onClick={()=>setOpen(true)}>{seats.open?'100명 한정으로 시작하기':'100명이 모두 찼습니다'}</button>
            <p>부가세 포함 · 카드 정기결제 · 언제든 해지</p>
        </div>
        {open&&<FounderPayDialog close={()=>setOpen(false)}/>}
    </section>;
}
