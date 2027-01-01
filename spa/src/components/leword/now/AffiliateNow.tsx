import { useEffect, useState } from 'react';
import { categoriesOf, isRising, loadAffiliateNow, measuredLabel, priceText, rowLine, type AffiliateNowData, type NowRow } from '../../../lib/affiliateNow.mjs';
import { useEvidenceClock } from '../useEvidenceClock';
import NowCard from './NowCard';
import './now.css';

const STEP = 5;
const ALL = '전체';
const RISING = '이번 주 뜨는 것';

/** The seats of one search as twelve small marks, so the list can be compared without opening every row. */
function SeatStrip({ row }: { row: NowRow }) {
    return (
        <span className="nw-strip" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => {
                const seat = row.seats[index];
                return <i key={index} className={!seat ? 'is-none' : seat.kind === 'blog' && seat.age !== null && seat.age <= 7 ? 'is-fresh' : ''} />;
            })}
        </span>
    );
}

/** Top of the commission tab: what is worth a post today, the most certain first. One row is open at a time. */
export default function AffiliateNow({ onPlan, onAnalyze }: { onPlan: (keyword: string) => void; onAnalyze: (keyword: string) => void }) {
    const [data, setData] = useState<AffiliateNowData | null | undefined>(undefined);
    const [category, setCategory] = useState(ALL);
    const [open, setOpen] = useState<string | null>(null);
    const [shown, setShown] = useState(STEP);
    const now = useEvidenceClock();
    useEffect(() => { let alive = true; void loadAffiliateNow().then((next) => { if (alive) setData(next); }); return () => { alive = false; }; }, []);

    if (data === undefined) return <section className="nw nw-wait" aria-busy="true"><h1>오늘 쓸 제휴 글감</h1><p>오늘 확인한 목록을 가져오는 중입니다.</p></section>;
    if (data === null) return <section className="nw nw-wait"><h1>오늘 쓸 제휴 글감</h1><p>오늘 목록을 가져오지 못했습니다. 잠시 뒤 새로고침해 주세요. 플랫폼별 상품은 아래에서 볼 수 있습니다.</p></section>;

    const categories = categoriesOf(data.rows);
    const rising = data.rows.filter(isRising);
    const rows = category === ALL ? data.rows : category === RISING ? rising : data.rows.filter((row) => row.categoryName === category);
    const chips = [{ name: ALL, count: data.rows.length }, { name: RISING, count: rising.length }, ...categories].filter(({ count }) => count > 0);
    const current = open ?? rows[0]?.keyword;
    const measured = measuredLabel(data.builtAt, now);
    const choose = (next: string) => { setCategory(next); setOpen(null); setShown(STEP); };
    return (
        <section className="nw" aria-labelledby="nw-title">
            <header className="nw-head">
                <h1 id="nw-title">오늘 쓸 제휴 글감 <b>{data.rows.length}</b></h1>
                <p>네이버 첫 화면에서 이번 주에 쓴 블로그 글을 확인한 상품 검색어입니다. 구매 건수는 공개된 경우에만 표시합니다. <span className={measured.old ? 'is-old' : ''}>{measured.text}</span></p>
            </header>
            {measured.old && <p className="nw-note" role="status">매일 아침 바뀌는 목록인데 아직 새로 확인하지 못했습니다. 쓰기 전에 「첫 화면 직접 보기」로 한 번 더 보세요.</p>}
            <div className="nw-chips" role="group" aria-label="상품 종류">
                {chips.map(({ name, count }) => (
                    <button key={name} type="button" aria-pressed={category === name} onClick={() => choose(name)}>{name} <b>{count}</b></button>
                ))}
            </div>
            <ol className="nw-list">
                {rows.slice(0, shown).map((row) => (
                    <li key={row.keyword} className={row.keyword === current ? 'is-open' : ''}>
                        {row.keyword === current ? <NowCard row={row} onPlan={onPlan} onAnalyze={onAnalyze} /> : (
                            <button type="button" className="nw-row" aria-expanded="false" onClick={() => setOpen(row.keyword)}>
                                <SeatStrip row={row} />
                                <span className="nw-row-word"><strong>{row.keyword}</strong><small>{rowLine(row)}</small></span>
                                <span className="nw-row-figure"><small>한 달 검색</small>{row.volume.toLocaleString('ko-KR')}</span>
                                <span className="nw-row-figure"><small>쌓인 글</small>{row.docs.toLocaleString('ko-KR')}</span>
                                <span className="nw-row-figure"><small>보통 가격</small>{priceText(row.price)}</span>
                            </button>
                        )}
                    </li>
                ))}
            </ol>
            {rows.length > shown && (
                <div className="nw-more">
                    <button type="button" onClick={() => setShown(shown + STEP)}>{Math.min(STEP, rows.length - shown)}개 더 보기</button>
                    <button type="button" onClick={() => setShown(rows.length)}>{rows.length}개 모두 보기</button>
                </div>
            )}
        </section>
    );
}
