import { useEffect, useRef, useState } from 'react';
import { light } from '../../styles/tokens';

/**
 * 수요 그래프 — 네이버 데이터랩 24개월 실측 시계열을 그대로 그린다.
 *
 * 전에는 '그래프보기'가 데이터랩으로 링크만 보냈는데, 그 주소는 키워드를
 * 채워주지 못해 빈 검색 폼이 떴다(사장님 지적 2026-08-19 "그래프 아직 안 고쳤네").
 * 배치가 어차피 재던 시계열을 보드에 실어, 여기서 직접 그린다 — 추정이 아니라
 * 실측이고, 값의 뜻(상대치, 최대=100)을 화면에 그대로 적는다.
 *
 * 디자인 규칙(design-taste-frontend·impeccable 검사 기준):
 * 글자 11px 미만 금지 · 색 글로우 금지 · 중립 격자 · 정점 하나만 강조.
 */

export type DemandPoint = { period: string; ratio: number };

/**
 * 그릴 시계열을 고른다.
 *
 * 두 실측이 있고 **서로 다른 그림이다**(사장님 질문 2026-08-21 "크게 보면 같은
 * 그래프인데 왜 모양이 다른가요"). 카드의 작은 선은 30일 일별이고, 이 창의
 * 큰 선은 21~24개월 월별이다. 확대판이 아니라 기간도 단위도 다른 두 자료라
 * 모양이 같을 수가 없다. 그래서 둘 다 넘겨 주고 창에서 갈아 볼 수 있게 한다 —
 * 하나만 보여 주면 "왜 다르지"가 계속 남는다.
 *
 * 30일 배열에는 월 라벨이 없으므로 "N일 전"을 계산한다 — 실측 순서 그대로다.
 */
export type ChartRange = { points: DemandPoint[]; caption: string; id: 'monthly' | 'daily' | 'weekly'; label: string };

export function pickChartSeries(row: {
    demandSeries?: DemandPoint[] | null;
    trend?: { series: number[] } | null;
    /** Weekly relative series baked by the keyword-enrich run (oldest first). */
    weekly?: number[] | null;
}): { ranges: ChartRange[] } | null {
    const ranges: ChartRange[] = [];
    const monthly = (row.demandSeries || []).filter((pt) => Number.isFinite(pt.ratio));
    if (monthly.length >= 2) {
        ranges.push({
            id: 'monthly',
            label: `${monthly.length}개월`,
            points: monthly,
            caption: `최근 ${monthly.length}개월 상대 검색량`,
        });
    }
    const daily = (row.trend?.series || []).filter((value) => Number.isFinite(value));
    if (daily.length >= 2) {
        ranges.push({
            id: 'daily',
            label: `${daily.length}일`,
            points: daily.map((ratio, index) => ({
                period: index === daily.length - 1 ? '오늘' : `${daily.length - 1 - index}일 전`,
                ratio,
            })),
            caption: `최근 ${daily.length}일 상대 검색량 — 카드의 작은 선과 같은 자료`,
        });
    }
    const weekly = (row.weekly || []).filter((value) => Number.isFinite(value));
    if (weekly.length >= 2) {
        ranges.push({
            id: 'weekly',
            label: `${weekly.length}주`,
            points: weekly.map((ratio, index) => ({
                period: index === weekly.length - 1 ? '지난주' : `${weekly.length - index}주 전`,
                ratio,
            })),
            caption: `최근 ${weekly.length}주 상대 검색량 — 카드의 작은 선과 같은 자료`,
        });
    }
    return ranges.length > 0 ? { ranges } : null;
}

const W = 720;
const H = 240;
const PAD = { top: 18, right: 16, bottom: 30, left: 40 };

/** '2025-09-01' → '25.9' — 축 라벨은 짧아야 겹치지 않는다. */
function shortPeriod(period: string): string {
    const m = String(period).match(/^(\d{2})(\d{2})-(\d{2})/);
    if (m) return `${m[2]}.${Number(m[3])}`;
    // 월 형식이 아니면(30일 폴백의 'N일 전'/'오늘') 그대로 쓴다.
    return /일 전|오늘|주 전|지난주/.test(period) ? period : String(period).slice(0, 7);
}

