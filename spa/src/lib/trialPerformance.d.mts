import type { TrialRank, TrialState, TrialRankSample } from './trialApi';
export function verifiedPost(id: string, value?: string): string | null;
export function measuredPoints(row: TrialRank, now: number): TrialRankSample[];
export function planPost(row: TrialRank, blog: TrialState['blog'], now: number): {
    href: string | null; title: string; label: string; signal: string; edit: string;
    prior: number | null; request: string;
} | null;
