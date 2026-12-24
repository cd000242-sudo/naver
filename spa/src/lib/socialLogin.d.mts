export type SocialId = 'kakao' | 'naver' | 'google';
export type SocialIds = Readonly<Record<SocialId, string>>;
export type SocialProvider = Readonly<{ id: SocialId; name: string; label: string; authorize: string; extra: Readonly<Record<string, string>> }>;
export type SocialReturn = { state: string; code: string; error: string };
export type SocialIntent = 'login' | 'link' | 'unlink' | 'leave';
export type SocialPending = { state: string; provider: SocialId; intent: SocialIntent; next: string; at: number };
export type SocialTrip =
    | { ok: true; provider: SocialId; intent: SocialIntent; next: string; code: string; state: string }
    | { ok: false; provider?: SocialId; intent?: SocialIntent; next?: string; message: string };

export const SOCIAL_REDIRECT: string;
export const SOCIAL_PENDING_MS: number;
export const SOCIAL_CLIENT_IDS: SocialIds;
export const SOCIAL_IN_REVIEW: readonly SocialId[];
export const SOCIAL_PROVIDERS: readonly SocialProvider[];
export function socialProvider(id: unknown): SocialProvider | null;
export function socialName(id: unknown): string;
export function socialChoices(userAgent?: string, ids?: SocialIds, hidden?: readonly SocialId[]): SocialProvider[];
export function asksForReview(search: unknown): boolean;
export function socialAddress(id: SocialId, state: string, ids?: SocialIds): string;
export function readReturn(pathname: string, search: string): SocialReturn | null;
export function judgeReturn(back: SocialReturn, pending: SocialPending | null, nowMs: number): SocialTrip;
export function socialList(value: unknown): SocialId[];
