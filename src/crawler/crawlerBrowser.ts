/**
 * 싱글톤 크롤러 브라우저 매니저
 * @module crawler/crawlerBrowser
 * 
 * ✅ [2026-03-13] AdsPower 우선 연동
 * - AdsPower 실행 중 → CDP 연결 (지문 마스킹 + 프록시)
 * - AdsPower 미실행 → 기존 Stealth Playwright 사용
 * 
 * ✅ 연속발행 시 안정적 크롤링을 위한 브라우저 재사용
 * - 하나의 BrowserContext를 공유하여 프로필 충돌 방지
 * - 페이지만 열고 닫으므로 브라우저 누수 없음
 * - 호출 간 쿨다운으로 봇 감지 회피
 * - 5분 미사용 시 자동 정리
 */

import path from 'path';
import os from 'os';
import fs from 'fs';
import { chromium } from 'playwright';
import { AdvancedAutomator } from './advancedAutomator.js';
import { onCrawlCancelled, throwIfCrawlCancelled } from './crawlCancel.js';
import {
  checkAdsPowerStatus,
  openAdsPowerBrowser,
  closeAdsPowerBrowser,
  listAdsPowerProfiles
} from '../main/utils/adsPowerManager.js';
import { getProxyUrl, reportProxyFailed, reportProxySuccess } from './utils/proxyManager.js';
import {
    detectAccessGate,
    describeAccessGate,
    isProductPageReady,
    requiresManualUnlock,
} from './adultVerificationPolicy.js';

// ═══════════════════════════════════════════════════
// 타입 정의
// ═══════════════════════════════════════════════════

/** BrowserContext (playwright-extra) */
type BrowserContext = any;
type Page = any;

// ═══════════════════════════════════════════════════
// 상수
// ═══════════════════════════════════════════════════

const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const COOLDOWN_MS = 3000;       // 호출 간 최소 대기 (3초)
const AUTO_CLOSE_MS = 5 * 60 * 1000; // 5분 미사용 시 자동 닫기

// ═══════════════════════════════════════════════════
// 싱글톤 상태
// ═══════════════════════════════════════════════════

let _context: BrowserContext | null = null;
let _lastUsed: number = 0;
let _autoCloseTimer: ReturnType<typeof setTimeout> | null = null;
let _launching: Promise<BrowserContext> | null = null; // 동시 launch 방지
const _activePages: Set<Page> = new Set();
let _isAdsPower: boolean = false; // AdsPower 연결 여부
let _adsPowerProfileId: string = ''; // AdsPower 프로필 ID
let _adsPowerBrowser: any = null; // AdsPower CDP 브라우저 인스턴스
let _adsPowerUserEnabled: boolean = false; // ✅ 사용자 설정 (토글 ON/OFF)
let _currentProxyUrl: string | null = null; // ✅ [2026-03-16] 현재 적용 중인 프록시

/** ✅ AdsPower 사용 여부 설정 (렌더러에서 IPC로 호출) */
export function setAdsPowerEnabled(enabled: boolean): void {
    _adsPowerUserEnabled = enabled;
    console.log(`[CrawlerBrowser] 🌐 AdsPower ${enabled ? '✅ 활성' : '❌ 비활성'} (사용자 설정)`);
}

// ═══════════════════════════════════════════════════
// 내부 유틸
// ═══════════════════════════════════════════════════

function getProfileDir(): string {
    const appDataDir = process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir();
    return path.join(appDataDir, 'LewordCrawler', 'ChromeProfile');
}

