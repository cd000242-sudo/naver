export interface BenchmarkSource { id:string; name:string; platform:string; url:string|null; status:'ok'|'unavailable'|'failed'; reason:string; postCount:number; capturedAt:string|null; publishedAt:string|null; title:string; summary:string; discoveryOnly:boolean; metrics:{views:number|null;likes:number|null;comments:number|null}; growth?:{views:BenchmarkGrowth|null;likes:BenchmarkGrowth|null;comments:BenchmarkGrowth|null}|null; image?:string|null; homefeedTops?:number|null }
export interface BenchmarkGrowth { change:number; elapsedMinutes:number }
export interface BenchmarkCandidate { id:string; keyword:string; title:string; category:string; status:'review-now'|'verify'|'stale'; recommended:boolean; priority:number; publishedAt:string|null; eventAt:string|null; capturedAt:string|null; reviewedUntil:string|null; officialSources:{title:string;url:string}[]; freshnessLabel:string; why:string[]; summary:string; summaryAttribution:string; homeTitle:string; homeTitles:string[]; writingDirection:string; searchTargets:string[]; mustInclude:string[]; mustAvoid:string[]; relatedKeywords:string[]; verificationNeeded:string[]; flags:string[]; imageGuide:{url:string|null;instruction:string}; metrics:{searchVolume:number|null;documentCount:number|null;rankingPossibility:string;reactionGrowth:number|null}; homefeedExposure:string; sources:BenchmarkSource[]; anglePack?:import('./anglePack').AnglePack }
export interface TrendStory { keyword:string; title:string; category:string; channels:number; homeTitle:string }
export interface TrendCategory { category:string; posts:number; channels:number; stories:TrendStory[]; examples:{title:string;name:string;url:string|null}[] }
export interface TitleStats { count:number; length:{median:number;p25:number;p75:number}; quoteStart:number; ellipsis:number; question:number; exclaim:number; number:number; colloquial:number }
export interface BenchmarkTrends { windowHours:number; from:string|null; to:string|null; posts:number; channels:number; categories:TrendCategory[]; topStories:TrendStory[]; writing:{ basis:string; stats:TitleStats; guide:string[] } }
export interface BenchmarkBoard { schemaVersion:number; generatedAt:string; attemptedAt:string|null; status:'fresh'|'partial'|'stale'; sources:BenchmarkSource[]; sourceCount:number; collectedPostCount:number; candidates:BenchmarkCandidate[]; trends:BenchmarkTrends|null; homefeedTopBlogs?:Record<string,number> }
export interface BenchmarkView extends BenchmarkBoard { stale:boolean }
export function safeBenchmarkUrl(value:unknown):string|null;
export function metricText(value:unknown):string;
export function benchmarkTime(value:unknown):string;
export function normalizeBenchmarkBoard(value:unknown):BenchmarkBoard;
export function normalizeTrends(value:unknown):BenchmarkTrends|null;
export function benchmarkView(board:BenchmarkBoard,now?:number):BenchmarkView;
export function filterBenchmarks(items:BenchmarkCandidate[],filters?:{category?:string;status?:string;query?:string}):BenchmarkCandidate[];
export function safeBenchmarkImage(value: unknown): string | null;
