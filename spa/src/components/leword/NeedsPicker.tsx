import { useState } from 'react';
import { findTrades, groupsFor } from '../../lib/needsDirectory';
import type { NeedsTrade } from '../../lib/customerNeeds';

const glyphs: Record<string, string> = {
    tech: 'M4 4h16a1 1 0 0 1 1 1v12H3V5a1 1 0 0 1 1-1ZM1.5 20h21M10 8l-3 2.5 3 2.5m4-5 3 2.5-3 2.5',
    house: 'M2 11 12 2.5 22 11M5 9v12h14V9M10 21v-7h4v7',
    service: 'M14 5a5 5 0 0 0-1 5L3 19l2 2 10-9a5 5 0 0 0 6-6l-4 3-2-2 3-4a5 5 0 0 0-4 2Z',
    food: 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 21V3c-3 0-5 5-5 10h5',
    care: 'M12 21 4 13C-2 6 6 0 12 7c6-7 14-1 8 6ZM17 2v4m-2-2h4',
    learn: 'M2 8 12 3l10 5-10 5L2 8Zm4 2v6q6 5 12 0v-6m4-2v7',
    goods: 'M4 7h16l1 14H3L4 7ZM8 10V6a4 4 0 0 1 8 0v4',
    pro: 'M4 6h16a1 1 0 0 1 1 1v13H3V7a1 1 0 0 1 1-1Zm4 0V3h8v3M3 11q9 4 18 0m-9 1v3',
    new: 'M3 12h18M12 3v18',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5',
};
function SymbolMark({ name }: { name: string }) {
    return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={glyphs[name]} /></svg>;
}

interface PickerProps {
    trades: NeedsTrade[];
    active: string;
    choose: (id: string, custom?: string) => void;
}

export default function NeedsPicker({ trades, active, choose }: PickerProps) {
    const [term, setTerm] = useState('');
    const searching = Boolean(term.trim());
    const groups = groupsFor(trades);
    const group = groups.find(g => g.trades.some(t => t.id === active));
    const list = searching ? findTrades(trades, term) : group?.trades ?? [];
    const select = (id: string) => { choose(id, id === 'own' ? term.trim() : undefined); setTerm(''); };
    const total = trades.reduce((n, t) => n + t.cards.length, 0);
    return (
        <header className="cn-pick">
            <div className="cn-heading">
                <div>
                    <div className="cn-eyebrow">업종 {trades.length}개 <i /> 글감 {total}개</div>
                    <h2>손님이 찾는 글감</h2>
                </div>
                <label className="cn-search">
                    <SymbolMark name="search" />
                    <input type="search" placeholder="업종 검색  ·  SaaS, 배관, 쇼츠" maxLength={60} aria-label="업종 검색"
                        value={term} onChange={e => setTerm(e.target.value)} onKeyDown={e => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === 'Escape') setTerm('');
                            if (e.key === 'Enter' && searching) select(list[0]?.id ?? 'own');
                        }} />
                </label>
            </div>
            {!searching && <div className="cn-categories" role="group" aria-label="업종 분류">
                {groups.map(g => (
                    <button key={g.key} type="button" data-icon={g.key} aria-pressed={g === group}
                        onClick={() => select(g === group ? active : g.trades[0].id)}>
                        <span className="cn-symbol"><SymbolMark name={g.key} /></span>
                        <span><strong>{g.label}</strong><small>{g.hint}</small></span>
                    </button>
                ))}
            </div>}
            <div className="cn-trades" role="group" aria-label="세부 업종 고르기">
                {searching && <span role="status">{list.length ? `검색 결과 ${list.length}개` : '일치하는 업종이 없어요. 입력한 일로 글감을 만들어 보세요.'}</span>}
                {list.map(t => <button key={t.id} type="button" aria-pressed={active === t.id} onClick={() => select(t.id)}>{t.label}</button>)}
                <button type="button" className="cn-custom" aria-pressed={active === 'own'} onClick={() => select('own')}>
                    {searching ? `‘${term.trim()}’ 직접 입력` : '＋ 목록에 없어요'}
                </button>
            </div>
        </header>
    );
}
