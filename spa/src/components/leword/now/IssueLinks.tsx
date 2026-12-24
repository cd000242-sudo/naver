import { useState } from 'react';
import { officialIssueUrl } from '../../../lib/affiliateMemberShare.mjs';
import { loadUserKeys } from '../../../lib/userKeys';
import { AFFILIATE_LANES } from '../affiliateLanes';

/** None of the three takes a search word in its address, so the name is copied and pasted there. */
export default function IssueLinks({ name }: { name: string }) {
    const [copied, setCopied] = useState(false);
    const space = loadUserKeys().brandconnectSpaceId;
    const copy = () => { navigator.clipboard?.writeText(name).then(() => setCopied(true), () => setCopied(false)); };
    return (
        <div className="nw-issue">
            <p id="nw-issue-title">내 링크 만들기</p>
            <div role="group" aria-labelledby="nw-issue-title">
                {AFFILIATE_LANES.map((lane) => (
                    <a key={lane.id} href={officialIssueUrl(lane.id, space)} target="_blank" rel="noreferrer" onClick={copy}>{lane.label} ↗</a>
                ))}
            </div>
            <small role="status">{copied
                ? '상품 이름을 복사했습니다. 열린 화면의 검색 칸에 붙여 넣으세요.'
                : '누르면 상품 이름이 복사됩니다. 토스와 브랜드커넥트는 판매자가 참여한 상품만 있습니다.'}</small>
        </div>
    );
}
