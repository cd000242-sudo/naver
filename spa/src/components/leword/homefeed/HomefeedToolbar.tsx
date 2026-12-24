import type { ReactNode } from 'react';
import type { BoardSort } from './beginnerRank';

type Option = { id: string; label: string; count: number };
type Props = {
    categories: readonly string[]; category: string; countOf: (category: string) => number; onCategory: (category: string) => void;
    options: readonly Option[]; status: string; onStatus: (status: string) => void;
    sort: BoardSort; onSort: (sort: BoardSort) => void;
    query: string; onQuery: (query: string) => void;
    children?: ReactNode;
};

/** One row of topics and one row of controls. */
export default function HomefeedToolbar({ categories, category, countOf, onCategory, options, status, onStatus, sort, onSort, query, onQuery, children }: Props) {
    return <div className="hfp-bar">
        <div className="hfp-chips" role="group" aria-label="분야">
            {categories.map((name) => <button type="button" key={name} aria-pressed={category === name} onClick={() => onCategory(name)}>{name} <small>{countOf(name)}</small></button>)}
        </div>
        <div className="hfp-tools">
            <label><span>고르기</span><select value={status} onChange={(e) => onStatus(e.target.value)}>
                {options.map((o) => <option key={o.id} value={o.id}>{o.label} ({o.count})</option>)}
            </select></label>
            <label><span>순서</span><select value={sort} onChange={(e) => onSort(e.target.value as BoardSort)}>
                <option value="beginner">초보용</option><option value="popular">전체 인기</option>
            </select></label>
            <input type="search" aria-label="소재 검색" placeholder="인물 · 사건 검색" value={query} onChange={(e) => onQuery(e.target.value)}/>
            {children}
        </div>
    </div>;
}
