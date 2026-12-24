import { useState, type FormEvent } from 'react';
import { spaceIdFrom } from '../../../lib/affiliateMemberShare.mjs';
import { loadUserKeys, saveUserKeys } from '../../../lib/userKeys';
import './now.css';

/** Optional, once. Brand Connect keeps every search under the member's own number, so with it the search itself can be opened. */
export default function SpaceIdField({ onSaved }: { onSaved: (space: string) => void }) {
    const [text, setText] = useState('');
    const [missed, setMissed] = useState(false);
    const save = (value: string, final: boolean) => {
        const space = spaceIdFrom(value);
        if (final) setMissed(!space);
        if (!space) return;
        saveUserKeys({ ...loadUserKeys(), brandconnectSpaceId: space });
        onSaved(space);
    };
    // A pasted address is complete the moment it lands; a typed number still needs the button.
    const change = (value: string) => { setText(value); setMissed(false); if (/naver\.com/.test(value)) save(value, false); };
    const submit = (event: FormEvent) => { event.preventDefault(); save(text, true); };
    return (
        <form className="nw-space" onSubmit={submit}>
            <p><b>다음부터 검색 결과로 바로 열기</b> 로그인한 브랜드커넥트 창의 주소를 한 번만 붙여 넣으세요.</p>
            <div>
                <input type="text" inputMode="url" autoComplete="off" aria-label="브랜드커넥트 주소" placeholder="brandconnect.naver.com/숫자/…" value={text} onChange={(event) => change(event.target.value)} />
                <button type="submit">저장</button>
            </div>
            {missed && <small role="alert">주소에 번호가 없습니다. 로그인한 뒤에 보이는 주소를 붙여 넣어 주세요.</small>}
        </form>
    );
}
