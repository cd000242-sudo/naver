import { useEffect, useState, type ReactNode } from 'react';
import { loadAffiliateNow, measuredLabel, priceText, withinDays, type AffiliateNowData } from '../../../lib/affiliateNow.mjs';
import { useEvidenceClock } from '../useEvidenceClock';
import SeatPhone from './SeatPhone';
import './now.css';

/** The search word stays hidden until the visitor may use LEWORD ("○○냄비"): the seats are the real ones. */
const hide = (word: string) => `${'○'.repeat(Math.max(1, word.length - 2))}${word.slice(-2)}`;

/**
 * First thing on /leword, before and after login: not a number but the page itself, with a post of a small blog on it.
 * Shown only while the file is fresh. The page it shows is today's, so an old file must not speak.
 */
export default function LewordHero({ masked, action }: { masked: boolean; action: (count: number) => ReactNode }) {
    const [data, setData] = useState<AffiliateNowData | null>(null);
    const now = useEvidenceClock();
    useEffect(() => { let alive = true; void loadAffiliateNow().then((next) => { if (alive) setData(next); }); return () => { alive = false; }; }, []);
    const row = data?.rows.find((candidate) => candidate.small && candidate.seats.slice(0, 9).some((seat) => seat.age === candidate.small?.age));
    if (!data || !row?.small || measuredLabel(data.builtAt, now).old) return null;
    return (
        <section className="nw nw-hero" aria-labelledby="nw-hero-title">
            <div className="nw-card">
                <div className="nw-card-copy">
                    <h2 id="nw-hero-title">하루 {Math.max(1, row.small.visitors).toLocaleString('ko-KR')}명 오는 블로그가 <span>{withinDays(row.small.age)}</span> 네이버 첫 화면에</h2>
                    <p className="nw-proof">LEWORD는 매일 아침 네이버 첫 화면을 직접 엽니다. 새 글이 실제로 올라간 자리만 골라 드립니다.</p>
                    <dl className="nw-facts">
                        <div><dt>한 달 검색</dt><dd>{row.volume.toLocaleString('ko-KR')}번</dd></div>
                        <div><dt>쌓인 블로그 글</dt><dd>{row.docs.toLocaleString('ko-KR')}개</dd></div>
                        <div><dt>파는 상품 보통 가격</dt><dd>{priceText(row.price)}</dd></div>
                    </dl>
                    <div className="nw-actions">{action(data.rows.length)}</div>
                </div>
                <SeatPhone row={row} mask={masked ? hide(row.keyword) : ''} />
            </div>
        </section>
    );
}
