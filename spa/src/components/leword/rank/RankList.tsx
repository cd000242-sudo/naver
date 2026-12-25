import { useState } from 'react';
import { bestWord, fixFirst, KIND_LABEL, kindOf, rowMove, rowReason, type AuditRow, type RowKind } from '../../../lib/rankAudit';
import type { RankHistory } from '../../../lib/rankHistory';
import { RowFigure } from '../now/PickBoard';
import { naverSearchUrl } from '../preemptionMeta';
import KeywordGraph from '../shared/KeywordGraph';

const STEP = 5;
const ORDER: Record<RowKind, number> = { near: 0, top: 1, far: 2, out: 3, missing: 4, quiet: 5, error: 6, wait: 7 };
const is = (...kinds: RowKind[]) => (row: AuditRow) => kinds.includes(kindOf(row));

interface Props { rows: AuditRow[]; history: RankHistory; day: string; busy: boolean; onDoctor: (row: AuditRow) => void; onTabs: (row: AuditRow) => void; onAgain: (link: string) => void; onAnalyze?: (keyword: string) => void }

const seat = (rank: number | null) => (rank === null ? '100위 밖' : `${rank}위`);

/** Posts one by one, those a small change can carry onto the first page first. One is open at a time. */
export default function RankList({ rows, history, day, busy, onDoctor, onTabs, onAgain, onAnalyze }: Props) {
    const [group, setGroup] = useState('');
    const [open, setOpen] = useState<string | null>(null);
    const [shown, setShown] = useState(STEP);
    const volume = (row: AuditRow) => bestWord(row)?.volume ?? 0;
    const measured = rows.filter((row) => kindOf(row) !== 'wait').sort((a, b) => ORDER[kindOf(a)] - ORDER[kindOf(b)] || volume(b) - volume(a));
    const groups = [
        { name: '오늘 손볼 글', rows: fixFirst(rows) },
        { name: '첫 화면', rows: measured.filter(is('top')) },
        { name: '순위 밖', rows: measured.filter(is('far', 'out')) },
        { name: '안 잡힘', rows: measured.filter(is('missing')) },
        { name: '찾는 말 없음', rows: measured.filter(is('quiet')) },
        { name: '전체', rows: measured },
    ].filter((item) => item.rows.length);
    if (!groups.length) return null;
    const current = groups.find(({ name }) => name === group) ?? groups[0];
    return (
        <section className="nw pb rk-list" aria-label="글별 순위">
            <div className="nw-chips" role="group" aria-label="글 나눠 보기">
                {groups.map((item) => <button key={item.name} type="button" aria-pressed={item === current} onClick={() => { setGroup(item.name); setOpen(null); setShown(STEP); }}>{item.name} <b>{item.rows.length}</b></button>)}
            </div>
            {current.name === '찾는 말 없음' && <p className="nw-note">홈판에 올릴 글이면 괜찮습니다. 검색으로 들어오게 하려면 제목에 사람들이 찾는 말을 하나 넣어 주세요.</p>}
            <ol className="nw-list">
                {current.rows.slice(0, shown).map((row) => {
                    const word = bestWord(row);
                    const move = rowMove(row, history, day);
                    const opened = open === row.link;
                    return (
                        <li key={row.link}>
                            <button type="button" className="nw-row" aria-expanded={opened} onClick={() => setOpen(opened ? null : row.link)}>
                                <span className="nw-row-word"><strong>{word ? word.word : row.title}</strong><small>{word ? row.title : rowReason(row)}</small></span>
                                <RowFigure label="지금">{word ? seat(word.rank) : KIND_LABEL[kindOf(row)]}</RowFigure>
                                <RowFigure label="한 달 검색">{word ? word.volume.toLocaleString('ko-KR') : '—'}</RowFigure>
                                <RowFigure label="지난번">{move ? <span className={`rk-move is-${move.way}`}>{{ up: '▲ 오름', new: '▲ 새로', down: '▼ 내림', gone: '▼ 빠짐', same: '같음' }[move.way]}</span> : '—'}</RowFigure>
                            </button>
                            {opened && (
                                <div className="rk-open">
                                    <p><b>{rowReason(row)}</b>{move && move.way !== 'same' && ` ${move.text}.`}</p>
                                    {row.words.length > 1 && <ul>{row.words.map((item) => <li key={item.word}><a href={naverSearchUrl(item.word)} target="_blank" rel="noreferrer">{item.word}</a> {seat(item.rank)} · 한 달 {item.volume.toLocaleString('ko-KR')}번</li>)}</ul>}
                                    <div className="nw-actions">
                                        <button type="button" className="is-main" onClick={() => onDoctor(row)}>고칠 점 보기</button>
                                        {word && <a href={`https://search.naver.com/search.naver?ssc=tab.blog.all&query=${encodeURIComponent(word.word)}`} target="_blank" rel="noreferrer">네이버에서 보기 ↗</a>}
                                        <a href={row.link} target="_blank" rel="noreferrer">글 열기 ↗</a>
                                        <button type="button" onClick={() => onAgain(row.link)} disabled={busy}>고친 뒤 다시 재기</button>
                                        <button type="button" onClick={() => onTabs(row)}>통합검색 · 웹 순위</button>
                                        {word && onAnalyze && <button type="button" onClick={() => onAnalyze(word.word)}>이 말 분석</button>}
                                    </div>
                                    {word && <KeywordGraph keyword={word.word} />}
                                    {word && word.rank !== null && !word.live && <small>검색 화면을 못 열어 네이버 자료로 센 순위입니다. 보이는 순서와 다를 수 있습니다.</small>}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ol>
            {current.rows.length > shown && (
                <div className="nw-more">
                    <button type="button" onClick={() => setShown(shown + STEP)}>{Math.min(STEP, current.rows.length - shown)}개 더 보기</button>
                    <button type="button" onClick={() => setShown(current.rows.length)}>{current.rows.length}개 모두 보기</button>
                </div>
            )}
        </section>
    );
}
