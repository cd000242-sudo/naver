import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isReadingBoard } from '../../lib/boardArchive.mjs';
import { boardApi } from '../../lib/communityApi';
import { normalizePost, type PostItem } from '../../lib/communityData';
import { isLoginReply } from '../../lib/communityGuest.mjs';
import { communityPath, type BoardConfig } from '../../lib/communityModel.mjs';
import { reportAction } from '../../lib/communityReport.mjs';
import { usePublishedPost } from '../../lib/publishedPost';
import { loginPath } from '../../lib/siteAuthModel.mjs';
import BackLink from './BackLink';
import GuestComments from './GuestComments';
import PostPreview from './PostPreview';
import PostView from './PostView';
import { PrivateCard } from './PrivatePost';
import { PublishedPictures } from './publishedPictures';
import MoreNews from './reading/MoreNews';

type Props = {
    id: string;
    boards: readonly BoardConfig[];
    boardId: string;
    preview?: PostItem | null;
    /** Where the posts under this one open. */
    hrefOf: (post: PostItem) => string;
    /** The server says this post is for members (or the server is still members-only): the page shows the login. */
    onBlocked: () => void;
};

const nothing = () => undefined;

/**
 * One post for a guest: the text and pictures; like and report lead to the login, comments are for members.
 * The published copy is drawn as soon as it is here, and the server's answer (2-3 s for a post nobody read lately)
 * replaces it quietly.
 */
function GuestPostDetail({ id, boards, boardId, preview = null, hrefOf, onBlocked }: Props) {
    const navigate = useNavigate();
    const copy = usePublishedPost(id);
    const [answer, setAnswer] = useState<PostItem | null>(null);
    const [failure, setFailure] = useState<{ code: string; message: string } | null>(null);

    useEffect(() => {
        let alive = true;
        void boardApi.post(id).then((result) => {
            if (!alive) return;
            if (result.ok) { setAnswer(normalizePost((result as { post?: unknown }).post)); return; }
            if (isLoginReply(result.code)) onBlocked();
            setFailure({ code: result.code, message: result.message });
        });
        return () => { alive = false; };
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const back = communityPath({ board: boardId });
    const here = communityPath({ board: boardId, post: id });
    // A busy server does not take away the copy that is already on screen; a post that is gone does.
    const post = failure?.code === 'NOT_FOUND' ? null : answer ?? copy.post;
    if (!post && !failure) return <PostPreview post={preview} boards={boards} boardId={boardId} />;
    if (!post) {
        return (
            <section className="lp-box cm-post">
                <p className="cm-empty" role="alert">{failure?.message || '글을 찾을 수 없어요.'}</p>
                <Link className="lp-btn lp-btn-line" to={back}>목록으로</Link>
            </section>
        );
    }
    if (post.locked) return <PrivateCard back={back} />;
    const toLogin = () => navigate(loginPath(here));
    return (
        <PublishedPictures.Provider value={copy.pictures}>
            <div className="cm-detail">
                <BackLink boardId={boardId} boards={boards} />
                <PostView post={post} boards={boards} onLike={toLogin} onReport={toLogin} onEdit={nothing} onDelete={nothing} onVisit={nothing}
                    reportMode={reportAction(post, null)} />
                <GuestComments commentable={post.commentable} next={here} />
                {isReadingBoard(post.board) ? <MoreNews near={copy.near} board={post.board} hrefOf={hrefOf} /> : null}
            </div>
        </PublishedPictures.Provider>
    );
}

export default GuestPostDetail;
