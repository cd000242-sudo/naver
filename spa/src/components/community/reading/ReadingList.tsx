import { useEffect, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { mergeRows } from '../../../lib/boardArchive.mjs';
import type { PostItem } from '../../../lib/communityData';
import { communityPath, pageNumbers } from '../../../lib/communityModel.mjs';
import { useListPlace } from '../../../lib/listPlace';
import { warmPost } from '../../../lib/publishedPost';
import { useBoardArchive } from '../../../lib/useBoardArchive';
import type { Feed } from '../../../lib/useBoardFeed';
import { LocalState, Skeleton } from '../PostList';
import { ShellIcon } from '../../ShellIcons';
import NewsBoard from './NewsBoard';
import NoticeBoard from './NoticeBoard';

const HEADS: Record<string, { title: string; note: string }> = {
    news: { title: '최근 소식', note: '블로그 하는 분께 필요한 AI · 네이버 · 구글 소식만 골라 정리합니다' },
    notice: { title: '공지사항', note: '' },
};
/** Newest posts whose text is fetched while the reader is still looking at the titles. */
const WARM = 3;

type Props = {
    board: string;
    page: number;
    feed: Feed & { reload?: () => void };
    hrefOf: (post: PostItem) => string;
    /** Buttons at the right end of the title (the operator's 글쓰기). */
    actions?: ReactNode;
    moderator?: boolean;
    /** The operator's own posts that are being sent or failed. */
    local?: PostItem[];
    onRetryLocal?: (post: PostItem) => void;
    onDiscardLocal?: (post: PostItem) => void;
    now?: number;
};

/**
 * The list of an open board. The published copy is drawn at once; the server's answer is laid over it when it comes,
 * so a slow server never leaves the reader in front of an empty page.
 */
function ReadingList({ board, page, feed, hrefOf, actions = null, moderator = false, local = [], onRetryLocal, onDiscardLocal, now = Date.now() }: Props) {
    const archive = useBoardArchive(board);
    const { shown, more, kind, chooseKind, keepPlace } = useListPlace(board, page);
    const answered = feed.posts.length > 0 || feed.pinned.length > 0 || feed.status === 'ready';
    // Rows saved on the last visit (or kept after a failed read) may be days old: they never take a published row away.
    const old = feed.stale || feed.status === 'error';
    const rows = useMemo(() => {
        const list = mergeRows({ fresh: answered ? feed.posts : null, known: archive.rows, firstPage: page === 1 && !old, totalPages: old ? 0 : feed.totalPages });
        const top = new Set(feed.pinned.map((post) => post.id));
        return [...feed.pinned, ...list.filter((post) => !top.has(post.id))];
    }, [answered, old, feed.posts, feed.pinned, feed.totalPages, archive.rows, page]);
    useEffect(() => {
        const idle = window.setTimeout(() => rows.slice(0, WARM).forEach(warmPost), 600);
        return () => window.clearTimeout(idle);
    }, [rows]);

    const head = HEADS[board];
    const context = { hrefOf, moderator, now };
    const failed = feed.status === 'error';
    const waiting = rows.length === 0 && !failed && (feed.status === 'loading' || archive.state === 'loading');
    return (
        <div className="rd-list" data-board={board} onClickCapture={keepPlace}>
            <header className="rd-head">
                <div>
                    <h1>{board === 'notice' && <span className="rd-speaker"><ShellIcon name="megaphone" size={29} /></span>}{head.title}</h1>
                    {head.note && <p>{head.note}</p>}
                </div>
                <div className="cm-head-actions">{actions}</div>
            </header>
            {failed ? (
                <p className="rd-error" role="alert">
                    <span>{rows.length ? '새 글이 있는지 확인하지 못했어요. 아래는 저장된 목록이에요.' : feed.message}</span>
                    {feed.reload ? <button type="button" className="cm-act" onClick={feed.reload}>다시 불러오기</button> : null}
                </p>
            ) : null}
            {local.length ? (
                <ul className="rd-local">
                    {local.map((post) => (
                        <li key={post.id} className={`is-${post.delivery}`}>
                            <b>{post.title}</b>
                            {post.delivery === 'failed' && post.failure ? <span className="cm-row-fail" role="alert">{post.failure}</span> : null}
                            <LocalState post={post} onRetryLocal={onRetryLocal} onDiscardLocal={onDiscardLocal} />
                        </li>
                    ))}
                </ul>
            ) : null}
            {waiting ? <Skeleton /> : null}
            {!waiting && !failed && rows.length === 0 ? <p className="cm-empty">아직 올라온 글이 없어요.</p> : null}
            {board === 'notice'
                ? <NoticeBoard rows={rows} shown={shown} onMore={more} kind={kind} onKind={chooseKind} {...context} />
                : <NewsBoard rows={rows} shown={shown} onMore={more} {...context} />}
            {/* Without the published copy the older posts come page by page from the server. */}
            {archive.state === 'none' && feed.totalPages > 1 ? (
                <nav className="cm-pager" aria-label="쪽 이동">
                    {pageNumbers(page, feed.totalPages).map((number) => (
                        <Link key={number} className={`cm-pg${number === page ? ' on' : ''}`} to={communityPath({ board, page: number })}
                            aria-label={`${number}쪽`} aria-current={number === page ? 'page' : undefined}>{number}</Link>
                    ))}
                </nav>
            ) : null}
        </div>
    );
}

export default ReadingList;
