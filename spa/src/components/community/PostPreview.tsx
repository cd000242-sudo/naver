import type { PostItem } from '../../lib/communityData';
import type { BoardConfig } from '../../lib/communityModel.mjs';
import BackLink from './BackLink';
import PlainBody from './PlainBody';
import PostHead from './PostHead';
import RichBody from './RichBody';

type Props = {
    /** What is known of the post: a list row (title, summary), or its published copy (the whole text). */
    post: PostItem | null;
    boards: readonly BoardConfig[];
    boardId: string;
    platform?: string;
    now?: number;
};

/**
 * What is already known about a post, drawn while the server is read: its whole text when a published copy is here,
 * else the title and the summary the list showed.
 * No buttons: like, report and edit wait for the real post, so nothing can be done on stale numbers.
 */
function PostPreview({ post, boards, boardId, platform, now = Date.now() }: Props) {
    return (
        <div className="cm-detail">
            <BackLink boardId={boardId} platform={platform} boards={boards} />
            <article className="lp-box cm-post" aria-busy="true">
                {post ? <PostHead post={post} boards={boards} now={now} /> : null}
                {post?.body
                    ? post.format === 'rich' ? <RichBody postId={post.id} body={post.body} /> : <PlainBody body={post.body} links={post.notice} />
                    : (
                        <>
                            {post?.excerpt ? <p className="cm-preview-excerpt">{post.excerpt}</p> : null}
                            <div className="cm-body-wait" role="status" aria-live="polite">
                                <span className="cm-skel-msg">본문을 불러오는 중이에요</span>
                                <i className="cm-skel-bar" aria-hidden="true" />
                                <i className="cm-skel-bar is-short" aria-hidden="true" />
                            </div>
                        </>
                    )}
            </article>
        </div>
    );
}

export default PostPreview;
