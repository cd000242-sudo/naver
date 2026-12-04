import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { operatorRequest, type OperatorStatus } from '../../lib/affiliateOperator';
import { loadUserKeys } from '../../lib/userKeys';

export default function AffiliateCollectionAccounts({ user }: { user: string }) {
    const [status, setStatus] = useState<OperatorStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [connection, setConnection] = useState('');
    const [notice, setNotice] = useState('');
    const [spaceId, setSpaceId] = useState('');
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
            setConnection('수집용 LEWORD 앱에 연결할 수 없습니다. 운영 PC에서 최신 앱을 열고 다시 연결해 주세요.');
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
                <label>Access Key <input name="accessKey" type="password" autoComplete="off" required /></label>
                <label>Secret Key <input name="secretKey" type="password" autoComplete="off" required /></label>
                <button type="submit" className="lw-mini">쿠팡 수집 키 저장</button>
                {keys.coupangAccessKey && keys.coupangSecretKey && <button type="button" className="lw-mini" onClick={() => {
                    const current = loadUserKeys();
                    if (current.coupangAccessKey && current.coupangSecretKey) void submit('coupang', { accessKey: current.coupangAccessKey, secretKey: current.coupangSecretKey });
                }}>내 계정에 등록한 쿠팡 키 사용</button>}
            </form>
            <div><button type="button" className="lw-mini" onClick={() => void submit('login', { platform: 'toss' })}>토스 수집 계정 로그인</button></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <label>브랜드커넥트 스페이스 ID <input value={spaceId} inputMode="numeric" placeholder={status?.spaceId || '기존 스페이스 사용'} onChange={e => setSpaceId(e.target.value)} /></label>
                <button type="button" className="lw-mini" disabled={!!spaceId.trim() && !/^\d+$/.test(spaceId.trim())} onClick={() => void submit('login', { platform: 'brandconnect', ...(spaceId.trim() ? { spaceId: spaceId.trim() } : {}) })}>브랜드커넥트 수집 계정 로그인</button>
            </div>
        </fieldset>
        {status?.running && <p role="status">상품 수집 중…</p>}
        {status?.lastRunAt && <small>최근 수집 실행 {new Date(status.lastRunAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</small>}
        {notice && <p role="status">{notice}</p>}
    </div>;
}
