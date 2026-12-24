import { useState, type FormEvent } from 'react';
import { spaceIdFrom } from '../../../lib/affiliateMemberShare.mjs';
import { loadUserKeys, saveUserKeys } from '../../../lib/userKeys';
import './now.css';

/** Asked once. Brand Connect keeps every search under the member's own number, and without it the search page does not exist. */
export default function SpaceIdField({ onSaved }: { onSaved: (space: string) => void }) {
    const [text, setText] = useState('');
    const [missed, setMissed] = useState(false);
    const save = (event: FormEvent) => {
        event.preventDefault();
        const space = spaceIdFrom(text);
        setMissed(!space);
        if (!space) return;
        saveUserKeys({ ...loadUserKeys(), brandconnectSpaceId: space });
        onSaved(space);
    };
    return (
        <form className="nw-space" onSubmit={save}>
            <p><b>처음 한 번만</b> <a href="https://brandconnect.naver.com/" target="_blank" rel="noreferrer">브랜드커넥트를 열어 ↗</a> 로그인하고, 그 주소창의 주소를 붙여 넣어 주세요.</p>
            <div>
                <input type="text" inputMode="url" autoComplete="off" aria-label="브랜드커넥트 주소" placeholder="brandconnect.naver.com/숫자/…" value={text} onChange={(event) => setText(event.target.value)} />
                <button type="submit">저장하고 열기</button>
            </div>
            {missed && <small role="alert">주소에 번호가 없습니다. 로그인한 뒤에 보이는 주소를 붙여 넣어 주세요.</small>}
        </form>
    );
}
