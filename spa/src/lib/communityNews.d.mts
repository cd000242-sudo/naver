/** What the server says now. `comments` is null while the server does not send the total yet. */
export type CommunityActivity = Readonly<{ counts: Readonly<Record<string, number>>; comments: number | null; latest: number }>;
/** What was there at the last visit of this device. */
export type CommunitySeen = Readonly<{ counts: Readonly<Record<string, number>>; comments: number | null; at: number }>;
export type CommunityNews = Readonly<{ posts: number; comments: number; fresh: boolean }>;

export const COPY_DELAY_MS: number;

export function pickActivity(answer: unknown): CommunityActivity | null;
export function pickSeen(raw: unknown): CommunitySeen | null;
export function visitNow(activities: ReadonlyArray<CommunityActivity | null>, previous: CommunitySeen | null, nowMs: number): CommunitySeen | null;
export function addOwnComment(seen: CommunitySeen | null): CommunitySeen | null;
export function followDeletions(seen: CommunitySeen | null, activity: CommunityActivity | null, nowMs: number): CommunitySeen | null;
export function communityNews(activity: CommunityActivity | null, seen: CommunitySeen | null, nowMs: number): CommunityNews;
export function describeNews(news: Pick<CommunityNews, 'posts' | 'comments'>): string;
