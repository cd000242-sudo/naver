import type { PreemptionRow } from '../components/leword/PreemptionCard';
import type { KeywordEnrich } from './keywordEnrich.mjs';
import type { SeatMap, Seat } from './seatNow.mjs';

export const GROUP: number;
export function recurringFormats(titles: string[]):string[];
export function shouldExpand(shown:number,total:number,checked:number,liveMatches:number):boolean;
export const LIVE_TTL: number;
export type Extra = {questions:unknown[]; items:unknown[]};
export type Candidate = {
  extra?:Extra;
  keyword: string; topic: string; searchVolume: number; documentCount: number; ratio: number; weight: number;
  demand?: KeywordEnrich['demand']; seat: Seat & { blogCount?: number }; metricsAt: number;
};
export type Proof = { source:'live'|'saved'; at: number; total: number; facing: number; partial: number; titles: string[] };
export type TitleSample = {at:number; result:Proof|null; error:boolean};
export function loadTitleSamples(items:{keyword:string}[],
  fetchTitles:(keys:string[])=>Promise<{ok:boolean;data:{titles:Record<string,string[]>}|null}>,
  publish:(samples:Map<string,TitleSample>,retrying:number)=>void,canRetry:()=>boolean):Promise<void>;
export type Gap = Candidate & Proof & { tier:'priority'|'review'; angle: {
  title:string; angle:string; steps: string[]; mentions:number; signal:string; terms:string;
  question?: {title:string; link:string}; word?:string; confidence?:number; volume?:number;
  writingFocus?:string;focusHits?:number[];
} };
export type WritingBrief={
  focus:string;examples:string[];contrast:string;source:string;need:string;lead:string;
  outline:Array<{heading:string;text:string}>;copy:string;
  guide?:{strategy:string;task:string;answer:string;table:{columns:string[];rows:string[][]};evidence:string;caution:string;update:string};
};
export function appRequest(brief:WritingBrief,title:string,keyword:string,day?:string):string;
export function compileBrief(item:Gap):WritingBrief;
export function candidates(rows: unknown[], seats: SeatMap, details: Map<string, KeywordEnrich>, now: number): Candidate[];
export function shortlist(rows: Candidate[], topic:string, offset?:number):Candidate[];
export function reviewOrder(rows:Candidate[],topic:string):Candidate[];
export function liveEvidence(item: Pick<Candidate,'keyword'>, titles: unknown, at: number):Proof|null;
export function assess(item: Candidate, proof: Proof|null|undefined, now: number):Gap|null;
export function rankGaps(items: (Gap|null)[]): Gap[];
