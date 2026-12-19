import {eligibleHeadline,homeAngle,createAngleIndex,reviewedNote,angleText,type AngleIndex,type HomeAngle} from './homeAngle';
import {articleMedia,exampleFor,mediaBrief,type ArticleMedia} from './dailyMedia';
import {sectionBrief} from './dailySectionImages';
import { canonicalPostUrl, type DailyProof } from './dailyProof';
import { dailyPrompt, type DailyPlan } from './dailyPrompt';
import { benchmarkTopic } from './homefeedTopic.mjs';

type Source = {url:string; title:string};
type Measure = {keyword:string; volume:number; documents:number|null; asOf:string};
type Rise = Source & {fromAt:number; toAt:number; from:number; to:number; change:number; label:string};
export type DailyStory = Source & {
    keyword:string; category:string; proof:DailyProof|null; rise:Rise|null; measure:Measure|null;
    media:ArticleMedia; example:DailyProof|null;
    angle?:HomeAngle; guideExtra?:string;
    why:string[]; plan:DailyPlan; score:number; sources:Source[];
};
const hour=3600000;
const time=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
const rec=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object'&&!Array.isArray(v);
const items=(v:unknown):unknown[]=>Array.isArray(v)?v.slice(0,1000):[];
const count=(v:unknown):v is number=>typeof v==='number' && Number.isSafeInteger(v) && v>=0;
const norm=(s:string)=>s.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const author=(s:Source)=>s.url.split('/')[3];
const fmt=(n:number)=>n.toLocaleString('ko-KR');
export const kstStamp=(ms:number)=>new Date(ms+9*hour).toISOString().slice(0,16).replace('T',' ');
const stamp=(ms:number)=>kstStamp(ms).slice(5).replace('-','.');
const unsafe=/[<>{}@\x60\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]|01[016789][ -]?\d{3,4}[ -]?\d{4}|https?:|javascript:|ignore|instruction|prompt|system|assistant|password|프롬프트|시스템\s*명령|지시|무시하|비밀번호|무조건\s*매수|추천주|수익\s*보장|대출상담|사망|논란|루머|의혹|미성년|폭로|불륜|투병|이혼|도박|성인용|혐의|탈세|사생활/i;

function source(row:unknown):Source|null {
    if(!rec(row)||typeof row.title!=='string'||!row.title.trim()||row.title.length>240||unsafe.test(row.title.normalize('NFKC')))return null;
    const url=canonicalPostUrl(row.url) || (typeof row.url==='string'&&/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(row.url)?row.url:null);
    return url?{url,title:row.title.trim()}:null;
}

export function observedRise(row:unknown,now:number):Rise|null {
    const post=source(row);
    if(!post||!rec(row)||!rec(row.metrics))return null;
    const fromAt=time(row.fromAt), toAt=time(row.toAt), published=time(row.publishedAt);
    if(!(now>=toAt && now-toAt<=24*hour && toAt-fromAt>=hour/6 && toAt-fromAt<=24*hour &&
        published<=fromAt && now-published<=72*hour))return null;
    for(const key of ['likes','comments','views']){
        const pair=row.metrics[key];
        if(!rec(pair)||!count(pair.from)||!count(pair.to)||pair.from>=pair.to)continue;
        const label=key==='likes'?(post.url.includes('youtube.com')?'좋아요':'공감'):key==='comments'?'댓글':'조회';
        return {...post,fromAt,toAt,from:pair.from,to:pair.to,change:pair.to-pair.from,label};
    }
    return null;
}

function measures(terms:unknown,now:number) {
    const valid:Measure[]=[];
    for(const m of items(terms)){
        if(!rec(m)||typeof m.keyword!=='string'||unsafe.test(m.keyword)||typeof m.asOf!=='string'||
            !count(m.volume)||!m.volume||!(now-time(m.asOf)>=0 && now-time(m.asOf)<=336*hour))continue;
        const word=norm(m.keyword);
        if(!/^[a-z가-힣0-9·+&.\-]{3,45}$/.test(word)||/^(?:자동차|사이트|줄거리|쿠키영상|동영상|글로벌|가볼만한곳|사용법|자격증발급|환급금)$/.test(word))continue;
        valid.push({keyword:m.keyword,volume:m.volume,documents:count(m.documents)?m.documents:null,asOf:m.asOf});
    }
    return valid.sort((a,b)=>norm(b.keyword).length-norm(a.keyword).length||time(b.asOf)-time(a.asOf));
}

function groupSources(clusters:unknown,now:number){
    const peers=new Map<string, Source[]>();
    for(const cluster of items(clusters)){
        const group=new Map<string,Source>();
        for(const raw of items(cluster).slice(0,4)){
            const s=source(raw);
            if(!s||!rec(raw)||!canonicalPostUrl(s.url))continue;
            const age=now-time(raw.publishedAt);
            if(age>=0 && age<=48*hour)group.set(author(s),s);
        }
        if(group.size>1)for(const s of group.values())peers.set(s.url,[s,...[...group.values()].filter(p=>p!==s)]);
    }
    return peers;
}

