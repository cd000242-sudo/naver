import { useEffect, useState, useSyncExternalStore } from 'react';
import { savedAnswer } from '../../lib/kinDesk';
import type { Place } from '../../lib/radarPlaces';
import { addWord, askAi, findPlaces, radarView, stopRadar, subscribeRadar, type RadarPhase } from '../../lib/radarRun';
import PickBoard, { RowFigure, type PickGroup } from './now/PickBoard';
import AnswerDesk from './radar/AnswerDesk';
import GatedPlaces from './radar/GatedPlaces';
import { loadMarks, withMark, type Mark } from './radar/marks';
import PlaceCard from './radar/PlaceCard';
import RadarStart from './radar/RadarStart';
import RadarWords from './radar/RadarWords';
import './now/now.css';
import './now/picks.css';
import './analyze/analyze.css';
import './radar/radar.css';

const PHASE: Record<RadarPhase, string> = {
    idle: '', read: '글 제목을 읽는 중입니다.', words: '제목에서 사람들이 찾는 말을 고르는 중입니다.',
    search: '질문을 찾아 몇 번 읽혔는지 세는 중입니다. 10초쯤 걸립니다.', ai: 'AI가 글을 읽고 자리를 고르는 중입니다. 몇 분 걸릴 수 있습니다.',
};
const TITLE = '외부유입 레이더';

/**
 * 외부유입 레이더 — 내 글이 답이 되는 질문을 찾아, 답을 써서 붙이는 데까지 돕는다. 게시는 사람이 한다.
 * AI 없이도 끝까지 돌고, 리워드 앱이 켜져 있으면 AI 가 글을 읽고 더 찾아 고른다.
 * @param initialUrl 수익 탭에서 들고 온 글 주소. 오면 바로 찾는다.
 */
export default function RadarTab({ initialUrl }: { initialUrl?: string } = {}) {
    const { result, phase, error } = useSyncExternalStore(subscribeRadar, radarView, radarView);
    const [text, setText] = useState(initialUrl || result?.topic.url || result?.topic.title || '');
    const [marks, setMarks] = useState(loadMarks);
    const [desk, setDesk] = useState<Place | null>(null);
    const busy = phase !== 'idle';
    const find = (input: string) => { setText(input); void findPlaces(input); };
    useEffect(() => { if (initialUrl && radarView().result?.topic.url !== initialUrl) find(initialUrl); }, [initialUrl]);

    const mark = (place: Place, value: Mark | null) => setMarks((old) => withMark(old, place.id, value));
    const isDone = (place: Place) => marks[place.id] === 'done';
    const places = (result?.places ?? []).filter((place) => marks[place.id] !== 'dismissed');
    const waiting = places.filter((place) => !isDone(place));
    const groups: PickGroup<Place>[] = [
        { name: '딱 맞는 질문', has: (place) => place.source !== 'cafearticle' && place.fit === 'full' && !isDone(place) },
        { name: '가까운 질문', has: (place) => place.fit === 'near' && !isDone(place) },
        { name: '카페', has: (place) => place.source === 'cafearticle' && !isDone(place) },
        { name: '답변함', has: isDone },
    ];
    const form = (
        <form className="an-search" onSubmit={(event) => { event.preventDefault(); find(text); }}>
            <input type="text" value={text} onChange={(event) => setText(event.target.value)} placeholder="내 글 주소나 주제" aria-label="내 글 주소나 주제" />
            {busy ? <button type="button" onClick={stopRadar}>멈추기</button> : <button type="submit" disabled={!text.trim()}>찾기</button>}
        </form>
    );
    const status = <>{busy && <p className="an-wait" role="status">{PHASE[phase]}</p>}{error && <p className="nw-note" role="alert">{error}</p>}</>;
    const board = result && places.length > 0;

    return (
        <div className="nw pb rd">
            {!board && (
                <>
                    <header className="nw-head"><h1>{TITLE}</h1></header>
                    {form}
                    {result && <RadarWords result={result} busy={busy} onAdd={(word) => void addWord(word)} onAi={() => void askAi()} />}
                    {status}
                    {!result && !busy && <RadarStart onPick={find} />}
                    {result && !busy && !error && <p className="nw-note">「{result.used.join('」, 「')}」로는 지금 답할 질문이 없습니다. 위에서 다른 말을 눌러 보거나, 더 짧은 주제로 찾아 주세요.</p>}
                </>
            )}
            {board && (
                <PickBoard<Place> id="radar-title" title={TITLE} lead="내 글이 답이 되는 질문 · 지금 많이 읽히는 순서" items={[...waiting, ...places.filter(isDone)]} keyOf={(place) => place.id}
                    groups={groups} groupLabel="자리 나눠 보기"
                    renderRow={(place) => (
                        <>
                            <span className="nw-row-word"><strong>{place.title}</strong><small>{place.where}{isDone(place) ? ' · 답변함' : place.ai ? ` · ${place.ai.why}` : ` · ${place.word}`}</small></span>
                            <RowFigure label="하루 읽힘">{place.perDay === null ? '—' : place.perDay.toLocaleString('ko-KR')}</RowFigure>
                            <RowFigure label="답변">{place.answers ?? '—'}</RowFigure>
                            <RowFigure label="올라온 날">{place.day ? place.day.slice(5).replace('-', '.') : '—'}</RowFigure>
                        </>
                    )}
                    renderCard={(place) => (
                        <PlaceCard place={place} postTitle={result.topic.url ? result.topic.title : ''} done={isDone(place)} drafted={Boolean(savedAnswer(place.link)?.draft)}
                            onAnswer={() => setDesk(place)} onDone={() => mark(place, isDone(place) ? null : 'done')} onHide={() => mark(place, 'dismissed')} />
                    )}
                >
                    {form}
                    <RadarWords result={result} busy={busy} onAdd={(word) => void addWord(word)} onAi={() => void askAi()} />
                    {status}
                </PickBoard>
            )}
            {result && !busy && <GatedPlaces result={result} />}
            {desk && result && <AnswerDesk key={desk.id} place={desk} topic={result.topic} onClose={() => setDesk(null)} onCopied={() => mark(desk, 'done')} />}
        </div>
    );
}
