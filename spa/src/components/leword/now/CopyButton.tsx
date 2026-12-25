import { useEffect, useState } from 'react';

interface Props { text: () => string; done?: string; className?: string; onCopied?: () => void; children: string }

/** Copies, says so in place, and when the browser refuses, opens the text so it can be taken by hand. */
export default function CopyButton({ text, done = '복사했습니다', className, onCopied, children }: Props) {
    const [state, setState] = useState<'idle' | 'done' | 'refused'>('idle');
    useEffect(() => {
        if (state !== 'done') return undefined;
        const timer = window.setTimeout(() => setState('idle'), 2200);
        return () => window.clearTimeout(timer);
    }, [state]);
    const copy = async () => {
        try { await navigator.clipboard.writeText(text()); setState('done'); onCopied?.(); } catch { setState('refused'); }
    };
    return (
        <>
            <button type="button" className={className} onClick={() => void copy()}><span aria-live="polite">{state === 'done' ? done : children}</span></button>
            {state === 'refused' && <textarea className="pb-manual" readOnly aria-label="눌러서 직접 복사" value={text()} onFocus={(event) => event.currentTarget.select()} />}
        </>
    );
}
