import { bestWord, blogNotHeld, headline, KIND_LABEL, kindOf, rowMove, type AuditState, type RowKind } from '../../../lib/rankAudit';
import { POSTS_STEP, type Phase } from '../../../lib/blogAuditRun';
import type { RankHistory } from '../../../lib/rankHistory';
import { spokenAge } from '../../../lib/spokenAge.mjs';
import RankPhone from './RankPhone';

const PLATFORM: Record<string, string> = { naver: '네이버 블로그', tistory: '티스토리', wordpress: '워드프레스', blogspot: '블로그스팟' };
const LEGEND: RowKind[] = ['top', 'near', 'far', 'out', 'quiet', 'missing'];
const PHASE_TEXT: Record<Phase, string> = { idle: '', list: '발행한 글을 가져오는 중입니다.', words: '제목에서 사람들이 찾는 말을 고르는 중입니다.', ranks: '글마다 순위를 재는 중입니다. 다른 탭에 다녀와도 계속 잽니다.' };

interface Props { audit: AuditState; phase: Phase; more: boolean; history: RankHistory; day: string; now: number; onAgain: () => void; onMore: () => void; onContinue: () => void; onStop: () => void }

/** The whole blog at a glance: one square a post, newest first, and the best seat drawn on the phone. */
export default function RankSummary({ audit, phase, more, history, day, now, onAgain, onMore, onContinue, onStop }: Props) {
    const { rows } = audit;
    const kinds = rows.map(kindOf);
    const busy = phase !== 'idle';
    const left = kinds.filter((kind) => kind === 'wait').length;
    const seated = rows.filter((row) => bestWord(row)?.rank != null).sort((a, b) => {
        const [x, y] = [bestWord(a)!, bestWord(b)!];
        return Number(x.rank! > 10) - Number(y.rank! > 10) || (x.rank! > 10 ? x.rank! - y.rank! : y.volume - x.volume);
    })[0];
    const best = seated && bestWord(seated);
    const moves = rows.map((row) => rowMove(row, history, day)?.way);
    const count = (...ways: string[]) => moves.filter((way) => way && ways.includes(way)).length;
    const [up, down] = [count('up', 'new'), count('down', 'gone')];
    return (
        <div className={`nw-card rk-card${best ? '' : ' is-wide'}`}>
            <div className="nw-card-copy">
                <h2>{headline(rows)}</h2>
                {best && <p className="nw-proof">가장 잘 보이는 글은 「{best.word}」 {best.rank}위입니다. 한 달에 {best.volume.toLocaleString('ko-KR')}번 찾는 말입니다.</p>}
                {blogNotHeld(rows) && <p className="nw-note" role="alert">이 블로그의 글이 네이버 검색에서 하나도 나오지 않습니다. 블로그 설정에서 검색 허용이 켜져 있는지 먼저 확인해 주세요.</p>}
                {(up > 0 || down > 0) && <p className="rk-moves">지난번보다 {up > 0 && <b>오른 글 {up}개</b>}{up > 0 && down > 0 && ' · '}{down > 0 && <b>내린 글 {down}개</b>}</p>}
                <div className="rk-squares" role="img" aria-label={LEGEND.map((kind) => `${KIND_LABEL[kind]} ${kinds.filter((item) => item === kind).length}개`).join(', ')}>
                    {kinds.map((kind, index) => <i key={rows[index].link} className={`is-${kind}`} />)}
                </div>
                <ul className="rk-legend" aria-hidden="true">
                    {LEGEND.map((kind) => ({ kind, total: kinds.filter((item) => item === kind).length })).filter(({ total }) => total > 0).map(({ kind, total }) => <li key={kind}><i className={`is-${kind}`} />{KIND_LABEL[kind]} <b>{total}</b></li>)}
                </ul>
                {busy && <p className="rk-phase" role="status">{PHASE_TEXT[phase]}{phase === 'ranks' && ` ${rows.length - left}/${rows.length}`}</p>}
                <div className="nw-actions">
                    {busy ? <button type="button" onClick={onStop}>멈추기</button> : (
                        <>
                            {left > 0 ? <button type="button" className="is-main" onClick={onContinue}>남은 글 {left}개 이어서 재기</button> : <button type="button" className="is-main" onClick={onAgain}>다시 재기</button>}
                            {more && <button type="button" onClick={onMore}>글 {POSTS_STEP}개 더 재기</button>}
                        </>
                    )}
                </div>
                <p className="rk-when">{PLATFORM[audit.platform] || audit.platform} · 최근 글 {rows.length}개 · {spokenAge(Math.max(0, (now - Date.parse(audit.checkedAt)) / 86_400_000))} 잼</p>
            </div>
            {best && <RankPhone key={seated.link} word={best} title={seated.title} />}
        </div>
    );
}
