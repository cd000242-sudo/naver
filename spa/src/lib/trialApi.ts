import { callWithToken, type ApiResult } from './communityApi';

export const trialBoards = {
    golden: ['황금키워드', 20], issue: ['실검 틈새', 10], gaps: ['빈자리 실시간', 3], tomorrow: ['내일 유입 선점', 3],
    briefs: ['오늘의 글감', 5], adsense: ['애드센스 고수', 5], affiliate: ['제휴 황금', 5], naver: ['네이버 추천', 10],
} as const;
export type TrialBoard = keyof typeof trialBoards;
export type TrialItem = {
    keyword: string; category: string; searchVolume: number | null; documentCount: number | null;
    title?: string; reason?: string; suggestedTitle?: string; matchedTitle?: string | null;
    sourceUrl?: string; outline?: string[]; request?: string; measuredAt?: string; manyPosts?: boolean;
};
export type TrialState = {
    state: 'verify' | 'eligible' | 'active' | 'paid' | 'expired' | 'used';
    now: number; begins: number; ends: number; shown: number; analysisLeft: number;
    blog: null | {id:string;posts:Array<{title:string;url:string;date:string}>;visitors:Array<{date:string;count:number}>;
        updated:number;visitorsAvailable:boolean;postsAvailable:boolean};
    tracked: Array<{keyword:string;rank?:number|null;previousRank?:number|null;checked:number;url?:string;updated:number;attempted?:number;available:boolean}>;
    scheduled?: boolean;
};
export type TrialReply = {
    trial: TrialState; items?: TrialItem[]; recommendations?: TrialItem[]; categories?: string[];
    category?: string; board?: TrialBoard; analysis?: TrialItem; notice?: string;
};
export type TrialOperation = 'status' | 'start' | 'blog' | 'refresh' | 'feed' | 'track' | 'remove' | 'analyze';
export function trialCall(op: TrialOperation, input: Record<string, string> = {}): Promise<ApiResult<TrialReply>> {
    return callWithToken<TrialReply>('community-leword-trial', { ...input, op });
}
