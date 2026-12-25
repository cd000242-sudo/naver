import { useState } from 'react';
import { frontalCount } from '../../../lib/expansionTier';
import { formatCount } from '../../../lib/keywordApi';
import { STANDING_LABEL, type RankedWord } from '../../../lib/keywordVerdict';
import { RowFigure } from '../now/PickBoard';

const STEP = 5;
const GROUPS: ReadonlyArray<{ name: string; has: (row: RankedWord) => boolean }> = [
    { name: '전체', has: () => true },
    { name: '써 볼 만한 말', has: (row) => row.standing === 'open' },
    { name: '같은 주제', has: (row) => row.tier === 1 },
    { name: '방향이 다른 말', has: (row) => row.tier === 2 },
    { name: '새 가지', has: (row) => row.tier >= 3 },
];

interface Props { rows: RankedWord[]; busy: boolean; done: boolean; onDig: (keyword: string) => void }

/** Where to go from here: the best standing first, five at a time. Pressing a word measures it. */
export default function NextWords({ rows, busy, done, onDig }: Props) {
    const [group, setGroup] = useState(GROUPS[0].name);
    const [shown, setShown] = useState(STEP);
    if (!rows.length) {
        return done ? <p className="nw-note">더 이어지는 말이 없습니다. 이 말이 가장 좁은 말이니, 판정이 좋으면 그대로 쓰세요.</p> : <p className="an-wait" role="status">이어서 쓸 만한 말을 찾는 중입니다.</p>;
    }
    const chips = GROUPS.map((chip) => ({ ...chip, rows: rows.filter(chip.has) })).filter((chip) => chip.rows.length);
    const list = chips.find(({ name }) => name === group)?.rows ?? rows;
    const open = rows.filter((row) => row.standing === 'open').length;
    return (
        <section className="nw pb an-next" aria-labelledby="an-next-title">
            <header className="nw-head">
                <h2 id="an-next-title">이어서 쓸 만한 말 <b>{rows.length}</b></h2>
                <p>{busy ? '쌓인 글을 재는 중입니다. 다 재면 쓸 만한 말부터 다시 세웁니다.' : open ? `${open}개는 찾는 사람이 쌓인 글보다 많습니다.` : '찾는 사람이 쌓인 글보다 많은 말은 아직 없습니다.'} 누르면 그 말로 이어서 잽니다.</p>
            </header>
            {chips.length > 2 && (
                <div className="nw-chips" role="group" aria-label="이어서 쓸 말 종류">
                    {chips.map((chip) => (
                        <button key={chip.name} type="button" aria-pressed={chip.name === group} onClick={() => { setGroup(chip.name); setShown(STEP); }}>{chip.name} <b>{chip.rows.length}</b></button>
                    ))}
                </div>
            )}
            <ol className="nw-list">
                {list.slice(0, shown).map((row) => {
                    const page = Math.min(10, row.titles?.length ?? 0);
                    const frontal = frontalCount(row.titles, row.keyword);
                    return (
                        <li key={row.keyword}>
                            <button type="button" className="nw-row" onClick={() => onDig(row.keyword)}>
                                <span className="nw-row-word"><strong>{row.keyword}</strong><small className={`an-standing is-${row.standing}`}>{busy && row.docs === undefined ? '재는 중' : STANDING_LABEL[row.standing]}</small></span>
                                <RowFigure label="한 달 검색">{formatCount(row.searchVolume)}</RowFigure>
                                <RowFigure label="쌓인 글">{typeof row.docs === 'number' ? formatCount(row.docs) : '—'}</RowFigure>
                                <RowFigure label="노란 칸">{frontal === null ? '—' : `${page - Math.min(page, frontal)}/${page}`}</RowFigure>
                            </button>
                        </li>
                    );
                })}
            </ol>
            {list.length > shown && (
                <div className="nw-more">
                    <button type="button" onClick={() => setShown(shown + STEP)}>{Math.min(STEP, list.length - shown)}개 더 보기</button>
                    <button type="button" onClick={() => setShown(list.length)}>{list.length}개 모두 보기</button>
                </div>
            )}
        </section>
    );
}
