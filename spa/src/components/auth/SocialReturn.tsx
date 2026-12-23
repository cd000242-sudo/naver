import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loginCommunity, signOutAll } from '../../lib/communityAuth';
import { validateAuthCode, validatePhone } from '../../lib/phoneAuthModel.mjs';
import { afterAuthPath, leftPath, validateLogin } from '../../lib/siteAuthModel.mjs';
import { finishTrip, joinSocial, linkTicket, sendSocialCode, type SocialStep } from '../../lib/socialAuth';
import { socialName, type SocialId, type SocialIntent, type SocialTrip } from '../../lib/socialLogin.mjs';
import { useCodeSender } from '../../lib/useCodeSender';
import AuthField from './AuthField';
import AuthShell from './AuthShell';
import PhoneCodeFields from './PhoneCodeFields';

type JoinProps = { provider: SocialId; ticket: string; onIn: () => void; onRestart: (message: string) => void };

/** First time with this Kakao / Naver / Google account: the phone number finds an old id, or a new member is made. */
export function SocialJoin({ provider, ticket, onIn, onRestart }: JoinProps) {
    const [form, setForm] = useState({ phone: '', code: '', nickname: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [buyer, setBuyer] = useState(false);
    const send = useCallback((phone: string) => sendSocialCode(ticket, phone), [ticket]);
    const sender = useCodeSender(send, form.phone);
    const set = (key: keyof typeof form) => (value: string) => setForm((previous) => ({ ...previous, [key]: value }));

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy) return;
        const problem = validatePhone(form.phone) || validateAuthCode(form.code);
        if (problem) { setError(problem); return; }
        setBusy(true);
        setError('');
        const result = await joinSocial({ ticket, ...form });
        setBusy(false);
        if (result.ok) { onIn(); return; }
        if (result.code === 'SOCIAL_EXPIRED') { onRestart(result.message); return; }
        if (result.code === 'LOGIN_TO_LINK') { setBuyer(true); return; }
        if (result.kind === 'expired') { sender.reset(); set('code')(''); }
        if (result.kind === 'wait') { sender.hold(result.retryAfterSec ?? 0); set('code')(''); }
        setError(result.message);
    };

    if (buyer) return <SocialBuyerLogin provider={provider} ticket={ticket} onIn={onIn} onRestart={onRestart} />;
    return (
        <AuthShell title="휴대폰만 확인할게요" sub={`처음 한 번만 하면 다음부터는 ${socialName(provider)} 단추 하나로 들어와요.`}>
            <p className="au-tip"><b>이미 쓰던 아이디가 있나요?</b> 그때 쓴 번호를 넣으면 그 아이디로 이어져요.</p>
            <form className="au-form" onSubmit={(event) => { void submit(event); }} noValidate>
                <PhoneCodeFields phone={form.phone} code={form.code} onPhone={set('phone')} onCode={set('code')} sender={sender} />
                <AuthField label="닉네임 (처음 가입하는 분만)" hint="글과 댓글에 보여요. 2~12자" type="text" name="nickname" autoComplete="nickname"
                    value={form.nickname} onChange={(event) => set('nickname')(event.target.value)} />
                {error ? <p className="lp-error" role="alert">{error}</p> : null}
                <button type="submit" className="lp-btn lp-btn-dark lp-btn-full" disabled={busy}>{busy ? '확인하는 중…' : '시작하기'}</button>
            </form>
        </AuthShell>
    );
}

/** The number is on a purchase but was never proved, so the buyer's password is the proof, once. */
function SocialBuyerLogin({ provider, ticket, onIn, onRestart }: JoinProps) {
    const [form, setForm] = useState({ userId: '', password: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const input = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm((previous) => ({ ...previous, [key]: event.target.value }));

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy) return;
        const problem = validateLogin(form);
        if (problem) { setError(problem); return; }
        setBusy(true);
        setError('');
        const result = await loginCommunity(form.userId, form.password);
        const failure = result.ok ? await linkTicket(ticket) : result.message;
        setBusy(false);
        if (!result.ok) { setError(failure); return; }
        if (failure) onRestart(failure); else onIn();
    };

    return (
        <AuthShell title="구매하신 아이디로 한 번만" sub={`이 번호로 구매하신 아이디가 있어요. 지금 한 번 로그인하면 ${socialName(provider)}와 이어져요.`}>
            <form className="au-form" onSubmit={(event) => { void submit(event); }} noValidate>
                <AuthField label="아이디" type="text" name="userId" autoComplete="username" autoCapitalize="none" spellCheck={false} value={form.userId} onChange={input('userId')} />
                <AuthField label="비밀번호" type="password" name="password" autoComplete="current-password" value={form.password} onChange={input('password')} />
                {error ? <p className="lp-error" role="alert">{error}</p> : null}
                <button type="submit" className="lp-btn lp-btn-dark lp-btn-full" disabled={busy}>{busy ? '이어 주는 중…' : `${socialName(provider)}와 잇기`}</button>
            </form>
        </AuthShell>
    );
}

const FAILED: Partial<Record<SocialIntent, string>> = { link: '연결하지 못했어요', unlink: '해제하지 못했어요', leave: '탈퇴하지 못했어요' };

/** /login right after a company sent the person back. `onDone` gives the ordinary login screen back, with a reason. */
function SocialReturn({ trip, onDone }: { trip: SocialTrip; onDone: (message: string) => void }) {
    const navigate = useNavigate();
    const [step, setStep] = useState<SocialStep | null>(null);
    // A trip from 내 정보 happens while logged in: the login screen would move on at once, so the reason stays here.
    const failedTitle = FAILED[trip.intent ?? 'login'];
    const failure = !trip.ok ? trip.message : step?.kind === 'error' ? step.message : '';

    useEffect(() => {
        if (!trip.ok) return undefined;
        let alive = true;
        void finishTrip(trip).then((next) => { if (alive) setStep(next); });
        return () => { alive = false; };
    }, [trip]);

    const enter = useCallback(() => {
        onDone('');
        navigate(afterAuthPath(trip.next), { replace: true });
    }, [trip, navigate, onDone]);

    useEffect(() => {
        if (step?.kind === 'in' || step?.kind === 'linked') enter();
        if (step?.kind === 'left') {
            void signOutAll();   // forgets the login in this browser at once
            navigate(leftPath(step.licenseKept), { replace: true });
            onDone('');
        }
        if (failure && !failedTitle) onDone(failure);
    }, [step, failure, failedTitle, enter, navigate, onDone]);

    if (step?.kind === 'join') return <SocialJoin provider={step.provider} ticket={step.ticket} onIn={enter} onRestart={onDone} />;
    if (failure && failedTitle) {
        return (
            <AuthShell title={failedTitle}>
                <p className="lp-error" role="alert">{failure}</p>
                <Link className="lp-btn lp-btn-dark lp-btn-full" to="/me" replace onClick={() => onDone('')}>내 정보로 돌아가기</Link>
            </AuthShell>
        );
    }
    return <AuthShell title={`${socialName(trip.provider)} 확인 중`}><p className="lp-note" role="status">잠시만 기다려 주세요.</p></AuthShell>;
}

export default SocialReturn;
