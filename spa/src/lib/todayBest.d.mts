import type { SeatMap } from './seatNow.mjs';

export type BestKind = 'new' | 'rising' | 'season';
export type BestRow = {
  keyword: string; want: string; kind: BestKind; why: string; volume: number | null; about?: boolean; docs: number | null;
  weeks: number[]; also: string[]; own?: boolean; day: number;
};
export type BestTopic = { topic: string; rows: BestRow[]; still: BestRow[] };
export type BestBoard = { builtAt: string; topics: BestTopic[] };
export const MONEY_TOPIC: string;
export const KIND_LABEL: Record<BestKind, string>;
export function parseBest(data: unknown, now: number): BestBoard | null;
export function bestTopic(board: BestBoard, topic: string | null, seats: SeatMap | undefined): BestTopic;
export function countBest(board: BestBoard | null, topic: string): number;
export function moneyFirst<T extends { topic: string }>(topics: readonly T[]): T[];
export function volumeText(row: Pick<BestRow, 'volume' | 'about'>): string;
export function loadBest(now?: number): Promise<BestBoard | null>;
