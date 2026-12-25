import { Link } from 'react-router-dom';
import LockMark from './LockMark';
import './community-private.css';

export const PRIVATE_TITLE = '비공개글입니다';
const PRIVATE_WHO = '쓴 사람과 운영자만 볼 수 있어요.';

/** The mark of a private post for the two who can read it (list row, post head). */
export function PrivateChip() {
    return <span className="cm-private-chip" title={PRIVATE_WHO}><LockMark size={11} />비공개</span>;
}

/** What everybody else finds behind the address of a private post. */
export function PrivateCard({ back }: { back: string }) {
    return (
        <section className="lp-box cm-private-card" aria-labelledby="cm-private-title">
            <LockMark size={26} />
            <h1 id="cm-private-title">{PRIVATE_TITLE}</h1>
            <p>{PRIVATE_WHO}</p>
            <Link className="lp-btn lp-btn-line" to={back}>목록으로</Link>
        </section>
    );
}

/** The checkbox of the write form. Drawn only on a board whose server knows private posts. */
export function PrivateCheck({ checked, onChange, disabled = false }: { checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
    return (
        <label className={`cm-private-check${checked ? ' on' : ''}`}>
            <input type="checkbox" name="private" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
            <span>
                <b><LockMark size={13} />비공개로 올리기</b>
                <small>다른 분께는 ‘{PRIVATE_TITLE}’로만 보이고, 나와 운영자만 읽을 수 있어요.</small>
            </span>
        </label>
    );
}
