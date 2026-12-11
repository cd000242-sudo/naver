export type MuseCode = {
  id: string;
  code: string;
  nickname: string;
  status: 'active' | 'paused' | 'deleted';
  createdAt: string;
  updatedAt: string;
  isMine: boolean;
  usedAt: string;
};
export type MuseBoard = { items: MuseCode[]; ownCode: MuseCode | null; usedCodes: MuseCode[] };
export const MUSE_JOIN_URL: string;
export const MUSE_PAGE_PATH: string;
export function normalizeMuseCode(value: unknown): string;
export function validateMuseCode(value: unknown): string;
export function normalizeMuseBoard(value: unknown): MuseBoard;
export function orderMuseCodes(items: readonly MuseCode[], previousOrder?: readonly string[], random?: () => number): MuseCode[];
export function reshuffleMuseCodes(items: readonly MuseCode[], random?: () => number): MuseCode[];
