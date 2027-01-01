export const FREE_PICK_ROWS = 3;

interface PickCountRow { ratio: number; searchVolume?: number; documentCount?: number; seasonPeakMonth?: number }
interface PickCountTopic { rows: PickCountRow[]; targetCount?: number; shortfall?: number; golden?: number }
export interface PickTopicSummary { total: number; target: number; shortfall: number; golden: number; seasonal: number; general: number }

/** Published ratios are rounded to hundredths. Only older rows without counts need that fallback. */
function measuredRatio({ searchVolume, documentCount, ratio }: PickCountRow): number {
    if (searchVolume === undefined && documentCount === undefined) return ratio;
    return typeof searchVolume === 'number' && Number.isFinite(searchVolume) && searchVolume >= 0
        && typeof documentCount === 'number' && Number.isFinite(documentCount) && documentCount > 0
        ? searchVolume / documentCount : NaN;
}

export function measuredPick<T extends PickCountRow & { searchVolume: number; documentCount: number; ultra?: boolean }>(row: T) {
    const ratio = measuredRatio(row);
    const { searchVolume, documentCount } = row;
    const ultra = row.ultra && (
        (searchVolume >= 1000 && documentCount <= 5000 && ratio >= 5)
        || (searchVolume >= 100 && searchVolume <= 1500 && documentCount <= 500 && ratio >= 3)
    );
    return { ...row, ratio, ultra };
}

export function pickRatioText(ratio: number, minRatio = 1): string {
    if (!Number.isFinite(ratio)) return '—';
    if (ratio > 0 && ratio < 0.01) return '0.01 미만';
    const rounded = ratio.toFixed(ratio >= 100 ? 0 : ratio >= 10 ? 1 : 2);
    if (ratio < minRatio && Number(rounded) >= minRatio) return `${minRatio} 미만`;
    return ratio >= 100 ? Number(rounded).toLocaleString('ko-KR') : rounded;
}

export function visiblePickRows<T>(rows: T[], unlocked: boolean): T[] {
    return unlocked ? [...rows] : rows.slice(0, FREE_PICK_ROWS);
}

export function summarizePickTopic(topic: PickCountTopic, minRatio = 1, fallbackTarget = 100): PickTopicSummary {
    const validTarget = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;
    const target = validTarget(topic.targetCount) ? topic.targetCount : validTarget(fallbackTarget) ? fallbackTarget : 100;
    const isGolden = (row: PickCountRow) => {
        const ratio = measuredRatio(row);
        return Number.isFinite(ratio) && ratio >= minRatio;
    };
    const golden = topic.rows.filter(isGolden).length;
    const seasonal = topic.rows.filter((row) => !isGolden(row)
        && Number.isInteger(row.seasonPeakMonth) && row.seasonPeakMonth! >= 1 && row.seasonPeakMonth! <= 12).length;
    return { total: topic.rows.length, target, shortfall: Math.max(0, target - topic.rows.length), golden, seasonal, general: topic.rows.length - golden - seasonal };
}

export function pickCountText(summary: PickTopicSummary): string {
    return `전체 ${summary.total}개 / 목표 ${summary.target}개 · 황금 ${summary.golden} · 시즌 앞 ${summary.seasonal} · 일반 ${summary.general}`;
}

export function pickFreshnessLabel(row: { freshness?: { status: 'new' | 'repeated'; lastShownAt?: string } }): string | null {
    if (row.freshness?.status !== 'repeated') return null;
    const time = row.freshness.lastShownAt ? new Date(row.freshness.lastShownAt) : null;
    return time && Number.isFinite(time.getTime())
        ? `재추천 · ${time.toLocaleDateString('ko-KR', {timeZone:'Asia/Seoul', month:'long', day:'numeric'})} 노출`
        : '재추천';
}
