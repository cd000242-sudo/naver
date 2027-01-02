import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { TrialState } from '../../lib/trialApi';
import PhoneVerifyForm from '../account/PhoneVerifyForm';
import { loadCommunitySession } from '../../lib/communitySession';
import { PHONE_PANEL_PATH } from '../../lib/accountModel.mjs';

export const box: CSSProperties = { background: 'white', border: '1px solid #d7e5de', borderRadius: 18, padding: 'clamp(16px,3vw,28px)', minWidth:0 };
export const action: CSSProperties = { display:'inline-flex', alignItems:'center', justifyContent:'center', border:'1px solid #087452',
    background:'#087452', color:'#fff', padding:'11px 16px', minHeight:44, borderRadius:10, fontSize:15, fontWeight:750,
    textDecoration:'none', cursor:'pointer',lineHeight:1.45,wordBreak:'keep-all',textAlign:'center' };
export const line:CSSProperties={...action,background:'white',color:'#1a4738',borderColor:'#cbded3'};
export const row: CSSProperties = {display:'flex', gap:9, flexWrap:'wrap', alignItems:'center'};
export const hint: CSSProperties = {margin:'8px 0',fontSize:14,lineHeight:1.65,color:'#506961',wordBreak:'keep-all'};
export const trialPrice='/pricing?product=leword&term=monthly';
const licensePhone=PHONE_PANEL_PATH+'&next='+encodeURIComponent('/leword?trial=1');
type Props={trial:TrialState;busy:boolean;onStart:()=>void;onReload:()=>void};
export default function TrialWelcome({trial,busy,onStart,onReload}:Props){
    const [phone,setPhone]=useState(false);
    const role=trial.state==='verify' ? loadCommunitySession()?.role : undefined;
    if(trial.state==='verify')return <section style={box}>
        <h2>휴대폰 인증 후 체험할 수 있어요</h2>
        <p style={hint}>휴대폰 번호당 한 번만 신청할 수 있어요. 인증을 마쳐도 시작 버튼을 누르기 전에는 기간이 차감되지 않습니다.</p>
        {role==='licensed'||role==='owner'?<Link style={action} to={licensePhone}>휴대폰 인증하기</Link>:
            phone?<PhoneVerifyForm licensePath={licensePhone} onCancel={()=>setPhone(false)} onVerified={onReload} onAlready={onReload}/>:
            <button type="button" onClick={()=>setPhone(true)} style={action}>휴대폰 인증하기</button>}
    </section>;
    if(trial.state==='expired'||trial.state==='used')return <section style={box}>
        <h2>{trial.state==='expired'?'30일 무료체험이 끝났어요':'이미 체험에 사용된 계정 또는 번호예요'}</h2>
        {trial.shown>0&&<p>체험 중 추천 목록에서 키워드 {trial.shown.toLocaleString('ko-KR')}건을 열어 봤습니다. 날짜와 목록이 다르면 같은 키워드가 포함될 수 있어요.</p>}
        <p style={hint}>자동으로 결제되는 금액은 없습니다. 이용권을 등록하면 같은 계정에서 블로그 기록을 이어 볼 수 있어요.</p>
        <div style={row}><Link style={action} to={trialPrice}>LEWORD 월 이용권 보기</Link><Link style={line} to="/briefing">무료 황금키워드 보기</Link></div>
    </section>;
    return <section style={{...box,overflow:'hidden',padding:0}}>
        <div style={{background:'linear-gradient(117deg,#0b382e,#0c5c47)',padding:'clamp(20px,4vw,40px)',color:'white'}}>
            <strong style={{letterSpacing:1,color:'#b9f9ca',fontSize:14}}>LEWORD · 웹 30일 무료체험</strong>
            <h1 style={{fontSize:'clamp(25px,4vw,38px)',fontWeight:850,letterSpacing:'-.05em',margin:'12px 0',lineHeight:1.3,color:'white'}}>내 블로그에 맞는 글감부터<br/>발행 후 검색 순위까지</h1>
            <p style={{lineHeight:1.65,margin:'0 0 18px',wordBreak:'keep-all'}}>공개 글에서 자주 다룬 주제를 찾고, 오늘 쓸 키워드와 제목을 최대 3개 추천해 드려요.</p>
            <button type="button" disabled={busy} onClick={onStart} style={{...action,color:'#113b2d',background:'#ffdc76',borderColor:'#ffdc76',padding:'14px 22px'}}>{busy?'확인 중…':'30일 무료로 시작하기'}</button>
            <p style={{margin:'10px 0 0',color:'#dbf8e9',fontSize:14}}>카드 등록 없음 · 자동결제 없음 · 휴대폰 번호당 1회</p>
        </div>
        <div style={{padding:'clamp(16px,3vw,28px)'}}>
            <strong>매일 한국 시간 자정에 새로 열려요</strong>
            <p style={hint}>황금키워드 20개 · 실검 틈새 10개 · 실시간 빈자리와 내일 유입 각 3개 · 글감, 애드센스, 제휴 각 5개 · 네이버 주제별 10개 · 키워드 분석 10회</p>
            <p style={hint}>목록별 최대 수량이며 확인된 후보가 적으면 그만큼만 보여드립니다. 블로그 1개를 연결해 검색어 10개까지 추적할 수 있어요. 체험에는 PC 앱, 확장 프로그램, 대량 다운로드가 포함되지 않습니다.</p>
            <p style={hint}>버튼을 누른 시점부터 30일간 이용할 수 있어요. 중복 체험을 막기 위해 탈퇴 후에도 계정과 휴대폰 번호의 해시값, 이용 기간을 체험 운영 종료 시까지 보관합니다. <Link to="/privacy">개인정보처리방침</Link></p>
        </div>
    </section>;
}
