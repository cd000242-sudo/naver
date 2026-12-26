import { dayLabel, isReadingBoard } from '../../lib/boardArchive.mjs';
import type { PostItem } from '../../lib/communityData';
import { boardLabel, formatPostDate, type BoardConfig } from '../../lib/communityModel.mjs';
import { useAvatars } from '../../lib/useAvatars';
import Avatar from './Avatar';
import { GradeBadge, QnaChip, StatusBadge } from './Badges';
import { PrivateChip } from './PrivatePost';

type Props = { post: PostItem; boards: readonly BoardConfig[]; now: number; /** The numbers of the real post are known (not a preview). */ counted?: boolean };

/** Title, writer and date of a post. A post of an open board is always the operator's: title, day and name are enough. */
function PostHead({ post, boards, now, counted = false }: Props) {
    const photos = useAvatars([post.avatarKey]);
    if (isReadingBoard(post.board)) {
        return (
            <header className="cm-post-head">
                <h1 className="cm-post-title">{post.title}</h1>
                <p className="rd-by"><time dateTime={post.createdAt}>{dayLabel(post.createdAt, now)}</time> · 리더남</p>
            </header>
        );
    }
    return (
        <header className="cm-post-head">
            <div className="cm-post-meta">
                <span className="cm-board-tag">{boardLabel(post.board, boards)}</span>
                {post.isPrivate ? <PrivateChip /> : null}
                {counted && post.board === 'qna' ? <QnaChip post={post} /> : <StatusBadge board={post.board} status={post.status} />}
            </div>
            <h1 className="cm-post-title">{post.title}</h1>
            <div className="cm-post-by">
                <Avatar name={post.nickname} src={photos[post.avatarKey]} size={36} />
                <GradeBadge grade={post.grade} isOperator={post.isOperator} />
                <b className="cm-nick">{post.nickname}</b>
                <time>{formatPostDate(post.createdAt, now)}</time>
                {counted ? <span>조회 {post.views}</span> : null}
            </div>
        </header>
    );
}

export default PostHead;
