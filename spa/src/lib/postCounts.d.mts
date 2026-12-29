interface Ledger { count(keyword: string, now?: number): { docs: number; at: string } | null }
interface Options { now?: number; ledger?: Ledger }
export interface DocsAnswer {
    docs: Record<string, number>;
    /** Words with 200 posts or more whose count nobody knows (from 2027-01-25). */
    many: string[];
    /** Day of the count, for words whose count comes from the ledger: '2026-12-24'. */
    countedAt: Record<string, string>;
}
interface Measured { searchVolume: number | null; documentCount: number | null; kinCount?: number | null; ratio: number | null; manyPosts?: boolean; manyQuestions?: boolean; docsAt?: string | null }
export const LEDGER_NOTE: string;
export function ledgerNote(now?: number): string;
export function honestDocs(keywords: readonly string[], answer: { docs?: Record<string, number>; many?: string[] }, options?: Options): Promise<DocsAnswer>;
export function honestMeasured<T extends Measured>(keyword: string, measured: T, options?: Options): Promise<T>;
