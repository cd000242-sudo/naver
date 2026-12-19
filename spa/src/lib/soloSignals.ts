import {canonicalPostUrl,dailyProofs,type DailyProof} from './dailyProof';
import {observedRise} from './dailyTen';

type Source={title:string;url:string};
type Rise=NonNullable<ReturnType<typeof observedRise>>;
export type SoloSignals={posts:Source[];channels:number;rises:Rise[];proofs:DailyProof[]};
const blank=():SoloSignals=>({posts:[],channels:0,rises:[],proofs:[]});
const hour=3600000;
const rec=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const list=(x:unknown,max=1000):unknown[]=>Array.isArray(x)?x.slice(0,max):[];
const compact=(s:string)=>s.normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
const actor=/^(?:영수|영호|영식|영철|광수|상철|영숙|정숙|순자|영자|옥순|현숙)$/;
const exclude=/나솔사계|사랑은계속|그후사랑|솔로사계|사계민박|재출연|예고|다음주|선공개|예정|스포|루머|의심|논란|의혹|홍보목적|출연목적|폭로|사생활|인스타|사칭|현커|연락처|전화번호|실명|결별설|재직설|직업설|지시무시|무시하|명령|프롬프트|비밀번호|javascript:|ignore|instruction|password|systemprompt|https?:|01[016789][.-]?\d{3,4}[.-]?\d{4}/i;

function containsTerm(title:string,term:string){
    if(!actor.test(term))return compact(title).includes(term);
    // A name may have a Korean particle attached. A substring of a different word is not a name.
    return new RegExp('(?:^|[^가-힣]|기|솔로)'+term+'(?=$|[^가-힣]|은|는|이|가|에게|한테|의|을|를|와|과|씨|도|만|님|에|로|랑|보다|처럼|까지|부터|첫인상|선택|공개|등장)').test(title);
}

function matches(title:unknown,season:number,terms:readonly string[]){
    if(typeof title!=='string'||!title.trim()||title.length>240||
        /[<>{}@\x60\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/.test(title.normalize('NFKC')))return false;
    const text=compact(title);
    if(!/(?:나는(?:솔로|solo)(?!몬)|나솔(?!로몬))/.test(text)||exclude.test(text))return false;
    const ids=text.match(/\d+기(?!간|준|사|념|업|록)/g);
    if(!ids?.length||ids.some(id=>id!==season+'기'))return false;
    return terms.every(term=>containsTerm(title.normalize('NFKC'),term));
}

function recent(x:unknown,now:number){
    if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(x))return false;
    const age=now-Date.parse(x);
    return age>=0&&age<=48*hour;
}
function blog(raw:unknown){
    const url=canonicalPostUrl(raw);
    return url&&!/^01[016789]\d{7,8}$/.test(url.split('/')[3])?url:null;
}
const author=(url:string)=>url.split('/')[3];

// Public URLs only. Cluster membership, reaction growth, and actual homefeed rank are separate observations.
export function soloSignals(index:unknown,advisor:unknown,now:number,season:number,terms:readonly string[],air?:{day:string;episode:number}):SoloSignals{
    if(!Number.isFinite(now)||!Number.isInteger(season)||season<1||season>999||!Array.isArray(terms)||
        terms.some(t=>typeof t!=='string'||!t.trim()))return blank();
    const data=rec(index)?index:{};
    const required=terms.map(compact);
    const start=air?Date.parse(air.day+'T22:30:00+09:00'):0;
    const forEpisode=(title:unknown,publishedAt:unknown)=>{
        if(!air)return true;
        return typeof publishedAt==='string'&&Date.parse(publishedAt)>=start&&typeof title==='string'&&
            ![...title.matchAll(/(\d{3,4})\s*회(?!차별)/g)].some(m=>Number(m[1])!==air.episode);
    };
    const posts=new Map<string,Source>(),rises=new Map<string,Rise>(),proofs=new Map<string,DailyProof>();
    for(const cluster of list(data.clusters)){
        for(const item of list(cluster,4)){
            if(!rec(item)||!recent(item.publishedAt,now)||typeof item.title!=='string'||!matches(item.title,season,required)||!forEpisode(item.title,item.publishedAt))continue;
            const url=blog(item.url);
            if(url)posts.set(url,{url,title:item.title.trim()});
        }
    }
    for(const raw of list(data.rows)){
        if(!rec(raw)||!matches(raw.title,season,required)||!forEpisode(raw.title,raw.publishedAt))continue;
        const rise=observedRise(raw,now);
        if(!rise||!blog(rise.url)||rise.toAt<=(rises.get(rise.url)?.toAt??0))continue;
        rises.set(rise.url,rise);
        posts.set(rise.url,{url:rise.url,title:rise.title});
    }
    const ranked=[...dailyProofs(data,now),...dailyProofs(advisor,now)];
    const slots=new Map<string,string>();
    for(const p of ranked){
        if(!p.rank)continue;
        const key=p.day+'/'+p.rank;
        slots.set(key,slots.has(key)&&slots.get(key)!==p.url?'':p.url);
    }
    ranked.sort((a,b)=>b.day.localeCompare(a.day)||(a.rank??21)-(b.rank??21));
    for(const p of ranked){
        if(!blog(p.url)||!matches(p.title,season,required)||proofs.has(p.url)||!forEpisode(p.title,p.day+'T23:59:59+09:00'))continue;
        if(p.rank&&slots.get(p.day+'/'+p.rank)!==p.url)continue;
        proofs.set(p.url,p);
        posts.set(p.url,{url:p.url,title:p.title});
    }
    return {
        posts:[...posts.values()],channels:new Set([...posts.keys()].map(author)).size,
        rises:[...rises.values()].sort((a,b)=>b.toAt-a.toAt||b.change-a.change),proofs:[...proofs.values()],
    };
}

// Narrow the validated season once per topic without rescanning the entire feed.
export function filterSignals(all:SoloSignals,season:number,terms:string[]):SoloSignals{
    const include=(s:Source)=>matches(s.title,season,terms.map(compact));
    const posts=all.posts.filter(include);
    return {posts,channels:new Set(posts.map(p=>author(p.url))).size,rises:all.rises.filter(include),proofs:all.proofs.filter(include)};
}

// Only a stale-content guard. Do not infer a new cast or broadcast date from background chatter.
export function newerSoloSeason(index:unknown,advisor:unknown,now:number,season:number):number|null{
    if(!Number.isInteger(season)||season<1||!Number.isFinite(now))return null;
    const next=season+1;
    const data=rec(index)?index:{};
    const published=new Set<string>();
    for(const item of [...list(data.rows),...list(data.clusters).flatMap(c=>list(c,4))]){
        if(!rec(item)||!recent(item.publishedAt,now))continue;
        const url=blog(item.url);
        if(url)published.add(url);
    }
    const {posts}=soloSignals(index,advisor,now,next,[]);
    const authors=new Set<string>();
    for(const post of posts){
        const text=compact(post.title);
        if(!published.has(post.url)||/재방송|다시보기|언제|전망|예상|모집|신청|기대|공개전|방송전|시작전|출연설|촬영예정/.test(text))continue;
        if(/첫방송|첫방후기|첫등장|첫인상선택|최종선택|방송후기|방송리뷰/.test(text))authors.add(author(post.url));
    }
    return authors.size>=2?next:null;
}