function reasons(proof:DailyProof|null,rise:Rise|null,measure:Measure|null,sources:Source[]) {
    const why:string[]=[];
    if(proof)why.push(proof.day.slice(5).replace('-','.')+' 어드바이저 홈판 상위'+(proof.rank?' '+proof.rank+'위':'')+' · 원문 주소 일치');
    if(rise)why.push(stamp(rise.fromAt)+' → '+stamp(rise.toAt)+' · '+rise.label+' '+fmt(rise.from)+' → '+fmt(rise.to)+' (+'+fmt(rise.change)+')');
    if(sources.length>1)why.push('48시간 안에 '+sources.length+'개 블로그 채널이 관련 글 발행 · 같은 사실의 검증은 별도');
    if(measure)why.push(stamp(time(measure.asOf)).slice(0,5)+' 「'+measure.keyword+'」 월 검색 '+fmt(measure.volume)+'회'+
        (measure.documents===null?'':' · 블로그 문서 '+fmt(measure.documents)+'개'));
    return why;
}

// Editorial ordering, not Naver's algorithm. Rank changes require fresh dated evidence.
function priority(plan:DailyPlan, proof:DailyProof|null, rise:Rise|null, measure:Measure|null, peers:number, now:number){
    const exposure=proof?20:0;
    const speed=rise?rise.change*hour/(rise.toAt-rise.fromAt)/(rise.label==='조회'?100:1):0;
    const response=rise?Math.min(20,7+4*Math.log2(1+speed)):0;
    const age=rise?(now-rise.toAt)/hour:proof?(now-Date.parse(proof.day+'T00:00:00+09:00'))/hour:48;
    const freshness=Math.max(0,15-age/1.6);
    const practical=/확인|선택|결정|준비|비교|바꾸|결제|고민|구매|예약|신청|얼마|어떻게/.test(plan.reader+plan.question)?15:8;
    const detail=/숫자|금액|비용|시간|비교|조건|차이|단계|기준|가격|순서|기간|예외/.test(plan.outline.join(' '))?10:5;
    const visual=/나란히|표|비교|사진|화면|장면|도식|두 컷/.test(plan.visual)?10:5;
    const demand=measure?10:peers>1?6:0;
    return Math.round(exposure+response+freshness+practical+detail+visual+demand);
}

function withGuide(s:DailyStory,idx:AngleIndex,feed:boolean):DailyStory{
    const a=homeAngle(idx,s);
    if(!a||(!feed&&!a.ready&&!a.paragraphs)){
        return {...s,plan:{...s.plan,text:s.plan.text+mediaBrief(s.media)+sectionBrief(s)}};
    }
    const why=[s.why[0].split('. ')[0]+'. '+a.question,...s.why.slice(1)];
    const seoTitle=norm(a.question).includes(norm(a.keyword))?a.question:a.keyword+', '+a.question;
    const plan:DailyPlan={
        hook:{title:a.title,reason:a.reason,payoff:a.payoff,stop:a.visual,thumb:a.keyword},
        generic:!a.ready,reader:a.question,question:a.question,seoTitle,feedTitle:a.alternative,lead:a.payoff,
        outline:[a.question,a.turn,a.discussion],visual:a.visual,
        verify:[a.before,a.official?'추가 출처와 원문의 시점, 적용 대상, 달라진 대목을 대조하세요.':'원문에서 앞뒤 맥락과 날짜를 확인하고 해석은 따로 표시하세요.'],
        avoid:[a.avoid,'원문 표현 복제, 가짜 인용, 확인하지 않은 체험담, 노출 보장'],text:'',
    };
    const story={...s,angle:a,keyword:a.keyword,category:a.category,plan,why};
    const guideExtra=['【오늘 쓸 근거】',...why,'검색 제목 후보　'+seoTitle,
        '첫 문단에서 답을 준 뒤 소제목마다 원문 근거를 붙이세요. 검색어는 제목과 답변에 자연스럽게만 넣으세요.',
        ...plan.verify.slice(1),...s.sources.filter(p=>p.url!==s.url).map(p=>'관련 글 · 별도 확인　'+p.url)
    ].join('\n')+mediaBrief(s.media)+sectionBrief(story);
    plan.text=angleText(a)+'\n\n'+guideExtra;
    return {...story,guideExtra};
}

