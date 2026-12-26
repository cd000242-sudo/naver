import { useEffect, useState, type ReactNode } from 'react';
import { loadAffiliateNow, measuredLabel, priceText, withinDays, type AffiliateNowData, type NowRow } from '../../../lib/affiliateNow.mjs';
import { useEvidenceClock } from '../useEvidenceClock';
import SeatPhone from './SeatPhone';
import './now.css';

/** The search word stays hidden until the visitor may use LEWORD ("○○냄비"): the seats are the real ones. */
const hide = (word: string) => `${'○'.repeat(Math.max(1, word.length - 2))}${word.slice(-2)}`;

type Action = (count: number) => ReactNode;
type CardProps = { row: NowRow; count: number; mask: string; action: Action; waiting?: boolean };

/** An ordinary day. Nothing of it is ever shown: it gives the waiting card the size of the real one. */
const ORDINARY: NowRow = {
    keyword: '', volume: 30_000, docs: 9_000, category: '', categoryName: '', season: null, seat: 'open', week: 0, up: null, price: 100_000, sold: 0,
    small: { age: 3, visitors: 100 },
    seats: Array.from({ length: 9 }, (_, index) => ({ kind: 'blog', age: index === 1 ? 3 : 30 })),
    product: null,
};

function HeroCard({ row, count, mask, action, waiting = false }: CardProps) {
    if (!row.small) return null;
    return (
        <section className={`nw nw-hero${waiting ? ' is-wait' : ''}`} {...(waiting ? { 'aria-hidden': true } : { 'aria-labelledby': 'nw-hero-title' })}>
            <div className="nw-card">
                <div className="nw-card-copy">
                    <h2 id="nw-hero-title">하루 {Math.max(1, row.small.visitors).toLocaleString('ko-KR')}명 오는 블로그가 <span>{withinDays(row.small.age)}</span> 네이버 첫 화면에</h2>
                    <p className="nw-proof">LEWORD는 매일 아침 네이버 첫 화면을 직접 엽니다. 새 글이 실제로 올라간 자리만 골라 드립니다.</p>
                    <dl className="nw-facts">
                        <div><dt>한 달 검색</dt><dd>{row.volume.toLocaleString('ko-KR')}번</dd></div>
                        <div><dt>쌓인 블로그 글</dt><dd>{row.docs.toLocaleString('ko-KR')}개</dd></div>
                        <div><dt>파는 상품 보통 가격</dt><dd>{priceText(row.price)}</dd></div>
                    </dl>
                    <div className="nw-actions">{action(count)}</div>
                </div>
                <SeatPhone row={row} mask={mask} />
            </div>
        </section>
    );
}

/**
 * First thing on /leword, before and after login: not a number but the page itself, with a post of a small blog on it.
 * Shown only while the file is fresh. The page it shows is today's, so an old file must not speak. Until the file is
 * here an empty card of the same size holds the place: the page below used to jump down by a whole screen.
 */
export default function LewordHero({ masked, action }: { masked: boolean; action: Action }) {
    // undefined = still on its way, null = could not be read.
    const [data, setData] = useState<AffiliateNowData | null | undefined>(undefined);
    const now = useEvidenceClock();
    useEffect(() => { let alive = true; void loadAffiliateNow().then((next) => { if (alive) setData(next); }); return () => { alive = false; }; }, []);
    if (data === undefined) return <HeroCard row={ORDINARY} count={20} mask="○○" action={action} waiting />;
    const row = data?.rows.find((candidate) => candidate.small && candidate.seats.slice(0, 9).some((seat) => seat.age === candidate.small?.age));
    if (!data || !row?.small || measuredLabel(data.builtAt, now).old) return null;
    return <HeroCard row={row} count={data.rows.length} mask={masked ? hide(row.keyword) : ''} action={action} />;
}
