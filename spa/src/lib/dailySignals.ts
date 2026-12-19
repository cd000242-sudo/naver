import {canonicalPostUrl} from './dailyProof';
export type Source = {url:string; title:string};
export type Rise = Source & {fromAt:number; toAt:number; from:number; to:number; change:number; label:string};
const hour=3600000;
export const time=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
export const rec=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object'&&!Array.isArray(v);
export const count=(v:unknown):v is number=>typeof v==='number' && Number.isSafeInteger(v) && v>=0;
export const unsafe=/[<>{}@\x60\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]|01[016789][ -]?\d{3,4}[ -]?\d{4}|https?:|javascript:|ignore|instruction|prompt|system|assistant|password|프롬프트|시스템\s*명령|지시|무시하|비밀번호|무조건\s*매수|추천주|수익\s*보장|대출상담|사망|논란|루머|의혹|미성년|폭로|불륜|투병|이혼|도박|성인용|혐의|탈세|사생활/i;

export function source(row:unknown):Source|null {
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
