import type { KeywordEnrich } from './keywordEnrich.mjs';
import type { Extra, TitleSample, loadTitleSamples } from './goldenGap.mjs';
import type { TomorrowSeed } from './goldenTomorrow.mjs';

type View='gaps'|'tomorrow';
export type Cell=TitleSample & {extra?:Extra};
export type Count={vol?:number;docs?:number;many?:boolean;asOf?:string};
type Cells=Map<string,Cell>;
export type StartData={
  rows:unknown[]; seats:unknown; enrich:Map<string,KeywordEnrich>;
  pool:TomorrowSeed[]; missing:string[]; samples:Cells;
};
export interface GoldenSession {
  warm(view:View):Promise<StartData|undefined>;
  read(view:View,force?:boolean):Promise<StartData>;
  peek(view:View):StartData|undefined;
  remember(part:Cells):void;
  scan:typeof loadTitleSamples;
  metrics:Map<string,Count & {at:number}>;
}
export function mergeSamples(earlier:Cells,later:Cells,now:number):Cells;
export function createGoldenSession(fetcher?:typeof fetch,clock?:()=>number,notes?:unknown[]):GoldenSession;
