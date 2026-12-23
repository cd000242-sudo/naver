import { useState } from 'react';
import { Link } from 'react-router-dom';
import { resetPasswordPath } from '../../lib/accountModel.mjs';
import { unlinkSocial } from '../../lib/socialAuth';
import { startSocial } from '../../lib/socialTrip';
import { socialChoices, socialProvider, type SocialId } from '../../lib/socialLogin.mjs';
import { SocialMark } from '../auth/SocialButtons';

/** Made with Kakao / Naver / Google: the programs still ask for an id and a password, so one is needed before a code. */
export function NoPasswordNote({ userId }: { userId: string }) {
    return (
        <div className="au-form" role="status">
            <p className="lp-note">간편로그인으로 가입해서 비밀번호가 아직 없어요. 프로그램(LEWORD 등)에 로그인하거나 이용권 코드를 등록하려면 비밀번호가 필요해요.</p>
            <p>내 아이디 <b>{userId}</b></p>
            <Link className="lp-btn lp-btn-dark lp-btn-full" to={resetPasswordPath('community')}>비밀번호 만들기</Link>
        </div>
    );
}

/** 내 정보 → 간편로그인: connect or take off Kakao / Naver / Google. */
function SocialLinks({ linked, onChanged }: { linked: readonly SocialId[]; onChanged: () => void }) {
    const [busy, setBusy] = useState<SocialId | ''>('');
    const [error, setError] = useState('');
    const offered = socialChoices(typeof navigator === 'undefined' ? '' : navigator.userAgent).map((provider) => provider.id);
    const rows = [...new Set<SocialId>([...linked, ...offered])];
    if (rows.length === 0) return null;

    const connect = (id: SocialId) => {
        setError(startSocial(id, 'link', '/me') ? '' : '이 브라우저에서는 연결할 수 없어요.');
    };
    const remove = async (id: SocialId) => {
        setBusy(id);
        setError('');
        const result = await unlinkSocial(id);
        setBusy('');
        if (result.ok) onChanged(); else setError(result.message);
    };

    return (
        <>
            <h3>간편로그인</h3>
            <ul className="so-list">
                {rows.map((id) => {
                    const on = linked.includes(id);
                    return (
                        <li key={id} className="so-row">
                            <span className={`so-dot so-${id}`}><SocialMark id={id} /></span>
                            <span>{socialProvider(id)?.name} {on ? <small>연결됨</small> : null}</span>
                            <button type="button" className="lp-btn lp-btn-line lp-btn-sm" disabled={busy === id} aria-label={`${socialProvider(id)?.name} ${on ? '해제' : '연결'}`}
                                onClick={() => { if (on) void remove(id); else connect(id); }}>{busy === id ? '해제하는 중…' : on ? '해제' : '연결'}</button>
                        </li>
                    );
                })}
            </ul>
            {error ? <p className="lp-error" role="alert">{error}</p> : null}
        </>
    );
}

export default SocialLinks;
