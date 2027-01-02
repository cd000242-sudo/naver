import {dayKey,type StrategyRow} from '../../../lib/dailyStrategy.mjs';
import {small} from './styles';
export default function Interest({item,now}:{item:StrategyRow;now:number}){
    const d=item.demand;
    if(!d||d.day!==dayKey(now))return null;
    const facts=[d.shown&&d.shown>=3?'추천받은 회원 '+d.shown+'명 이상':'',
        d.copies&&d.copies>=3?'작성 안내 복사 '+d.copies+'명 이상':''].filter(Boolean);
    if(!facts.length)return null;
    return <div style={{...small,padding:'9px 12px',borderRadius:8,background:'#fff6df',color:'#724410'}}>
        <strong>오늘 · {facts.join(' · ')}</strong><br/>체험·맞춤 목록의 집계입니다. 실제 발행 수는 알 수 없습니다.
    </div>;
}
