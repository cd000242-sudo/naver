import { useCallback, useEffect, useRef, useState } from 'react';
import { operatorRequest, operatorAccountLabel, planOperatorKeySync, type CollectionPlatform, type OperatorStatus } from '../../lib/affiliateOperator';
import { currentKeyOwner, loadUserKeys } from '../../lib/userKeys';

export default function AffiliateCollectionAccounts({ user }: { user: string }) {
    const [status, setStatus] = useState<OperatorStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [connection, setConnection] = useState('');
    const [notice, setNotice] = useState('');
    const [spaceId, setSpaceId] = useState('');
    const [published, setPublished] = useState<Record<string, string>>({});
    const [keyMessage, setKeyMessage] = useState('');
    const [keyError, setKeyError] = useState(false);
    const [keyVersion, setKeyVersion] = useState(0);
    const keyQueue = useRef(Promise.resolve());
    const lastAttempt = useRef('');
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
        const keysChanged = () => setKeyVersion(version => version + 1);
        window.addEventListener('leword:keys-saved', keysChanged);
        window.addEventListener('storage', keysChanged);
        window.addEventListener('focus', refresh);
        return () => { mounted.current = false; ++fetchVersion.current; window.removeEventListener('focus', refresh); window.removeEventListener('leword:keys-saved', keysChanged); window.removeEventListener('storage', keysChanged); };
    }, [refresh]);
    useEffect(() => {
        if (!status?.running && !status?.activeLoginPlatform) return;
        const timer = window.setInterval(refresh, 5000);
        return () => window.clearInterval(timer);
    }, [refresh, status?.running, status?.activeLoginPlatform]);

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
                if (site.status === 'stopped') { show(platform, '사이트에 올리지 않음(플랫폼 약관)'); continue; }
                const condition = site.status === 'login-required' ? ' · 지난 수집 당시 로그인 만료' : site.status === 'collection-failed' ? ' · 지난 수집 실패' : '';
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

    // Serialize writes so a rotated key saved during a request is always applied last.
    useEffect(() => {
        let live = true;
        const current = () => live && mounted.current && currentKeyOwner() === user;
        if (!status) { setKeyMessage(''); setKeyError(false); return; }
        async function sync() {
            if (!current() || !status) return;
            const keys = loadUserKeys();
            const plan = await planOperatorKeySync(user, status, keys);
            if (!current()) return;
            if (plan.state !== 'update') {
                lastAttempt.current = '';
                setKeyError(false);
                setKeyMessage(plan.state === 'legacy'
                    ? (status.coupangConfigured ? '앱에 수집 키 등록됨 · 자동 동기화는 최신 앱에서 지원합니다.' : '최신 앱으로 업데이트하면 내 API 키를 자동으로 연결합니다.')
                    : plan.state === 'matched' ? '내 API 키와 앱 수집 키가 일치합니다.'
                    : plan.state === 'missing' ? (status.coupangConfigured ? '앱에 수집 키 등록됨 · 이 계정의 내 API 키에는 저장된 키가 없습니다.' : '내 API 키에 쿠팡 파트너스 키를 등록하면 자동으로 연결합니다.')
                    : '앱의 수집 키 상태를 확인할 수 없습니다.');
                return;
            }
            if (status.running) { setKeyMessage('진행 중인 수집이 끝나면 키를 동기화합니다.'); return; }
            const latest = loadUserKeys();
            if (keys.coupangAccessKey !== latest.coupangAccessKey || keys.coupangSecretKey !== latest.coupangSecretKey) {
                setKeyVersion(version => version + 1);
                return;
            }
            const stamp = JSON.stringify([user, status.coupangKeyFingerprint, plan.fingerprint]);
            if (lastAttempt.current === stamp) return;
            lastAttempt.current = stamp;
            setKeyError(false);
            setKeyMessage('내 API 키가 변경되었습니다. 운영 PC의 LEWORD 확인창에서 적용해 주세요.');
            try {
                await operatorRequest(user, 'coupang', { accessKey: keys.coupangAccessKey!.trim(), secretKey: keys.coupangSecretKey!.trim() });
                if (mounted.current && currentKeyOwner() === user) {
                    setKeyMessage('운영 PC에서 키 등록을 확인하는 중입니다.');
                    void refresh();
                }
            } catch {
                if (mounted.current && currentKeyOwner() === user) {
                    setKeyMessage('키 동기화를 마치지 못했습니다. 운영 PC의 앱 연결을 확인해 주세요.');
                    setKeyError(true);
                }
            }
        }
        keyQueue.current = keyQueue.current.then(sync).catch(() => {
            if (current()) { setKeyMessage('쿠팡 키 상태를 확인하지 못했습니다.'); setKeyError(true); }
        });
        return () => { live = false; };
    }, [status, user, keyVersion, refresh]);

    async function submit(action: 'check' | 'login', data: Record<string, string>) {
        if (!status || busy) return;
        setBusy(true);
        setNotice(action === 'check' ? '두 플랫폼의 로그인 상태를 확인하는 중입니다.' : '운영 PC의 LEWORD 앱에서 로그인 요청을 확인해 주세요.');
        try {
            const result = await operatorRequest(user, action, data);
            if (mounted.current && currentKeyOwner() === user) {
                if (action === 'check') setStatus(result);
                setNotice(result.message || (action === 'check' ? '로그인 상태를 확인했습니다.' : '요청을 접수했습니다.'));
            }
        } catch (error) {
            if (mounted.current) setNotice(error instanceof TypeError ? '운영 PC 앱과 연결이 끊겼습니다. 다시 연결해 주세요.' : error instanceof Error ? error.message : '작업을 마치지 못했습니다.');
        } finally {
            if (mounted.current) { setBusy(false); void refresh(); }
        }
    }
    function accountRow(platform: CollectionPlatform, label: string) {
        const account = status?.accounts?.[platform];
        const checked = account?.checkedAt && Number.isFinite(Date.parse(account.checkedAt)) ? account.checkedAt : null;
        const brand = platform === 'brandconnect';
        const open = status?.activeLoginPlatform === platform;
        const blocked = busy || !status?.accounts || status.running || !!status.activeLoginPlatform;
        return <div style={{ display: 'grid', gap: 6, borderTop: '1px solid var(--lw-line)', paddingTop: 10 }}>
            <div><strong>{label}</strong> · {operatorAccountLabel(account)} {checked && <small> · 확인 <time dateTime={checked}>{new Date(checked).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (한국 시각)</time></small>}</div>
            {open && <small role="status">로그인을 마치면 창이 자동으로 숨겨지고 같은 세션으로 수집합니다.</small>}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {brand && <label>스페이스 ID <input value={spaceId} inputMode="numeric" placeholder={status?.spaceId || '기존 스페이스 사용'} onChange={e => setSpaceId(e.target.value)} /></label>}
                <button type="button" className="lw-mini" disabled={blocked || (brand && !!spaceId.trim() && !/^\d+$/.test(spaceId.trim()))}
                    onClick={() => void submit('login', { platform, ...(brand && spaceId.trim() ? { spaceId: spaceId.trim() } : {}) })}>
                    {label} {account?.state === 'login-required' || account?.state === 'connected' ? '재로그인' : '로그인'}</button>
                <small>{published[platform]}</small>
            </div>
        </div>;
    }
    return <div>
        <p>여기에 연결한 계정으로 전체 회원에게 보여 줄 상품을 수집합니다.</p>
        {connection && <p role="status">{connection} <a href="https://github.com/cd000242-sudo/leword-app/releases/latest">최신 앱 받기</a> <button type="button" className="lw-mini" onClick={refresh}>다시 연결</button></p>}
        <fieldset style={{ display: 'grid', gap: 12, padding: 12, minWidth: 0 }}>
            <legend>운영자 수집 계정</legend>
            <div><strong>쿠팡 파트너스</strong> · <span role="status">{keyMessage || (connection ? '앱 연결 필요' : '앱 연결 확인 중')}</span> <small>{published.coupang}</small>{' '}
                <a href="?tab=keys">내 API 키 관리</a>{' '}
                {keyError && <button type="button" className="lw-mini" onClick={() => { lastAttempt.current = ''; void refresh(); }}>동기화 다시 시도</button>}
            </div>
            {accountRow('toss', '토스')}
            {accountRow('brandconnect', '브랜드커넥트')}
            <div><button type="button" className="lw-mini" disabled={busy || !status?.accounts || status.running || !!status.activeLoginPlatform}
                onClick={() => void submit('check', {})}>로그인 상태 확인</button>
                {status && !status.accounts && <small> 로그인 확인과 로그인 창 자동 숨김은 <a href="https://github.com/cd000242-sudo/leword-app/releases/latest">최신 앱</a>에서 사용할 수 있습니다.</small>}
            </div>
        </fieldset>
        {status?.running && !status.activeLoginPlatform && <p role="status">상품 수집 중…</p>}
        {status?.lastRunAt && <small>최근 수집 실행 {new Date(status.lastRunAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</small>}
        {!status?.running && status?.message && <p>{status.message}</p>}
        {notice && <p role="status">{notice}</p>}
    </div>;
}
