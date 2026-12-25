import { useState } from 'react';
import CopyButton from '../now/CopyButton';

export interface Snippet { label: string; text: string; html: string }

/** The piece to paste, shown as it is. Rendered after the diagnosis dialog, because it is opened from inside it. */
export default function SnippetDialog({ snippet, onClose }: { snippet: Snippet; onClose: () => void }) {
    const [mode, setMode] = useState<'text' | 'html'>(snippet.text ? 'text' : 'html');
    const body = mode === 'html' ? snippet.html || snippet.text : snippet.text || snippet.html;
    return (
        <div className="lw-plan-backdrop" role="presentation" onClick={onClose}>
            <div className="lw-plan-modal lw-snip-modal" role="dialog" aria-modal="true" aria-label={snippet.label} onClick={(event) => event.stopPropagation()}>
                <header className="lw-plan-head">
                    <div>
                        <h3>{snippet.label}</h3>
                        <small className="lw-kg-work-meta">{mode === 'html' ? '편집기에 HTML 로 붙여 넣으세요' : '글 그대로 복사해 붙여 넣으세요'}</small>
                    </div>
                    <button type="button" className="lw-plan-close" onClick={onClose} aria-label="닫기">✕</button>
                </header>
                <div className="lw-plan-body">
                    {snippet.text && snippet.html && (
                        <div className="lw-snip-tabs" role="group" aria-label="붙여넣기 형태">
                            <button type="button" className={mode === 'text' ? 'on' : ''} onClick={() => setMode('text')}>글</button>
                            <button type="button" className={mode === 'html' ? 'on' : ''} onClick={() => setMode('html')}>코드(HTML)</button>
                        </div>
                    )}
                    <pre className="lw-snip-code">{body}</pre>
                    <CopyButton className="lw-snip-copy" text={() => body}>{mode === 'html' ? '코드 복사' : '글 복사'}</CopyButton>
                </div>
            </div>
        </div>
    );
}
