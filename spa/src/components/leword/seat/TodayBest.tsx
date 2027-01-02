import { useState } from 'react';
import { bestTopic, KIND_LABEL, volumeText, type BestBoard, type BestRow } from '../../../lib/todayBest.mjs';
import type { SeatMap } from '../../../lib/seatNow.mjs';
import { FREE_PICK_ROWS } from '../../../lib/todayPicksModel';
import { naverSearchUrl } from '../preemptionMeta';
import KeywordGraph from '../shared/KeywordGraph';
import BestPlanPanel from './BestPlanPanel';
import { asQuestion } from '../../../lib/bestPlan';
import SeatLine from './SeatLine';
import './seat.css';
import './today-best.css';

const time = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Word({ row, topic, isNew = false, seats, onAnalyze }: { row: BestRow; topic: string; isNew?: boolean; seats: SeatMap; onAnalyze?: (keyword: string) => void }) {
    const [plan, setPlan] = useState(false);
    return (
        <li>
            <div className="tb-main">
                <p className="tb-name">
                    <a href={naverSearchUrl(row.keyword)} target="_blank" rel="noreferrer">{row.keyword}</a>
                    <b className={`tb-kind is-${row.kind}`}>{KIND_LABEL[row.kind]}</b>
                    {isNew && <b className="tb-kind is-today">오늘 새로</b>}
                </p>
                <p className="tb-want">{asQuestion(row.want)}</p>
                <p className="tb-why">{row.why}.</p>
                <SeatLine seat={seats.get(row.keyword)} />
                {row.also.length > 0 && <p className="tb-also"><b>한 글에 같이 담을 말</b> {row.also.join(' · ')}</p>}
                {row.own && <p className="tb-also">직접 써 봤거나 가 본 분에게 맞는 말입니다.</p>}
            </div>
            <div className="tb-side">
                <p><span>월 검색</span><b>{volumeText(row)}</b></p>
                <KeywordGraph keyword={row.keyword} series={row.weeks} unit="week" />
                <div className="tb-do">
                    <button type="button" className="sn-go is-plan" aria-expanded={plan} aria-label={`${row.keyword} 글 방향`} onClick={() => setPlan(!plan)}>{plan ? '접기' : '글 방향'}</button>
                    {onAnalyze && <button type="button" className="sn-go" onClick={() => onAnalyze(row.keyword)}>분석</button>}
                </div>
            </div>
            {plan && <BestPlanPanel row={row} topic={topic} />}
        </li>
    );
}

/** What to write today in one topic. A guest sees the first rows of every topic, as on the full board. */
export default function TodayBest({ board, topic, seats, unlocked, onAnalyze }: {
    board: BestBoard; topic: string; seats: SeatMap; unlocked: boolean; onAnalyze?: (keyword: string) => void;
}) {
    const [more, setMore] = useState(false);
    const { rows, still } = bestTopic(board, topic, seats);
    const fresh = rows.filter(({ day }) => day === 1).length;
    const open = unlocked ? rows : rows.slice(0, FREE_PICK_ROWS);
    return (
        <section className="sn-picks tb" aria-labelledby="tb-title">
            <div className="sn-picks-head">
                <h3 id="tb-title">{topic}, 오늘 쓸 말 <b>{rows.length}</b></h3>
                <p>지금 검색이 오르거나 곧 오를 때가 된 말만 골랐습니다. {fresh > 0 && fresh < rows.length && `오늘 새로 올라온 말이 ${fresh}개입니다. `}같은 주제는 이틀까지만 보여 드립니다. {time(board.builtAt)} 기준.</p>
            </div>
            {open.length > 0
                ? <ol className="tb-list">{open.map((row) => <Word key={row.keyword} row={row} topic={topic} isNew={row.day === 1 && fresh < rows.length} seats={seats} onAnalyze={onAnalyze} />)}</ol>
                : <p className="sn-empty">오늘 이 분야에는 새로 쓸 이유가 확인된 말이 없습니다. 아래 전체 자료에서 골라 보세요.</p>}
            {open.length < rows.length && <p className="sn-empty">로그인하면 {rows.length - open.length}개가 더 보입니다.</p>}
            {unlocked && still.length > 0 && <>
                <button type="button" className="sn-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? '접기' : `며칠 전부터 보여 드린 말 중 아직 오르는 말 ${still.length}개`}</button>
                {more && <ol className="tb-list">{still.map((row) => <Word key={row.keyword} row={row} topic={topic} seats={seats} onAnalyze={onAnalyze} />)}</ol>}
            </>}
        </section>
    );
}
