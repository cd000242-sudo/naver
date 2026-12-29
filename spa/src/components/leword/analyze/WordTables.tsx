import { frontalCount, tierHeading, type ExpansionTier } from '../../../lib/expansionTier';
import { groupByIntent } from '../../../lib/intentGroups';
import { formatCount, formatPosts, type RelatedKeyword } from '../../../lib/keywordApi';
import { STANDING_LABEL, rankNextWords, type RankedWord } from '../../../lib/keywordVerdict';
import KeywordGraph from '../shared/KeywordGraph';

interface Group { name: string; rows: RankedWord[] }

function Table({ label, groups, notes, onDig }: { label: string; groups: Group[]; notes?: Map<string, string>; onDig: (keyword: string) => void }) {
    return (
        <div className="lw-table-scroll">
            <table className="lw-table" aria-label={label}>
                <thead><tr>{['검색어', '한 달 검색', '쌓인 글', '비율', '제목에 쓴 글', '판정', ''].map((head, index) => <th key={head || index} scope="col">{head}</th>)}</tr></thead>
                {groups.filter(({ rows }) => rows.length).map(({ name, rows }) => (
                    <tbody key={name}>
                        <tr className="lw-tier-row"><td colSpan={7}>{name} <em>{rows.length}</em></td></tr>
                        {rows.map((row) => {
                            const frontal = frontalCount(row.titles, row.keyword);
                            return (
                                <tr key={row.keyword}>
                                    <td title={notes?.get(row.keyword)}>{row.keyword} <KeywordGraph keyword={row.keyword} /></td>
                                    <td>{formatCount(row.searchVolume)}</td>
                                    <td>{formatPosts(row.docs, row.many)}</td>
                                    <td>{row.docs && row.searchVolume ? (row.searchVolume / row.docs).toFixed(2) : '—'}</td>
                                    <td>{frontal === null ? '—' : `${frontal}/${Math.min(10, row.titles?.length ?? 0)}`}</td>
                                    <td><span className={`an-standing is-${row.standing}`}>{STANDING_LABEL[row.standing]}</span></td>
                                    <td><button type="button" className="lw-dig" onClick={() => onDig(row.keyword)}>재 보기 →</button></td>
                                </tr>
                            );
                        })}
                    </tbody>
                ))}
            </table>
        </div>
    );
}

interface Props { keyword: string; words: RankedWord[]; related: RelatedKeyword[]; docs: Record<string, number>; many: ReadonlySet<string>; titles: Record<string, string[]>; onDig: (keyword: string) => void }

/** Every measured word at once, for readers who compare by figures: by subject, then by what the searcher wants to do. */
export default function WordTables({ keyword, words, related, docs, many, titles, onDig }: Props) {
    const ranked = rankNextWords(related.map((row) => ({ keyword: row.keyword, searchVolume: row.searchVolume, tier: 1, docs: docs[row.keyword], many: many.has(row.keyword), titles: titles[row.keyword] })));
    const notes = new Map(related.map((row) => [row.keyword, `PC ${formatCount(row.searchVolumePc)} · 휴대폰 ${formatCount(row.searchVolumeMobile)}${row.competition ? ` · 광고 경쟁 ${row.competition}` : ''}`]));
    return (
        <div className="an-tables">
            <h3>주제가 가까운 순</h3>
            <Table label="주제가 가까운 순" onDig={onDig} groups={([1, 2, 3, 4] as ExpansionTier[]).map((tier) => ({ name: tierHeading(tier, keyword), rows: words.filter((row) => row.tier === tier) }))} />
            {ranked.length > 0 && <>
                <h3>찾는 목적별</h3>
                <Table label="찾는 목적별" onDig={onDig} notes={notes} groups={groupByIntent(ranked, (row) => row.keyword, keyword).map(({ label, items }) => ({ name: label, rows: items }))} />
            </>}
            <p className="lw-note lw-note-plain">비율은 한 달 검색 ÷ 쌓인 글입니다. 1이 넘으면 찾는 사람이 쌓인 글보다 많습니다. 「제목에 쓴 글」은 첫 화면 글 10개 중 제목에 이 말이 있는 글 수이고, 8개가 넘으면 비율이 좋아도 뒤로 보냅니다.</p>
        </div>
    );
}
