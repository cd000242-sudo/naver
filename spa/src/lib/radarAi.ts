/** The two steps of the radar that need an AI. Both run on the reader's own PC app and subscription (owner, 2026-09-16). */
import { BRIDGE_OFFLINE_NOTE, BRIDGE_OUTDATED_NOTE, bridgeFailureNote, bridgeRadarAnalyze, bridgeRadarEvaluate } from './bridge';
import type { AiView, Place } from './radarPlaces';
import { loadUserKeys } from './userKeys';

/* The total of the axes. The worker's RADAR_CONFIG is the original: change both, or one candidate gets two verdicts. */
const WEIGHTS = { searchDemand: 0.15, commercialValue: 0.20, problemUrgency: 0.15, externalOpportunity: 0.20, siteFit: 0.15, freshness: 0.10, lowCompetitionBonus: 0.05 };
const THRESHOLDS = { now: 80, watch: 60 };
const PLACES_ASKED = 18;

export function scoreFromAxes(axes: Readonly<Record<string, number>>): Pick<AiView, 'action' | 'score'> {
    const at = (name: string) => Number(axes[name]) || 0;
    const score = Math.round(at('relevance') * WEIGHTS.searchDemand + at('commercialValue') * WEIGHTS.commercialValue + at('urgency') * WEIGHTS.problemUrgency
        + at('trafficPotential') * WEIGHTS.externalOpportunity + at('contentMatch') * WEIGHTS.siteFit + at('relevance') * WEIGHTS.freshness + (100 - at('spamRisk')) * WEIGHTS.lowCompetitionBonus);
    return { score, action: score >= THRESHOLDS.now ? 'NOW' : score >= THRESHOLDS.watch ? 'WATCH' : 'SKIP' };
}

type Read = { ok: true; words: Array<{ word: string; volume: number | null }>; queries: string[]; gist: string } | { ok: false; message: string };
export async function readPostWithAi(url: string): Promise<Read> {
    const keys = loadUserKeys();
    const read = await bridgeRadarAnalyze({ url, keys: keys as Record<string, string>, provider: String(keys.aiProvider || '') });
    if (read.status !== 'ok') return { ok: false, message: bridgeFailureNote(read, '글을 읽지 못했습니다') };
    const { analysis } = read.result;
    const words = [...analysis.coreKeywords.map(({ keyword, searchVolume }) => ({ word: keyword, volume: searchVolume })), ...(analysis.shortQueries ?? []).map((word) => ({ word, volume: null }))];
    return { ok: true, words: words.filter(({ word }) => word), queries: analysis.queries, gist: analysis.moneyAngle };
}

type Verdict = { ok: true; places: Place[] } | { ok: false; message: string };
export async function askRadarAi(places: readonly Place[], myTitle: string, mySummary: string): Promise<Verdict> {
    const asked = places.slice(0, PLACES_ASKED);
    if (!asked.length) return { ok: false, message: 'AI가 볼 자리가 아직 없습니다.' };
    const answer = await bridgeRadarEvaluate({ items: asked.map(({ title, source, link }) => ({ title, source, link })), myTitle, mySummary, provider: String(loadUserKeys().aiProvider || '') });
    if (!answer.ok) return { ok: false, message: answer.reason === 'offline' ? BRIDGE_OFFLINE_NOTE : answer.reason === 'outdated' ? BRIDGE_OUTDATED_NOTE : `AI가 자리를 고르지 못했습니다. ${answer.message ?? ''}`.trim() };
    return {
        ok: true,
        places: asked.flatMap((place, index) => {
            const row = answer.evaluations.find((each) => Number(each.index) === index + 1);
            return row ? [{ ...place, ai: { ...scoreFromAxes(row as Record<string, number>), why: String(row.why || '') } }] : [];
        }),
    };
}
