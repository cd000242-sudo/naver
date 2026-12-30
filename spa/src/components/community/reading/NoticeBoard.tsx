import { dayLabel, describeNotice, groupByDay, latestVersions, noticeKinds } from '../../../lib/boardArchive.mjs';
import type { PostItem } from '../../../lib/communityData';
import { ShellIcon } from '../../ShellIcons';
import { MoreButton, OwnerMarks, RowLink, type RowContext } from './RowBits';

type Props = RowContext & {
    rows: PostItem[];
    shown: number;
    onMore: () => void;
    /** The program whose notices are shown ('' = all). */
    kind: string;
    onKind: (kind: string) => void;
};

function NoticeRow({ post, hrefOf, moderator }: { post: PostItem } & Pick<Props, 'hrefOf' | 'moderator'>) {
    const about = describeNotice(post.title);
    const files = post.attachments?.length ?? 0;
    return (
        <li>
            <RowLink post={post} className="rd-note" hrefOf={hrefOf}>
                <span className="rd-about" data-kind={about.id}>{about.label}</span>
                <span className="rd-version">{about.version ? `v${about.version}` : null}</span>
                <span className="rd-note-title">
                    <span>
                        {post.noticeBadge === 'important' ? <em className="rd-must">중요</em> : null}
                        <b>{about.title}</b>
                        {files ? <span className="rd-files">자료 {files}개 받기</span> : null}
                        <OwnerMarks post={post} moderator={moderator} />
                    </span>
                    <ShellIcon name="chevronRight" />
                </span>
            </RowLink>
        </li>
    );
}

/** 공지사항: the newest version of every program, buttons to keep one program only, then the notices under their dates. */
function NoticeBoard({ rows, shown, onMore, kind, onKind, hrefOf, moderator, now }: Props) {
    const versions = latestVersions(rows);
    const kinds = noticeKinds(rows);
    const chosen = kinds.some((entry) => entry.id === kind) ? kind : '';
    const matching = chosen ? rows.filter((row) => describeNotice(row.title).id === chosen) : rows;
    const drawn = matching.slice(0, shown);
    return (
        <>
            {versions.length ? (
                <ul className="rd-now" aria-label="프로그램별 최신 버전">
                    {versions.map(({ id, label, version, row }) => (
                        <li key={id} data-kind={id}>
                            <RowLink post={row} className="rd-now-link" hrefOf={hrefOf}>
                                <small>{label} 최신</small>
                                <span><b>v{version}</b> <time dateTime={row.createdAt}>{dayLabel(row.createdAt, now)}</time></span>
                                <ShellIcon name="chevronRight" size={20} />
                            </RowLink>
                        </li>
                    ))}
                </ul>
            ) : null}
            {kinds.length > 1 ? (
                <div className="rd-kinds" role="group" aria-label="프로그램으로 골라 보기">
                    {[{ id: '', label: '전체', count: rows.length }, ...kinds].map((entry) => (
                        <button key={entry.id || 'all'} type="button" aria-pressed={entry.id === chosen} onClick={() => onKind(entry.id)}>{entry.label} <em>{entry.count}</em></button>
                    ))}
                </div>
            ) : null}
            {drawn.length > 0 && (
                <div className="rd-notices">
                    <div className="rd-labels" aria-hidden="true">
                        <span>등록일</span><span>구분</span><span>버전</span><span>공지 제목</span>
                    </div>
                    {groupByDay(drawn, now).map((group) => (
                        <section key={`${group.day}-${group.rows[0].id}`} className="rd-day">
                            <h2>{group.day} <small>{group.weekday}</small></h2>
                            <ul>{group.rows.map((post) => <NoticeRow key={post.id} post={post} hrefOf={hrefOf} moderator={moderator} />)}</ul>
                        </section>
                    ))}
                </div>
            )}
            <MoreButton left={matching.length - drawn.length} label="지난 공지 더 보기" onMore={onMore} />
        </>
    );
}

export default NoticeBoard;
