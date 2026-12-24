import { HOME_SHARE } from './homeKits';

export interface HomeSection<T> { category: string; cards: T[]; total: number; seen: number }

/**
 * Groups the board by topic (2026-12-24 owner: "show it by category under today's posts").
 * Topics recorded most often on the real home feed come first; ties follow the number of materials. '기타' is always last.
 */
export function homeSections<T extends { category: string }>(cards: readonly T[], per: number, share: Readonly<Record<string, number>> = HOME_SHARE): HomeSection<T>[] {
    const groups = new Map<string, T[]>();
    for (const card of cards) groups.set(card.category, [...(groups.get(card.category) ?? []), card]);
    return [...groups]
        .map(([category, list]) => ({ category, cards: list.slice(0, per), total: list.length, seen: share[category] ?? 0 }))
        .sort((a, b) => Number(a.category === '기타') - Number(b.category === '기타') || b.seen - a.seen || b.total - a.total);
}
