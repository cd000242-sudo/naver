import { useState } from 'react';
import { officialIssueUrl } from '../../../lib/affiliateMemberShare.mjs';
import { loadUserKeys } from '../../../lib/userKeys';
import { AFFILIATE_LANES } from '../affiliateLanes';

/**
 * Products and rates behind the member's own login are never collected here: both platforms forbid passing them on.
 * Brand Connect opens on the search itself; the other two take no search word, so the name is copied.
 */
export default function IssueLinks({ name, keyword }: { name: string; keyword: string }) {
    const [copied, setCopied] = useState(false);
    const space = loadUserKeys().brandconnectSpaceId;
    const copy = () => { navigator.clipboard?.writeText(name).then(() => setCopied(true), () => setCopied(false)); };
    return (
        <div className="nw-issue">
            <p id="nw-issue-title">내 링크 만들기</p>
            <div role="group" aria-labelledby="nw-issue-title">
                {AFFILIATE_LANES.map((lane) => (
                    <a key={lane.id} href={officialIssueUrl(lane.id, space, keyword)} target="_blank" rel="noreferrer" onClick={copy}>{lane.label} ↗</a>
                ))}
            </div>
            <small role="status">{copied
                ? '상품 이름을 복사했습니다. 검색 칸이 있으면 붙여 넣으세요.'
                : '누르면 상품 이름이 복사됩니다. 토스와 브랜드커넥트는 판매자가 참여한 상품만 있습니다.'}</small>
            <small>수수료: 토스 5%(선착순 특가 3%) · 브랜드커넥트는 상품마다 다르고 {space
                ? '열린 검색 결과에 바로 나옵니다.'
                : <>검색 결과에 나옵니다. <a className="nw-plain" href="/leword?tab=keys">스페이스 ID를 넣으면</a> 이 검색어의 결과로 바로 열립니다.</>}</small>
        </div>
    );
}
