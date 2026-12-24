import { useState } from 'react';
import { officialIssueUrl } from '../../../lib/affiliateMemberShare.mjs';
import { loadUserKeys } from '../../../lib/userKeys';
import SpaceIdField from './SpaceIdField';
import './now.css';

const NOTES = {
    start: '토스와 브랜드커넥트에는 판매자가 참여한 상품만 있습니다.',
    name: '제품명을 복사했습니다.',
    blocked: '브라우저가 복사를 막았습니다. 제품명을 직접 선택해 복사해 주세요.',
    coupang: '쿠팡 파트너스를 이 검색어로 열었습니다. 로그인 화면이 나오면 로그인한 뒤 단추를 한 번 더 누르세요.',
    brandconnect: '검색 결과에서 상품 옆 「링크 발급」을 누르세요. 결과가 없으면 검색어를 짧게 줄여 보세요.',
    toss: '제품명을 복사했습니다. 토스는 PC에 상품 검색이 없어 휴대폰에서 만듭니다. 토스 앱 쇼핑에서 검색 → 상품 → 공유 → 공개된 곳에 공유하기',
} as const;

/**
 * Products and rates behind the member's own login are never collected here: both platforms forbid passing them on.
 * Each button opens the search for this word instead. A full product name finds nothing on Brand Connect, so the short word is searched.
 */
export default function IssueLinks({ name, keyword }: { name: string; keyword: string }) {
    const [space, setSpace] = useState(() => loadUserKeys().brandconnectSpaceId || '');
    const [asking, setAsking] = useState(false);
    const [note, setNote] = useState<keyof typeof NOTES>('start');
    const copy = (done: 'name' | 'toss') => {
        const blocked = () => setNote('blocked');
        if (navigator.clipboard) navigator.clipboard.writeText(name).then(() => setNote(done), blocked);
        else blocked();
    };
    const openBrandConnect = (id: string) => {
        setSpace(id);
        setAsking(false);
        setNote('brandconnect');
        window.open(officialIssueUrl('brandconnect', id, keyword), '_blank', 'noopener,noreferrer');
    };
    return (
        <div className="nw-issue">
            <p id="nw-issue-title">내 링크 만들기</p>
            <div className="nw-issue-row" role="group" aria-labelledby="nw-issue-title">
                <button type="button" className="is-copy" onClick={() => copy('name')}>제품명 복사</button>
                <a href={officialIssueUrl('coupang', '', keyword)} target="_blank" rel="noreferrer" onClick={() => setNote('coupang')}>쿠팡에서 찾기 ↗</a>
                {space
                    ? <a href={officialIssueUrl('brandconnect', space, keyword)} target="_blank" rel="noreferrer" onClick={() => setNote('brandconnect')}>브랜드커넥트에서 찾기 ↗</a>
                    : <button type="button" aria-expanded={asking} onClick={() => { setAsking(!asking); setNote('start'); }}>브랜드커넥트에서 찾기</button>}
                <button type="button" onClick={() => copy('toss')}>토스에서 찾기</button>
            </div>
            {asking && <SpaceIdField onSaved={openBrandConnect} />}
            <small role="status">{NOTES[note]}</small>
            <small>수수료: 토스 5%(선착순 특가 3%) · 브랜드커넥트는 상품마다 다르고 검색 결과에 나옵니다.</small>
        </div>
    );
}
