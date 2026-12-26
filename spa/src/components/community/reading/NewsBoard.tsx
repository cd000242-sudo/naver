import { dayLabel, isRecent, plainExcerpt } from '../../../lib/boardArchive.mjs';
import type { PostItem } from '../../../lib/communityData';
import PostPicture from './PostPicture';
import { MoreButton, OwnerMarks, RowLink, type RowContext } from './RowBits';

type Props = RowContext & { rows: PostItem[]; shown: number; onMore: () => void };

/** Cards under the big one; the rest are plain titles. */
const CARDS = 9;

function When({ post, now, fresh = false }: { post: PostItem; now: number; fresh?: boolean }) {
    return (
        <span className="rd-when">
            {fresh ? <b>새 글</b> : null}
            <time dateTime={post.createdAt}>{dayLabel(post.createdAt, now)}</time>
            {post.comments > 0 ? <span> · 댓글 {post.comments}</span> : null}
        </span>
    );
}

/** 최근 소식 like a magazine: the newest post big, nine picture cards, then the older titles by date. */
function NewsBoard({ rows, shown, onMore, hrefOf, moderator, now }: Props) {
    const [lead, ...rest] = rows;
    if (!lead) return null;
    const cards = rest.slice(0, CARDS);
    const past = rest.slice(CARDS, Math.max(CARDS, shown - 1));
    const summary = plainExcerpt(lead.excerpt);
    return (
        <>
            <RowLink post={lead} className="rd-lead" hrefOf={hrefOf}>
                <PostPicture post={lead} sizes="(max-width: 720px) 100vw, 620px" eager />
                <span className="rd-lead-text">
                    <When post={lead} now={now} fresh={isRecent(lead.createdAt, now)} />
                    <h2>{lead.title}</h2>
                    <OwnerMarks post={lead} moderator={moderator} />
                    {summary ? <span className="rd-lead-sum">{summary}</span> : null}
                </span>
            </RowLink>
            {cards.length ? (
                <ul className="rd-grid">
                    {cards.map((post, at) => (
                        <li key={post.id}>
                            <RowLink post={post} className="rd-card" hrefOf={hrefOf}>
                                <PostPicture post={post} sizes="(max-width: 720px) 116px, 360px" eager={at < 3} />
                                <h3>{post.title}</h3>
                                <When post={post} now={now} />
                                <OwnerMarks post={post} moderator={moderator} />
                            </RowLink>
                        </li>
                    ))}
                </ul>
            ) : null}
            {past.length ? (
                <section className="rd-past" aria-labelledby="rd-past-title">
                    <h2 id="rd-past-title">지난 소식</h2>
                    <ul>
                        {past.map((post) => (
                            <li key={post.id}>
                                <RowLink post={post} className="rd-line" hrefOf={hrefOf}>
                                    <time dateTime={post.createdAt}>{dayLabel(post.createdAt, now)}</time>
                                    <b>{post.title}</b>
                                    <OwnerMarks post={post} moderator={moderator} />
                                </RowLink>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
            <MoreButton left={rest.length - cards.length - past.length} label="지난 소식 더 보기" onMore={onMore} />
        </>
    );
}

export default NewsBoard;
