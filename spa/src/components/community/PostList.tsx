import { ShellIcon } from '../ShellIcons';
import { Link } from 'react-router-dom';
import type { PostItem } from '../../lib/communityData';
import {
    SORTS, boardLabel, communityPath, formatPostDate, pageNumbers,
    type BoardConfig, type SortKey,
} from '../../lib/communityModel.mjs';
import { QNA_BOARD, QNA_EMPTY_TEXT } from '../../lib/communityQna.mjs';
import { pickRowThumb } from '../../lib/communityThumb.mjs';
import { useAvatars } from '../../lib/useAvatars';
import Avatar from './Avatar';
import { GradeBadge, NoticeBadge, QnaChip, StatusBadge } from './Badges';
import LockMark from './LockMark';
import PostThumb from './PostThumb';
import { PrivateChip } from './PrivatePost';
import RowMenu from './RowMenu';

type Props = {
    title: string;
    note?: string;
    /** The board of this view: 'all' or a board id. Links keep it so "back" returns here. */
    boardId: string;
    platform?: string;
    compose?: boolean;
    boards: readonly BoardConfig[];
    pinned: PostItem[];
    posts: PostItem[];
    total: number;
    page: number;
    totalPages: number;
    sort: SortKey;
    /** Nothing to draw yet (first visit): grey bars instead of rows. */
    loading?: boolean;
    /** A fresh read is under way while rows are drawn: a small sign, the rows stay. */
    refreshing?: boolean;
    /** The reader's own posts that are being sent (or failed), drawn above the server's rows. */
    local?: PostItem[];
    onRetryLocal?: (post: PostItem) => void;
    onDiscardLocal?: (post: PostItem) => void;
    error?: string;
    now?: number;
    /** The viewer is an owner: hidden posts and posts with open reports are marked. */
    moderator?: boolean;
    onVisit: (post: PostItem) => void;
    onRetry?: () => void;
    /** [신고] in the row menu (see reportAction for who gets it). Without it the rows have no menu. */
    onReport?: (post: PostItem) => void;
    reportMode?: (post: PostItem) => 'hidden' | 'login' | 'report';
};

type RowProps = {
    post: PostItem; pinned: boolean; boardId: string; platform?: string; boards: readonly BoardConfig[]; sort: SortKey; now: number; moderator: boolean; avatars: Record<string, string>;
    onVisit: (post: PostItem) => void; onRetryLocal?: (post: PostItem) => void; onDiscardLocal?: (post: PostItem) => void;
    onReport?: (post: PostItem) => void; reportMode?: (post: PostItem) => 'hidden' | 'login' | 'report';
};

/** The right-hand cell of a post the reader is sending: its state, and the resend when it failed. */
export function LocalState({ post, onRetryLocal, onDiscardLocal }: Pick<RowProps, 'post' | 'onRetryLocal' | 'onDiscardLocal'>) {
    if (post.delivery === 'sending') return <span className="cm-sending" role="status">보내는 중</span>;
    return (
        <span className="cm-resend">
            <button type="button" className="cm-act" onClick={() => onRetryLocal?.(post)}>다시 보내기</button>
            <button type="button" className="cm-act" onClick={() => onDiscardLocal?.(post)}>지우기</button>
        </span>
    );
}

