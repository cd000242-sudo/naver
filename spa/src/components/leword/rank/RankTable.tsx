import { bestWord, KIND_LABEL, kindOf, type AuditRow } from '../../../lib/rankAudit';

/** All posts in the order they were written, for readers who want the plain sheet. */
export default function RankTable({ rows }: { rows: AuditRow[] }) {
    const google = rows.some((row) => row.engines && row.engines.google !== 'blocked');
    return (
        <div className="lw-table-scroll">
            <table className="lw-table lw-audit-table">
                <thead><tr>{['글', '쓴 날', '찾는 말', '순위', '한 달 검색', '제목 검색', ...(google ? ['구글'] : []), '상태'].map((head) => <th key={head} scope="col">{head}</th>)}</tr></thead>
                <tbody>
                    {rows.map((row) => {
                        const word = bestWord(row);
                        return (
                            <tr key={row.link}>
                                <td className="lw-rank-title"><a href={row.link} target="_blank" rel="noreferrer">{row.title}</a></td>
                                <td>{row.publishedAt || '—'}</td>
                                <td>{word?.word ?? '—'}</td>
                                <td>{word?.rank != null ? `${word.rank}위` : '—'}</td>
                                <td>{word ? word.volume.toLocaleString('ko-KR') : '—'}</td>
                                <td>{row.titleChecked ? (row.titleRank !== null ? `${row.titleRank}위` : '없음') : '—'}</td>
                                {google && <td>{row.engines?.google === 'found' ? '나옴' : row.engines?.google === 'not-found' ? '안 나옴' : '—'}</td>}
                                <td>{KIND_LABEL[kindOf(row)]}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}
