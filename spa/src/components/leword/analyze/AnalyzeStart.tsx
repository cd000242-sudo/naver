import { useEffect, useState } from 'react';
import { loadTodayWords, recentWords, type TodayWord } from '../../../lib/analyzeStart';
import { formatCount } from '../../../lib/keywordApi';

/** Before the first word: something real to press, instead of an empty page. */
export default function AnalyzeStart({ onPick }: { onPick: (keyword: string) => void }) {
    const [today, setToday] = useState<TodayWord[]>([]);
    const [recent] = useState(recentWords);
    useEffect(() => { let alive = true; void loadTodayWords().then((words) => { if (alive) setToday(words); }); return () => { alive = false; }; }, []);
    return (
        <div className="nw-card an-start is-wide">
            <div className="nw-card-copy">
                <h2>쓰기 전에, 되는 말인지부터</h2>
                <p className="nw-proof">찾는 사람 수, 쌓인 글, 첫 화면에 올라간 글 10개를 네이버에서 바로 재서 써도 되는지 한 줄로 답합니다.</p>
                {today.length > 0 && (
                    <div className="an-today">
                        <h3>2주 전보다 더 찾는 말 · 눌러 보세요</h3>
                        <ul>
                            {today.map(({ keyword, searchVolume, rise }) => (
                                <li key={keyword}><button type="button" onClick={() => onPick(keyword)}><strong>{keyword}</strong><small>한 달 {formatCount(searchVolume)}번 · {rise.toFixed(1)}배로 늘어남</small></button></li>
                            ))}
                        </ul>
                    </div>
                )}
                {recent.length > 0 && (
                    <div className="an-recent">
                        <h3>전에 잰 말</h3>
                        <div>{recent.map((word) => <button key={word} type="button" onClick={() => onPick(word)}>{word}</button>)}</div>
                    </div>
                )}
            </div>
        </div>
    );
}
