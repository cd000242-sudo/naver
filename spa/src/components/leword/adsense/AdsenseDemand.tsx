/**
 * 지금 쓰면 트래픽이 오나(2026-10-20 사장님 "그래프로 확인을 하지만 그걸 확인해서 알려줘야 됩니다").
 * 판의 card.demand 는 앱 레포 adsense-benchmarks-trend.cjs 가 데이터랩 주별 실측으로 붙인다 — 여기서는 판정 · 사실 문장 · 26주 선만 그린다.
 * 예상 유입 · 확률 같은 추정치는 그리지 않는다(상대값 선과 잰 변화율뿐).
 */
import { light } from '../../../styles/tokens';
import { adsenseCompetition, blogCount, type AdsenseCard, type AdsenseDemand } from '../../../lib/adsenseBenchmarkModel.mjs';
import KeywordGraph from '../shared/KeywordGraph';

/** 26-week line slot — the shared graph mark, so every card draws and opens it the same way. */
function DemandLine({ c }: { c: AdsenseCard }) {
    if (!c.demand) return null;
    return <div style={{ flex: '0 1 260px', minWidth: 0 }}><KeywordGraph keyword={c.metrics?.query || c.keyword} series={c.demand.series} unit="week" asOf={c.demand.asOf} /></div>;
}

const TONE: Record<AdsenseDemand['verdict'], { fg: string; bg: string }> = {
    new: { fg: light.accentInk, bg: light.accentSoft },
    rising: { fg: light.positive, bg: light.positiveSoft },
    'season-soon': { fg: light.accentInk, bg: light.accentSoft },
    steady: { fg: light.textSecondary, bg: light.raised },
    cooling: { fg: light.negative, bg: light.negativeSoft },
    'past-peak': { fg: light.negative, bg: light.negativeSoft },
    unknown: { fg: light.textMuted, bg: light.raised },
};

export function DemandChip({ demand }: { demand: AdsenseDemand }) {
    const tone = TONE[demand.verdict] || TONE.unknown;
    return <span style={{ borderRadius: 5, padding: '2px 8px', fontWeight: 600, fontSize: 13, color: tone.fg, background: tone.bg }}>{demand.label}</span>;
}

/** 카드 안 — 판정 · 사실 한 줄 · 26주 선. 판정이 없으면 아무것도 그리지 않는다. */
export function DemandBlock({ c }: { c: AdsenseCard }) {
    if (!c.demand) return null;
    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px', margin: '2px 0 12px', padding: '8px 12px', border: '1px solid var(--lw-line)', borderRadius: 10, background: 'var(--lw-surface)' }}>
            <div style={{ display: 'grid', gap: 4, flex: '1 1 220px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--lw-text-secondary)' }}>지금 쓰면 트래픽 <DemandChip demand={c.demand} /></span>
                <span style={{ fontSize: 13, color: 'var(--lw-text)' }}>{c.demand.fact}</span>
            </div>
            <DemandLine c={c} />
        </div>
    );
}

/** 맨 위 "지금 써야 할 키워드" — 오르는 중 · 곧 시즌이면서 문서 경쟁 낮은 실측 소재. 누르면 그 소재만 보이게 거른다. */
export function NowPicksPanel({ picks, now, onPick, platformLabel }: { picks: AdsenseCard[]; now: number; onPick: (query: string) => void; platformLabel: string }) {
    if (!picks.length) return null;
    return (
        <section aria-label="지금 써야 할 키워드" style={{ margin: '8px 0 16px', padding: '16px 20px', border: '1px solid var(--lw-accent-line)', borderRadius: 18, background: 'transparent' }}>
            <h3 style={{ margin: 0, fontSize: 17, color: 'var(--lw-text)', letterSpacing: '-.3px' }}>지금 써야 할 키워드 <small style={{ fontSize: 13, color: 'var(--lw-accent-ink)', fontWeight: 500 }}>{platformLabel} · {picks.length}개</small></h3>
            <p style={{ margin: '4px 0 12px', fontSize: 13, color: 'var(--lw-text-secondary)' }}>데이터랩 주별 실측으로 <b style={{ color: 'var(--lw-text)' }}>새로 검색되기 시작했거나</b> <b style={{ color: 'var(--lw-positive)' }}>지금 검색 관심이 오르고 있거나</b> <b style={{ color: 'var(--lw-accent-ink)' }}>작년 이맘때 곧 올랐던</b> 소재 중, 검색량 대비 블로그 문서가 적은 것만 골랐습니다.</p>
            <div style={{ display: 'grid', gap: 8 }}>
                {picks.map((c) => {
                    const comp = adsenseCompetition(c, now);
                    const m = c.metrics || ({} as AdsenseCard['metrics']);
                    return (
                        <div key={c.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 16px', padding: '12px 12px', border: '1px solid var(--lw-line)', borderRadius: 10, background: 'var(--lw-surface)' }}>
                            <div style={{ flex: '1 1 260px', display: 'grid', gap: 3 }}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><strong style={{ fontSize: 15, color: 'var(--lw-text)' }}>{m.query || c.keyword}</strong>{c.demand && <DemandChip demand={c.demand} />}</span>
                                {c.demand && <span style={{ fontSize: 13, color: 'var(--lw-text)' }}>{c.demand.fact}</span>}
                                <span style={{ fontSize: 13, color: 'var(--lw-text-secondary)' }}>월 검색 {typeof m.searchVolume === 'number' ? m.searchVolume.toLocaleString('ko-KR') : '—'} · 문서 {typeof m.documentCount === 'number' ? m.documentCount.toLocaleString('ko-KR') : '—'} · 문서/검색 {comp.ratio !== null ? `${comp.ratio.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}배` : '—'} · 고수 {blogCount(c)}곳</span>
                            </div>
                            <DemandLine c={c} />
                            <button type="button" onClick={() => onPick(m.query || c.keyword)} style={{ border: '1px solid var(--lw-accent-line)', background: 'var(--lw-surface)', color: 'var(--lw-text)', borderRadius: 10, padding: '8px 12px', fontSize: 13, minHeight: 44 }}>이 소재 보기</button>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
