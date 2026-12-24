import { useState } from 'react';
import { clipboardIssuedLink, issuedLink, officialIssueUrl, productImageUrl, shareContent, shareStorageKey } from '../../lib/affiliateMemberShare.mjs';
import { createCoupangDeeplink } from '../../lib/keywordApi';
import { loadSession } from '../../lib/lewordAuth';
import { loadUserKeys } from '../../lib/userKeys';
import type { LaneId } from './affiliateLanes';

type ShareProps = {
    member: string; lane: LaneId; name: string; brand?: string; image?: string;
    productId?: string; canonical?: string; sourceUrl?: string;
};

export default function MemberAffiliateShare(props: ShareProps) {
    const scope = shareStorageKey(props.member, props.lane, props);
    if (!scope) return <small style={{ gridColumn: '1 / -1' }}>내 제휴 링크를 발급하려면 LEWORD에 로그인해 주세요.</small>;
    return <ProductShare key={scope} {...props} scope={scope} />;
}

function ProductShare({ member, lane, name, image, canonical, sourceUrl, scope }: ShareProps & { scope: string }) {
    const active = () => loadSession()?.userId === member;
    const imageUrl = productImageUrl(image);
    const [link, setLink] = useState(() => {
        try { return issuedLink(lane, localStorage.getItem(scope) || ''); } catch { return ''; }
    });
    const [draft, setDraft] = useState('');
    const [feedback, setFeedback] = useState('');
    const [busy, setBusy] = useState(false);
    const keys = loadUserKeys();
    const hasCoupangKeys = !!(keys.coupangAccessKey?.trim() && keys.coupangSecretKey?.trim());
    const save = (value: string, signed = false) => {
        if (!active()) return;
        const next = issuedLink(lane, value);
        if (!next) { setFeedback('이 플랫폼에서 발급한 상품 제휴 링크를 입력해 주세요.'); return; }
        if (!signed && next === issuedLink(lane, sourceUrl)) {
            setFeedback('수집 계정의 링크입니다. 본인 제휴 계정에서 새로 발급해 주세요.');
            return;
        }
        setLink(next);
        setDraft('');
        try { localStorage.setItem(scope, next); setFeedback('이 브라우저의 내 계정에 저장했습니다.'); }
        catch { setFeedback('링크가 준비됐습니다. 브라우저 저장이 차단되어 지금 복사해 주세요.'); }
    };
    const issue = async () => {
        if (!active() || busy || !canonical) return;
        const current = loadUserKeys();
        if (!current.coupangAccessKey?.trim() || !current.coupangSecretKey?.trim()) {
            setFeedback('내 API 키에서 본인 쿠팡 파트너스 키 두 개를 등록해 주세요.');
            return;
        }
        setBusy(true);
        try {
            const response = await createCoupangDeeplink(canonical);
            if (!active()) return;
            if (response.ok && response.data?.shortenUrl) save(response.data.shortenUrl, true);
            else setFeedback(response.message || '쿠팡 파트너스 키를 확인하고 다시 발급해 주세요.');
        } catch { if (active()) setFeedback('쿠팡 연결을 확인하고 다시 시도해 주세요.'); }
        finally { if (active()) setBusy(false); }
    };
    const readClipboard = async () => {
        if (!active()) return;
        try {
            const text = await navigator.clipboard.readText();
            if (!active()) return;
            const candidate = clipboardIssuedLink(lane, text);
            if (!candidate) { setFeedback('복사한 내용에 발급 링크가 없습니다. 아래에 직접 붙여넣어 주세요.'); return; }
            setDraft(candidate);
            setFeedback('아래 주소가 본인이 발급한 이 상품의 링크인지 확인한 뒤 저장하세요.');
        } catch { if (active()) setFeedback('아래 입력란에 발급 링크를 붙여넣어 주세요.'); }
    };
    const copy = async (text: string, message: string, html?: string) => {
        if (!active()) return;
        try {
            if (html && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
                try {
                    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
                    if (active()) setFeedback(message);
                    return;
                } catch { /* 일부 브라우저는 일반 텍스트만 허용한다. */ }
            }
            if (!active()) return;
            await navigator.clipboard.writeText(text);
            if (active()) setFeedback(message);
        } catch { if (active()) setFeedback('복사가 차단됐습니다. 표시된 주소를 선택해 직접 복사해 주세요.'); }
    };
    const packet = shareContent(name, link, imageUrl);
    const instructions = {
        coupang: '이 상품을 검색한 화면이 열립니다. 로그인 화면이 나오면 로그인한 뒤 한 번 더 누르세요. 복사한 상품 주소로 간편 링크를 만들어도 됩니다.',
        toss: '쉐어링크의 상품 옆 「링크 발급」을 누르세요. 목록에 없는 상품은 토스 앱의 상품 화면 → 공유에서 발급합니다.',
        brandconnect: '본인 스페이스의 쇼핑 커넥트 → 상품 찾기에서 상품명을 검색한 뒤 링크를 발급하세요.',
    };
    const platform = { coupang: '쿠팡 파트너스', toss: '토스 쉐어링크', brandconnect: '브랜드커넥트' }[lane];
    const actionStyle = { minHeight: 44 };
    const controls = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 } as const;
    return <details style={{ gridColumn: '1 / -1', borderTop: '1px solid var(--lw-border)', padding: '8px 0' }}>
        <summary style={{ cursor: 'pointer', padding: '8px 0', fontWeight: 700 }}>내 제휴 링크 · 상품 이미지 {link && '✓'}</summary>
        <div style={{ display: 'grid', gap: 8 }}>
            <div style={controls}>
                <a className="lw-act lw-act-gold" href={officialIssueUrl(lane, keys.brandconnectSpaceId, name)} target="_blank" rel="noreferrer">{platform}에서 내 링크 발급 ↗</a>
                <button type="button" className="lw-mini" style={actionStyle} onClick={() => void copy(name, '상품명을 복사했습니다.')}>상품명 복사</button>
                {lane === 'coupang' && canonical && <button type="button" className="lw-mini" style={actionStyle}
                    onClick={() => void copy(canonical, '쿠팡 원본 상품 주소를 복사했습니다.')}>상품 주소 복사</button>}
                {lane === 'coupang' && hasCoupangKeys && canonical && <button type="button" className="lw-mini" style={actionStyle}
                    onClick={() => void issue()} disabled={busy}>{busy ? '발급 중…' : '내 API 키로 바로 발급'}</button>}
            </div>
            <small>{instructions[lane]} 발급한 링크를 복사해 아래에 저장하세요.</small>
            <div style={controls}>
                <input type="url" aria-label={name + ' 본인이 발급한 제휴 링크'} placeholder="이 상품의 내 제휴 링크 붙여넣기" value={draft}
                    onChange={e => setDraft(e.target.value)} style={{ minHeight: 44, minWidth: 0, flex: '1 1 220px' }} />
                <button type="button" className="lw-mini" style={actionStyle} onClick={() => void readClipboard()}>클립보드에서 가져오기</button>
                <button type="button" className="lw-mini" style={actionStyle} disabled={!draft.trim()} onClick={() => save(draft)}>내 링크 저장</button>
            </div>
            {link && <a href={link} target="_blank" rel="sponsored noreferrer" style={{ overflowWrap: 'anywhere' }}>{link}</a>}
            <div style={controls}>
                {imageUrl ? <>
                    <a href={imageUrl} target="_blank" rel="noreferrer">상품 이미지 열기 ↗</a>
                    <button className="lw-mini" type="button" style={actionStyle} onClick={() => void copy(imageUrl, '이미지 주소를 복사했습니다.')}>이미지 주소 복사</button>
                </> : <small>등록된 상품 이미지가 없습니다.</small>}
                {packet && <>
                    <button className="lw-mini" type="button" style={actionStyle} onClick={() => void copy(link, '내 제휴 링크를 복사했습니다.')}>내 링크 복사</button>
                    <button className="lw-mini" type="button" style={actionStyle} onClick={() => void copy(packet.plain, '상품 자료를 복사했습니다.', packet.html)}>
                        {imageUrl ? '상품명·이미지·링크 함께 복사' : '상품명·링크 함께 복사'}
                    </button>
                </>}
            </div>
            <small role="status">{feedback}</small>
        </div>
    </details>;
}
