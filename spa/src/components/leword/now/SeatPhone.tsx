import type { CSSProperties } from 'react';
import { spokenAge, type NowRow } from '../../../lib/affiliateNow.mjs';

const WEEK = 7;

/**
 * The first page of the search, drawn seat by seat in its real order: yellow = written this week.
 * `mask` hides the search word (first screen, before login); the seats stay the measured ones.
 */
export default function SeatPhone({ row, mask = '' }: { row: NowRow; mask?: string }) {
    const seats = row.seats.slice(0, 9);
    // The seat of the small blog is the proof in the sentence: it carries its visitors.
    const proof = row.small ? seats.findIndex((seat) => seat.kind === 'blog' && seat.age === row.small?.age) : -1;
    return (
        <figure className="nw-phone" aria-label={`${mask || row.keyword} 네이버 첫 화면의 글 ${seats.length}개, 이번 주에 쓴 블로그 글 ${row.week}개`}>
            <div className="nw-phone-bar" aria-hidden="true"><b>N</b><span>{mask || row.keyword}</span></div>
            <ol aria-hidden="true">
                {seats.map((seat, index) => {
                    const fresh = seat.kind === 'blog' && seat.age !== null && seat.age <= WEEK;
                    return (
                        <li key={index} className={fresh ? 'is-fresh' : ''} style={{ '--nw-turn': index } as CSSProperties}>
                            <i /><i />
                            {index === proof && row.small && <em>하루 {Math.max(1, row.small.visitors).toLocaleString('ko-KR')}명 블로그</em>}
                            <time>{spokenAge(seat.age)}</time>
                        </li>
                    );
                })}
            </ol>
        </figure>
    );
}
