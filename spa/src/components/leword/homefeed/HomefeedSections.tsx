import { useState, type ReactNode } from 'react';
import type { HomeSection } from '../../../lib/homeSections';
import { TITLE_FACTS } from '../../../lib/homeKits';

const FIRST = 6;

/** The board split by topic: two materials each, and a button to the full list of that topic. */
export default function HomefeedSections<T extends { id: string }>({ sections, onAll, render }: {
    sections: readonly HomeSection<T>[]; onAll: (category: string) => void; render: (card: T) => ReactNode;
}) {
    const [all, setAll] = useState(false);
    const shown = all ? sections : sections.slice(0, FIRST);
    return <>
        {shown.map(({ category, cards, total, seen }) => <section key={category} className="hfs" aria-label={`${category} 소재`}>
            <header>
                <h3>{category}</h3>
                <p>{seen > 0 ? `실제 홈판 상위 ${TITLE_FACTS.count.toLocaleString('ko-KR')}편 중 ${seen}편 · ` : ''}소재 {total.toLocaleString('ko-KR')}개</p>
                {total > cards.length && <button type="button" onClick={() => onAll(category)}>{category} 전체 보기</button>}
            </header>
            <div className="hfb-list hfp-list">{cards.map(render)}</div>
        </section>)}
        {sections.length > FIRST && <button type="button" className="hfb-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? '다른 분야 접기' : `다른 분야 더 보기 · ${sections.slice(FIRST).map((s) => s.category).join(' · ')}`}
        </button>}
    </>;
}
