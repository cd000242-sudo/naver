import { shuffleWithinTiers } from './hourlyShuffle.mjs';
import { enrichKey, isHotEnrich, type KeywordEnrich } from './keywordEnrich.mjs';
import type { BriefMetric, TopicBriefView } from './topicBriefsModel';
import { briefNeed } from './readerNeeds';

export type BriefRow = { key: string; day: string; brief: TopicBriefView };
type OrderOptions = {
    day: string;
    seed?: number;
    enrich?: Map<string, KeywordEnrich>;
    preferred?: (field: string) => boolean;
};

/** A range is only as strong as its confirmed minimum. Zero here need not mean zero searches. */
export const demandFloor = (metric: BriefMetric): number | null =>
    metric.searchVolumeEvidence?.totalMin ?? metric.searchVolume;

function sameSubject(a: TopicBriefView, b: TopicBriefView) {
    if (a.title === b.title) return true;
    const [short, long] = [a, b].map(x => x.core.keyword.toLowerCase().split(/\s+/)).sort((x, y) => x.length - y.length);
    return short.length >= 2 && short.every(word => long.includes(word));
}

/** Keep latest for repeated keywords. For an identical article within a day, keep the stronger measured query. */
export function distinctBriefs(rows: BriefRow[]): BriefRow[] {
    const terms = new Set<string>();
    const articles = new Map<string, number[]>();
    const kept: BriefRow[] = [];
    for (const row of rows) {
        const { brief } = row;
        const term = enrichKey(brief.core.keyword);
        if (!term || terms.has(term)) continue;
        terms.add(term);
        if (brief.status === 'supported' && brief.sources.length && brief.summary) {
            const key = JSON.stringify([brief.sources.map(s => s.link).sort(), brief.summary, brief.answers.map(a => a.answer)]);
            const candidates = articles.get(key) ?? [];
            const index = candidates.find(i => sameSubject(brief, kept[i].brief));
            if (index !== undefined) {
                const previous = kept[index];
                if (row.day === previous.day && searchGroup(brief.core) < searchGroup(previous.brief.core)) kept[index] = row;
                continue;
            }
            articles.set(key, [...candidates, kept.length]);
        }
        kept.push(row);
    }
    return kept;
}

// Keep the same demand and title-overlap cutoffs as the reviewed recommendation and SERP-fit rules.
function searchGroup(metric: BriefMetric): number {
    const volume = demandFloor(metric);
    const facing = metric.serpFacing;
    if (volume === null || volume <= 0) return 5;
    if (facing === null || facing > 5) return volume >= 100 ? 3 : 4;
    if (volume < 100) return 2;
    return facing <= 2 ? 0 : 1;
}

// Recency is relative to the latest available edition, not a claim about an event date.
function hasRecentSource(brief: TopicBriefView, day: string): boolean {
    const start = Date.parse(day + 'T00:00:00+09:00');
    return brief.sources.some(source => {
        const at = Date.parse(source.publishedAt);
        return at >= start - 86_400_000 && at < start + 86_400_000 && at <= Date.now();
    });
}

// A concrete headline detail and a linked visual are editing aids, never proof of feed exposure.
function hasFeedMaterial(brief: TopicBriefView): boolean {
    return brief.guide.images.length > 0 && brief.guide.homeTitles.some(title => {
        const key = enrichKey(brief.core.keyword);
        if (/^["“]/.test(title) || !enrichKey(title).includes(key)) return false;
        return title.split(/[^가-힣a-zA-Z0-9]+/).some(part =>
            part.length >= 3 && !key.includes(enrichKey(part)) && brief.summary.includes(part));
    });
}

/** Lexicographic groups, not a point total. Only true peers are eligible for the hourly shuffle. */
export function rankBriefs(rows: BriefRow[], { day, seed, enrich, preferred }: OrderOptions): BriefRow[] {
    const groups = new Map<string, BriefRow[]>();
    for (const row of rows) {
        const { brief } = row;
        const demand = enrich?.get(enrichKey(brief.core.keyword));
        const need = briefNeed(brief, day);
        const key = [
            brief.status === 'supported' ? 0 : 1,
            preferred?.(brief.field) ? 0 : 1,
            row.day === day ? 0 : 1,
            4 - need.priority,
            searchGroup(brief.recommendation?.metric ?? brief.core),
            brief.recommended ? 0 : 1,
            isHotEnrich(demand) ? 0 : 1,
            hasRecentSource(brief, day) ? 0 : 1,
            hasFeedMaterial(brief) ? 0 : 1,
            brief.writing ? 0 : 1,
        ].join('|');
        const peers = groups.get(key);
        if (peers) peers.push(row);
        else groups.set(key, [row]);
    }
    return [...groups.keys()].sort().flatMap((key, index) => {
        const peers = groups.get(key)!;
        return seed === undefined ? peers : shuffleWithinTiers(peers, () => index, seed);
    });
}
