import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { PostItem } from '../../../lib/communityData';
import { warmPost } from '../../../lib/publishedPost';

export type RowContext = {
    /** Where a post opens for this reader (its public address, or its place inside the community). */
    hrefOf: (post: PostItem) => string;
    /** The viewer is an owner: hidden posts and open reports are marked. */
    moderator: boolean;
    now: number;
};

/** A post as one link. A mouse over it, a finger on it or the keyboard focus already fetches the text. */
export function RowLink({ post, className, hrefOf, children }: { post: PostItem; className: string; hrefOf: RowContext['hrefOf']; children: ReactNode }) {
    const warm = () => warmPost(post);
    return <Link className={className} to={hrefOf(post)} onPointerEnter={warm} onFocus={warm}>{children}</Link>;
}

/** What only the operator sees on a row. */
export function OwnerMarks({ post, moderator }: { post: PostItem; moderator: boolean }) {
    if (!moderator || (!post.hidden && post.openReports < 1)) return null;
    return (
        <span className="rd-marks">
            {post.hidden ? <span className="lp-state lp-state-wait">숨김</span> : null}
            {post.openReports > 0 ? <span className="lp-state lp-state-report">신고 {post.openReports}</span> : null}
        </span>
    );
}

export function MoreButton({ left, label, onMore }: { left: number; label: string; onMore: () => void }) {
    if (left < 1) return null;
    return <button type="button" className="rd-more" onClick={onMore}>{label} <em>{left}개 남음</em></button>;
}