/** Stealth 초기화 스크립트 */
const STEALTH_INIT_SCRIPT = () => {
    // 1. navigator.webdriver 제거
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });

    // 2. window.chrome 모킹
    (window as any).chrome = {
        runtime: {
            onConnect: { addListener: () => {} },
            onMessage: { addListener: () => {} },
        },
        loadTimes: () => ({}),
        csi: () => ({}),
    };

    // 3. navigator.plugins 모킹
    Object.defineProperty(navigator, 'plugins', {
        get: () => [
            { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
            { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
            { name: 'Native Client', filename: 'internal-nacl-plugin' },
        ],
    });

    // 4. navigator.languages 모킹
    Object.defineProperty(navigator, 'languages', {
        get: () => ['ko-KR', 'ko', 'en-US', 'en'],
    });

    // 5. navigator.permissions.query 모킹
    const originalQuery = navigator.permissions?.query;
    if (originalQuery) {
        (navigator as any).permissions.query = (params: any) => {
            if (params.name === 'notifications') {
                return Promise.resolve({ state: 'denied', onchange: null } as any);
            }
            return originalQuery.call(navigator.permissions, params);
        };
    }
};

/** 자동 정리 타이머 리셋 */
function resetAutoCloseTimer(): void {
    if (_autoCloseTimer) clearTimeout(_autoCloseTimer);
    _autoCloseTimer = setTimeout(async () => {
        if (_activePages.size === 0) {
            console.log('[CrawlerBrowser] ⏰ 5분 미사용 → 자동 정리');
            await closeAll();
        }
    }, AUTO_CLOSE_MS);
}

/**
 * ✅ [2026-03-21] about:blank 탭 안전 정리 헬퍼
 * - launchPersistentContext / AdsPower CDP 연결 후 자동 생성되는 about:blank 탭 닫기
 * - 최후 1개 페이지는 절대 닫지 않음 (context 무효화 방지)
 * - Stealth 모드에서만 CDP 최소화 (AdsPower는 자체 CDP → 미지원 가능)
 * @param ctx BrowserContext
 * @param skipCdpMinimize true면 CDP 최소화 시도 안 함 (AdsPower 등)
 */
async function cleanupInitialBlankPages(ctx: BrowserContext, skipCdpMinimize = false): Promise<void> {
    try {
        const pages = ctx.pages();
        if (pages.length <= 1) {
            console.log('[CrawlerBrowser] ℹ️ 페이지 1개뿐 → about:blank 유지 (context 보호)');
            // ✅ Stealth 모드에서만 CDP 최소화 (AdsPower는 자체 CDP → 호환성 문제)
            if (!skipCdpMinimize && pages.length === 1) {
                try {
                    const cdp = await pages[0].context().newCDPSession(pages[0]);
                    await cdp.send('Browser.setWindowBounds', {
                        windowId: (await cdp.send('Browser.getWindowForTarget')).windowId,
                        bounds: { windowState: 'minimized' }
                    });
                    console.log('[CrawlerBrowser] 📐 브라우저 창 최소화 완료');
                } catch { /* CDP 최소화 실패는 무시 */ }
            }
            return;
        }

        // 2개 이상이면 about:blank 탭만 닫기 (최소 1개 유지)
        let closedCount = 0;
        for (const p of pages) {
            if (ctx.pages().length <= 1) break;
            const url = p.url();
            if (url === 'about:blank' || url === '') {
                await p.close();
                closedCount++;
            }
        }
        if (closedCount > 0) {
            console.log(`[CrawlerBrowser] 🗑️ about:blank ${closedCount}개 탭 닫기 완료`);
        }
    } catch (e) {
        console.warn('[CrawlerBrowser] ⚠️ 탭 정리 실패 (무시):', (e as Error).message);
    }
}

// ═══════════════════════════════════════════════════
// 공개 API
// ═══════════════════════════════════════════════════

/**
 * 공유 브라우저 컨텍스트 가져오기 (없으면 새로 열기)
 * - 이미 열려있으면 재사용 → 프로필 충돌 없음
 * - 동시에 여러 곳에서 호출해도 하나만 생성
 */
export async function getSharedContext(): Promise<BrowserContext> {
    // 이미 살아있는 컨텍스트 확인
    if (_context) {
        try {
            // 컨텍스트가 아직 유효한지 확인 (pages 호출로 체크)
            await _context.pages();
            resetAutoCloseTimer();
            return _context;
        } catch {
            console.log('[CrawlerBrowser] ⚠️ 기존 컨텍스트 무효 → 재생성');
            _context = null;
            _isAdsPower = false;
            _adsPowerBrowser = null;
        }
    }

    // 동시 launch 방지: 이미 launching 중이면 기다리기
    if (_launching) {
        console.log('[CrawlerBrowser] ⏳ 이미 브라우저 시작 중... 대기');
        return _launching;
    }

    // 새 컨텍스트 생성
    _launching = (async () => {
        try {
            // ═══════════════════════════════════════════════════
            // ✅ [2026-03-13] 1차 시도: AdsPower CDP 연결 (사용자가 ✅ 활성했을 때만)
            // ═══════════════════════════════════════════════════
            if (_adsPowerUserEnabled) {
              try {
                const adStatus = await checkAdsPowerStatus();
                if (adStatus.running) {
                    console.log('[CrawlerBrowser] 🌐 AdsPower 실행 감지 → CDP 연결 시도...');
                    
                    // ✅ [2026-03-15] 첫 번째 프로필 자동 선택
                    const { listAdsPowerProfiles } = await import('../main/utils/adsPowerManager.js');
                    const profileList = await listAdsPowerProfiles();
                    const profileId = profileList.success && profileList.profiles.length > 0
                        ? profileList.profiles[0].serial_number
                        : '1'; // fallback
                    console.log('[CrawlerBrowser] 🎯 AdsPower 프로필 선택:', profileId);
                    const adResult = await openAdsPowerBrowser(profileId);
                    
                    if (adResult.success && adResult.ws) {
                        console.log(`[CrawlerBrowser] 🔗 AdsPower WebSocket: ${adResult.ws}`);
                        
                        _adsPowerBrowser = await chromium.connectOverCDP(adResult.ws);
                        const contexts = _adsPowerBrowser.contexts();
                        _context = contexts[0] || await _adsPowerBrowser.newContext();
                        _isAdsPower = true;
                        _adsPowerProfileId = profileId;
                        
                        // ✅ [2026-03-21] AdsPower: about:blank 정리 (CDP 최소화 스킵 — 자체 CDP 비호환)
                        await cleanupInitialBlankPages(_context, true);
                        
                        console.log('[CrawlerBrowser] ✅ AdsPower 브라우저 연결 완료! (지문 마스킹 활성)');
                        resetAutoCloseTimer();
                        return _context;
                    } else {
                        console.warn('[CrawlerBrowser] ⚠️ AdsPower 브라우저 열기 실패:', adResult.message);
                    }
                } else {
                    console.log('[CrawlerBrowser] ℹ️ AdsPower 토글 ON이지만 미실행 → Stealth 모드 사용');
                }
              } catch (adError) {
                console.warn('[CrawlerBrowser] ⚠️ AdsPower 연결 오류 → Stealth fallback:', (adError as Error).message);
              }
            } else {
                console.log('[CrawlerBrowser] ℹ️ AdsPower 토글 OFF → 일반 Stealth 모드 사용');
            }

            // ═══════════════════════════════════════════════════
            // ✅ 2차 시도: 기존 Stealth Playwright (AdsPower 없을 때)
            // ═══════════════════════════════════════════════════
            console.log('[CrawlerBrowser] 🚀 기존 Stealth 브라우저 시작...');

            const stealthChromium = (await import('playwright-extra')).chromium;
            const stealth = (await import('puppeteer-extra-plugin-stealth')).default;
            stealthChromium.use(stealth());

            const { getChromiumExecutablePath } = await import('../browserUtils.js');
            const executablePath = await getChromiumExecutablePath();

            const profileDir = getProfileDir();
            if (!fs.existsSync(profileDir)) {
                fs.mkdirSync(profileDir, { recursive: true });
            }

            console.log(`[CrawlerBrowser] 🍪 프로필: ${profileDir}`);

            // ✅ [2026-03-19] 프록시 자동 적용 (Playwright proxy 옵션으로 인증 지원)
            _currentProxyUrl = await getProxyUrl();
            const launchArgs = [
                    '--disable-blink-features=AutomationControlled',
                    '--disable-dev-shm-usage',
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                    '--disable-infobars',
                    '--disable-extensions',
                    '--disable-gpu',
                    '--window-size=1920,1080',
            ];

            // ✅ [2026-03-19] 프록시 인증을 Playwright proxy 옵션으로 올바르게 적용
            // --proxy-server 인자는 인증(username:password)을 지원하지 않으므로
            // Playwright의 context proxy 옵션을 사용해야 함
            let proxyOption: { server: string; username?: string; password?: string } | undefined;
            if (_currentProxyUrl) {
                try {
                    const proxyUrl = new URL(_currentProxyUrl);
                    proxyOption = {
                        server: `${proxyUrl.protocol}//${proxyUrl.hostname}:${proxyUrl.port}`,
                        username: decodeURIComponent(proxyUrl.username) || undefined,
                        password: decodeURIComponent(proxyUrl.password) || undefined,
                    };
                    const maskedUser = proxyOption.username ? proxyOption.username.substring(0, 6) + '***' : 'N/A';
                    console.log(`[CrawlerBrowser] 🌐 프록시 적용: ${proxyOption.server} (user: ${maskedUser})`);
                } catch (e) {
                    console.warn(`[CrawlerBrowser] ⚠️ 프록시 URL 파싱 실패: ${(e as Error).message}`);
                    // fallback: 인증 없는 --proxy-server
                    launchArgs.push(`--proxy-server=${_currentProxyUrl}`);
                }
            }

            _context = await stealthChromium.launchPersistentContext(profileDir, {
                headless: false,
                ...(executablePath ? { executablePath } : {}),
                args: launchArgs,
                viewport: { width: 1920, height: 1080 },
                userAgent: DESKTOP_UA,
                locale: 'ko-KR',
                timezoneId: 'Asia/Seoul',
                ignoreDefaultArgs: ['--enable-automation'],
                ...(proxyOption ? { proxy: proxyOption } : {}),
            });

            _isAdsPower = false;

            // ✅ [2026-03-21] Stealth에서도 about:blank 정리 + 최소화
            await cleanupInitialBlankPages(_context);

            console.log('[CrawlerBrowser] ✅ Stealth 브라우저 컨텍스트 준비 완료');
            resetAutoCloseTimer();
            return _context;

        } catch (err) {
            console.error('[CrawlerBrowser] ❌ 브라우저 시작 실패:', (err as Error).message);
            _context = null;
            _isAdsPower = false;
            _adsPowerBrowser = null;
            throw err;
        } finally {
            _launching = null;
        }
    })();

    return _launching;
}

/**
 * 새 페이지 생성 (stealth 스크립트 자동 주입)
 * - 호출 간 쿨다운 자동 적용 (봇 감지 회피)
 */
export async function createPage(): Promise<Page> {
    throwIfCrawlCancelled();
    // 쿨다운 체크
    const elapsed = Date.now() - _lastUsed;
    if (_lastUsed > 0 && elapsed < COOLDOWN_MS) {
        const wait = COOLDOWN_MS - elapsed;
        console.log(`[CrawlerBrowser] ⏳ 쿨다운 ${wait}ms 대기 (봇 감지 회피)...`);
        await new Promise(r => setTimeout(r, wait));
        throwIfCrawlCancelled();
    }

    let context = await getSharedContext();
    let page: Page;
    try {
        page = await context.newPage();
    } catch (error) {
        const message = (error as Error).message || '';
        if (!/closed|Target page|context|browser/i.test(message)) {
            throw error;
        }

        console.warn('[CrawlerBrowser] 공유 컨텍스트가 닫혀 있어 새 컨텍스트로 재생성합니다:', message);
        if (_context === context) {
            _context = null;
            _isAdsPower = false;
            _adsPowerBrowser = null;
        }
        context = await getSharedContext();
        page = await context.newPage();
    }

    // ✅ [2026-03-21] 새 페이지 생성 후 남아있는 about:blank 탭 정리
    // launchPersistentContext 시 pages.length <= 1이어서 유지했던 about:blank를
    // 이제 새 페이지가 생겼으므로 안전하게 닫을 수 있음
    try {
        for (const p of context.pages()) {
            if (p !== page && (p.url() === 'about:blank' || p.url() === '')) {
                await p.close();
                console.log('[CrawlerBrowser] 🗑️ 잔여 about:blank 탭 정리');
            }
        }
    } catch { /* 이미 닫힌 페이지 무시 */ }

    // Stealth 초기화 스크립트 주입
    await page.addInitScript(STEALTH_INIT_SCRIPT);

    _activePages.add(page);
    _lastUsed = Date.now();
    resetAutoCloseTimer();
    // The stop button closes the page that is open, so nothing keeps waiting on it.
    const forget = onCrawlCancelled(() => { void releasePage(page); });
    page.once('close', forget);

    console.log(`[CrawlerBrowser] 📄 새 페이지 생성 (활성: ${_activePages.size}개)`);
    return page;
}

/**
 * 페이지 해제 (닫기) - 컨텍스트는 유지
 */
export async function releasePage(page: Page): Promise<void> {
    _activePages.delete(page);
    try {
        if (page && !page.isClosed()) {
            await page.close();
        }
    } catch {
        // 이미 닫힌 경우 무시
    }
    _lastUsed = Date.now();
    console.log(`[CrawlerBrowser] 🗑️ 페이지 해제 (활성: ${_activePages.size}개)`);
}

/**
 * 워밍업: 네이버 메인 → 쇼핑 방문 (봇 감지 회피)
 * 최근 워밍업 후 5분 이내면 스킵
 */
let _lastWarmup = 0;
export async function warmup(page: Page): Promise<void> {
    const since = Date.now() - _lastWarmup;
    if (since < 5 * 60 * 1000) {
        console.log('[CrawlerBrowser] ℹ️ 최근 워밍업 있어서 스킵');
        return;
    }

    console.log('[CrawlerBrowser] 🏠 워밍업 (네이버 → 쇼핑)...');
    const warmups = [
        'https://www.naver.com',
        'https://shopping.naver.com/home',
    ];

    for (const url of warmups) {
        try {
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
            
            // AdvancedAutomator가 컨텍스트와 페이지를 모두 필요로 하나,
            // 워밍업 단계에서는 page.context()를 통해 전달 가능
            const automator = new AdvancedAutomator();
            await automator.attach(page.context(), page);
            
            // 자연스러운 마우스 배회 및 스크롤
            await automator.organicWander();
            
        } catch {
            // 워밍업 실패는 치명적이지 않음
        }
    }

    _lastWarmup = Date.now();
    console.log('[CrawlerBrowser] ✅ 워밍업 완료');
}

/**
 * 에러 페이지 감지 (빈 title + CAPTCHA + 시스템오류)
 */
export async function checkForError(page: Page): Promise<boolean> {
    try {
        return await page.evaluate(() => {
            const title = document.title || '';
            const body = document.body?.innerText || '';
            const html = document.documentElement?.innerHTML || '';

            // 빈 title + body < 50자 = SPA 미렌더링
            if (title.length === 0 && body.trim().length < 50) return true;

            const errorKeywords = [
                '에러', '시스템오류', '서비스 접속이 불가', '캡차', 'captcha',
                '차단', '비정상적인 접근', '잠시 후 다시',
                '보안 확인', '정답을 입력', '실제 사용자임을 확인',  // ✅ 네이버 CAPTCHA
                '에러페이지', '시스템 오류',
            ];
            // [v2.11.134] Trust error keywords only on error-SHAPED pages.
            // Real Naver error/captcha pages are tiny (title "[에러] 에러페이지 -
            // 시스템오류", a few body lines). Scanning the FULL body of a loaded
            // store page misfired on user content — live smoke: the review
            // "과전류시 자동차단기능" matched '차단' and a healthy product page
            // was treated as blocked, failing the whole crawl. Title is always
            // checked; body keywords only when the page is short.
            const titleLower = title.toLowerCase();
            if (errorKeywords.some(k => titleLower.includes(k))) return true;
            if (body.trim().length < 1500) {
                const bodyLower = body.toLowerCase();
                if (errorKeywords.some(k => bodyLower.includes(k))) return true;
            }

            // ✅ HTML에 CAPTCHA 스크립트가 있는지 확인
            if (html.includes('wtm_captcha') || html.includes('ncpt.naver.com')) return true;

            return false;
        });
    } catch {
        return true;
    }
}

/**
 * ✅ [2026-03-19] 캡차 전용 감지 (에러와 분리)
 * checkForError와 달리 캡차만 감지 — 캡차가 뜨면 사용자가 풀 시간을 줘야 함
 */
export async function checkForCaptcha(page: Page): Promise<boolean> {
    try {
        return await page.evaluate(() => {
            const body = document.body?.innerText || '';
            const html = document.documentElement?.innerHTML || '';

            // HTML 내 캡차 스크립트/요소 — 확정 신호라 페이지 길이와 무관하게 검사
            if (html.includes('wtm_captcha') || html.includes('ncpt.naver.com')) return true;

            // [v2.11.134] Keyword scan only on captcha-SHAPED (short) pages —
            // a captcha interstitial never coexists with a full product body,
            // and user reviews can contain phrases like '숫자를 입력'. A false
            // positive here stalls the crawl for 120s waiting for a human.
            if (body.trim().length >= 1500) return false;
            const combined = body.toLowerCase();

            // 네이버 캡차 키워드 ("N번째 자리 숫자를 입력하세요" 패턴)
            const captchaKeywords = [
                '캡차', 'captcha', '보안 확인', '정답을 입력',
                '실제 사용자임을 확인', '번째 자리', '숫자를 입력',
                '자동 입력 방지',
            ];
            return captchaKeywords.some(k => combined.includes(k));
        });
    } catch {
        return false; // 감지 실패 시 캡차 아님으로 처리 (안전)
    }
}

/**
 * ✅ [2026-03-19] 캡차 대기 헬퍼
 * 캡차가 감지되면 page를 앞으로 가져오고 최대 maxWaitMs 동안 대기
 * 3초마다 캡차가 사라졌는지 폴링
 * @returns true = 캡차 해결됨, false = 타임아웃
 */
async function waitForCaptchaSolved(page: Page, maxWaitMs = 120000): Promise<boolean> {
    console.log('[CrawlerBrowser] 🔐 캡차 감지! 사용자가 풀어줄 때까지 최대 120초 대기...');
    console.log('[CrawlerBrowser] 🔐 브라우저 창에서 캡차 숫자를 클릭하세요!');

    // 브라우저 창을 앞으로 가져오기 (사용자가 캡차를 볼 수 있도록)
    try { await page.bringToFront(); } catch {}

    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
        await page.waitForTimeout(3000); // 3초마다 체크

        const stillCaptcha = await checkForCaptcha(page);
        if (!stillCaptcha) {
            const elapsed = Math.round((Date.now() - start) / 1000);
            console.log(`[CrawlerBrowser] ✅ 캡차 해결됨! (${elapsed}초 소요)`);
            // 캡차 해결 후 페이지가 리다이렉트될 수 있으므로 잠시 대기
            await page.waitForTimeout(3000);
            return true;
        }

        const remaining = Math.round((maxWaitMs - (Date.now() - start)) / 1000);
        if (remaining > 0) {
            console.log(`[CrawlerBrowser] ⏳ 캡차 대기 중... (남은: ${remaining}초)`);
        }
    }

    console.log('[CrawlerBrowser] ⏰ 캡차 120초 타임아웃 → 리트라이로 전환');
    return false;
}

