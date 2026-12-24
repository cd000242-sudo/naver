export function isUsefulYoutubeTopic(value: unknown): boolean;
export function isUsefulYoutubeLead(value: unknown): boolean;
export function isRelevantYoutubeTopic(keyword: unknown, title: unknown): boolean;
export function subjectOf(keyword: string): string;
export function isWritableYoutubeTopic(keyword: unknown, video: { title: string; channel?: string; categoryId?: string } | null | undefined, expansions?: string[]): boolean;
export function cleanYoutubeSnapshot<T extends { rows: Array<{ keyword: string; expansions?: string[] }> }>(snapshot: T): T;
