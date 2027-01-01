import { boardHighlights } from '../lib/boardHighlights';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import CommunitySidebar, { BoardTabs } from '../components/community/CommunitySidebar';
import BoardHeading from '../components/community/BoardHeading';
import LevelUpCard from '../components/community/LevelUpCard';
import LevelUpBoardHead from '../components/community/LevelUpBoardHead';
import SecretLockCard from '../components/community/SecretLockCard';
import ListReport from '../components/community/ListReport';
import PromoTabs from '../components/community/PromoTabs';
import ModerationPanel from '../components/community/ModerationPanel';
import RewardDesk from '../components/community/RewardDesk';
import NicknameForm from '../components/community/NicknameForm';
import PostDetail from '../components/community/PostDetail';
import PostList from '../components/community/PostList';
import PostWriteForm from '../components/community/PostWriteForm';
import ReadingList from '../components/community/reading/ReadingList';
import ReadingShell from '../components/community/reading/ReadingShell';
import TopGrid from '../components/community/TopGrid';
import WeeklyTop from '../components/community/WeeklyTop';
import { isReadingBoard } from '../lib/boardArchive.mjs';
import { REPORTS_PATH, REWARDS_PATH, canModerate, isReportsView, isRewardsView } from '../lib/accountModel.mjs';
import { gradeGuide, scoreRulesText } from '../lib/communityGrades.mjs';
import { boardApi, type PostDraft } from '../lib/communityApi';
import type { PostItem } from '../lib/communityData';
import { findKnownPost } from '../lib/communityFeed';
import {
    ALL_BOARD, boardLabel, boardList, canWriteBoard, communityPath, describeVisit, parseCommunityQuery, reportReasons, showWriteButton,
} from '../lib/communityModel.mjs';
import { associateWriteState } from '../lib/communityLevel.mjs';
import { LEVELUP_BOARD, SECRET_BOARD, secretAccess } from '../lib/communitySecret.mjs';
import { authorOf } from '../lib/communityOutbox';
import { visibleOutbox } from '../lib/communityPostOutbox';
import { reportAction } from '../lib/communityReport.mjs';
import { useBoardFeed } from '../lib/useBoardFeed';
import { useBoardNewTracking, useNewBoards } from '../lib/useNewBoards';
import { usePostOutbox } from '../lib/usePostOutbox';
import { loginPath } from '../lib/siteAuthModel.mjs';
import { useSiteSession } from '../lib/useSiteSession';
import '../styles/light-page.css';
import '../components/community/community.css';
import '../components/community/community-detail.css';
import '../components/community/community-speed.css';
import '../components/community/community-forum.css';
import '../components/community/community-qna.css';

const ALL_NOTE = '전체글은 게시판마다 최신 글 20개씩 모아 보여 드려요.';

type Notice = { tone: 'ok' | 'info'; text: string };

/**
 * /community — the bright "cafe" board (agreed mockup A). Reachable only with a site login (RequireLogin in App).
 * The address says what is shown: ?board= &sort= &page= &post= &write=1, so back/forward and shared links work.
 * Server text is drawn as text everywhere; the sub-components never set HTML.
 */
