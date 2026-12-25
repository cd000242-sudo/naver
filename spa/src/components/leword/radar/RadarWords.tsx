import type { RadarResult } from '../../../lib/radarRun';
import KeywordGraph from '../shared/KeywordGraph';

/** The words the places were found with. Another word of the same post is one press away. */
export default function RadarWords({ result, busy, onAdd, onAi }: { result: RadarResult; busy: boolean; onAdd: (word: string) => void; onAi: () => void }) {
    const { words, used, topic, byAi } = result;
    return (
        <div className="rd-words">
            {topic.url && <p className="rd-post"><small>내 글</small> <a href={topic.url} target="_blank" rel="noreferrer">{topic.title}</a></p>}
            <ul>
                {words.map(({ word, volume }) => (used.includes(word)
                    ? <li key={word} className="is-used"><b>{word}</b>{volume !== null && <small>한 달 {volume.toLocaleString('ko-KR')}번</small>}<KeywordGraph keyword={word} /></li>
                    : <li key={word}><button type="button" onClick={() => onAdd(word)} disabled={busy}>+ {word}{volume !== null && <small> 한 달 {volume.toLocaleString('ko-KR')}번</small>}</button></li>))}
                {!byAi && <li><button type="button" onClick={onAi} disabled={busy}>AI로 더 찾고 고르기 <small>리워드 앱</small></button></li>}
            </ul>
        </div>
    );
}
