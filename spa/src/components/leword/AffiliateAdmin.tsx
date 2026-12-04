import { useEffect, useRef, useState, type FormEvent } from 'react';
import { affiliateAccount, clearAdminSession, hasAffiliateAdminSession, loginWithAdminPassword, logoutAdmin } from '../../lib/adminApi';
import { restoreAffiliateOwner } from '../../lib/affiliateAdminSession';
import { SESSION_CHANGED_EVENT } from '../../lib/lewordAuth';
import { AFFILIATE_LANES } from './affiliateLanes';

const controls = { display: 'flex', flexWrap: 'wrap' as const, alignItems: 'center', gap: 8 };

export function AffiliateConsoleLinks() {
    return <div>
        <p>플랫폼 콘솔을 새 탭에서 엽니다. 각 플랫폼에 로그인하면 이 브라우저에서 계정을 이용할 수 있습니다.</p>
        <div style={controls}>
            {AFFILIATE_LANES.map(lane =>
                <a key={lane.id} className="lw-mini" href={lane.consoleUrl} target="_blank" rel="noopener noreferrer">{lane.label} 콘솔 열기 ↗</a>
            )}
        </div>
        <p><strong>쿠팡 상품 API</strong>　<a href="/leword?tab=keys">내 API 키에서 파트너스 키 설정</a></p>
        <p><strong>토스·브랜드커넥트 수집 계정 다시 연결</strong><br />
            운영 PC의 LEWORD 앱에서 ‘사이트에서 보기’ → ‘제휴 상품 수집’ → ‘로그인 창 열고 수집’을 선택하세요.
            수집기는 앱에서 연 로그인 창의 세션을 사용합니다.</p>
    </div>;
}

export default function AffiliateAdmin() {
    const [phase, setPhase] = useState<'closed' | 'login' | 'checking' | 'owner'>('closed');
    const [message, setMessage] = useState('');
    const [loggingOut, setLoggingOut] = useState(false);
    const generation = useRef(0);
    const account = useRef('');

    useEffect(() => {
        account.current = affiliateAccount();
        const mark = ++generation.current;
        if (hasAffiliateAdminSession(account.current)) {
            setPhase('checking');
            restoreAffiliateOwner(account.current).then(valid => {
                if (generation.current === mark) setPhase(valid ? 'owner' : 'closed');
            }).catch(() => {
                if (generation.current !== mark) return;
                if (hasAffiliateAdminSession(account.current)) clearAdminSession();
                setMessage('관리자 세션을 확인할 수 없습니다. 다시 로그인해 주세요.');
                setPhase('login');
            });
        }
        const sync = () => {
            const next = affiliateAccount();
            if (account.current !== next) {
                ++generation.current;
                account.current = next;
                setMessage('');
                setPhase('closed');
            } else if (!hasAffiliateAdminSession(next)) {
                setPhase(current => current === 'owner' ? 'closed' : current);
            }
        };
        const timer = window.setInterval(sync, 2000);
        window.addEventListener(SESSION_CHANGED_EVENT, sync);
        window.addEventListener('storage', sync);
        window.addEventListener('focus', sync);
        return () => {
            ++generation.current;
            window.clearInterval(timer);
            window.removeEventListener(SESSION_CHANGED_EVENT, sync);
            window.removeEventListener('storage', sync);
            window.removeEventListener('focus', sync);
        };
    }, []);

    async function signIn(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const id = String(data.get('loginId') || '').trim();
        const password = String(data.get('password') || '');
        form.reset();
        const mark = ++generation.current;
        const initialAccount = affiliateAccount();
        setMessage('');
        setPhase('checking');
        try {
            await loginWithAdminPassword(id, password, { account: initialAccount, stillCurrent: () => generation.current === mark });
            if (generation.current !== mark) return;
            setPhase('owner');
        } catch (error) {
            if (generation.current !== mark) return;
            setMessage(error instanceof Error ? error.message : '관리자 로그인에 실패했습니다.');
            setPhase('login');
        }
    }

    async function signOut() {
        ++generation.current;
        setPhase('closed');
        setMessage('');
        setLoggingOut(true);
        try { await logoutAdmin(); }
        catch { /* logoutAdmin clears the tab's credentials before the request. */ }
        finally { setLoggingOut(false); }
    }

    return <section className="lw-note" aria-label="제휴 수집 관리자">
        {phase === 'closed' && <button type="button" className="lw-mini" disabled={loggingOut} onClick={() => setPhase('login')}>관리자 로그인</button>}
        {phase === 'checking' && <span role="status">관리자 인증 확인 중…</span>}
        {phase === 'login' && <form style={controls} onSubmit={signIn}>
            <label>관리자 아이디　<input name="loginId" autoComplete="username" required /></label>
            <label>비밀번호　<input name="password" type="password" autoComplete="current-password" required /></label>
            <button className="lw-mini" type="submit">관리자 로그인</button>
            <button className="lw-mini" type="button" onClick={() => { setMessage(''); setPhase('closed'); }}>닫기</button>
        </form>}
        {message && <p role="alert">{message}</p>}
        {phase === 'owner' && <>
            <div style={controls}><strong>제휴 수집 관리자</strong><button type="button" className="lw-mini" onClick={signOut}>관리자 로그아웃</button></div>
            <AffiliateConsoleLinks />
        </>}
    </section>;
}
