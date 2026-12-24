import { useState } from 'react';
import { Link } from 'react-router-dom';
import { resetPasswordPath } from '../../lib/accountModel.mjs';
import { goFromMe } from '../../lib/socialTrip';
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

/**
 * 내 정보 → 간편로그인: connect or take off Kakao / Naver / Google. Taking off goes to the company once more as well:
 * only then can the server remove this site from the company's own list of connected services.
 */
function SocialLinks({ linked, hasPassword }: { linked: readonly SocialId[]; hasPassword: boolean }) {
    const [error, setError] = useState('');
    const offered = socialChoices(typeof navigator === 'undefined' ? '' : navigator.userAgent).map((provider) => provider.id);
    const rows = [...new Set<SocialId>([...linked, ...offered])];
    if (rows.length === 0) return null;

    const press = (id: SocialId, on: boolean) => {
        const onlyWayIn = on && linked.length === 1 && !hasPassword;
        setError(onlyWayIn ? '이 계정은 간편로그인으로만 들어올 수 있어요. 비밀번호를 먼저 만들어 주세요.' : goFromMe(id, on ? 'unlink' : 'link'));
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
                            <button type="button" className="lp-btn lp-btn-line lp-btn-sm" aria-label={`${socialProvider(id)?.name} ${on ? '해제' : '연결'}`}
                                onClick={() => press(id, on)}>{on ? '해제' : '연결'}</button>
                        </li>
                    );
                })}
            </ul>
            {error ? <p className="lp-error" role="alert">{error}</p> : null}
        </>
    );
}

export default SocialLinks;
