import {validFinding,officialShot} from './visionSafety.mjs';
import {isPhotoUrl} from './postPhotoUrl.mjs';

export type Finding={headline:string;detail:string;opening:string;source:string;src:string};
export type VisualReview=Finding&{order:number;original:string};
function rows(data:unknown){
    const items=(data as {vision?:unknown}|null)?.vision;
    return Array.isArray(items)?items.slice(0,240):[];
}
function finding(raw:unknown):Finding|undefined{
    const r=raw as Finding&{checked:boolean};
    if(r?.checked!==true||!validFinding(r)||typeof r.source!=='string'||typeof r.src!=='string')return;
    const {source,src,headline,detail,opening}=r;
    return {source,src,headline,detail,opening};
}
export function findSoloVision(index:unknown,shots:readonly {url:string;image:string}[]){
    for(const entry of rows(index)){
        if(!shots.some(s=>s.url===entry?.source&&s.image===entry?.src))continue;
        const v=finding(entry);
        if(v&&officialShot(v.source,v.src))return v;
    }
}
export function photoReviews(data:unknown){
    const byPost=new Map<string,VisualReview>();
    for(const raw of rows(data)){
        const v=finding(raw);
        if(!v||!/^https:\/\/blog\.naver\.com\/[\w-]{1,50}\/[1-9]\d{0,19}$/.test(v.source)||!isPhotoUrl(v.src)||
            typeof raw.original!=='string'||raw.original.length>240||!Number.isInteger(raw.order)||raw.order<1||raw.order>200)continue;
        byPost.set(v.source,{...v,order:raw.order,original:raw.original});
    }
    return byPost;
}