function PostRow({ post, pinned, boardId, platform, boards, sort, now, moderator, avatars, onVisit, onRetryLocal, onDiscardLocal, onReport, reportMode }: RowProps) {
    const thumb = post.delivery ? null : pickRowThumb(post);
    const qna = post.board === QNA_BOARD;
    // Part of the body under the title; a post without text gets no empty line.
    const excerpt = (post.excerpt || '').trim();
    return (
        <li className={`cm-row${pinned ? ' is-pin' : ''}${post.delivery ? ` is-${post.delivery}` : ''}${thumb?.has ? ' has-thumb' : ''}`}>
            <span className="cm-row-board">
                {pinned ? <span className="cm-pin">{boardLabel(post.board, boards)}</span> : boardLabel(post.board, boards)}
            </span>
            <span className={`cm-row-title${qna ? ' is-qna' : ''}`}>
                {post.notice ? <NoticeBadge kind={post.noticeBadge} /> : null}
                {post.notice && post.attachments?.length ? <span className="cm-pic-mark">첨부 {post.attachments.length}개</span> : null}
                {moderator && post.hidden ? <span className="lp-state lp-state-wait">숨김</span> : null}
                {moderator && post.openReports > 0 ? <span className="lp-state lp-state-report">신고 {post.openReports}</span> : null}
                <QnaChip post={post} />
                {post.isPrivate && !post.locked ? <PrivateChip /> : null}
                {post.locked
                    ? <span className="cm-title is-locked"><LockMark size={13} /><span className="t">{post.title}</span></span>
                    : post.delivery
                    ? <span className="cm-title"><span className="t">{post.title}</span></span>
                    : <Link className="cm-title" to={communityPath({ board: boardId, platform, sort, post: post.id })}><span className="t">{post.title}</span></Link>}
                {post.comments > 0 && !qna ? <em className="cm-cmt">[{post.comments}]</em> : null}
                {post.hasImage ? <i className="cm-pic-mark" role="img" aria-label="사진 있음">사진</i> : null}
                {post.delivery === 'failed' && post.failure ? <span className="cm-row-fail" role="alert">{post.failure}</span> : null}
            </span>
            {excerpt ? <span className="cm-row-excerpt">{excerpt}</span> : null}
            <span className="cm-row-end">
                {post.delivery
                    ? <LocalState post={post} onRetryLocal={onRetryLocal} onDiscardLocal={onDiscardLocal} />
                    : post.board === 'promo'
                    ? <button type="button" className="cm-visit" onClick={() => onVisit(post)}><b>{post.visits}</b>들르기</button>
                    : qna
                    ? <span className={`cm-qna-count${post.comments > 0 ? ' has-answers' : ''}`}>댓글 <b>{post.comments}</b></span>
                    : <StatusBadge board={post.board} status={post.status} />}
            </span>
            <span className="cm-row-meta">
                <span className="cm-row-time">{formatPostDate(post.createdAt, now)}</span>
                <span className="cm-row-num cm-views">{post.notice || post.views < 1 ? null : <><i>조회 </i>{post.views}</>}</span>
                <span className="cm-row-num">{post.likes < 1 ? null : <><i>좋아요 </i>{post.likes}</>}</span>
            </span>
            <span className="cm-row-author">
                <Avatar name={post.nickname} src={avatars[post.avatarKey]} size={28} />
                <GradeBadge grade={post.grade} isOperator={post.isOperator} />
                <span className="cm-nick">{post.nickname}</span>
            </span>
            <span className="cm-row-more">
                {onReport && reportMode && reportMode(post) !== 'hidden' ? <RowMenu post={post} onReport={onReport} /> : null}
            </span>
            {thumb?.has ? (
                <Link className="cm-row-thumb" to={communityPath({ board: boardId, platform, sort, post: post.id })} tabIndex={-1} aria-hidden="true">
                    <PostThumb postId={post.id} thumbId={thumb.id} thumbUrl={thumb.url} />
                </Link>
            ) : null}
        </li>
    );
}

/** Grey bars while a list has nothing to draw yet. */
export function Skeleton() {
    return (
        <div className="cm-skel" role="status" aria-live="polite" aria-busy="true">
            <p className="cm-skel-msg">불러오는 중이에요</p>
            <ul className="cm-skel-rows" aria-hidden="true">
                {Array.from({ length: 7 }, (_, index) => <li key={index} className="cm-skel-row"><i className="cm-skel-bar" /><i className="cm-skel-bar is-short" /></li>)}
            </ul>
        </div>
    );
}

const emptyHints: Record<string, [string, string]> = {
    greeting: ['어떤 주제로 블로그를 쓰시나요?', '처음 인사하기'],
    levelup: ['등업을 마친 회원의 소식이 여기에 표시됩니다.', ''],
    qna: [QNA_EMPTY_TEXT, '질문 남기기'],
    request: ['어떤 기능이 있으면 더 편할까요? 자주 하는 작업과 불편한 점을 알려 주세요.', '기능 제안하기'],
    inquiry: ['사용한 프로그램과 오류 문구, 문제가 생기기 직전에 누른 버튼을 알려 주세요. 비밀번호나 API 키는 가려 주세요.', '오류 신고하기'],
    free: ['오늘 블로그를 운영하면서 알게 된 팁을 나눠 보세요.', '이야기 나누기'],
    promo: ['소개할 글의 제목과 링크, 독자에게 도움이 될 내용을 한 줄로 적어 보세요.', '내 글 소개하기'],
    secret: ['피드백을 받고 싶은 블로그 주소와 궁금한 점을 함께 남겨 주세요.', '피드백 요청하기'],
};

