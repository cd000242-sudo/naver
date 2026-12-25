import type { CSSProperties } from 'react';
import { FIRST_PAGE, type MeasuredWord } from '../../../lib/rankAudit';

/** The first page of one search with this blog's post on its seat. Off the page, the gap under it stays visible. */
export default function RankPhone({ word, title }: { word: MeasuredWord; title: string }) {
    const rank = word.rank!;
    const seats = Array.from({ length: FIRST_PAGE }, (_, index) => index + 1);
    const mine = <><b>{rank}위</b><span>{title}</span></>;
    return (
        <figure className="nw-phone an-phone rk-phone">
            <div className="nw-phone-bar" aria-hidden="true"><b>N</b><span>{word.word}</span></div>
            <figcaption>블로그 탭 첫 화면 10칸 · <b>노란 칸</b>이 내 글</figcaption>
            <ol>
                {seats.map((seat, index) => (seat === rank
                    ? <li key={seat} className="is-fresh is-mine" style={{ '--nw-turn': index } as CSSProperties}>{mine}</li>
                    : <li key={seat} aria-hidden="true"><b>{seat}</b><i /></li>))}
                {rank > FIRST_PAGE && <li className="is-fresh is-mine is-below">{mine}</li>}
            </ol>
        </figure>
    );
}
