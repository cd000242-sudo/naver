import type { Lane } from '../../../lib/dailyStrategy.mjs';
import { action,green,grid } from './styles';
export const lanes:Record<Lane,[string,string]>={
    live:['지금 쓸 글','월 검색량이 문서 수보다 많고 모바일 첫 화면에 최근 7일 글이 나온 검색어입니다. 제목을 비교해 공략할 질문을 고르세요.'],
    next:['미리 쓰기','24시간 안에 시작할 일정과 내일 관심이 이어질 후보를 구분했습니다. 출발 전에 공식 일정을 다시 확인하세요.'],
    personal:['내 블로그','최근 글에서 자주 다룬 주제와 실제 상위 10위 경험을 우선했습니다. 이미 쓴 주제와 추적 중인 검색어는 기존 글에서 확인하세요.'],
    money:['수익화','비교·예약·구매 의도가 있거나 광고 입찰가가 높은 후보입니다. 광고 입찰가와 실제 수익은 다릅니다.'],
    repair:['기존 글','이미 쓴 글과 추적 중인 검색어를 모았습니다. 첫 페이지에 가까운 글부터 부족한 답을 보완하세요.'],
    watch:['고수 동향','최근 7일 서로 다른 채널의 원문 제목에서 같은 주제를 찾았습니다. 실제 유입과 수익은 공개 자료로 알 수 없습니다.'],
};
export default function StrategyNav({active,counts,onPick}:{active:Lane;counts:Record<Lane,number>;onPick:(k:Lane)=>void}){
    return <nav aria-label="오늘의 블로그 전략" style={{display:'grid',gap:7,gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,126px),1fr))'}}>
        {(Object.keys(lanes) as Lane[]).map(k=><button type="button" key={k} aria-pressed={k===active} onClick={()=>onPick(k)}
            style={{...action,...grid,justifyItems:'start',gap:3,background:active===k?green:'#fff',color:active===k?'#fff':green,padding:'11px 14px'}}>
            <span>{lanes[k][0]}</span><b style={{fontSize:21,letterSpacing:'-.03em',fontVariantNumeric:'tabular-nums'}}>{counts[k]}</b>
        </button>)}
    </nav>;
}
