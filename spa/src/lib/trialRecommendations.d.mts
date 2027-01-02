export interface TrialBlogPost {
    title: string;
    url?: string | null;
    date?: string | number | null;
    views?: number | null;
}

export interface TrialCandidate {
    keyword: string;
    category: string;
    searchVolume: number | null;
    documentCount: number | null;
    title?: string | null;
    measuredAt?: string | number | null;
    searchVolumeMeasuredAt?: string | number | null;
    documentCountMeasuredAt?: string | number | null;
    expiresAt?: string | number | null;
    stale?: boolean;
    seasonPeakMonth?: number | null;
    manyPosts?: boolean;
    searchVolumeLt10?: boolean;
}

export type TrialRecommendation<T extends TrialCandidate = TrialCandidate> = T & {
    reason: string;
    suggestedTitle: string;
    outline: string[];
    matchedTitle: string | null;
};

export function trialInSeason(phrase: string, now: number): boolean;
export function trialShelf<T extends TrialCandidate>(rows:T[],board:string,account:string,day:string):T[];
export function recommendForBlog<T extends TrialCandidate>(input: {
    seed?: string;
    tracked?: readonly (TrialTracked & {available?:boolean;updated?:number})[];
    posts: readonly TrialBlogPost[];
    category?: string | null;
    items: readonly T[];
    limit?: number;
    /** Unix milliseconds. Defaults to the current time. */
    now?: number;
}): TrialRecommendation<T>[];

export interface TrialTracked {
    keyword: string;
    /** Explicit null means checked but outside the measured positions. Omit if never checked. */
    rank?: number | null;
    previousRank?: number | null;
}

export interface TrialRankRow {
    keyword: string;
    rank: number | null;
    previousRank: number | null;
    /** A positive value is an improvement. Both ranks must be known. */
    delta: number | null;
    status: 'up' | 'down' | 'same' | 'first' | 'unranked' | 'unknown';
}

export interface TrialMetrics {
    postCount: number;
    /** Sum of measured posts only. Never used as a visitor count. */
    totalViews: number | null;
    measuredPosts: number;
    trackedCount: number;
    rankedCount: number;
    top10Count: number;
    risingCount: number;
    fallingCount: number;
    visitors: number | null;
    visitorDelta: number | null;
    rows: TrialRankRow[];
}

export function trialMetrics(input: {
    posts?: readonly TrialBlogPost[];
    tracked?: readonly TrialTracked[];
    visitors?: number | null;
    previousVisitors?: number | null;
}): TrialMetrics;
