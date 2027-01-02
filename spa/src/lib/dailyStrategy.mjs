import { memberBucket } from './goldenDiversity.mjs';
import { recommendForBlog, trialInSeason } from './trialRecommendations.mjs';

const HOUR=3600000,DAY=24*HOUR;
const list=x=>Array.isArray(x)?x:[];
const norm=s=>typeof s==='string'?s.normalize('NFKC').replace(/\s+/gu,'').toLowerCase():'';
const fresh=(at,now,ttl)=>Number.isFinite(at)&&at<=now&&now-at<ttl;
const positive=n=>Number.isSafeInteger(n)&&n>0;
export const dayKey=now=>new Date(now+9*HOUR).toISOString().slice(0,10);
export function strategyWindow(starts,now){
    const diff=(starts-now)/HOUR;
    return diff>0&&diff<=24 ? diff<=6?6:diff<=12?12:24 : null;
}
export function cleanStrategyUrl(value){
    if(typeof value!=='string'||value.length>480||/[\s\\]/.test(value))return null;
    try {
        const u=new URL(value);
        if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||
            /(?:\.local|\.localhost|^[\d.]+|\.)$/i.test(u.hostname))return null;
        if([...u.searchParams.keys()].some(k=>!/^(id|no|aid|oid|articleId|articleNo|idxno|idx|docId|dirId|d1id|blogId|logNo)$/i.test(k)))return null;
        return u.origin+u.pathname+u.search;
    }catch{return null;}
}
export function sanitizeEvidence(item,now){
    const {titles,at,seatAt,week,blogCount,trend,...rest}=item;
    const hasTrend=Number.isFinite(trend?.recentChangePct)&&fresh(Date.parse(trend?.asOf+'T00:00:00+09:00'),now,14*DAY);
    return {...rest,...(fresh(at,now,DAY)?{at,titles}:{}),...(fresh(seatAt,now,2*DAY)?{week,blogCount,seatAt}:{}),
        ...(hasTrend?{trend}:{})};
}
const golden=r=>positive(r.searchVolume)&&r.searchVolume>=100&&positive(r.documentCount)&&r.searchVolume>r.documentCount;
const hasSeat=r=>positive(r.week)&&(r.blogCount==null||r.week<=r.blogCount);
const falling=r=>r.trend?.recentChangePct<=-20;
const intent=r=>/구매|가격|보험료|요금|비용|환불|견적|할인|가입|교체|구독|쿠폰|렌탈|최저가|예매|예약|렌터카|신청|수수료|이자|비교|구입/.test(r.keyword);
function group(r,commercial){
    const ratio=r.searchVolume/r.documentCount;
    const purchase=commercial&&(intent(r)||r.affiliate===true);
    const growing=r.trend?.recentChangePct>=20;
    const question=list(r.questions).some(q=>norm(q).includes(norm(r.keyword))&&norm(q)!==norm(r.keyword));
    const demand=r.searchVolume>=500 && ratio>=2;
    const strong=Number(growing)+Number(question)+Number(demand)+Number(commercial&&r.bid>=1000);
    return Number(purchase)*6+Number(hasSeat(r))*3+Math.min(commercial?1:2,strong);
}
function distinct(rows){
    const byKey=new Map();
    for(const r of rows)if(!byKey.has(norm(r.keyword)))byKey.set(norm(r.keyword),r);
    return [...byKey.values()];
}
// Equal evidence bands vary by member and KST day. No variation in measurements.
function mix(rows,seed,priority){
    const seen=new Map();
    return rows.map(row=>({row,band:priority(row),slot:memberBucket(seed+'|'+norm(row.keyword))}))
        .sort((a,b)=>a.slot-b.slot).map(x=>{
            const head=x.row.keyword.trim().split(/\s+/)[0];
            const key=x.band+'|'+norm(head.length>=3?head:x.row.keyword);
            const round=seen.get(key)||0;
            seen.set(key,round+1);
            return {...x,round};
        }).sort((a,b)=>b.band-a.band||a.round-b.round||a.slot-b.slot).map(x=>x.row);
}
export function fitActions(tracked,now){
    return list(tracked).filter(x=>norm(x?.keyword)).map(x=>{
        const r=x.rank,delta=positive(x.previousRank)&&positive(r)?x.previousRank-r:0;
        const known=x.available===true&&fresh(x.updated,now,7*DAY);
        const action=!known?'순위를 다시 확인한 뒤 수정 여부를 정하세요.':
            !positive(r)?'측정 범위 밖입니다. 발행 글이 검색에 반영됐는지 먼저 확인하세요.':
            r>10?r+'위입니다. 첫 화면 제목과 비교해 빠진 조건을 골라 기존 글의 첫 문단과 표에 보완하세요.':
            delta<0?r+'위로 내려갔어요. 가격·일정과 출처가 바뀌었는지 먼저 확인하세요.':
            r+'위입니다. 같은 검색어로 다시 쓰기보다 독자의 다음 질문을 별도 글로 연결하세요.';
        return {...x,action,priority:known&&positive(r)&&r>10?0:delta<0?1:2};
    }).sort((a,b)=>a.priority-b.priority);
}
function repairs(rows,posts,tracked,now){
    const known=fitActions(tracked,now).map(x=>{
        const match=rows.find(r=>norm(r.keyword)===norm(x.keyword));
        return {...(match||{keyword:x.keyword,category:'순위 추적',searchVolume:null,documentCount:null}),
            ownUrl:cleanStrategyUrl(x.url),reason:x.action};
    });
    const existing=rows.flatMap(row=>{
        const k=norm(row.keyword);
        const post=k.length>=3&&posts.find(p=>norm(p.title).includes(k));
        return !post?[]:[{...row,matchedTitle:post.title,ownUrl:cleanStrategyUrl(post.url),
            reason:'최근 글 제목에 이미 이 검색어가 있습니다. 새로 발행하기 전에 기존 글이 지금도 같은 질문에 답하는지 확인하세요.'}];
    });
    return distinct([...known,...existing]);
}
export function strategyLanes(data,{now=Date.now(),seed='',posts=[],tracked=[],category='',query=''}={}){
    const pick=r=>r&&norm(r.keyword)&&(!category||category===r.category)&&norm(r.keyword).includes(norm(query));
    const read=name=>list(data?.[name]).filter(pick).map(r=>sanitizeEvidence(r,now));
    const valid=r=>fresh(Date.parse(r.measuredAt),now,7*DAY)&&trialInSeason(r.keyword,now);
    const pool=distinct([...read('gaps'),...read('pool')].filter(r=>valid(r)&&golden(r)&&norm(r.keyword).length>=2&&
        !/^(가입|요금|신청|후기|예약|방법|가격|문의|사용법|혜택|결과)$/.test(norm(r.keyword))));
    const promising=pool.filter(r=>!falling(r));
    const split=seed+'|'+dayKey(now);
    const live=mix(promising.filter(hasSeat),split,r=>group(r,false));
    const products=read('affiliate').filter(r=>valid(r)&&golden(r)&&!falling(r)).map(r=>({...r,affiliate:true}));
    const money=mix(distinct([...products,...promising.filter(r=>intent(r)||r.bid>=1000)]),split+'|money',r=>group(r,true));
    const personal=posts.length?recommendForBlog({posts,tracked,items:promising,now,seed:split,limit:20}):[];
    const schedule=read('calendar').filter(r=>strategyWindow(r.starts,now)).sort((a,b)=>a.starts-b.starts);
    const forecasts=read('tomorrow').filter(r=>r.target===dayKey(now+DAY)&&!falling(r)&&(!r.measuredAt||valid(r)));
    const next=distinct([...schedule,...mix(forecasts,split+'|next',()=>0)]);
    const confirmed=read('watch').filter(r=>r.overlap>=2&&fresh(r.signalAt,now,7*DAY))
        .map(r=>({...r,sources:list(r.sources).filter(s=>cleanStrategyUrl(s.url)&&fresh(Date.parse(s.publishedAt),now,7*DAY))}))
        .filter(r=>r.sources.length>=2);
    const watch=mix(distinct(confirmed),split+'|watch',r=>Number(now-r.signalAt<DAY)*2+Number(r.overlap>=3));
    const repair=repairs(pool,posts,tracked,now).filter(pick);
    return {live,next,personal,money,repair,watch};
}
// The writer supplies actual period totals; neither API ranks nor ad bids imply revenue.
export function receipt({clicks,orders,revenue}){
    if(![clicks,orders,revenue].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999999))return null;
    return {clicks,orders,revenue,rate:clicks?orders*100/clicks:null,perClick:clicks?revenue/clicks:null};
}
