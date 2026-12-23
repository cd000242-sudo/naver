import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { leaveSite } from '../../lib/communityAccount';
import { signOutAll } from '../../lib/communityAuth';
import { leftPath } from '../../lib/siteAuthModel.mjs';
import { socialName, type SocialId } from '../../lib/socialLogin.mjs';
import { goFromMe } from '../../lib/socialTrip';
import AuthField from '../auth/AuthField';

/** 내 정보 → 회원 탈퇴. Closed until asked for; then what goes, what stays, one tick and one proof. */
function AccountLeave({ linked, licensed }: { linked: readonly SocialId[]; licensed: boolean }) {
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [sure, setSure] = useState(false);
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const company = linked.length === 1 ? linked[0] : null;

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy) return;
        if (!sure) { setError('위 내용을 읽고 네모 칸을 눌러 주세요.'); return; }
        if (company) { setError(goFromMe(company, 'leave')); return; }
        if (!password) { setError('비밀번호를 입력해 주세요.'); return; }
        setBusy(true);
        setError('');
        const result = await leaveSite({ password });
        setBusy(false);
        setPassword('');
        if (!result.ok) { setError(result.message); return; }
        void signOutAll();   // forgets the login in this browser at once
        navigate(leftPath(result.licenseKept), { replace: true });
    };

    if (!open) return <button type="button" className="me-leave-open" onClick={() => setOpen(true)}>회원 탈퇴</button>;
    return (
        <form className="au-form me-leave" onSubmit={(event) => { void submit(event); }} noValidate aria-labelledby="me-leave-title">
            <h3 id="me-leave-title">회원 탈퇴</h3>
            <ul>
                <li><b>바로 지워요.</b> 닉네임, 휴대폰 번호, 이메일, 프로필 사진, 간편로그인 연결. 되돌릴 수 없어요.</li>
                <li><b>글과 댓글은 남아요.</b> 이름만 ‘탈퇴한 회원’으로 바뀌어요. 지우고 싶은 글은 먼저 지워 주세요.</li>
                {licensed ? <li><b>프로그램 이용권과 구매 기록은 남아요.</b> 쓰던 아이디로 프로그램을 계속 쓸 수 있어요.</li> : null}
            </ul>
            {linked.length > 1 ? (
                <p className="lp-note">간편로그인이 여러 개 연결되어 있어요. 위에서 하나만 남기고 해제한 뒤 탈퇴해 주세요.</p>
            ) : (
                <>
                    <label className="me-leave-sure"><input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} />읽었고, 탈퇴할게요</label>
                    {company ? null : (
                        <AuthField label="비밀번호" type="password" name="leavePassword" autoComplete="current-password"
                            value={password} onChange={(event) => setPassword(event.target.value)} />
                    )}
                    {error ? <p className="lp-error" role="alert">{error}</p> : null}
                    <button type="submit" className="lp-btn lp-btn-line lp-btn-full" disabled={busy}>
                        {busy ? '탈퇴하는 중…' : company ? `${socialName(company)}로 확인하고 탈퇴하기` : '탈퇴하기'}
                    </button>
                </>
            )}
            <button type="button" className="lp-btn lp-btn-dark lp-btn-full" disabled={busy} onClick={() => { setOpen(false); setSure(false); setPassword(''); setError(''); }}>그만두기</button>
        </form>
    );
}

export default AccountLeave;
