import type {TrialItem,TrialState,TrialRank} from './trialApi';
export type Source = {title:string;name:string;url:string;publishedAt:string};
export interface StrategyRow extends TrialItem {
    starts?:number; ownUrl?:string|null; channel?:string; sources?:Source[]; affiliate?:boolean;
}
export type StrategyData = {generatedAt:string;pool:StrategyRow[];gaps:StrategyRow[];watch:StrategyRow[];calendar:StrategyRow[];tomorrow:StrategyRow[];affiliate:StrategyRow[]};
export type Lane = 'live'|'next'|'personal'|'money'|'repair'|'watch';
export function dayKey(now:number):string;
export function strategyWindow(starts:number,now:number):6|12|24|null;
export function cleanStrategyUrl(value:unknown):string|null;
export function sanitizeEvidence<T extends TrialItem>(item:T,now:number):T;
export function fitActions(rows:TrialRank[],now:number):Array<TrialRank&{action:string;priority:number}>;
export function strategyLanes(data:StrategyData|null,options:{
    now?:number;seed?:string;posts?:NonNullable<TrialState['blog']>['posts'];tracked?:TrialRank[];category?:string;query?:string;
}):Record<Lane,StrategyRow[]>;
export type Totals={clicks:number;orders:number;revenue:number};
export function receipt(input:Totals): (Totals&{rate:number|null;perClick:number|null})|null;