/**
 * ✅ [2026-08-06] 성인인증/로그인 게이트 대기 — 캡차와 동일 패턴.
 *
 * 라이브 실측(주류 상품): 감지기(adultVerificationPolicy)가 미배선이라 5개 크롤
 * 전략이 인증 화면을 "결과 없음"으로 오인하고 페이지를 닫아, 사용자가 로그인할
 * 틈 없이 창이 껐다 켜졌다를 반복했다. 게이트 감지 시 페이지를 유지한 채 사용자
 * 완료를 대기하고, 종료 판정은 "상품 페이지 도달"(긍정)로만 한다.
 *
 * @returns true = 게이트 없음 또는 사용자 인증 완료, false = 대기 타임아웃
 */
export async function waitForAccessGateUnlocked(page: Page, maxWaitMs = 180000): Promise<boolean> {
    const readGateInput = async (): Promise<{ url: string; title: string; bodyText: string }> => {
        try {
            const inner = await page.evaluate(() => ({
                title: document.title || '',
                bodyText: (document.body?.innerText || '').slice(0, 4000),
            }));
            return { url: page.url(), ...inner };
        } catch {
            return { url: page.url(), title: '', bodyText: '' };
        }
    };

    const first = await readGateInput();
    const kind = detectAccessGate(first);
    if (!requiresManualUnlock(kind)) return true;

    console.log(`[CrawlerBrowser] ${describeAccessGate(kind)}`);
    try { await page.bringToFront(); } catch {}

    // [2026-08-06 실측] 네이버 로그인 쿠키는 "로그인 상태 유지"를 켜지 않으면 세션
    // 쿠키라 브라우저 종료와 함께 사라진다 — 인증을 마쳐도 다음 수집에서 다시 로그인
    // 화면이 떴다. 자동으로 켜 주려 했으나 현행 로그인 페이지에는 체크박스 자체가
    // 없었다(DOM 실측: input[type=checkbox] 0개, #keep 부재 — 네이버가 UI 개편).
    // 자동 조작은 포기하고 안내 문구로만 유도한다(describeAccessGate).
    // [2026-08-06] 크롤러 창은 생성 직후 최소화된다 — bringToFront(탭 전환)만으로는
    // 사용자가 로그인 화면을 볼 수 없다. CDP 로 창 상태를 복원해 화면에 띄운다.
    try {
        const cdp = await (page.context() as { newCDPSession: (p: Page) => Promise<{ send: (m: string, p?: object) => Promise<{ windowId?: number }>; detach: () => Promise<void> }> }).newCDPSession(page);
        try {
            const { windowId } = await cdp.send('Browser.getWindowForTarget');
            if (typeof windowId === 'number') {
                await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
            }
        } finally {
            await cdp.detach().catch(() => undefined);
        }
    } catch { /* CDP 미지원(테스트 mock 등) — 탭 전환만으로 진행 */ }

    // [2026-08-06 라이브] 인증은 로그인 → 실명확인 → 본인인증(아이핀/휴대폰) 여러 단계다.
    // 고정 타이머는 진행 중인 사용자를 중간에 끊는다(실측: 아이핀 인증이 180초를 넘김).
    // 화면이 바뀌면 = 사용자가 진행 중이므로 대기 시간을 리셋한다. 아무 변화 없이
    // maxWaitMs 가 지나야(= 사용자가 자리를 떠났다고 판단) 종료한다.
    let deadline = Date.now() + maxWaitMs;
    let lastUrl = first.url;
    while (Date.now() < deadline) {
        // 사용자가 인증 도중 창을 닫으면 페이지 컨텍스트가 사라진다. 그때는 대기를
        // 끝내고 실패로 반환한다(예외 전파 금지 — 호출부가 폴백을 탄다).
        try {
            await page.waitForTimeout(3000);
        } catch {
            console.log('[CrawlerBrowser] ⚠️ 인증 대기 중 페이지/창이 닫힘 — 대기 종료');
            return false;
        }

        const now = await readGateInput();
        if (isProductPageReady(now)) {
            console.log('[CrawlerBrowser] ✅ 성인인증/로그인 완료 — 상품 페이지 도달');
            // [2026-08-06 실측] 인증 리다이렉트 직후에는 SPA 가격·스펙 영역이 아직
            // 비어 있다(스모크: 상품명 셀렉터 타임아웃 + 가격 0원). 네트워크가 잦아들
            // 때까지 기다린 뒤 호출부로 돌려준다 — 여기서 안정화해야 모든 호출 경로가
            // 같은 이득을 본다.
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
            await page.waitForTimeout(3000).catch(() => undefined);
            return true;
        }

        if (now.url !== lastUrl) {
            lastUrl = now.url;
            deadline = Date.now() + maxWaitMs; // 단계 진행 감지 → 대기 연장
            console.log(`[CrawlerBrowser] 🔄 인증 단계 진행 중: ${String(now.title || now.url).slice(0, 50)}`);
            continue;
        }

        const remaining = Math.round((deadline - Date.now()) / 1000);
        if (remaining > 0 && remaining % 15 < 3) {
            console.log(`[CrawlerBrowser] ⏳ 인증 완료 대기 중... (남은: ${remaining}초 · 현재: ${String(now.title || '').slice(0, 30)})`);
        }
    }

    console.log('[CrawlerBrowser] ⏰ 인증 대기 타임아웃 — 페이지를 이동하지 않고 실패 반환 (로그인 세션 보호)');
    return false;
}