function CommunityPage() {
    const location = useLocation();
    const navigate = useNavigate();
    const site = useSiteSession(location.pathname);
    const profile = site.community;
    const view = useMemo(() => parseCommunityQuery(location.search), [location.search]);
    const [reloadKey, setReloadKey] = useState(0);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [editing, setEditing] = useState<PostItem | null>(null);
    const [reporting, setReporting] = useState<PostItem | null>(null);
    const [levelOpen, setLevelOpen] = useState(false);
    // One read brings the list, the board settings, the weekly top and a fresh profile (see useBoardFeed).
    const feed = useBoardFeed(view, reloadKey, profile?.communityToken);
    const config = feed.config;
    const boards = useMemo(() => boardList(config), [config]);
    const grades = useMemo(() => gradeGuide(config), [config]);
    const scoreRules = useMemo(() => scoreRulesText(config?.scoreRules), [config]);
    const weekly = boardHighlights(feed.weekly, view.board, view.platform);
    const refresh = useCallback(() => setReloadKey((value) => value + 1), []);
    const outbox = usePostOutbox(refresh);
    const serverIds = useMemo(() => new Set([...feed.pinned, ...feed.posts].map((post) => post.id)), [feed.pinned, feed.posts]);
    const { prune } = outbox;
    useEffect(() => { prune(serverIds); }, [prune, serverIds]);
    const local = useMemo(() => visibleOutbox(outbox.entries, view, serverIds), [outbox.entries, view, serverIds]);
    // What the list already showed of the open post: the detail page draws it while the text is read.
    const preview = useMemo(
        () => (view.post ? [...feed.pinned, ...feed.posts].find((post) => post.id === view.post) ?? findKnownPost(view.post) : null),
        [view.post, feed.pinned, feed.posts],
    );

    // The yellow NEW! marks: this screen reports the rows it received and marks the open board as read (nothing is asked of the server).
    const newBoards = useNewBoards();
    const onList = !view.write && !view.post && !editing && !isReportsView(location.search) && !isRewardsView(location.search)
        && (view.board !== SECRET_BOARD || (profile !== null && secretAccess(profile).allowed));
    useBoardNewTracking({ board: view.board, listing: onList, feed });

    useEffect(() => {
        const previous = document.title;
        document.title = '커뮤니티 — Leaders Pro';
        return () => { document.title = previous; };
    }, []);

    // A notice belongs to the screen it was shown on.
    useEffect(() => { setNotice(null); setLevelOpen(false); }, [location.search]);

    if (!profile) return null;

    const visit = (post: PostItem) => {
        if (!post.url) return;
        // Opened first, in the click itself, so the browser does not treat it as a blocked pop-up.
        window.open(post.url, '_blank', 'noopener');
        void boardApi.visitPromo(post.url).then((result) => {
            setNotice(describeVisit(result));
            if (result.ok) refresh();
        });
    };

    // A new post is on top of the list at once ("sending") and goes to the server in the background.
    const submitNew = (draft: PostDraft) => {
        outbox.send(draft, authorOf(profile));
        navigate(communityPath({ board: draft.board, platform: draft.platform }));
    };

    const afterWrite = (post: PostItem | null) => {
        setEditing(null);
        refresh();
        navigate(post ? communityPath({ board: view.board, platform: view.platform, post: post.id }) : communityPath({ board: view.board, platform: view.platform }));
    };

    // [신고] from a list row; nobody logged in is sent to the login page first.
    const startReport = (post: PostItem) => {
        if (reportAction(post, profile) === 'login') { navigate(loginPath(communityPath({ board: view.board, platform: view.platform, post: post.id }))); return; }
        setReporting(post);
    };

    const title = view.board === ALL_BOARD ? '전체글' : boardLabel(view.board, boards);
    const note = view.board === ALL_BOARD ? ALL_NOTE : boards.find((board) => board.id === view.board)?.note;
    const moderator = canModerate(profile);
    const reportsView = moderator && isReportsView(location.search);
    const rewardsView = moderator && !reportsView && isRewardsView(location.search);
    const deskView = reportsView || rewardsView;
    const showList = !view.write && !view.post && !editing && !deskView;
    const writeState = associateWriteState(profile, view.board);
    // 시크릿 클래스 outside the class: the lock screen (the server sends no post of it anyway).
    const secretLocked = view.board === SECRET_BOARD && !secretAccess(profile).allowed;

    const nickCard = profile.needsNickname || !profile.nickname ? (
        <section className="lp-box cm-nick-card" aria-labelledby="cm-nick-title">
            <h2 id="cm-nick-title">닉네임을 정해 주세요</h2>
            <p className="au-help">글과 댓글에 보이는 이름이에요. 정하면 글쓰기와 댓글이 열려요.</p>
            <NicknameForm onDone={refresh} />
        </section>
    ) : null;
    const noticeLine = notice ? <p className={`cm-notice${notice.tone === 'info' ? ' is-info' : ''}`} role="status">{notice.text}</p> : null;
    const deskLinks = (
        <>
            {moderator && !reportsView ? <Link className="lp-btn lp-btn-line" to={REPORTS_PATH}>신고 목록</Link> : null}
            {moderator && !rewardsView ? <Link className="lp-btn lp-btn-line" to={REWARDS_PATH}>보상 승인</Link> : null}
        </>
    );

    // A post, and the list of an open board, are read on the plain one-column page.
    if (view.post && !view.write && !editing && !deskView) {
        return (
            <ReadingShell post>
                {noticeLine}
                {nickCard}
                <PostDetail key={view.post} id={view.post} boards={boards} boardId={view.board} platform={view.platform} profile={profile} reportConfig={config}
                    preview={preview} onEdit={setEditing} onDeleted={() => { refresh(); navigate(communityPath({ board: view.board, platform: view.platform })); }} onVisit={visit} onModerated={refresh} />
            </ReadingShell>
        );
    }
    if (showList && isReadingBoard(view.board)) {
        const target = boards.find((board) => board.id === view.board);
        const canWriteHere = target ? canWriteBoard(target, profile) && writeState.open : false;
        return (
            <ReadingShell tabs={<BoardTabs boards={boards} boardId={view.board} newBoards={newBoards} />}>
                {noticeLine}
                {nickCard}
                <ReadingList key={view.board} board={view.board} page={view.page} feed={feed} moderator={moderator}
                    hrefOf={(post) => communityPath({ board: view.board, platform: view.platform, post: post.id })}
                    local={local} onRetryLocal={(post) => outbox.retry(post.id)} onDiscardLocal={(post) => outbox.discard(post.id)}
                    actions={<>{deskLinks}{canWriteHere ? <Link className="lp-btn lp-btn-dark" to={communityPath({ board: view.board, write: true })}>글쓰기</Link> : null}</>} />
            </ReadingShell>
        );
    }

    const actions = (
        <>
            {moderator && deskView ? <Link className="lp-btn lp-btn-line" to={communityPath({ board: view.board, platform: view.platform })}>← 커뮤니티로</Link> : null}
            {deskLinks}
            {!showList || secretLocked || !showWriteButton(view.board, boards) ? null : writeState.open ? (
                <Link className="lp-btn lp-btn-dark" to={communityPath({ board: view.board, platform: view.platform, write: true })}>글쓰기</Link>
            ) : (
                <button type="button" className="lp-btn lp-btn-dark is-locked" onClick={() => setLevelOpen(true)}>글쓰기</button>
            )}
        </>
    );
    const tabs = <BoardTabs boards={boards} boardId={view.board} newBoards={newBoards} />;
    return (
        <div className={showList ? 'lp cm cm-read cm-forum' : 'lp cm'}>
            {showList ? (
                <div className="rd-wide rd-list" data-board={view.board}>
                    {tabs}
                    <BoardHeading board={view.board} title={title} note={secretLocked ? undefined : note}>{actions}</BoardHeading>
                </div>
            ) : (
                <header className="cm-head">
                    <div className="lp-wrap cm-head-in">
                        <div>
                            <h1>커뮤니티</h1>
                            <p>모르는 건 묻고, 잘된 건 나누는 곳</p>
                        </div>
                        <div className="cm-head-actions">{actions}</div>
                    </div>
                </header>
            )}
            <div className={showList ? 'rd-wide cm-wrap' : 'lp-wrap cm-wrap'}>
                <CommunitySidebar profile={profile} boards={boards} boardId={view.board} counts={feed.counts} newBoards={newBoards} grades={grades} scoreRules={scoreRules} />
                <div className="cm-main">
                    {!showList && tabs}
                    {noticeLine}
                    {levelOpen ? <LevelUpCard profile={profile} hint={writeState.message || '등업 후 쓸 수 있어요.'} onDone={refresh} onClose={() => setLevelOpen(false)} /> : null}
                    {view.board === 'promo' && showList ? <PromoTabs platform={view.platform} sort={view.sort} /> : null}
                    {nickCard}
                    {reportsView ? (
                        <ModerationPanel />
                    ) : rewardsView ? (
                        <RewardDesk />
                    ) : editing ? (
                        <PostWriteForm boards={boards} defaultBoard={editing.board} profile={profile} editing={editing}
                            onDone={afterWrite} onCancel={() => setEditing(null)} />
                    ) : view.write ? (
                        <PostWriteForm boards={boards} defaultBoard={view.board} defaultPlatform={view.platform} profile={profile}
                            onDone={afterWrite} onSubmitNew={submitNew} onCancel={() => navigate(communityPath({ board: view.board, platform: view.platform }))} />
                    ) : null}
                    {showList && secretLocked ? <SecretLockCard /> : null}
                    {showList && !secretLocked ? (
                        <>
                            {view.board === LEVELUP_BOARD && view.page === 1 ? <LevelUpBoardHead profile={profile} onDone={refresh} /> : null}
                            <PostList platform={view.platform} compose={writeState.open && showWriteButton(view.board, boards)} title="게시글" boardId={view.board} boards={boards} pinned={feed.pinned} posts={feed.posts}
                                total={feed.total} page={view.page} totalPages={feed.totalPages} sort={view.sort}
                                loading={feed.status === 'loading'} refreshing={feed.refreshing} error={feed.status === 'error' ? feed.message : ''}
                                local={local} onRetryLocal={(post) => outbox.retry(post.id)} onDiscardLocal={(post) => outbox.discard(post.id)}
                                moderator={moderator} onVisit={visit} onRetry={feed.reload}
                                onReport={startReport} reportMode={(post) => reportAction(post, profile)} />
                            {view.page === 1 && weekly.length > 0 && feed.status === 'ready' && (view.board === ALL_BOARD
                                ? <TopGrid posts={weekly} boardId={view.board} boards={boards} />
                                : <WeeklyTop posts={weekly} boardId={view.board} platform={view.platform} />)}
                        </>
                    ) : null}
                    {reporting ? (
                        <ListReport post={reporting} reasons={reportReasons(config)} onClose={() => setReporting(null)} onSent={(text) => setNotice({ tone: 'ok', text })} />
                    ) : null}
                </div>
            </div>
        </div>
    );
}

export default CommunityPage;
