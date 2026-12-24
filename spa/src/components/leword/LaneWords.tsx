import { useEffect, useState } from 'react';
import { loadCategoryGolden, mergeCategorySummary, type CategoryGolden } from '../../lib/affiliateCategoryGolden.mjs';
import { officialIssueUrl } from '../../lib/affiliateMemberShare.mjs';
import { loadUserKeys } from '../../lib/userKeys';
import { CategoryChips, CategoryGoldenKeywords } from './AffiliateGoldenParts';
import SpaceIdField from './now/SpaceIdField';

const ALL = '전체';

/**
 * Toss and Brand Connect. Their products and rates sit behind the member's own login and may not be passed on,
 * so this shows the search words we measured ourselves and opens the platform on that word.
 */
export default function LaneWords({ lane, onAnalyze }: { lane: 'toss' | 'brandconnect'; onAnalyze: (keyword: string) => void }) {
    const [golden, setGolden] = useState<CategoryGolden>(() => ({ builtAt: '', byCategory: new Map() }));
    const [category, setCategory] = useState(ALL);
    const [space, setSpace] = useState(() => loadUserKeys().brandconnectSpaceId || '');
    const [copied, setCopied] = useState('');
    useEffect(() => { let alive = true; void loadCategoryGolden().then((data) => { if (alive) setGolden(data); }); return () => { alive = false; }; }, []);
    const summary = mergeCategorySummary([], golden.byCategory);
    const total = summary.reduce((sum, item) => sum + (item.keywords ?? 0), 0);
    const active = summary.some((item) => item.category === category) ? category : ALL;
    const copy = (keyword: string) => { navigator.clipboard?.writeText(keyword).then(() => setCopied(keyword), () => setCopied('')); };
    const tall = { minHeight: 44, display: 'inline-flex', alignItems: 'center' } as const;
    return (
        <>
            {lane === 'toss'
                ? <p className="lw-write-hint">토스는 PC에 상품 검색이 없습니다. 검색어를 복사해 토스 앱 쇼핑에서 찾고, 상품 → 공유 → 공개된 곳에 공유하기로 링크를 만드세요.</p>
                : <p className="lw-write-hint">「브랜드커넥트」를 누르면 그 검색어의 상품과 수수료가 바로 나옵니다. 상품 옆 「링크 발급」을 누르세요.</p>}
            {lane === 'brandconnect' && !space && <SpaceIdField onSaved={(id) => { setSpace(id); window.open(officialIssueUrl('brandconnect', id), '_blank', 'noopener,noreferrer'); }} />}
            <CategoryChips summary={summary} value={active} total={total} onChange={setCategory} />
            <CategoryGoldenKeywords category={active} byCategory={golden.byCategory} builtAt={golden.builtAt} onAnalyze={onAnalyze}
                issue={(keyword) => lane === 'toss'
                    ? <button type="button" className="lw-mini" style={tall} onClick={() => copy(keyword)}>{copied === keyword ? '복사됨' : '복사'}</button>
                    : space ? <a className="lw-mini" style={tall} href={officialIssueUrl('brandconnect', space, keyword)} target="_blank" rel="noreferrer">브랜드커넥트</a> : null} />
        </>
    );
}