export function selectTen(index:unknown,advisor:unknown,now:number,topic='전체',angleIndex?:AngleIndex):DailyStory[]{
    if(!Number.isFinite(now))return [];
    const data=rec(index)?index:{};
    const idx=angleIndex??createAngleIndex(index,advisor,now);
    const feed=!!angleIndex||topic!=='전체';
    const today=kstStamp(now).slice(0,10);
    const proofs=new Map<string,DailyProof>(), rises=new Map<string,Rise>();
    const groups=groupSources(data.clusters,now), terms=measures(data.terms,now);
    const candidates=new Map<string,Source>();
    for(const [url,g] of groups)candidates.set(url,g[0]);
    // Search historically prefers public records in a disputed slot. Feed comparisons omit disputed ranks.
    const references=!feed&&advisor?[...createAngleIndex(index,null,now).pool,...idx.pool]:idx.pool;
    for(const {reference:p} of references){
        if(!source(p))continue;
        proofs.set(p.url,p);
        candidates.set(p.url,p);
    }
    for(const row of items(data.rows)){
        const r=observedRise(row,now);
        if(!r||r.toAt<=(rises.get(r.url)?.toAt??0))continue;
        rises.set(r.url,r);
        candidates.set(r.url,r);
    }
    const pool:DailyStory[]=[];
    const rankedSources=[...proofs.values()].sort((a,b)=>b.day.localeCompare(a.day)||(a.rank??21)-(b.rank??21));
    for(const {url,title} of candidates.values()){
        const proof=proofs.get(url)??null,rise=rises.get(url)??null;
        const sources=groups.get(url)??[{url,title}];
        if(!rise && sources.length<2 && (!proof || Date.parse(today)-Date.parse(proof.day)>96*hour))continue;
        if(feed&&!eligibleHeadline(title))continue;
        const note=reviewedNote(url,title);
        const category=note?.category??benchmarkTopic({title}), flat=norm(title);
        if(topic!=='전체'&&category!==topic)continue;
        const measure=terms.find(m=>flat.includes(norm(m.keyword)))??null;
        const why=reasons(proof,rise,measure,sources);
        const timing=rise?(now-rise.toAt<6*hour?'최근 6시간 안에 반응 증가를 확인했습니다.':'지난 24시간 안에 반응이 늘었습니다. 발행 전 흐름이 이어지는지 확인하세요.'):
            sources.length>1?'여러 곳에서 같은 주제를 다뤘습니다.':'최근 홈판에 오른 사례입니다. 원문 이후 달라진 조건부터 확인하세요.';
        const input={title,category,keyword:measure?.keyword||'',sourceTitles:sources.map(s=>s.title),urls:sources.map(s=>s.url),
            searchTerms:measure?[measure.keyword]:[],day:today,needsCheck:false};
        const draft=dailyPrompt({...input,why});
        if(!note&&(!feed||!rise&&!proof)&&(draft.generic || !draft.text.includes(url)))continue;
        const keyword=note?.keyword??(draft.generic?title.split(/[,:!?|]/)[0].slice(0,25):draft.seoTitle.split(',')[0]);
        const hook=timing+' '+draft.reader+'에게 필요한 답은 ‘'+draft.outline[2]+'’입니다.';
        why.unshift(hook);
        const plan=dailyPrompt({...input,why});
        const candidate=articleMedia(keyword,title);
        const media=!candidate.scene&&/스포츠|연예|나는 솔로/.test(category)
            ? {...candidate,photos:[],watch:[],clip:null,use:''}
            : candidate;
        const example=exampleFor(proof,media,rankedSources);
        pool.push({title,url,keyword,category,measure,proof,rise,why,plan,sources,media,example,
            score:priority(plan,proof,rise,measure,sources.length,now)});
    }
    // Rank only current, independently eligible posts. Resolve direct placements before filling open slots.
    const evidence=(s:DailyStory)=>reviewedNote(s.url,s.title)?2:idx.articles.get(s.url)?.title===s.title?1:0;
    const depth=(a:DailyStory,b:DailyStory)=>evidence(b)-evidence(a);
    pool.sort((a,b)=>depth(a,b)||b.score-a.score||(b.rise?.toAt??0)-(a.rise?.toAt??0)||a.url.localeCompare(b.url));
    const picked:DailyStory[]=[],seen=new Set<string>();
    function take(s:DailyStory,cap=2){
        if(picked.length>=10||picked.filter(p=>p.category===s.category).length>=cap)return;
        const question=feed?homeAngle(idx,s)?.question:s.plan.question;
        if(!question)return;
        const keys=[question,norm(s.keyword),author(s),...s.sources.map(p=>p.url)];
        if(keys.some(k=>seen.has(k)))return;
        keys.forEach(k=>seen.add(k));
        picked.push(s);
    }
    // Keep actual placements alongside newer rising articles. Never manufacture a placement from coverage.
    for(const s of pool)if(s.proof&&s.rise)take(s);
    for(const s of pool)if(s.proof&&picked.length<2)take(s,1);
    if(feed&&topic!=='전체')for(const s of pool)if(reviewedNote(s.url,s.title))take(s,10);
    for(const cap of [2,4,10])for(const s of pool)if(s.proof||s.rise)take(s,cap);
    for(const s of pool)take(s,10);
    return picked.sort((a,b)=>Number(!!b.proof&&!!b.rise)-Number(!!a.proof&&!!a.rise)||depth(a,b)||b.score-a.score)
        .map(s=>withGuide(s,idx,feed));
}
