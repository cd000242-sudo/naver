import { useState } from 'react';
import { bridgeFailureNote, bridgePostIdeas, usablePostIdeas } from '../../../lib/bridge';
import type { KinPostIdea } from '../../../lib/keywordApi';
import { loadUserKeys } from '../../../lib/userKeys';
import CopyButton from './CopyButton';

type State = { status: 'idle' | 'loading' } | { status: 'done'; ideas: KinPostIdea[] } | { status: 'failed'; message: string };

/** Titles made by the LEWORD app on this PC with the visitor's own subscription (owner 2026-09-16: the app only). */
export default function AppTitles({ keyword, context }: { keyword: string; context: string }) {
    const [state, setState] = useState<State>({ status: 'idle' });
    const make = async () => {
        setState({ status: 'loading' });
        const result = await bridgePostIdeas({ kind: 'keyword', keyword, context, provider: String(loadUserKeys().aiProvider || '') });
        if (result.status !== 'ok') { setState({ status: 'failed', message: bridgeFailureNote(result, '만들지 못했습니다') }); return; }
        const ideas = usablePostIdeas(result.ideas);
        setState(ideas.length ? { status: 'done', ideas } : { status: 'failed', message: '제목을 만들지 못했습니다. 다시 눌러 주세요.' });
    };
    if (state.status === 'done') {
        return (
            <ul className="pb-ideas">
                {state.ideas.flatMap((idea) => [['검색용', idea.seo], ['홈판용', idea.home]] as const).map(([kind, title]) => (
                    <li key={`${kind}${title}`}><span><small>{kind}</small> {title}</span><CopyButton className="pb-copy" done="복사됨" text={() => title}>복사</CopyButton></li>
                ))}
            </ul>
        );
    }
    return (
        <div role="status">
            {state.status === 'failed' && <p>{state.message}</p>}
            <button type="button" className="pb-copy" disabled={state.status === 'loading'} onClick={() => void make()}>{state.status === 'loading' ? '만드는 중' : state.status === 'failed' ? '다시 만들기' : '제목 만들기'}</button>
        </div>
    );
}
