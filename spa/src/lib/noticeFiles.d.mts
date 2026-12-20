export type NoticeFile = { id: string; name: string; size: number };
export function normalizeNoticeFiles(input: unknown): NoticeFile[];
export function matchesNoticeFile(name: string, bytes: Uint8Array): boolean;
