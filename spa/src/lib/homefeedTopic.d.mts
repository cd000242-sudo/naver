export const BENCHMARK_TOPICS: readonly string[];
export const SOLO_TOPIC: '나는 솔로';
type SoloReference={title?:string;keyword?:string;publishedAt?:string|null;sources?:{publishedAt?:string|null}[]};
export function soloSearchKey(value:string):string;
export function benchmarkCategories(counts:ReadonlyMap<string,number>,selected:string):string[];
export function recentSoloReference(card:SoloReference,now:number):boolean;
export function currentSoloFirst<T extends SoloReference>(cards:readonly T[],season:number):T[];
export function soloSeasonLabel(card:SoloReference,season:number):string;
export function benchmarkTopic(candidate: { title?: string; keyword?: string; summary?: string; category?: string; sources?: unknown[] }): string;
