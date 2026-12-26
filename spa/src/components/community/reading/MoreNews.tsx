import { useMemo } from 'react';
import { dayLabel } from '../../../lib/boardArchive.mjs';
import { normalizePosts, type PostItem } from '../../../lib/communityData';
import PostPicture from './PostPicture';
import { RowLink } from './RowBits';

type Props = {
    /** The rows published next to the post on screen. */
    near: unknown[];
    board: string;
    hrefOf: (post: PostItem) => string;
    now?: number;
};

/** Under a post of an open board: the next ones to read. */
function MoreNews({ near, board, hrefOf, now = Date.now() }: Props) {
    const rows = useMemo(() => normalizePosts(near), [near]);
    if (!rows.length) return null;
    const notice = board === 'notice';
    return (
        <nav className="rd-next" aria-label={notice ? '다른 공지' : '이어서 볼 소식'}>
            <h2>{notice ? '다른 공지' : '이어서 볼 소식'}</h2>
            <ul>
                {rows.map((post) => (
                    <li key={post.id}>
                        <RowLink post={post} className={`rd-next-link${notice ? ' is-plain' : ''}`} hrefOf={hrefOf}>
                            {notice ? <time dateTime={post.createdAt}>{dayLabel(post.createdAt, now)}</time> : <PostPicture post={post} sizes="112px" />}
                            <b>{post.title}</b>
                        </RowLink>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

export default MoreNews;
