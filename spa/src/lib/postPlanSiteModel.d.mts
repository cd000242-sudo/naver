export interface PlanQuestion { title: string; link: string; where: string; postdate: string }
export function questionChecklist(items: unknown[], limit: number, keyword?: string, alsoKeywords?: string[]): PlanQuestion[];
export function matchAppPlan<T extends { keyword?: string; updatedAt?: string }>(plans: T[], keyword: string): T | null;
export function volumeOf(volumes: unknown, keyword: string): number | null;
export function relatedForTitles(keyword: string, items: ReadonlyArray<{ keyword: string; searchVolume: number | null }>): Array<{ keyword: string; searchVolume: number }>;
export function spaceOutKeyword(keyword: string): string | null;
export function expansionRetryQueries(keyword: string): string[];
export function searchCuriosities(keyword: string, items: ReadonlyArray<{ keyword: string; searchVolume?: number | null; drifted?: boolean }>, limit: number): Array<{ keyword: string; searchVolume: number | null }>;
