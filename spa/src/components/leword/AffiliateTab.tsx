import { useState } from 'react';
import LicenseGate, { isUnlocked } from './LicenseGate';
import CoupangBoard from './CoupangBoard';
import LaneWords from './LaneWords';
import { AFFILIATE_LANES, type LaneId } from './affiliateLanes';
import { officialIssueUrl } from '../../lib/affiliateMemberShare.mjs';
import { loadUserKeys } from '../../lib/userKeys';
import { useLewordSession } from '../../lib/useLewordSession';
import AffiliateNow from './now/AffiliateNow';

/** Folded under the list of today (AffiliateNow), and loaded only when it is opened. */
function PlatformGoods({ onAnalyze }: { onAnalyze: (keyword: string) => void }) {
    const [lane, setLane] = useState<LaneId>('coupang');
    const [unlocked, setUnlocked] = useState(() => isUnlocked());
    const member = useLewordSession()?.userId || '';
    const memberSpace = loadUserKeys().brandconnectSpaceId;
    return (
        <>
            <nav aria-label="회원용 제휴 플랫폼 로그인" style={{ padding: 16, marginBottom: 16, border: '1px solid var(--lw-line)', borderRadius: 12, background: 'var(--lw-surface)' }}>
                <strong>내 제휴 계정으로 로그인</strong>
                <p style={{ margin: '4px 0 10px' }}>먼저 로그인해 두면 아래 단추가 검색 결과로 바로 열립니다.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {AFFILIATE_LANES.map(platform => (
                        <a key={platform.id} className="lw-act lw-act-gold" href={officialIssueUrl(platform.id, memberSpace)}
                            target="_blank" rel="noreferrer" onClick={() => setLane(platform.id)}>
                            {platform.label} 로그인 ↗
                        </a>
                    ))}
                </div>
            </nav>

            <div className="lw-segment lw-segment-wrap" role="tablist" aria-label="제휴 플랫폼">
                {AFFILIATE_LANES.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={lane === item.id}
                        className={lane === item.id ? 'on' : ''}
                        onClick={() => setLane(item.id)}
                    >{item.label}</button>
                ))}
            </div>

            {!unlocked && <LicenseGate onUnlock={() => setUnlocked(true)} />}

            {lane === 'coupang' && (
                <CoupangBoard key={member} member={member} onAnalyze={onAnalyze} lane={lane} />
            )}
            {lane !== 'coupang' && <LaneWords key={lane} lane={lane} onAnalyze={onAnalyze} />}
        </>
    );
}

function AffiliateTab({ onAnalyze, onPlan }: { onAnalyze: (keyword: string) => void; onPlan: (keyword: string) => void }) {
    const [goodsOpen, setGoodsOpen] = useState(false);
    return (
        <>
            <AffiliateNow onPlan={onPlan} onAnalyze={onAnalyze} />
            <details className="nw-old" onToggle={(event) => { if (event.currentTarget.open) setGoodsOpen(true); }}>
                <summary>쿠팡 인기 상품 · 플랫폼별 검색어 더 보기</summary>
                {goodsOpen && <PlatformGoods onAnalyze={onAnalyze} />}
            </details>
        </>
    );
}

export default AffiliateTab;
