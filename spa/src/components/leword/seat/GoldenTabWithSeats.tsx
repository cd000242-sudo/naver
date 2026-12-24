import { useEffect, useState } from 'react';
import { loadKeywordEnrich, type KeywordEnrich } from '../../../lib/keywordEnrich.mjs';
import { loadSeats, type SeatMap, type SeatView } from '../../../lib/seatNow.mjs';
import GoldenTab from '../GoldenTab';
import './seat.css';

/** Reads what is joined to the golden board (search trend, first-page seats) and hands it over: state added inside GoldenTab would shift the hook order its screen tests rely on. */
export default function GoldenTabWithSeats(props: { onAnalyze: (keyword: string) => void; onPlan?: (keyword: string) => void }) {
    const [enrich, setEnrich] = useState<Map<string, KeywordEnrich>>(() => new Map());
    const [seats, setSeats] = useState<SeatMap>(() => new Map());
    const [seatPick, setSeatPick] = useState<SeatView | null>(null);
    useEffect(() => {
        let alive = true;
        void loadKeywordEnrich().then((map) => { if (alive) setEnrich(map); });
        void loadSeats().then((map) => { if (alive) setSeats(map); });
        return () => { alive = false; };
    }, []);
    return <GoldenTab {...props} enrich={enrich} seats={seats} seatPick={seatPick} onSeatPick={setSeatPick} />;
}