/**
 * ✅ [2026-03-19] 자동 리트라이 + 캡차 대기
 * 캡차 감지 시 사용자가 풀 수 있도록 최대 120초 대기 후 리트라이
 */
export async function navigateWithRetry(page: Page, url: string, maxRetries = 3): Promise<boolean> {
    // ═══ ① 첫 시도 ═══
    // [v2.11.134] domcontentloaded first. Naver store SPAs keep sockets/polling
    // alive and often NEVER reach networkidle — the idle-first order burned its
    // 30s, then the 15s fallback timed out mid-navigation on real links (live
    // smoke: a direct domcontentloaded goto on the same URL succeeded while
    // this path retried 3x and failed). Idle settle is best-effort afterwards.
    try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    } catch {
        try { await page.goto(url, { waitUntil: 'load', timeout: 20000 }); } catch {}
    }
    await page.waitForTimeout(5000); // SPA 렌더링 대기

    // ═══ ② 캡차 먼저 체크 → 대기 ═══
    const hasCaptcha = await checkForCaptcha(page);
    if (hasCaptcha) {
        const solved = await waitForCaptchaSolved(page);
        if (solved) {
            // 캡차 해결 후 에러 재체크
            const stillError = await checkForError(page);
            if (!stillError) {
                console.log('[CrawlerBrowser] ✅ 캡차 해결 → 페이지 정상!');
                if (_currentProxyUrl) reportProxySuccess(_currentProxyUrl);
                return true;
            }
            // 캡차는 풀었지만 여전히 에러 (예: 접속 불가 페이지로 리다이렉트)
            console.log('[CrawlerBrowser] ⚠️ 캡차 해결됐지만 에러 페이지 → 리트라이');
        }
    } else {
        // [2026-08-06] 성인인증/로그인 게이트 — 에러 판정보다 먼저. 인증 화면은
        // 에러가 아니고, 여기서 페이지를 닫거나 다른 URL 로 이동하면 사용자의
        // 로그인 기회가 사라진다(라이브: 창 껐다 켜졌다 반복).
        const gateKind = detectAccessGate({
            url: page.url(),
            ...(await page.evaluate(() => ({
                title: document.title || '',
                bodyText: (document.body?.innerText || '').slice(0, 4000),
            })).catch(() => ({ title: '', bodyText: '' }))),
        });
        if (requiresManualUnlock(gateKind)) {
            const unlocked = await waitForAccessGateUnlocked(page);
            if (unlocked) {
                if (_currentProxyUrl) reportProxySuccess(_currentProxyUrl);
                return true;
            }
            // 게이트 타임아웃 — 워밍업 리트라이(다른 URL 방문)는 인증 세션을
            // 해치므로 타지 않고 즉시 실패 반환.
            return false;
        }

        // 캡차가 아닌 경우 일반 에러 체크
        const isError = await checkForError(page);
        if (!isError) return true; // 정상!
    }

    if (maxRetries <= 0) {
        console.log('[CrawlerBrowser] ⚠️ 자동 리트라이 비활성화 → 현재 페이지 상태로 실패 반환');
        return false;
    }

    // ═══ ③ 리트라이 루프 ═══
    const retryUrls = [
        'https://shopping.naver.com/home',
        'https://www.naver.com',
        'https://search.naver.com/search.naver?query=%EC%9D%B8%EA%B8%B0%EC%83%81%ED%92%88',
    ];

    for (let r = 0; r < maxRetries; r++) {
        throwIfCrawlCancelled();
        console.log(`[CrawlerBrowser] ⚠️ 자동 리트라이 ${r + 1}/${maxRetries}...`);

        // 워밍업 페이지 방문
        try {
            await page.goto(retryUrls[r % retryUrls.length], {
                waitUntil: 'domcontentloaded', timeout: 15000,
            });
            await page.mouse.move(300 + Math.random() * 400, 200 + Math.random() * 300);
            await page.waitForTimeout(3000 + Math.random() * 2000);
            await page.mouse.wheel(0, 300 + Math.random() * 200);
            await page.waitForTimeout(2000 + Math.random() * 1000);
        } catch {}

        // 점점 길어지는 대기
        await page.waitForTimeout((r + 1) * 5000);

        // 재시도 — [v2.11.134] 첫 시도와 동일하게 domcontentloaded 우선
        try {
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
            await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
        } catch {
            try { await page.goto(url, { waitUntil: 'load', timeout: 20000 }); } catch {}
        }
        await page.waitForTimeout(5000);

        // ✅ 리트라이에서도 캡차 먼저 체크
        const retryCaptcha = await checkForCaptcha(page);
        if (retryCaptcha) {
            const solved = await waitForCaptchaSolved(page);
            if (solved) {
                const stillError = await checkForError(page);
                if (!stillError) {
                    console.log(`[CrawlerBrowser] ✅ 리트라이 ${r + 1} 캡차 해결 → 성공!`);
                    if (_currentProxyUrl) reportProxySuccess(_currentProxyUrl);
                    return true;
                }
            }
            continue; // 캡차 타임아웃이면 다음 리트라이
        }

        // [2026-08-06] 리트라이에서도 성인인증/로그인 게이트 확인 — 첫 시도와 동일.
        const retryGate = detectAccessGate({
            url: page.url(),
            ...(await page.evaluate(() => ({
                title: document.title || '',
                bodyText: (document.body?.innerText || '').slice(0, 4000),
            })).catch(() => ({ title: '', bodyText: '' }))),
        });
        if (requiresManualUnlock(retryGate)) {
            const unlocked = await waitForAccessGateUnlocked(page);
            if (unlocked) {
                console.log(`[CrawlerBrowser] ✅ 리트라이 ${r + 1} 인증 완료 → 성공!`);
                if (_currentProxyUrl) reportProxySuccess(_currentProxyUrl);
                return true;
            }
            return false; // 게이트 타임아웃 — 세션 보호를 위해 추가 이동 없이 종료
        }

        const isError = await checkForError(page);
        if (!isError) {
            console.log(`[CrawlerBrowser] ✅ 리트라이 ${r + 1} 성공!`);
            if (_currentProxyUrl) reportProxySuccess(_currentProxyUrl);
            return true;
        } else if (_currentProxyUrl) {
            reportProxyFailed(_currentProxyUrl);
            console.log(`[CrawlerBrowser] 🔄 프록시 실패 보고: ${_currentProxyUrl}`);
        }
    }

    // ═══ ④ 최후 수단: 자동 새로고침 (60초) ═══
    console.log('[CrawlerBrowser] 🚨 자동 새로고침 시도 (최대 60초)...');
    for (let i = 0; i < 12; i++) {
        try {
            await page.reload({ waitUntil: 'networkidle', timeout: 10000 });
        } catch {}
        await page.waitForTimeout(5000);

        // ✅ 새로고침에서도 캡차 먼저 체크
        const refreshCaptcha = await checkForCaptcha(page);
        if (refreshCaptcha) {
            const solved = await waitForCaptchaSolved(page);
            if (solved) {
                const stillError = await checkForError(page);
                if (!stillError) {
                    console.log(`[CrawlerBrowser] ✅ 새로고침 ${i + 1} 캡차 해결 → 성공!`);
                    return true;
                }
            }
            continue;
        }

        const isError = await checkForError(page);
        if (!isError) {
            console.log(`[CrawlerBrowser] ✅ ${(i + 1) * 5}초에 복구됨!`);
            return true;
        }
    }

    console.log('[CrawlerBrowser] ❌ 모든 리트라이 실패');
    return false;
}

/**
 * 모든 리소스 정리 (앱 종료 또는 강제 초기화)
 */
export async function closeAll(): Promise<void> {
    if (_autoCloseTimer) {
        clearTimeout(_autoCloseTimer);
        _autoCloseTimer = null;
    }

    for (const page of _activePages) {
        try { if (!page.isClosed()) await page.close(); } catch {}
    }
    _activePages.clear();

    if (_context) {
        try { await _context.close(); } catch {}
        _context = null;
    }

    // ✅ [2026-03-13] AdsPower 브라우저 정리
    if (_adsPowerBrowser) {
        try { await _adsPowerBrowser.close(); } catch {}
        _adsPowerBrowser = null;
    }
    if (_isAdsPower && _adsPowerProfileId) {
        try { await closeAdsPowerBrowser(_adsPowerProfileId); } catch {}
    }
    _isAdsPower = false;
    _adsPowerProfileId = '';

    _lastUsed = 0;
    _lastWarmup = 0;
    console.log('[CrawlerBrowser] 🧹 모든 리소스 정리 완료');
}

/** ✅ AdsPower 연결 여부 조회 (외부에서 확인용) */
export function isUsingAdsPower(): boolean {
    return _isAdsPower;
}