function EmptyBoard({ boardId, platform, compose }: Pick<Props, 'boardId' | 'platform' | 'compose'>) {
    const [hint, action] = emptyHints[boardId] ?? ['', '글쓰기'];
    return (
        <div className="cm-empty cm-start">
            <span className="cm-start-icon"><ShellIcon name={boardId === 'inquiry' ? 'issue' : boardId === 'request' ? 'idea' : 'chat'} size={24} /></span>
            <div>
                <strong>{boardId === 'promo' ? (platform === 'google' ? '구글 블로그에 ' : '네이버 블로그에 ') : ''}아직 올라온 글이 없어요.</strong>
                {hint && <p>{hint}</p>}
            </div>
            {compose && action && <Link className="lp-btn lp-btn-dark" to={communityPath({ board: boardId, platform, write: true })}>{action}</Link>}
        </div>
    );
}

/** The board table: sorts, rows (pinned first), pager. Sorting and paging are links, so back/forward work. */
function PostList({ title, note, boardId, platform, compose, boards, pinned, posts, total, page, totalPages, sort, loading, refreshing = false, local = [], onRetryLocal, onDiscardLocal, error, now = Date.now(), moderator = false, onVisit, onRetry, onReport, reportMode }: Props) {
    const empty = !loading && !error && local.length === 0 && pinned.length === 0 && posts.length === 0;
    // Photos fill in after the rows are drawn (letters first); the list never waits for them.
    const avatars = useAvatars([...local, ...pinned, ...posts].map((post) => post.avatarKey));
    const rowProps = { boardId, platform, boards, sort, now, moderator, avatars, onVisit, onReport, reportMode };
    // Marks a list in which some row has a picture (the row layout itself is the same for every list).
    const anyThumb = [...pinned, ...posts].some((post) => pickRowThumb(post).has);
    return (
        <section className={`lp-box cm-board${anyThumb ? ' has-thumbs' : ''}`} aria-labelledby="cm-board-title">
            <div className="cm-board-head">
                <h2 id="cm-board-title">{title}</h2>
                {loading ? null : <span className="cm-count">{total}개</span>}
                {onRetry && <button type="button" className="cm-reload" onClick={onRetry} disabled={loading || refreshing} aria-label="목록 새로고침" title="목록 새로고침">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7" />
                    </svg>
                </button>}
                <span className={`cm-refresh${refreshing ? ' on' : ''}`} role="status" aria-live="polite">{refreshing ? '새로 불러오는 중' : null}</span>
                <nav className="cm-sorts" aria-label="정렬">
                    {SORTS.map((entry) => (
                        <Link
                            key={entry.key}
                            className={`cm-sort${entry.key === sort ? ' on' : ''}`}
                            to={communityPath({ board: boardId, platform, sort: entry.key })}
                            aria-current={entry.key === sort ? 'true' : undefined}
                        >{entry.label}</Link>
                    ))}
                </nav>
            </div>
            {note ? <p className="cm-note">{note}</p> : null}
            <div className="cm-thead" aria-hidden="true">
                <span>게시판</span><span>제목</span><span>글쓴이</span><span>작성일</span><span className="cm-views">조회</span><span>좋아요</span><span /><span />
            </div>
            {loading ? <Skeleton /> : null}
            {error ? (
                <div className="cm-empty" role="alert">
                    <p>{error}</p>
                    {onRetry ? <button type="button" className="lp-btn lp-btn-line lp-btn-sm" onClick={onRetry}>다시 불러오기</button> : null}
                </div>
            ) : null}
            {empty ? <EmptyBoard boardId={boardId} platform={platform} compose={compose} /> : null}
            <ul className="cm-rows" aria-busy={refreshing || undefined}>
                {local.map((post) => <PostRow key={`local-${post.id}`} post={post} pinned={false} {...rowProps} onRetryLocal={onRetryLocal} onDiscardLocal={onDiscardLocal} />)}
                {pinned.map((post) => <PostRow key={`pin-${post.id}`} post={post} pinned {...rowProps} />)}
                {posts.map((post) => <PostRow key={post.id} post={post} pinned={false} {...rowProps} />)}
            </ul>
            {totalPages > 1 ? (
                <nav className="cm-pager" aria-label="쪽 이동">
                    {pageNumbers(page, totalPages).map((number) => (
                        <Link
                            key={number}
                            className={`cm-pg${number === page ? ' on' : ''}`}
                            to={communityPath({ board: boardId, platform, sort, page: number })}
                            aria-label={`${number}쪽`}
                            aria-current={number === page ? 'page' : undefined}
                        >{number}</Link>
                    ))}
                </nav>
            ) : null}
        </section>
    );
}

export default PostList;
