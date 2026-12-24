import { SEAT_LABEL, seatProof, type Seat } from '../../../lib/seatNow.mjs';

/** What the first page showed for this search: a label and one sentence of fact. Safe on a locked row, it does not name the search. */
export default function SeatLine({ seat }: { seat: Seat | undefined }) {
    if (!seat) return null;
    return <p className={`sn-line is-${seat.seat}`}><b>{SEAT_LABEL[seat.seat]}</b> {seatProof(seat)}</p>;
}
