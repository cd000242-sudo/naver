import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isReadingBoard } from '../../lib/boardArchive.mjs';
import { boardApi } from '../../lib/communityApi';
import { normalizeComments, normalizePost, type CommentItem, type PostItem } from '../../lib/communityData';
import { createLikeToggle } from '../../lib/communityLikeSync';
import { communityPath, reportReasons, type BoardConfig } from '../../lib/communityModel.mjs';
import { runOptimistic } from '../../lib/communityOptimistic';
import { mergeServerComments } from '../../lib/communityOutbox';
import { isQnaPost } from '../../lib/communityQna.mjs';
import { reportAction } from '../../lib/communityReport.mjs';
import { buildShareText, isPublished, sharePost } from '../../lib/communityShare.mjs';
import { copyWithSelection } from '../../lib/copyWithSelection';
import { usePublishedPost } from '../../lib/publishedPost';
import { useAcceptAnswer } from '../../lib/useAcceptAnswer';
import { loginPath } from '../../lib/siteAuthModel.mjs';
import type { CommunityProfile } from '../../lib/communitySession';
import BackLink from './BackLink';
import CommentSection from './CommentSection';
import PostAdminBar from './PostAdminBar';
import PostPreview from './PostPreview';
import PostView from './PostView';
import { PrivateCard } from './PrivatePost';
import { PublishedPictures } from './publishedPictures';
import MoreNews from './reading/MoreNews';
import ReportDialog from './ReportDialog';

type Props = {
    id: string;
    boards: readonly BoardConfig[];
    boardId: string;
    platform?: string;
    profile: CommunityProfile;
    reportConfig: { reportReasons?: Array<Record<string, unknown>> } | null;
    /** What the list already showed of this post: drawn at once while the full text is read. */
    preview?: PostItem | null;
    onEdit: (post: PostItem) => void;
    onDeleted: () => void;
    onVisit: (post: PostItem) => void;
    /** A moderator hid, pinned or re-stated this post: the list behind it must be read again. */
    onModerated?: () => void;
};

type ReportTarget = { targetType: 'post' | 'comment'; targetId: string };
type ReportInput = { reason: string; detail: string };

