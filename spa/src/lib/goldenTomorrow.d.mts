import type {Proof} from './goldenGap.mjs';
import type {KeywordEnrich} from './keywordEnrich.mjs';
export type TomorrowSeed={
 keyword:string; niche:string; kind:'event'|'calendar'|'weekday'|'trend'|'weekend';
 topic:string;origin:string;reason:string;url:string|null;when:string;checkedBy?:string;also?:string;
 searchVolume:number|null; documentCount:number|null;measuredAt?:string;
 angle:{title:string;need:string;terms:string;mentions:number;writingFocus?:string;focusHits?:number[]};power:number;
};
export type TomorrowResult=TomorrowSeed & {
 state:'open'|'busy'|'pending';base?:Proof|null;tight?:Proof|null;nicheHits:number;overlap?:boolean;
 brief:{source:string;need:string;focus:string;examples:string[];contrast:string;lead:string;outline:{heading:string;text:string}[];copy:string};
};
export function targetDay(now?:number):{key:string;label:string;display:string;weekday:number};
export function tomorrowSeeds(data:{upcoming:unknown;seasonal:unknown;board:unknown;enrich:Map<string,KeywordEnrich>;notes?:unknown[]},now?:number):TomorrowSeed[];
export function evaluateTomorrow(seed:TomorrowSeed,base?:Proof|null,tight?:Proof|null):TomorrowResult;
export function titleKeys(rows:TomorrowSeed[]):string[];
export function sortTomorrow(rows:TomorrowResult[]):TomorrowResult[];
