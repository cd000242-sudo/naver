import { Link } from 'react-router-dom';
import { useSiteSession } from '../../lib/useSiteSession';

export default function TrialInvite() {
    const { leword, userId } = useSiteSession();
    if (leword && leword.userId === userId) return null;
    return <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center',background:'#eff9f3',color:'#1e4e3c',
        margin:'12px auto',maxWidth:1120,padding:'12px 16px',border:'1px solid #c2e2d1',borderRadius:14,wordBreak:'keep-all'}}>
        <Link to="/leword?trial=1" style={{background:'#096548',color:'#fff',padding:'12px 16px',fontSize:16,lineHeight:1.45,
            textDecoration:'none',fontWeight:750,borderRadius:10}}>LEWORD 30일 무료체험 →</Link>
        <span style={{fontSize:14,lineHeight:1.6}}>내 블로그 맞춤 추천과 순위 추적<br/>카드 등록과 자동결제 없이 웹에서 이용하세요.</span>
    </div>;
}
