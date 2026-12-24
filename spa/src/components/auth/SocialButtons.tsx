import { useState } from 'react';
import { startSocial } from '../../lib/socialTrip';
import { socialChoices, type SocialId } from '../../lib/socialLogin.mjs';
import './social.css';

/** The companies' own marks, drawn small. Their guides ask for the mark, the colour and the plain word 로그인. */
export function SocialMark({ id }: { id: SocialId }) {
    if (id === 'kakao') {
        return (
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#000" d="M12 3.6c-5.2 0-9.4 3.3-9.4 7.3 0 2.6 1.8 4.9 4.4 6.2l-.9 3.4c-.1.3.2.5.5.4l4-2.7c.5 0 .9.1 1.4.1 5.2 0 9.4-3.3 9.4-7.4S17.2 3.6 12 3.6z" />
            </svg>
        );
    }
    if (id === 'naver') {
        return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.6 12.9 8.1 2H2v20h6.4V11.1L15.9 22H22V2h-6.4z" /></svg>;
    }
    return (
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
            <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" />
            <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6z" />
            <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
        </svg>
    );
}

/** One button per company that is switched on; nothing at all while none is. */
function SocialButtons({ next = '' }: { next?: string }) {
    const [problem, setProblem] = useState('');
    const choices = socialChoices(typeof navigator === 'undefined' ? '' : navigator.userAgent);
    if (choices.length === 0) return null;
    return (
        <div className="so-block">
            {choices.map((provider) => (
                <button key={provider.id} type="button" className={`so-btn so-${provider.id}`}
                    onClick={() => setProblem(startSocial(provider.id, 'login', next) ? '' : '이 브라우저에서는 간편로그인을 쓸 수 없어요. 아이디로 로그인해 주세요.')}>
                    <SocialMark id={provider.id} /><span>{provider.label}</span>
                </button>
            ))}
            {problem ? <p className="lp-error" role="alert">{problem}</p> : null}
            <p className="so-or"><span>또는 아이디로</span></p>
        </div>
    );
}

export default SocialButtons;
