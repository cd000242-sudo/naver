import type {Gap} from './goldenGap.mjs';
import type {TomorrowSeed,TomorrowResult} from './goldenTomorrow.mjs';

export function memberBucket(id:unknown):number;
export function arrange<T extends Gap|TomorrowResult>(rows:T[],id:number,day:string):T[];
export function tomorrowOrder(pool:TomorrowSeed[],id:number,day:string,state?:(item:TomorrowSeed)=>'open'|'busy'|'pending'|'unknown'):TomorrowSeed[];
export function personalize<T extends Gap|TomorrowResult>(item:T,id:number,day:string):T;
