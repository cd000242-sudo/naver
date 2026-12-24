import { useState } from 'react';
import { officialIssueUrl } from '../../../lib/affiliateMemberShare.mjs';
import { loadUserKeys } from '../../../lib/userKeys';
import SpaceIdField from './SpaceIdField';
import './now.css';

type Note = 'start' | 'name' | 'blocked' | 'coupang' | 'brandconnect' | 'brandconnectHome' | 'saved' | 'toss';

const noteText = (note: Note, keyword: string) => ({
    start: '토스와 브랜드커넥트에는 판매자가 참여한 상품만 있습니다.',
    name: '제품명을 복사했습니다.',
    blocked: '브라우저가 복사를 막았습니다. 제품명을 직접 선택해 복사해 주세요.',
    coupang: '쿠팡 파트너스를 이 검색어로 열었습니다. 로그인 화면이 나오면 로그인한 뒤 단추를 한 번 더 누르세요.',
    brandconnect: '검색 결과에서 상품 옆 「링크 발급」을 누르세요. 결과가 없으면 검색어를 짧게 줄여 보세요.',
    brandconnectHome: `브랜드커넥트 상품 찾기를 열고 「${keyword}」 검색어를 복사했습니다. 검색 칸에 붙여 넣고, 상품 옆 「링크 발급」을 누르세요.`,
    saved: '저장했습니다. 이제 단추를 누르면 검색 결과가 바로 열립니다.',
    toss: `토스쇼핑을 열었습니다. PC에서는 나온 QR코드를 휴대폰으로 찍으세요. 토스 앱에서 「${keyword}」 검색 → 상품 → 공유 → 공개된 곳에 공유하기`,
})[note];

/**
 * Products and rates behind the member's own login are never collected here: both platforms forbid passing them on.
 * Every button opens its platform on the first press. The short word is what gets searched: a full product name finds nothing on Brand Connect.
 */
export default function IssueLinks({ name, keyword }: { name: string; keyword: string }) {
    const [space, setSpace] = useState(() => loadUserKeys().brandconnectSpaceId || '');
    const [asking, setAsking] = useState(false);
    const [note, setNote] = useState<Note>('start');
    const copy = (text: string) => navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    const openBrandConnect = () => {
        if (space) { setNote('brandconnect'); return; }
        copy(keyword).catch(() => {});
        setNote('brandconnectHome');
        setAsking(true);
    };
    return (
        <div className="nw-issue">
            <p id="nw-issue-title">내 링크 만들기</p>
            <div className="nw-issue-row" role="group" aria-labelledby="nw-issue-title">
                <button type="button" className="is-copy" onClick={() => { copy(name).then(() => setNote('name'), () => setNote('blocked')); }}>제품명 복사</button>
                <a href={officialIssueUrl('coupang', '', keyword)} target="_blank" rel="noreferrer" onClick={() => setNote('coupang')}>쿠팡에서 찾기 ↗</a>
                <a href={officialIssueUrl('brandconnect', space, keyword)} target="_blank" rel="noreferrer" onClick={openBrandConnect}>브랜드커넥트에서 찾기 ↗</a>
                <a href={officialIssueUrl('toss', '', keyword)} target="_blank" rel="noreferrer" onClick={() => { copy(keyword).catch(() => {}); setNote('toss'); }}>토스에서 찾기 ↗</a>
            </div>
            <small role="status">{noteText(note, keyword)}</small>
            {asking && !space && <SpaceIdField onSaved={(id) => { setSpace(id); setNote('saved'); }} />}
            <small>수수료: 토스 5%(선착순 특가 3%) · 브랜드커넥트는 상품마다 다르고 검색 결과에 나옵니다.</small>
        </div>
    );
}
