import type { SeatCounts, SeatView } from '../../../lib/seatNow.mjs';

const VIEWS: { id: SeatView; label: string; note: string }[] = [
    { id: 'now', label: '지금 쓰면 되는 말', note: '이번 주에 쓴 글이 첫 화면에 있습니다' },
    { id: 'quiet', label: '이번 주 아무도 안 쓴 말', note: '이 말을 제목에 쓴 글을 못 찾았습니다' },
    { id: 'all', label: '전체', note: '확인한 날짜와 시즌으로 고릅니다' },
];

/** Three ways into the board, by what Naver's first page shows today. */
export default function SeatFilter({ view, counts, onPick }: { view: SeatView; counts: SeatCounts; onPick: (view: SeatView) => void }) {
    return (
        <div className="sn-filter" role="group" aria-label="네이버 첫 화면 사정으로 고르기">
            {VIEWS.map(({ id, label, note }) => (
                <button key={id} type="button" aria-pressed={view === id} onClick={() => onPick(id)}>
                    <span>{label}</span>
                    <b>{counts[id].toLocaleString('ko-KR')}</b>
                    <small>{note}</small>
                </button>
            ))}
        </div>
    );
}