/** One post with its comments: reads it, and carries the like / report / delete actions. */
function PostDetail({ id, boards, boardId, platform, profile, reportConfig, preview = null, onEdit, onDeleted, onVisit, onModerated }: Props) {
    const navigate = useNavigate();
    const [post, setPost] = useState<PostItem | null>(null);
    const [comments, setComments] = useState<CommentItem[]>([]);
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [shareNote, setShareNote] = useState('');
    const [report, setReport] = useState<ReportTarget | null>(null);
    const [reportError, setReportError] = useState('');
    const [reportDraft, setReportDraft] = useState<ReportInput | undefined>(undefined);

    const load = useCallback(async () => {
        const result = await boardApi.post(id);
        if (!result.ok) { setStatus('error'); setMessage(result.message); return; }
        setPost(normalizePost((result as { post?: unknown }).post));
        // Comments the reader sent a moment ago and the server has not listed yet stay in the list.
        setComments((current) => mergeServerComments(normalizeComments((result as { comments?: unknown }).comments), current));
        setStatus('ready');
    }, [id]);

    useEffect(() => {
        setStatus('loading');
        setPost(null);
        void load();
    }, [load]);

    // The heart and the number change at once; repeated presses fold into one request at a time.
    const likeSync = useMemo(() => createLikeToggle({
        send: () => boardApi.like('post', id),
        apply: (state) => setPost((current) => (current ? { ...current, ...state } : current)),
        fail: setNotice,
    }), [id]);

    // 질문하기: the asker's accept buttons. Hooks stay above the early returns below.
    const accepting = useAcceptAnswer({ post, comments, setPost, setComments, notify: setNotice, onDone: () => onModerated?.() });

    // A post of an open board is also published as a file: its text is drawn while the member's own read (2-3 s) is out.
    const copy = usePublishedPost(id, isReadingBoard(boardId) || isReadingBoard(preview?.board ?? ''));
    const back = communityPath({ board: boardId, platform });

    if (status === 'loading') {
        return (
            <PublishedPictures.Provider value={copy.pictures}>
                <PostPreview post={copy.post ?? preview} boards={boards} boardId={boardId} platform={platform} />
            </PublishedPictures.Provider>
        );
    }
    if (status === 'error' || !post) {
        return (
            <section className="lp-box cm-post">
                <p className="cm-empty" role="alert">{message || '글을 찾을 수 없어요.'}</p>
                <Link className="lp-btn lp-btn-line" to={back}>목록으로</Link>
            </section>
        );
    }

    // Somebody else's private post: the server sent a cover and nothing to read, like or report.
    if (post.locked) return <PrivateCard back={back} />;

    const like = () => {
        setNotice('');
        likeSync.toggle({ liked: post.liked, likes: post.likes });
    };

    const remove = async () => {
        if (!window.confirm('이 글을 지울까요? 지운 글은 되돌릴 수 없어요.')) return;
        setBusy(true);
        const result = await boardApi.deletePost(post.id);
        setBusy(false);
        if (result.ok) onDeleted();
        else setNotice(result.message);
    };

    // A phone opens its share sheet (KakaoTalk and the rest); a desktop copies the text, which is what people paste there.
    const share = async () => {
        const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
        const published = await isPublished(post);
        const outcome = await sharePost(buildShareText(post, window.location.origin, { published }), {
            share: touch && typeof navigator.share === 'function' ? (data) => navigator.share(data) : undefined,
            copy: navigator.clipboard ? (text) => navigator.clipboard.writeText(text) : undefined,
            copyLegacy: copyWithSelection,
        });
        if (outcome === 'copied') setShareNote('글 요약과 주소를 복사했어요. 카톡이나 원하는 곳에 붙여 넣으세요.');
        else if (outcome === 'failed') setShareNote('복사하지 못했어요. 주소창의 주소를 복사해 주세요.');
        else setShareNote('');
    };

    // The dialog closes and the thanks shows at once; a refusal opens the dialog again with what was written.
    const sendReport = async (input: ReportInput) => {
        if (!report) return;
        const target = report;
        setReportError('');
        const failure = await runOptimistic({
            apply: () => { setReport(null); setReportDraft(undefined); setNotice('신고를 접수했어요. 확인할게요.'); },
            revert: () => { setNotice(''); setReport(target); setReportDraft(input); },
            call: async () => {
                const result = await boardApi.report({ ...target, ...input });
                if (result.ok && result.hidden === true) setNotice('신고가 접수되어 이 글은 가려졌어요.');
                return result;
            },
        });
        if (failure) setReportError(failure);
    };

    return (
        <div className="cm-detail">
            <BackLink boardId={boardId} platform={platform} boards={boards} />
            {notice ? <p className="lp-note" role="status">{notice}</p> : null}
            <PublishedPictures.Provider value={copy.pictures}>
                <PostView post={post} boards={boards} busy={busy} onLike={like} onEdit={() => onEdit(post)}
                onDelete={() => { void remove(); }} onVisit={() => onVisit(post)} onShare={() => { void share(); }} shareNote={shareNote} reportMode={reportAction(post, profile)}
                onReport={() => {
                    // Nobody logged in: the report starts at the login page and comes back here.
                    if (reportAction(post, profile) === 'login') { navigate(loginPath(communityPath({ board: boardId, platform, post: post.id }))); return; }
                    setReportError(''); setReportDraft(undefined); setReport({ targetType: 'post', targetId: post.id });
                }} />
            </PublishedPictures.Provider>
            <PostAdminBar post={post} boards={boards} profile={profile} onRemoved={onDeleted} onSaved={onModerated}
                onChanged={(change) => setPost((current) => (current ? { ...current, ...change } : current))} />
            <CommentSection postId={post.id} comments={comments} profile={profile} onComments={setComments} onReload={load}
                commentable={post.commentable}
                qna={isQnaPost(post) && post.mine ? accepting : undefined}
                onReport={(targetType, targetId) => { setReportError(''); setReportDraft(undefined); setReport({ targetType, targetId }); }} />
            {isReadingBoard(post.board) ? <MoreNews near={copy.near} board={post.board} hrefOf={(next) => communityPath({ board: next.board, post: next.id })} /> : null}
            {report ? (
                <ReportDialog reasons={reportReasons(reportConfig)} busy={busy} error={reportError} initial={reportDraft}
                    onSubmit={(input) => { void sendReport(input); }} onClose={() => setReport(null)} />
            ) : null}
        </div>
    );
}

export default PostDetail;
