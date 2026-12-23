export type StageRow = { keyword: string; searchVolume: number; documentCount: number };
export type Spot = { x: number; y: number };
export type Area = { width: number; height: number };
/** x and y are the centre of the paper. */
export type Paper = { x: number; y: number; width: number; height: number };
export const CROWD_MAX: number;
export function perPost(row: StageRow): number;
export function stageRows<T extends StageRow>(rows: readonly T[], wanted?: string): T[];
export function seeded(seed: number): () => number;
export function crowdSpots(count: number, area: Area, paper: Paper, seed?: number, scale?: number): { step: number; spots: Spot[] };
export function stageLink(keyword: string, origin?: string): string;
export function stageShareText(row: StageRow): string;
export function wantedKeyword(search: string | null | undefined): string;
