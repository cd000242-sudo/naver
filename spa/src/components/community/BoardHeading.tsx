import type { ReactNode } from 'react';
import { ShellIcon, type ShellIconName } from '../ShellIcons';

const icons: Record<string, ShellIconName> = {
    notice: 'megaphone', news: 'news', greeting: 'people', levelup: 'level', qna: 'question',
    request: 'idea', inquiry: 'issue', free: 'chat', promo: 'megaphone', secret: 'key',
};

export default function BoardHeading({ board, title, note, children }: {
    board: string; title: string; note?: string; children?: ReactNode;
}) {
    return (
        <header className="rd-head">
            <div>
                <h1><span className="rd-speaker"><ShellIcon name={icons[board] ?? 'chat'} size={27} /></span>{title}</h1>
                {note && <p>{note}</p>}
            </div>
            <div className="cm-head-actions">{children}</div>
        </header>
    );
}