function DemandChartModal({ keyword, ranges, asOf, onClose }: {
    keyword: string;
    /** 볼 수 있는 기간들 — 월별과 30일. 하나뿐이면 고르개는 안 나온다. */
    ranges: ChartRange[];
    asOf?: string | null;
    onClose: () => void;
}) {
    const closeRef = useRef<HTMLButtonElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    /** 마우스가 가리키는 점 — 수치가 보여야 그래프가 읽힌다(사장님 지시 2026-08-19). */
    const [hover, setHover] = useState(-1);
    /*
     * 카드의 스파크라인과 **같은 구간**으로 연다(사장님 지적 2026-08-22
     * "어제 그래프 클릭했을 때랑 상이한 거").
     *
     * 카드에 그려진 선은 일별(30일) 시리즈인데 이 창은 늘 월별(25개월)로
     * 열렸다. 축이 다르니 같은 키워드인데 카드는 "상대값 74", 창은 "정점의
     * 65%" 처럼 숫자가 어긋나 보인다 — 사용자는 같은 값을 기대한다.
     * 일별이 있으면 그것으로 열고, 없을 때만 월별로 연다. 토글은 그대로 둔다.
     */
    const [rangeId, setRangeId] = useState(
        (ranges.find((range) => range.id === 'daily') || ranges[0])?.id,
    );
    const active = ranges.find((range) => range.id === rangeId) || ranges[0];
    const series = active?.points || [];
    const caption = active?.caption || '';

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        document.addEventListener('keydown', onKeyDown);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        closeRef.current?.focus();
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = previous;
        };
    }, [onClose]);

    const points = (series || []).filter((pt) => Number.isFinite(pt.ratio));
    if (points.length < 2) return null;

    const max = Math.max(...points.map((pt) => pt.ratio), 1);
    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;
    const x = (index: number) => PAD.left + (index / (points.length - 1)) * plotW;
    const y = (ratio: number) => PAD.top + (1 - ratio / max) * plotH;

    const line = points.map((pt, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(pt.ratio).toFixed(1)}`).join(' ');
    const area = `${line} L${x(points.length - 1).toFixed(1)},${(PAD.top + plotH).toFixed(1)} L${PAD.left},${(PAD.top + plotH).toFixed(1)} Z`;

    const peakIndex = points.reduce((best, pt, i) => (pt.ratio > points[best].ratio ? i : best), 0);
    const last = points[points.length - 1];

    // 격자선은 25% 간격 — 눈금 값(상대치)도 함께 적는다. 숫자 없는 격자는 장식이다.
    const gridLevels = [0.25, 0.5, 0.75, 1];

    return (
        <div className="lw-chart-backdrop" role="presentation" onClick={onClose}>
            <div
                className="lw-chart-modal"
                role="dialog"
                aria-modal="true"
                aria-label={`${keyword} 검색 수요 그래프`}
                onClick={(event) => event.stopPropagation()}
            >
                <header>
                    <div>
                        <h3>{keyword}</h3>
                        <p>
                            네이버 데이터랩 실측 · {caption} (정점=100)
                            {asOf ? ` · ${asOf} 기준` : ''}
                        </p>
                    </div>
                    <button ref={closeRef} type="button" onClick={onClose} aria-label="닫기">✕</button>
                </header>

                {ranges.length > 1 && (
                    <div className="lw-chart-ranges" role="group" aria-label="기간">
                        {ranges.map((range) => (
                            <button
                                key={range.id}
                                type="button"
                                className={range.id === active?.id ? 'on' : ''}
                                onClick={() => { setRangeId(range.id); setHover(-1); }}
                            >{range.label}</button>
                        ))}
                    </div>
                )}

                <svg
                    ref={svgRef}
                    viewBox={`0 0 ${W} ${H}`}
                    role="img"
                    aria-label={`${keyword} 월별 검색 추이`}
                    onMouseMove={(event) => {
                        const rect = svgRef.current?.getBoundingClientRect();
                        if (!rect || rect.width === 0) return;
                        // 화면 좌표 → viewBox 좌표 → 가장 가까운 점의 인덱스.
                        const vx = ((event.clientX - rect.left) / rect.width) * W;
                        const index = Math.round(((vx - PAD.left) / plotW) * (points.length - 1));
                        setHover(Math.max(0, Math.min(points.length - 1, index)));
                    }}
                    onMouseLeave={() => setHover(-1)}
                >
                    {gridLevels.map((level) => (
                        <g key={level}>
                            <line
                                x1={PAD.left} x2={W - PAD.right}
                                y1={y(max * level)} y2={y(max * level)}
                                stroke={light.line} strokeWidth="1"
                            />
                            <text x={PAD.left - 8} y={y(max * level) + 4} textAnchor="end" className="lw-chart-tick">
                                {Math.round(max * level)}
                            </text>
                        </g>
                    ))}

                    <path d={area} fill={light.accentSoft} />
                    <path d={line} fill="none" stroke={light.accentInk} strokeWidth="2" strokeLinejoin="round" />

                    {/* 정점 — 이야기의 핵심 한 점만 강조한다. */}
                    <circle cx={x(peakIndex)} cy={y(points[peakIndex].ratio)} r="4" fill={light.accentInk} />
                    <text
                        x={x(peakIndex)}
                        y={y(points[peakIndex].ratio) - 10}
                        textAnchor={peakIndex > points.length * 0.8 ? 'end' : 'middle'}
                        className="lw-chart-peak"
                    >정점 {shortPeriod(points[peakIndex].period)}</text>

                    {/* 마지막 달 — "지금이 어디쯤인가" */}
                    <circle cx={x(points.length - 1)} cy={y(last.ratio)} r="3.5" fill={light.text} />

                    {/* 호버 십자선 + 실측값 — 가리킨 그 점의 기간·상대값을 그대로 읽어 준다. */}
                    {hover >= 0 && (() => {
                        const pt = points[hover];
                        const hx = x(hover);
                        const anchor = hover < points.length * 0.15 ? 'start' : hover > points.length * 0.85 ? 'end' : 'middle';
                        return (
                            <g>
                                <line x1={hx} x2={hx} y1={PAD.top} y2={PAD.top + plotH} stroke={light.lineStrong} strokeWidth="1" />
                                <circle cx={hx} cy={y(pt.ratio)} r="4.5" fill={light.surface} stroke={light.accentInk} strokeWidth="2" />
                                <text x={hx} y={PAD.top - 5} textAnchor={anchor} className="lw-chart-hover">
                                    {shortPeriod(pt.period)} · {Math.round(pt.ratio)}
                                </text>
                            </g>
                        );
                    })()}

                    <text x={PAD.left} y={H - 8} textAnchor="start" className="lw-chart-tick">
                        {shortPeriod(points[0].period)}
                    </text>
                    <text x={W - PAD.right} y={H - 8} textAnchor="end" className="lw-chart-tick">
                        {shortPeriod(last.period)}
                    </text>
                </svg>

                <footer>
                    지금 수요는 정점의 {Math.round((last.ratio / points[peakIndex].ratio) * 100)}% 수준입니다.
                </footer>
            </div>
        </div>
    );
}

export default DemandChartModal;
