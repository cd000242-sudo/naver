import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { operatorRequest, type OperatorStatus } from '../../lib/affiliateOperator';
import { loadUserKeys } from '../../lib/userKeys';

export default function AffiliateCollectionAccounts({ user }: { user: string }) {
    const [status, setStatus] = useState<OperatorStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [connection, setConnection] = useState('');
    const [notice, setNotice] = useState('');
    const [spaceId, setSpaceId] = useState('');
    const [published, setPublished] = useState<Record<string, string>>({});
    const mounted = useRef(false);
    const fetchVersion = useRef(0);
    const refresh = useCallback(async () => {
        const version = ++fetchVersion.current;
        try {
            const result = await operatorRequest(user, 'status');
            if (!mounted.current || version !== fetchVersion.current) return;
            setStatus(result);
            setConnection('');
        } catch {
            if (!mounted.current || version !== fetchVersion.current) return;
            setStatus(null);
            setConnection('운영 PC에서 LEWORD에 로그인한 뒤 다시 연결해 주세요. Chrome에서 로컬 네트워크 접근을 물으면 허용해 주세요. 이미 차단했다면 주소창 왼쪽의 사이트 설정에서 변경할 수 있습니다.');
        }
    }, [user]);
    useEffect(() => {
        mounted.current = true;
        void refresh();
        window.addEventListener('focus', refresh);
        return () => { mounted.current = false; ++fetchVersion.current; window.removeEventListener('focus', refresh); };
    }, [refresh]);
    useEffect(() => {
        if (!status?.running) return;
        const timer = window.setInterval(refresh, 5000);
        return () => window.clearInterval(timer);
    }, [refresh, status?.running]);

    useEffect(() => {
        const controller = new AbortController();
        const options = { signal: controller.signal, credentials: 'omit', cache: 'no-store' } as const;
        const show = (platform: string, value: string) => {
            if (!controller.signal.aborted) setPublished(previous => ({ ...previous, [platform]: value }));
        };
        void fetch('/data/affiliate-campaigns.json', options).then(async response => {
            if (!response.ok) return;
            const data = await response.json();
            for (const platform of ['toss', 'brandconnect']) {
                const site = data?.sites?.[platform];
                if (!Array.isArray(site?.items)) continue;
                const condition = site.status === 'login-required' ? ' · 재로그인 필요' : site.status === 'collection-failed' ? ' · 최근 수집 실패' : '';
                show(platform, `게시된 상품 ${site.items.length}개${condition}`);
            }
        }).catch(() => {});
        void fetch('/data/coupang-affiliate-board.json', options).then(async response => {
            if (response.status === 404) { show('coupang', '첫 상품 수집 대기'); return; }
            if (!response.ok) return;
            const data = await response.json();
            if (Array.isArray(data?.products)) show('coupang', `게시된 상품 ${data.products.length}개`);
        }).catch(() => {});
        return () => controller.abort();
    }, [status?.running, notice]);

    async function submit(action: 'coupang' | 'login', data: Record<string, string>) {
        if (!status || busy) return;
        setBusy(true);
        setNotice('운영 PC의 LEWORD 앱에서 요청을 확인해 주세요.');
        try {
            const result = await operatorRequest(user, action, data);
            if (mounted.current) setNotice(result.message || '요청을 접수했습니다.');
        } catch (error) {
            if (mounted.current) setNotice(error instanceof TypeError ? '운영 PC 앱과 연결이 끊겼습니다. 다시 연결해 주세요.' : error instanceof Error ? error.message : '작업을 마치지 못했습니다.');
        } finally {
            if (mounted.current) { setBusy(false); void refresh(); }
        }
    }
    function saveKeys(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const accessKey = String(data.get('accessKey') || '').trim(), secretKey = String(data.get('secretKey') || '').trim();
        if (!accessKey || !secretKey) return;
        form.reset();
        void submit('coupang', { accessKey, secretKey });
    }
    const blocked = busy || !status || status.running;
    const keys = loadUserKeys();
    return <div>
        <p>여기에 연결한 계정으로 전체 회원에게 보여 줄 상품을 수집합니다.</p>
        {connection && <p role="status">{connection} <a href="https://github.com/cd000242-sudo/leword-app/releases/latest">최신 앱 받기</a> <button type="button" className="lw-mini" onClick={refresh}>다시 연결</button></p>}
        <fieldset disabled={blocked} style={{ display: 'grid', gap: 12, padding: 12, minWidth: 0 }}>
            <legend>운영자 수집 계정</legend>
            <form onSubmit={saveKeys} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <strong>쿠팡 파트너스 {status?.coupangConfigured && '· 키 등록됨'}</strong>
                {published.coupang && <small>{published.coupang}</small>}
                <label>Access Key <input name="accessKey" type="password" autoComplete="off" required /></label>
                <label>Secret Key <input name="secretKey" type="password" autoComplete="off" required /></label>
                <button type="submit" className="lw-mini">쿠팡 수집 키 저장</button>
                {keys.coupangAccessKey && keys.coupangSecretKey && <button type="button" className="lw-mini" onClick={() => {
                    const current = loadUserKeys();
                    if (current.coupangAccessKey && current.coupangSecretKey) void submit('coupang', { accessKey: current.coupangAccessKey, secretKey: current.coupangSecretKey });
                }}>내 계정에 등록한 쿠팡 키 사용</button>}
            </form>
            <div><button type="button" className="lw-mini" onClick={() => void submit('login', { platform: 'toss' })}>토스 수집 계정 로그인</button> <small>{published.toss}</small></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <label>브랜드커넥트 스페이스 ID <input value={spaceId} inputMode="numeric" placeholder={status?.spaceId || '기존 스페이스 사용'} onChange={e => setSpaceId(e.target.value)} /></label>
                <button type="button" className="lw-mini" disabled={!!spaceId.trim() && !/^\d+$/.test(spaceId.trim())} onClick={() => void submit('login', { platform: 'brandconnect', ...(spaceId.trim() ? { spaceId: spaceId.trim() } : {}) })}>브랜드커넥트 수집 계정 로그인</button>
                <small>{published.brandconnect}</small>
            </div>
        </fieldset>
        {status?.running && <p role="status">상품 수집 중…</p>}
        {status?.lastRunAt && <small>최근 수집 실행 {new Date(status.lastRunAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</small>}
        {!status?.running && status?.message && <p>{status.message}</p>}
        {notice && <p role="status">{notice}</p>}
    </div>;
}
