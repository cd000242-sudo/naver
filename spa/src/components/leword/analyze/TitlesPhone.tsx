import type { CSSProperties } from 'react';
import { openSeats } from '../../../lib/keywordVerdict';

const SEATS = 10;

/** The first ten blog posts of the search with their real titles. Yellow = the title does not carry the word. */
export default function TitlesPhone({ keyword, titles, busy }: { keyword: string; titles?: readonly string[]; busy: boolean }) {
    const seats = openSeats(titles, keyword);
    const free = seats.filter(Boolean).length;
    return (
        <figure className="nw-phone an-phone" aria-busy={busy && !titles}>
            <div className="nw-phone-bar" aria-hidden="true"><b>N</b><span>{keyword}</span></div>
            <figcaption>
                {titles?.length ? free > 0 ? <>첫 화면 블로그 글 {seats.length}개 · <b>노란 칸 {free}개</b>는 제목에 이 말이 없음</> : `첫 화면 블로그 글 ${seats.length}개 모두 제목에 이 말이 있음`
                    : busy ? '첫 화면을 여는 중입니다' : '첫 화면을 열지 못했습니다'}
            </figcaption>
            <ol>
                {titles?.length
                    ? titles.slice(0, SEATS).map((title, index) => (
                        <li key={`${index}-${title}`} className={seats[index] ? 'is-fresh' : ''} style={{ '--nw-turn': index } as CSSProperties}><span>{title}</span></li>
                    ))
                    : Array.from({ length: SEATS }, (_, index) => <li key={index} className="is-blank" aria-hidden="true"><i /><i /></li>)}
            </ol>
        </figure>
    );
}
