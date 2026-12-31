import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Routes, Route, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { recordPageView } from './lib/siteOps';
import LewordGate from './components/auth/LewordGate';
import RequireLogin from './components/auth/RequireLogin';
import { readyPage } from './lib/readyPage';
import IndexPage from './pages/IndexPage';

const ProductsPage = lazy(() => import('./pages/ProductsPage'));
const DetailPage = lazy(() => import('./pages/DetailPage'));
const LewordDetailPage = lazy(() => import('./pages/LewordDetailPage'));
const LewordPage = lazy(() => import('./pages/LewordPage'));
const ClassroomPage = lazy(() => import('./pages/ClassroomPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const SignupPage = lazy(() => import('./pages/SignupPage'));
const BriefingPage = lazy(() => import('./pages/BriefingPage'));
const KeywordDetailPage = lazy(() => import('./pages/KeywordDetailPage'));
const BriefingArchivePage = lazy(() => import('./pages/BriefingArchivePage'));
const LdbWorkerPage = lazy(() => import('./pages/LdbWorkerPage'));
const OrbitPage = lazy(() => import('./pages/OrbitPage'));
const PricingPage = lazy(() => import('./pages/PricingPage'));
const DownloadPage = lazy(() => import('./pages/DownloadPage'));
const ChatbotsPage = lazy(() => import('./pages/ChatbotsPage'));
const MuseTokensPage = lazy(() => import('./pages/MuseTokensPage'));
const ReviewsPage = lazy(() => import('./pages/ReviewsPage'));
const CommunityEntry = readyPage(() => import('./pages/CommunityEntry'));
const PublicPostPage = readyPage(() => import('./pages/PublicPostPage'));
const MyPage = lazy(() => import('./pages/MyPage'));
const LookupPage = lazy(() => import('./pages/LookupPage'));
const RefundPage = lazy(() => import('./pages/RefundPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const BankOrderPage = lazy(() => import('./pages/BankOrderPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

/**
 * The community pages arrive with their screen already drawn (scripts/prerender.mjs). Their code is waited for before
 * React takes the page over, so the drawn screen is never replaced by a "loading" page in between.
 */
export function firstScreenReady(pathname: string): Promise<unknown> {
    if (/^\/(news|notice)\/[^/]+$/.test(pathname)) return PublicPostPage.ready();
    return /^\/(community|news|notice)(\.html)?\/?$/.test(pathname) ? CommunityEntry.ready() : Promise.resolve();
}

function PageFallback() {
    const {pathname,search}=useLocation();
    if (/^\/classroom(?:\.html)?\/?$/.test(pathname)) {
        const books=new URLSearchParams(search).get('tab')==='ebooks';
        return <div role="status" style={{minHeight:'70vh',display:'grid',placeContent:'center',gap:12,textAlign:'center',color:'#365b4c'}}>
            <strong style={{fontSize:24,letterSpacing:'-.04em'}}>{books?'전자책':'강의실'}</strong>
            <span>{books?'전자책 목록을 불러오고 있습니다.':'강의 목록을 불러오고 있습니다.'}</span>
        </div>;
    }
    return (
        <div style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,0.62)', fontSize: 14 }}>
            불러오는 중...
        </div>
    );
}

function LegacyAdminRedirect() {
    useEffect(() => {
        window.location.replace('/admin/');
    }, []);
    return <PageFallback />;
}

function App() {
    const location = useLocation();

    useEffect(() => {
        recordPageView(location.pathname + location.search);
    }, [location.pathname, location.search]);

    return (
        <Suspense fallback={<PageFallback />}>
            <Routes>
                <Route path="/admin/*" element={<LegacyAdminRedirect />} />
                <Route path="/admin.html" element={<LegacyAdminRedirect />} />
                <Route element={<Layout />}>
                    <Route path="/" element={<IndexPage />} />
                    <Route path="/index.html" element={<IndexPage />} />
                    <Route path="/products" element={<ProductsPage />} />
                    <Route path="/products.html" element={<ProductsPage />} />
                    <Route path="/detail" element={<DetailPage />} />
                    <Route path="/detail.html" element={<DetailPage />} />
                    <Route path="/leword-detail" element={<LewordDetailPage />} />
                    <Route path="/leword-detail.html" element={<LewordDetailPage />} />
                    {/* LEWORD needs a login, and the server decides whether the account holds a license (LewordGate). */}
                    <Route path="/leword" element={<LewordGate><LewordPage /></LewordGate>} />
                    <Route path="/leword.html" element={<LewordGate><LewordPage /></LewordGate>} />
                    <Route path="/classroom" element={<ClassroomPage />} />
                    {/* 무료 선정 황금키워드 전용 페이지 — 홈 탭에서 분리해 별도 주소로 뺐다. */}
                    <Route path="/briefing" element={<BriefingPage />} />
                    <Route path="/briefing.html" element={<BriefingPage />} />
                    {/* 오래 유효한(evergreen) 키워드만 개별 상세. 실시간 이슈는 아래 날짜 아카이브로. */}
                    <Route path="/keyword/:slug" element={<KeywordDetailPage />} />
                    {/* 날짜 아카이브 — 그날 브리핑 전체의 고정 기록. 낡지 않고 날짜별로 쌓인다. */}
                    <Route path="/briefing/:date" element={<BriefingArchivePage />} />
                    <Route path="/ldb-worker" element={<LdbWorkerPage />} />
                    <Route path="/orbit" element={<OrbitPage />} />
                    <Route path="/orbit.html" element={<OrbitPage />} />
                    <Route path="/pricing" element={<PricingPage />} />
                    <Route path="/pricing.html" element={<PricingPage />} />
                    <Route path="/download" element={<DownloadPage />} />
                    <Route path="/download.html" element={<DownloadPage />} />
                    <Route path="/chatbots" element={<ChatbotsPage />} />
                    <Route path="/chatbots.html" element={<ChatbotsPage />} />
                    <Route path="/muse-tokens" element={<MuseTokensPage />} />
                    <Route path="/muse-tokens.html" element={<MuseTokensPage />} />
                    <Route path="/reviews" element={<ReviewsPage />} />
                    <Route path="/reviews.html" element={<ReviewsPage />} />
                    {/* One site login window for community and LEWORD; without a login the community opens its read-only boards (CommunityEntry). */}
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/signup" element={<SignupPage />} />
                    <Route path="/community" element={<CommunityEntry />} />
                    <Route path="/community.html" element={<CommunityEntry />} />
                    {/* Public address of one post of an open board: what search results and shared links open. */}
                    <Route path="/news/:postId" element={<PublicPostPage board="news" />} />
                    <Route path="/notice/:postId" element={<PublicPostPage board="notice" />} />
                    <Route path="/news" element={<Navigate to="/community?board=news" replace />} />
                    {/* Share addresses with their own link cards (notice / update / tip): all open the notice board. */}
                    {['/notice', '/updates', '/tips'].flatMap((path) => [path, `${path}.html`]).map((path) => (
                        <Route key={path} path={path} element={<Navigate to="/community?board=notice" replace />} />
                    ))}
                    <Route path="/me" element={<RequireLogin area="account"><MyPage /></RequireLogin>} />
                    <Route path="/lookup" element={<LookupPage />} />
                    <Route path="/lookup.html" element={<LookupPage />} />
                    <Route path="/refund" element={<RefundPage />} />
                    <Route path="/refund.html" element={<RefundPage />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/terms.html" element={<TermsPage />} />
                    <Route path="/privacy" element={<PrivacyPage />} />
                    <Route path="/privacy.html" element={<PrivacyPage />} />
                    <Route path="/bank-order" element={<BankOrderPage />} />
                    <Route path="/bank-order.html" element={<BankOrderPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                </Route>
            </Routes>
        </Suspense>
    );
}

export default App;
