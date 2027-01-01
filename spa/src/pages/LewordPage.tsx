import { Fragment, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import LewordAuth from '../components/leword/LewordAuth';
import { clearSession, daysLeft, loadSession, logoutWeb, pingWebSession, SESSION_CHANGED_EVENT, type LewordSession } from '../lib/lewordAuth';
import { syncKeysWithApp } from '../lib/appKeySync';
import { LEWORD_GUIDE_URL } from '../lib/purchaseGuide.mjs';

/** 웹 세션 확인 간격 — 서버는 다른 브라우저가 10분 안에 활동했으면 새 로그인을 막는다(먼저 쓰는 쪽이 이김, 2026-10-07). */
const WEB_SESSION_PING_MS = 3 * 60 * 1000;
import { Link, useSearchParams } from 'react-router-dom';
import AffiliateTab from '../components/leword/AffiliateTab';
import AnalyzeTab from '../components/leword/AnalyzeTab';
import PostPlanTab from '../components/leword/PostPlanTab';
import GoldenTabWithSeats from '../components/leword/seat/GoldenTabWithSeats';
import { memberBucket } from '../lib/goldenDiversity.mjs';
import IssueNicheTab from '../components/leword/IssueNicheTab';
import { loadAdvisorDaily } from '../lib/homefeedEvidenceLoad';
import HomefeedTab from '../components/leword/homefeed/HomefeedTab';
import AiBriefingTab from '../components/leword/AiBriefingTab';
import AdsenseBenchmarkBoard from '../components/leword/adsense/AdsenseBenchmarkBoard';
import SeasonalKeywordsBoard from '../components/leword/seasonal/SeasonalKeywordsBoard';
import KeysTab from '../components/leword/KeysTab';
import KinGoldenTab from '../components/leword/KinGoldenTab';
import LewordStyles from '../components/leword/LewordStyles';
import LewordNavInk from '../components/leword/LewordNavInk';
import LewordHero from '../components/leword/now/LewordHero';
import MyBlogTab from '../components/leword/MyBlogTab';
import RadarTab from '../components/leword/RadarTab';
import RankTab from '../components/leword/RankTab';
import RpmTab from '../components/leword/RpmTab';
import TodayPicksBoard from '../components/leword/TodayPicksBoard';
import BriefsNow from '../components/leword/now/BriefsNow';
import { installKeySyncListener } from '../lib/keySync';
import YoutubeTab from '../components/leword/YoutubeTab';
import CustomerNeedsTab from '../components/leword/CustomerNeedsTab';
import AssistantPanel from '../components/leword/AssistantPanel';
import AssistantFab from '../components/leword/AssistantFab';

const ASSIST_OPEN_KEY = 'leword.assist.open';
const StrategyHub = lazy(()=>import('../components/leword/strategy/StrategyHub'));

/**
 * /leword — 좌측 사이드탭으로 기능을 하나씩 쓰는 화면.
 *
 * 이전에는 "앱 받으세요" 배너 한 장뿐이라 광고만 보였다. 방문자가 여기서
 * 실제로 뭔가를 해 볼 수 있어야 앱을 받을 이유가 생긴다.
 *
 * 탭 상태는 URL 쿼리(`?tab=`)에 둔다. 새로고침이나 공유했을 때 같은 화면이
 * 열려야 하고, 뒤로가기가 탭 전환으로 동작해야 하기 때문이다.
 */

const TABS = [
    { id: 'strategy', label: '오늘의 블로그 전략', short: '오늘의 전략', icon: '◈' },
    { id: 'golden', label: '리더남 전용 황금키워드', short: '황금키워드', icon: '◆' },
    { id: 'issue', label: '실검 틈새 및 숏텐츠', short: '실검·숏텐츠', icon: '↯' },
    // 홈판 신호(사장님 명령서 STORY RADAR v2.0, 2026-09-16) — 실검 틈새 바로 옆. 이용권 탭(맛보기 목록에 넣지 않는다).
    { id: 'homefeed', label: '리더남 홈판 추천 소재 · 제목', short: '홈판 추천', icon: '◉' },
    { id: 'ai-briefing', label: 'AI 브리핑 인용 키워드', short: 'AI 브리핑', icon: '✧' },
    // 애드센스 고수 벤치마크(2026-10-07 사장님 "홈판 아래에") — 엑셀 고수 블로그 786곳 최근 7일 소재. 이용권 탭.
    { id: 'adsense', label: '애드센스 고수 벤치마크', short: '애드센스', icon: '◈' },
    { id: 'seasonal', label: '시즌별 키워드 모음', short: '시즌 키워드', icon: '◷' },
    { id: 'picks', label: '오늘의 네이버 추천키워드', short: '추천키워드', icon: 'N' },
    { id: 'briefs', label: '오늘의 뉴스 글감', short: '뉴스 글감', icon: '✎' },
    { id: 'analyze', label: '키워드 분석', short: '키워드 분석', icon: '◎' },
    // 글 한 편 유입 설계실(2026-10-06 4차) — 사이트만으로 ①~④, 앱 설계가 있으면 덧붙인다.
    { id: 'plan', label: '글 한 편 유입 설계실', short: '설계실', icon: '✚' },
    { id: 'kin', label: '지식인 황금질문', short: '황금질문', icon: '✦' },
    // 업체 사장님용(2027-01-01 사장님 "리워드에도 손님이 찾는 글감을 찾을 수 있는 탭이 있어야지"). 이용권 탭.
    { id: 'needs', label: '업체 · 손님이 찾는 글감', short: '업체 글감', icon: '⌂' },
    { id: 'affiliate', label: '제휴 황금키워드', short: '제휴', icon: '◇' },
    { id: 'youtube', label: '유튜브 급상승 글감', short: '유튜브 글감', icon: '▶' },
    { id: 'radar', label: '외부유입 레이더', short: '레이더', icon: '⊚' },
    { id: 'rank', label: '노출 추적', short: '노출 추적', icon: '↗' },
    { id: 'myblog', label: '내 블로그 오늘 쓸 글', short: '내 블로그', icon: '☖' },
    { id: 'rpm', label: '글 RPM 확인', short: 'RPM', icon: '$' },
    { id: 'keys', label: '내 API 키', short: 'API 키', icon: '⚿' },
] as const;

type TabId = (typeof TABS)[number]['id'];

/**
 * 비로그인도 열리는 탭 — 황금키워드와 실검 틈새 **둘뿐**. 상위 몇 건만 맛보기로 보이고
 * 나머지는 카드 잠금이 막는다(사장님 사양 2026-09-02 "보여주기만"). 추천키워드·오늘의 글감을
 * 포함한 나머지 탭은 전부 이용권(로그인)이 있어야 열린다 — 사장님 2026-09-09
 * "황금키워드랑 틈새키워드만 맛보기고 나머지는 유료로". 사이드 메뉴 클릭뿐 아니라 주소로
 * 바로 들어와도(?tab=briefs) 아래 lockedTab 이 본문 대신 잠금 안내를 그린다.
 */
const GUEST_TABS: ReadonlySet<string> = new Set(['golden', 'issue']);

/*
 * 숨긴 탭(사장님 2026-10-06 "내 블로그 오늘 쓸 글이랑 글 RPM 확인은 숨겨주세요") — 메뉴(데스크톱 · 모바일)와
 * 주소 진입(?tab=)에서 뺀다. 정의 · 화면 코드는 남겨 둔다 — 되살릴 때 여기서 빼면 된다.
 */
const HIDDEN_TABS: ReadonlySet<string> = new Set(['myblog', 'rpm']);
const VISIBLE_TABS = TABS.filter((tab) => !HIDDEN_TABS.has(tab.id));
// 설계실은 메뉴에서만 뺀다(사장님 2026-12-24 "굳이 다들 안 쓰시는 것 같네"). 「제목부터 글 설계하기」 단추와 주소로는 그대로 열린다.
const MENU_TABS = VISIBLE_TABS.filter((tab) => tab.id !== 'plan');

function isTabId(value: string): value is TabId {
    return VISIBLE_TABS.some((tab) => tab.id === value);
}

function LewordPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const tabParam = searchParams.get('tab') || '';
    /** 탭 사이로 키워드를 넘긴다 — 황금보드에서 고른 걸 분석 탭이 이어받는다. */
    const [handoffKeyword, setHandoffKeyword] = useState(searchParams.get('keyword') || '');
    /** 모바일 햄버거 메뉴 열림 상태. 탭을 고르면 닫힌다. */
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    /*
     * 로그인 — 저장된 세션은 만료가 지나면 loadSession 이 스스로 지운다.
     * 비로그인도 화면은 열어 둔다: 황금키워드 상위 5건만 맛보기로 보이고
     * 나머지 탭은 잠긴다(사장님 사양 2026-08-20).
     */
    const [session, setSession] = useState<LewordSession | null>(loadSession);
    const activeTab: TabId = isTabId(tabParam) ? tabParam :
        session && !tabParam && !searchParams.has('view') && !searchParams.has('keyword') ? 'strategy' : 'golden';
    const [authOpen, setAuthOpen] = useState(false);
    /*
     * 동시 로그인 막기(2026-10-07 사장님 "같은 계정으로 돌아가면서 쓰는 걸 방지") — 몇 분마다 · 탭으로 돌아올 때 서버에 확인한다.
     * 확인이 이 브라우저의 활동 시각을 갱신해서, 쓰는 동안은 다른 곳의 새 로그인이 막힌다. 연결 실패는 내쫓지 않는다.
     */
    const [kickNotice, setKickNotice] = useState('');
    /*
     * 앱 ↔ 사이트 API 키 한 몸(2026-10-07 사장님 "앱에서 등록됐다면 로그인했을 때 읽고 내 api 키에 자동 연동되어야").
     * 로그인 · 화면 열 때, 그리고 이 화면에서 사람이 키를 저장할 때 같은 PC 의 앱과 맞춘다(마지막 저장이 이김).
     * 앱 맞춤으로 생긴 저장(source 'app')과 다른 기기 합치기('cloud')는 다시 맞추지 않는다.
     */
    useEffect(() => {
        if (!session) return undefined;
        void syncKeysWithApp();
        const onSaved = (event: Event) => {
            const source = (event as CustomEvent<{ source?: string }>).detail?.source;
            if (source === 'user') void syncKeysWithApp();
        };
        window.addEventListener('leword:keys-saved', onSaved);
        return () => window.removeEventListener('leword:keys-saved', onSaved);
    }, [session]);
    useEffect(() => {
        if (!session?.webSessionToken) return undefined;
        let stopped = false;
        const check = async () => {
            const result = await pingWebSession(session);
            if (stopped || result === 'ok' || result === 'offline') return;
            clearSession();
            setSession(null);
            setKickNotice(result === 'expired'
                ? '이용 기간이 끝나 로그아웃됐습니다. 라이선스 코드로 다시 인증해 주세요.'
                : '다른 곳에서 이 계정으로 로그인해서 이 화면은 로그아웃됐습니다. 한 계정은 한 곳에서만 쓸 수 있습니다.');
        };
        void check();
        const timer = window.setInterval(() => { void check(); }, WEB_SESSION_PING_MS);
        const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => { stopped = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
    }, [session]);
    // LEWORD 비서 — 2026-10-06 우측 상단 떠 있는 버튼(AssistantFab)으로 어느 탭에서든 접었다 편다.
    // 편 채로 떠났으면 다음에도 펴서 시작한다(이 브라우저에만 기억).
    const [assistantOpen, setAssistantOpen] = useState(() => { try { return localStorage.getItem(ASSIST_OPEN_KEY) === '1'; } catch { return false; } });
    const [assistantBusy, setAssistantBusy] = useState(false);
    const setAssistant = useCallback((open: boolean) => {
        setAssistantOpen(open);
        try { localStorage.setItem(ASSIST_OPEN_KEY, open ? '1' : '0'); } catch { /* 저장 못 해도 연다 */ }
    }, []);
    const collapseAssistant = useCallback(() => setAssistant(false), [setAssistant]);
    const left = session ? daysLeft(session) : null;
    const activeMeta = TABS.find((tab) => tab.id === activeTab) ?? TABS[0];
    /** 이용권 없이 주소로 들어온 유료 탭 — 본문 대신 잠금 안내. */
    const lockedTab = !session && !GUEST_TABS.has(activeTab);

    // 보드 안쪽 잠금 안내가 로그인을 부를 때 — 소품을 길게 넘기지 않는다.
    // 계정 키 동기화 — '내 API 키'에서 저장할 때마다 암호문을 올린다(한 번만 설치).
    useEffect(() => { installKeySyncListener(); }, []);
    useEffect(() => {
        const open = () => setAuthOpen(true);
        window.addEventListener('leword:login', open);
        return () => window.removeEventListener('leword:login', open);
    }, []);
    // The top menu's [Login] reaches this page from elsewhere as ?login=1: open the dialog, then drop the flag
    // so a reload does not reopen it. Already logged in: only the flag is dropped.
    useEffect(() => {
        if (searchParams.get('login') !== '1') return;
        if (!session) setAuthOpen(true);
        const next = new URLSearchParams(searchParams);
        next.delete('login');
        setSearchParams(next, { replace: true });
    }, [searchParams, session, setSearchParams]);
    // A login or logout done in the top menu (or another tab) must show here as well.
    useEffect(() => {
        const sync = () => setSession((previous) => {
            const next = loadSession();
            return previous?.userId === next?.userId && previous?.webSessionToken === next?.webSessionToken ? previous : next;
        });
        window.addEventListener(SESSION_CHANGED_EVENT, sync);
        return () => window.removeEventListener(SESSION_CHANGED_EVENT, sync);
    }, []);

    /*
     * 로그인 창이 덮개 위로 올라오면서 생긴 두 가지 — Esc 로 닫기, 뒤 배경 스크롤 잠금.
     * 덮개가 화면을 가리는데 뒤가 따라 움직이면 어디를 보고 있었는지 잃는다.
     */
    useEffect(() => {
        if (!authOpen || session) return;
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setAuthOpen(false); };
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', onKey);
        };
    }, [authOpen, session]);

    useEffect(() => {
        const previous = document.title;
        document.title = 'LEWORD 키워드 도구 | Leaders Pro';
        return () => { document.title = previous; };
    }, []);

    const selectTab = (tab: TabId, keyword?: string) => {
        const next = new URLSearchParams(searchParams);
        next.set('tab', tab);
        if (tab !== 'golden' && (next.get('view') === 'gaps'||next.get('view') === 'tomorrow')) {
            next.delete('view');
            next.delete('gapTopic');
        }
        if (keyword) next.set('keyword', keyword);
        else next.delete('keyword');
        setSearchParams(next, { replace: false });
        if (keyword !== undefined) setHandoffKeyword(keyword || '');
    };

    const sendToAnalyze = (keyword: string) => selectTab('analyze', keyword);
    // 제목이 없는 카드에서 '설계실에서 제목 받기' — 설계실이 실측 가지로 제목을 그 자리에서 만든다(2026-10-06).
    const sendToPlan = (keyword: string) => selectTab('plan', keyword);
    /*
     * 오늘의 네이버 추천키워드의 주제는 본문 칩이 아니라 사이드 메뉴의 하위 항목이다
     * (사장님 2026-09-08 "오늘의 네이버 추천키워드의 서브탭으로 만들어달라"). 표가 읽어 온 주제 목록을
     * 여기로 올려 받고, 고른 주제를 표로 내려보낸다.
     */
    const [picksTopics, setPicksTopics] = useState<{ topic: string; golden: number; rowCount: number; today?: number }[]>([]);
    const [picksTopic, setPicksTopic] = useState<string | null>(() => { try { return localStorage.getItem('lw-picks-topic'); } catch { return null; } });
    const choosePicksTopic = (topic: string) => {
        setPicksTopic(topic);
        try { localStorage.setItem('lw-picks-topic', topic); } catch { /* 저장 못 해도 화면은 된다 */ }
    };
    const currentPicksTopic = picksTopics.some((t) => t.topic === picksTopic) ? picksTopic : (picksTopics[0]?.topic ?? null);
    // 주제 목록 접기/펴기(사장님 2026-09-08 "접었다 폈다") — 기본 펼침, 상태는 기억한다.
    const [picksFolded, setPicksFolded] = useState<boolean>(() => { try { return localStorage.getItem('lw-picks-fold') === '1'; } catch { return false; } });
    const togglePicksFold = () => {
        setPicksFolded((folded) => {
            try { localStorage.setItem('lw-picks-fold', folded ? '0' : '1'); } catch { /* 기억 못 해도 된다 */ }
            return !folded;
        });
    };
    /*
     * RPM 을 보고 "이 글에 사람을 데려올까"를 정한 다음 레이더로 넘어간다
     * (사장님 지시 2026-08-28). 주소를 다시 붙여넣게 두지 않는다.
     */
    const [handoffPostUrl, setHandoffPostUrl] = useState('');
    const sendToRadar = (pageUrl: string) => { setHandoffPostUrl(pageUrl); selectTab('radar'); };

    return (
        // <main> 이 아니라 <div> 다. 이유가 둘이다:
        //  ① Layout 이 이미 <main> 을 렌더한다 — 중첩되면 잘못된 마크업이다.
        //  ② global.css 의 `main { background: transparent !important }` 가
        //     이 화면의 어두운 바탕을 지워서, 관리자 배경 사진이 카드 뒤로 비쳤다.
        <div className="lw-app">
            <LewordStyles />

            <aside className="lw-side" aria-label="LEWORD 기능">
                <div className="lw-brand">
                    <span className="lw-logo" aria-hidden="true">L</span>
                    <b>LEWORD</b>
                </div>

                {/*
                  * 모바일 햄버거(사장님 지시 2026-08-17: "알약은 대충이다 —
                  * 햄버거처럼 깔끔하게"). 현재 탭명 + ☰ 버튼 하나만 두고,
                  * 누르면 전체 탭이 카드 메뉴로 펼쳐진다. 데스크톱에서는 CSS 가
                  * 이 버튼·메뉴를 숨기고 기존 세로 사이드탭을 그대로 쓴다.
                  */}
                <button
                    type="button"
                    className="lw-mobile-toggle"
                    aria-expanded={mobileNavOpen}
                    aria-controls="lw-mobile-menu"
                    onClick={() => setMobileNavOpen((open) => !open)}
                >
                    <span className="lw-mobile-current">
                        {activeMeta.id === 'picks' ? <span className="lw-navi-naver" aria-hidden="true">N</span> : <span aria-hidden="true">{activeMeta.icon}</span>} {activeMeta.short}
                    </span>
                    <span className="lw-burger" aria-hidden="true">{mobileNavOpen ? '✕' : '☰'}</span>
                </button>
                {mobileNavOpen && (
                    <div className="lw-mobile-menu" id="lw-mobile-menu" role="menu">
                        {MENU_TABS.map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                role="menuitem"
                                className={`lw-mobile-item lw-navi-${tab.id}${activeTab === tab.id ? ' on' : ''}`}
                                onClick={() => { selectTab(tab.id); setMobileNavOpen(false); }}
                            >
                                {tab.id === 'picks' ? <span className="lw-navi-naver" aria-hidden="true">N</span> : <span aria-hidden="true">{tab.icon}</span>}
                                <em>{tab.label}</em>
                                {activeTab === tab.id && <b aria-hidden="true">●</b>}
                            </button>
                        ))}
                    </div>
                )}

                <nav className="lw-nav">
                    <LewordNavInk activeSelector=".lw-navi.on:not(.lw-navi-sub)" activeKey={`${activeTab}|${picksTopics.length}|${picksFolded}`} />
                    {MENU_TABS.map((tab) => (
                        <Fragment key={tab.id}>
                        <div className={tab.id === 'picks' ? `lw-navi-wrap${activeTab === 'picks' && picksTopics.length > 0 ? ' has-fold' : ''}` : undefined}>
                        <button
                            type="button"
                            // 탭별 고유색(사장님 지정 2026-08-20: 금·파랑·초록·주황·빨강·분홍·은색).
                            className={`lw-navi lw-navi-${tab.id}${activeTab === tab.id ? ' on' : ''}${!session && !GUEST_TABS.has(tab.id) ? ' locked' : ''}`}
                            aria-current={activeTab === tab.id ? 'page' : undefined}
                            onClick={() => {
                                if (!session && !GUEST_TABS.has(tab.id) && tab.id !== 'briefs') { setAuthOpen(true); return; }
                                if (tab.id === 'picks' && activeTab === 'picks') { togglePicksFold(); return; }
                                selectTab(tab.id);
                            }}
                        >
                            {tab.id === 'picks' ? <span className="lw-navi-naver" aria-hidden="true">N</span> : <span aria-hidden="true">{tab.icon}</span>}
                            {/*
                              * 모바일 실측(2026-08-17, iPhone 뷰포트): 긴 라벨 하나가 가로줄
                              * 폭을 다 먹고 나머지 탭은 화면 밖 + 스크롤바 숨김이라
                              * "탭이 하나뿐"으로 보였다. short 는 정의만 되고 안 쓰이고
                              * 있었다 — 모바일에서는 short 를 쓴다(CSS 가 토글).
                              */}
                            <em className="lw-navi-full">{tab.label}</em>
                            <em className="lw-navi-short">{tab.short}</em>
                            {!session && !GUEST_TABS.has(tab.id) && <b className="lw-navi-lock" aria-label="로그인 필요"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg></b>}
                        </button>
                        {tab.id === 'picks' && activeTab === 'picks' && picksTopics.length > 0 && (
                            <button
                                type="button"
                                className="lw-navi-fold"
                                aria-expanded={!picksFolded}
                                aria-label={picksFolded ? '주제 펼치기' : '주제 접기'}
                                onClick={togglePicksFold}
                            >
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ transform: picksFolded ? 'rotate(-90deg)' : undefined }}><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </button>
                        )}
                        </div>
                        {tab.id === 'picks' && activeTab === 'picks' && !picksFolded && picksTopics.map((topic) => (
                            <button
                                key={topic.topic}
                                type="button"
                                className={`lw-navi lw-navi-sub lw-navi-topic${currentPicksTopic === topic.topic ? ' on' : ''}`}
                                aria-current={currentPicksTopic === topic.topic ? 'true' : undefined}
                                onClick={() => choosePicksTopic(topic.topic)}
                            >
                                <em className="lw-navi-full">{topic.topic}</em>
                                <em className="lw-navi-short">{topic.topic}</em>
                                <b className="lw-navi-count" title={`${topic.today === undefined ? '' : `오늘 쓸 말 ${topic.today}개 · `}전체 ${topic.rowCount}개 · 황금 ${topic.golden}개`}>{topic.today === 0 ? '' : topic.today ?? topic.rowCount}</b>
                            </button>
                        ))}
                        </Fragment>
                    ))}
                </nav>

                <div className="lw-side-foot">
                    <p>더 많은 발굴 결과와 자동 추적은 프로그램에서 씁니다.</p>
                    <Link to="/download">LEWORD 다운로드</Link>
                    <Link to="/pricing" className="lw-ghost">요금제 보기</Link>
                </div>
            </aside>

            <section className="lw-main">
                {/* 비서 띠(2026-10-06) — 상단 메뉴 바로 밑에 붙어 스크롤해도 남고, 내용은 이 띠 밑으로 지나가 버튼과 안 겹친다. 비로그인이면 버튼이 로그인 창을 연다. */}
                <div className="lw-assist-bar">
                    <AssistantFab docked open={assistantOpen && Boolean(session)} busy={assistantBusy} onToggle={() => { if (!session) { setAuthOpen(true); return; } setAssistant(!assistantOpen); }} />
                </div>
                {/*
                  * 계정 줄 — 아이디와 **언제까지 쓸 수 있는지**가 늘 보여야 한다.
                  * 30일 이하부터 노랑, 7일 이하부터 빨강. 만료 당일에 알면 늦다.
                  */}
                <div className="lw-acct">
                    {session ? (
                        <>
                            <span className="lw-acct-face" aria-hidden="true">{session.userId.slice(0, 1).toUpperCase()}</span>
                            <span className="lw-acct-id">{session.userId}</span>
                            <span className="lw-acct-meta">
                                {session.licenseType ? `${session.licenseType} · ` : ''}
                                {session.expiresAt
                                    ? `${new Date(session.expiresAt).toLocaleDateString('ko-KR')}까지`
                                    : '기간 제한 없음'}
                            </span>
                            {typeof left === 'number' && (
                                <span className={`lw-acct-left${left <= 7 ? ' out' : left <= 30 ? ' soon' : ''}`}>
                                    <i aria-hidden="true" />{left}일 남음
                                </span>
                            )}
                            {/* 2026-10-07 사장님 "리워드 사용법 노션 — 구매하면 이거 볼 수 있도록" — 로그인한 이용권 보유자에게만 */}
                            <Link className="lw-acct-btn" to="/leword?trial=1">내 블로그 성과</Link>
                            <a className="lw-acct-btn" href={LEWORD_GUIDE_URL} target="_blank" rel="noreferrer">사용법</a>
                            <button
                                type="button"
                                className="lw-acct-btn"
                                onClick={() => { void logoutWeb(session); setSession(null); selectTab('golden'); }}
                            >로그아웃</button>
                        </>
                    ) : (
                        <>
                            {kickNotice && <span className="lw-acct-meta" role="alert" style={{ color: 'var(--lw-negative)' }}>{kickNotice}</span>}
                            <span className="lw-acct-meta">로그인하면 이용권에 맞는 기능과 글감이 열립니다 — 황금키워드·실검 맛보기는 먼저 이용할 수 있습니다.</span>
                            <button type="button" className="lw-acct-btn on" onClick={() => setAuthOpen(true)}>
                                로그인 · 계정 만들기
                            </button>
                        </>
                    )}
                </div>

                {authOpen && !session && (
                    <div
                        className="lw-auth-wrap"
                        role="dialog"
                        aria-modal="true"
                        aria-label="LEWORD 로그인"
                        /*
                         * 바깥 클릭으로는 닫지 않는다(사장님 2026-09-06 "비번 누르려는데
                         * 가끔씩 닫혀서 불편해, 드래그하니까 닫혀 자꾸"). 입력칸에서 드래그를
                         * 시작해 바깥에서 손을 떼면 클릭으로 잡혀 창이 사라졌다.
                         * 닫기는 ✕ 버튼·[먼저 둘러보기]·Esc 뿐이다.
                         */
                    >
                        <LewordAuth
                            onDone={(next) => { setSession(next); setAuthOpen(false); setKickNotice(''); }}
                            onCancel={() => setAuthOpen(false)}
                        />
                    </div>
                )}

                {session && (
                    <AssistantPanel open={assistantOpen} tabId={activeTab} tabLabel={activeMeta.label} onClose={collapseAssistant} onBusyChange={setAssistantBusy} />
                )}

                <div className="lw-pane" key={activeTab}>
                {lockedTab && (
                    <section className="lw-locked" aria-labelledby="lw-locked-title">
                        <h1 id="lw-locked-title">{activeMeta.label}</h1>
                        <p>일일 발굴 결과는 계정으로 로그인하면 열립니다. 이용권에 따라 열람 가능한 글감 수가 달라집니다.</p>
                        <button type="button" className="lw-acct-btn on" onClick={() => setAuthOpen(true)}>로그인 · 계정 만들기</button>
                    </section>
                )}
                {session && activeTab === 'strategy' && (
                    <Suspense fallback={<div role="status">오늘의 블로그 전략을 준비하고 있습니다…</div>}>
                        <StrategyHub key={session.userId} id={session.userId} bucket={memberBucket(session.userId)}/>
                    </Suspense>
                )}
                {!lockedTab && activeTab === 'golden' && (
                    <GoldenTabWithSeats key={session ? session.userId : 'guest'} member={Boolean(session)} bucket={memberBucket(session?.userId)} login={()=>setAuthOpen(true)} onAnalyze={sendToAnalyze} onPlan={sendToPlan}>
                        <LewordHero masked={!session} action={(count) => <button type="button" className="is-main" onClick={() => { if (session) selectTab('affiliate'); else setAuthOpen(true); }}>오늘 쓸 제휴 글감 {count}개 보기</button>} />
                    </GoldenTabWithSeats>
                )}
                {!lockedTab && activeTab === 'issue' && <IssueNicheTab key={session ? session.userId : 'guest'} onAnalyze={sendToAnalyze} onPlan={sendToPlan} />}
                {!lockedTab && activeTab === 'homefeed' && <HomefeedTab key={session?.userId} onAnalyze={sendToAnalyze} />}
                {!lockedTab && activeTab === 'ai-briefing' && <AiBriefingTab key={session?.userId} onAnalyze={sendToAnalyze} onPlan={sendToPlan} />}
                {!lockedTab && activeTab === 'adsense' && <AdsenseBenchmarkBoard />}
                {!lockedTab && activeTab === 'seasonal' && <SeasonalKeywordsBoard onAnalyze={sendToAnalyze} />}
                {/* 실검 틈새키워드와 키워드 분석 사이의 서브탭 — 오늘의 네이버 추천키워드(사장님 2026-09-08). */}
                {!lockedTab && activeTab === 'picks' && <TodayPicksBoard loadAdvisor={loadAdvisorDaily} key={session ? session.userId : 'guest'} onAnalyze={sendToAnalyze} topic={currentPicksTopic} onTopics={setPicksTopics} onTopicChange={choosePicksTopic} />}
                {/* 오늘의 글감 — NOW/NEXT/ALWAYS 브리프(사장님 예시 형식 2026-09-09). */}
                {!lockedTab && activeTab === 'briefs' && <BriefsNow key={session ? session.userId : 'guest'} onAnalyze={sendToAnalyze} />}
                {!lockedTab && activeTab === 'kin' && <KinGoldenTab onAnalyze={sendToAnalyze} />}
                {!lockedTab && activeTab === 'needs' && <CustomerNeedsTab />}
                {!lockedTab && activeTab === 'analyze' && <AnalyzeTab initialKeyword={handoffKeyword} />}
                {!lockedTab && activeTab === 'plan' && <PostPlanTab initialKeyword={handoffKeyword} />}
                {!lockedTab && activeTab === 'affiliate' && <div key={session?.userId}>
                    <AffiliateTab onAnalyze={sendToAnalyze} onPlan={sendToPlan} />
                </div>}
                {!lockedTab && activeTab === 'youtube' && <YoutubeTab onAnalyze={sendToAnalyze} />}
                {!lockedTab && activeTab === 'radar' && <RadarTab initialUrl={handoffPostUrl} />}
                {!lockedTab && activeTab === 'rank' && <RankTab initialKeyword={handoffKeyword} onAnalyze={sendToAnalyze} />}
                {!lockedTab && activeTab === 'myblog' && <MyBlogTab />}
                {!lockedTab && activeTab === 'rpm' && <RpmTab onRadar={sendToRadar} />}
                {!lockedTab && activeTab === 'keys' && <KeysTab />}
                </div>
            </section>
        </div>
    );
}

export default LewordPage;


