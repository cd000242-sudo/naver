import { contextBridge, ipcRenderer } from 'electron';
import type { AppConfig } from './configManager.js';
import type { StructuredContent } from './contentGenerator.js';
import type { SourceAssemblyInput } from './sourceAssembler.js';
import type { ContentPolicyDashboard } from './contentPolicy/operatorService.js';
import type { PublicationState } from './contentPolicy/types.js';
import type { RevenueDashboard, RevenueEntry, RevenueEntryInput, RevenueSettings } from './analytics/revenueOperations.js';
import type { AgentCliStatus, AgentProvider } from './agentCli/types.js';
import type { AgentAccountListing } from './agentCli/accounts/accountService.js';

type AgentLoginProgress = Readonly<{
  provider: AgentProvider;
  sessionId: string;
  phase: 'manual-url-ready';
} | {
  provider: AgentProvider;
  sessionId: string;
  phase: 'code-required';
  attempt: number;
}>;

type AgentLoginActionResult = {
  success: boolean;
  code?: string;
  message?: string;
  state?: 'opening' | 'opened' | 'retryable';
};

type AgentInstallProgress = Readonly<{
  provider: AgentProvider;
  phase: 'queued' | 'preparing' | 'installing' | 'verifying' | 'complete';
  message: string;
}>;

type AutomationPayload = {
  naverId: string;
  naverPassword: string;
  title?: string;
  content?: string;
  lines?: string[];
  selectedHeadings?: string[];
  structuredContent?: StructuredContent;
  generatedImages?: Array<{ heading: string; filePath: string; provider: string; alt?: string; caption?: string; blobId?: string; aiMarkOverride?: string }>;
  hashtags?: string[];
  generator?: 'gemini' | 'openai' | 'claude' | 'perplexity' | 'agent-codex' | 'agent-claude' | 'agent-gemini' | 'muse-web' | 'muse-code';
  keywords?: string[];
  draft?: string;
  rssUrl?: string;
  autoGenerate?: boolean;
  publishMode?: 'draft' | 'publish' | 'schedule';
  categoryName?: string; // ✅ 추가: 카테고리(폴더)명
  scheduleDate?: string;
  scheduleType?: 'app-schedule' | 'naver-server';
  scheduleMethod?: 'datetime-local' | 'individual-inputs';
  ctaLink?: string;
  ctaText?: string;
  ctas?: Array<{ text: string; link?: string }>;
  ctaPosition?: 'bottom' | string; // 'bottom' | 'heading-1' ~ 'heading-10'
  // [v2.11.206] 앱에서 미리 확정한 장소 — 발행 시 그대로 에디터에 꽂는다.
  /**
   * [2026-09-10] 앱에서 확정한 장소 목록(최대 5곳).
   *
   * 2026-08-25 에 다중 장소를 넣었지만 메인 프로세스 화이트리스트 6곳이 이 필드를
   * 나열하지 않아 **한 번도 관통한 적이 없다**(실측: editorHelpers 의 places 는 항상
   * undefined → placeName 한 곳짜리 폴백). 아래 placeName/Address/Position 은 구버전
   * 호환용 첫 장소다.
   */
  places?: Array<{ name: string; address?: string; position?: string }>;
  placeName?: string;
  placeAddress?: string;
  placePosition?: 'bottom' | string; // 'bottom' | 'heading-1' ~ 'heading-10'
  skipCta?: boolean;
  skipImages?: boolean;
  targetAge?: '20s' | '30s' | '40s' | '50s' | 'all';
  thumbnailPath?: string;
  skipDailyLimitWarning?: boolean;
  imageMode?: 'full-auto' | 'semi-auto' | 'manual' | 'skip';
  collectedImages?: Array<{ id: string; url: string; thumbnailUrl: string; title: string; source: string; tags?: string[] }>;
  postId?: string;
  toneStyle?: string;
  keepBrowserOpen?: boolean; // ✅ 추가
  includeThumbnailText?: boolean; // ✅ 추가: 썸네일 텍스트 포함 여부
  affiliateLink?: string; // ✅ 추가: 제휴 링크 (쇼핑커넥트 모드)
  contentMode?: 'affiliate' | 'seo' | 'homefeed' | 'custom' | 'business' | 'mate'; // ✅ 추가: 콘텐츠 모드 (쇼핑커넥트/일반/네이버 메이트)
  isFullAuto?: boolean; // ✅ 추가: 풀오토 모드 여부 (인덱스 기반 이미지 매칭용)
  _contentQualityV3PostId?: string;
  _contentQualityV3Required?: true;
  _contentQualityV3PublishHandoff?: {
    handle: string;
    publicationIdentity: string;
    originalContentSha256: string;
  };
};

type AutomationStatus =
  | { success: true }
  | { success: false; cancelled?: boolean; message?: string };

type GenerateContentResult =
  | { success: true; content: string }
  | { success: false; message?: string };

type GenerateImagesResult =
  | { success: true; images: Array<{ heading: string; filePath: string; previewDataUrl: string; provider: string }> }
  | { success: false; message?: string; code?: string; visionUnavailable?: { reason: 'rate_limit' | 'login'; vendor: string } };

type ImageLibraryItem = {
  id: string;
  url: string;
  filePath: string;
  sourceUrl: string;
  sourceTitle?: string;
  collectedAt: string;
  category?: string;
  tags?: string[];
  previewDataUrl?: string;
};

contextBridge.exposeInMainWorld('api', {
  runAutomation: (payload: AutomationPayload) =>
    ipcRenderer.invoke('automation:run', payload),
  getContentPolicyDashboard: (limit?: number): Promise<{ success: boolean; dashboard?: ContentPolicyDashboard; message?: string }> =>
    ipcRenderer.invoke('contentPolicy:getDashboard', limit),
  pauseContentPolicyPublishing: (reason: string): Promise<{ success: boolean; state?: PublicationState; message?: string }> =>
    ipcRenderer.invoke('contentPolicy:pause', reason),
  resumeContentPolicyPublishing: (approval: { approvedBy: string; rootCauseReviewed: boolean; manualTestVerified: boolean }): Promise<{ success: boolean; state?: PublicationState; message?: string }> =>
    ipcRenderer.invoke('contentPolicy:resume', approval),
  verifyContentPolicyManualTest: (request: { url: string; title: string; keyword: string }): Promise<{ success: boolean; state?: PublicationState; checks?: any[]; message?: string }> =>
    ipcRenderer.invoke('contentPolicy:verifyManualTest', request),
  getRevenueDashboard: (): Promise<{ success: boolean; dashboard?: RevenueDashboard; message?: string }> =>
    ipcRenderer.invoke('revenue:getDashboard'),
  addRevenueEntry: (input: RevenueEntryInput): Promise<{ success: boolean; entry?: RevenueEntry; dashboard?: RevenueDashboard; message?: string }> =>
    ipcRenderer.invoke('revenue:addEntry', input),
  removeRevenueEntry: (id: string): Promise<{ success: boolean; dashboard?: RevenueDashboard; message?: string }> =>
    ipcRenderer.invoke('revenue:removeEntry', id),
  updateRevenueSettings: (input: Partial<RevenueSettings>): Promise<{ success: boolean; settings?: RevenueSettings; dashboard?: RevenueDashboard; message?: string }> =>
    ipcRenderer.invoke('revenue:updateSettings', input),
  // Excel 관련 API 제거됨
  cancelAutomation: (metadata?: { source?: string; reason?: string; contentRequestId?: string }) =>
    ipcRenderer.invoke('automation:cancel', metadata),
  cancelContentGeneration: (request: { requestId: string; reason?: string }): Promise<{ success: boolean; aborted: boolean; requestId?: string }> =>
    ipcRenderer.invoke('automation:cancelContentGeneration', request),
  // ✅ [2026-02-23 FIX] 이미지 생성 전체 상태 초기화
  resetImageState: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('automation:resetImageState'),
  // [2026-09-23] 전체 초기화 — 메인 프로세스에 남은 이미지 브라우저 컨텍스트까지 닫는다.
  resetTransientState: (): Promise<{ success: boolean; failed: string[] }> =>
    ipcRenderer.invoke('app:resetTransientState'),
  abortImageGeneration: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('automation:abortImageGeneration'),
  closeBrowser: (naverId?: string) => ipcRenderer.invoke('automation:closeBrowser', naverId), // ✅ 추가
  // ⌨️ [2026-08-05] 타이핑 보러가기 — 자동화 브라우저 창을 앞으로
  showTypingWindow: (naverId?: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('automation:showTypingWindow', naverId),
  // ✅ [2026-06-23] 원클릭 진단 리포트 (오류 자동 보고)
  generateDiagnosticReport: (context?: { lastError?: string; stage?: string }): Promise<{ ok: boolean; savedPath: string; report: string }> =>
    ipcRenderer.invoke('diagnostics:generateReport', context),
  // ✅ [SPEC-DEFAMATION-2026 P1] 발행 경계 위험 게이트 — 발행 개시 직전 실존인물 미확인 단정 조회
  checkCelebrityRisk: (payload: AutomationPayload): Promise<{ risky: boolean; samples: string[]; source: 'legalRisk' | 'scan' | 'none' }> =>
    ipcRenderer.invoke('defamation:checkPublishRisk', payload),
  launchLeword: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('leword:launch'), // ✅ LEWORD 황금키워드 앱 실행
  freeActivate: (userInfo?: { email?: string; nickname: string; phone: string; authCode?: string }): Promise<{ success: boolean; message?: string; expiresAt?: string }> =>
    ipcRenderer.invoke('free:activate', userInfo),
  // [2026-08-21] 무료 체험 이메일 인증번호 발송 (휴면 — SMS 연동 시 부활)
  freeRequestCode: (userInfo?: { email: string; phone: string }): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('free:requestCode', userInfo),
  // [2026-08-21 3차] 체험 [인증하기] — 자격 확인(등록 없음)
  freeVerify: (userInfo?: { nickname: string; phone: string }): Promise<{ success: boolean; message?: string; status?: 'new' | 'existing'; registeredAt?: string }> =>
    ipcRenderer.invoke('free:verify', userInfo),
  forceQuit: (): Promise<{ success: boolean }> =>
    ipcRenderer.invoke('app:forceQuit'),
  minimizeToTray: (): Promise<void> =>
    ipcRenderer.invoke('app:minimize-to-tray'),
  getQuotaStatus: (): Promise<{ success: boolean; isFree: boolean; quota: any; trialExpiresAt?: string | null }> =>
    ipcRenderer.invoke('quota:getStatus'),
  // ✅ [2026-03-02] 이미지 API 일일 사용량 조회
  getImageApiUsage: (): Promise<{ success: boolean; todayCalls?: number; todayCostKrw?: number; date?: string }> =>
    ipcRenderer.invoke('quota:getImageUsage'),
  // ✅ [2026-03-18] Gemini API 할당량 확인
  checkGeminiQuota: (apiKey: string): Promise<{ success: boolean; message?: string; data?: any }> =>
    ipcRenderer.invoke('gemini:checkQuota', apiKey),
  // ✅ [v2.7.23] Gemini 진단 — 사용자 키로 실제 액세스 가능한 모델 일람
  diagnoseGemini: (apiKey: string): Promise<{ success: boolean; message?: string; data?: any }> =>
    ipcRenderer.invoke('gemini:diagnose', apiKey),
  // ✅ [2026-03-18] Gemini 사용량 추적 초기화
  resetGeminiUsageTracker: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('gemini:resetUsageTracker'),
  // ✅ [2026-03-18] Gemini 크레딧 예산 설정
  setGeminiCreditBudget: (budget: number): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('gemini:setCreditBudget', budget),
  // ✅ [2026-03-19] 통합 API 사용량 조회 (전 제공자)
  getAllApiUsageSnapshots: (): Promise<{ success: boolean; data?: any; message?: string }> =>
    ipcRenderer.invoke('api:getAllUsageSnapshots'),
  // ✅ [2026-03-19] 통합 API 사용량 초기화 (제공자별 또는 전체)
  resetApiUsage: (provider?: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('api:resetUsage', provider),
  // ✅ [2026-03-18] 범용 API 키 유효성 검증
  validateApiKey: (provider: string, apiKey: string): Promise<{ success: boolean; message?: string; details?: string; balance?: any }> =>
    ipcRenderer.invoke('apiKey:validate', provider, apiKey),
  generateContent: (prompt: string): Promise<GenerateContentResult> =>
    ipcRenderer.invoke('automation:generateContent', prompt),
  // [2026-08-23] 페러프레이징 1단: 원본 노출 요인 분석 (실패해도 페러프레이징은 계속된다)
  analyzeParaphraseSource: (payload: { title: string; body: string; hashtags?: string; generator: string }): Promise<{ success: boolean; analysis?: unknown; brief?: string; engine?: string; durationMs?: number; reason?: string; message?: string }> =>
    ipcRenderer.invoke('paraphrase:analyzeSource', payload),
  // ✅ 에이전트 모드(codex/claude 구독 연동) — 설치/로그인 상태 + 글생성 브리지
  museCodeStatus: () => ipcRenderer.invoke('muse:code-status'),
  museCodeLogin: () => ipcRenderer.invoke('muse:code-login'),
  museWebStatus: (): Promise<{ state: 'disconnected' | 'ready' | 'login-required' | 'busy'; lastSeenAt: number | null }> =>
    ipcRenderer.invoke('muse:web-status'),
  museWebConnectionInfo: (): Promise<{ port: number; token: string }> =>
    ipcRenderer.invoke('muse:web-connection'),
  museWebOpen: (): Promise<void> => ipcRenderer.invoke('muse:web-open'),
  agentStatus: (provider: AgentProvider, options?: { forceRefresh?: boolean }): Promise<{ success: boolean; status?: AgentCliStatus; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent:status', provider, options),
  // [v2.11.135] 5시간 창 사용량 가시화 (앱 자체 기록 + rate limit 리셋 시각)
  // observedLimit/estimatedRemaining은 이 앱이 실제로 한도에 막혀 본 적이 있을 때만 온다.
  agentUsage: (provider: AgentProvider): Promise<{ success: boolean; usage?: { callsInWindow: number; windowOpensAt?: number; rateLimitedAt?: number; rateLimitResetAt?: number; observedLimit?: number; estimatedRemaining?: number; plan?: string; manualLimit?: number } }> =>
    ipcRenderer.invoke('agent:usage', provider),
  // [2026-08-26] 배찌에서 입력한 플랜 한도 저장 (5시간 창당 글 수).
  agentSetUsageLimit: (provider: AgentProvider, limit: number): Promise<{ success: boolean; message?: string; usage?: Record<string, unknown> }> =>
    ipcRenderer.invoke('agent:set-usage-limit', provider, limit),
  agentGenerate: (payload: { provider: AgentProvider; prompt: string; schema?: Record<string, unknown>; model?: string; tier?: 'main' | 'light'; timeoutMs?: number }): Promise<{ success: boolean; provider?: AgentProvider; text?: string; json?: unknown; durationMs?: number; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent:generate', payload),
  agentInstall: (provider: AgentProvider): Promise<{ success: boolean; version?: string; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent:install', provider),
  onAgentInstallProgress: (listener: (progress: AgentInstallProgress) => void): (() => void) => {
    let active = true;
    const handler = (_event: Electron.IpcRendererEvent, value: unknown): void => {
      if (!active || !value || typeof value !== 'object' || Array.isArray(value)) return;
      const progress = value as Partial<AgentInstallProgress>;
      if (typeof progress.provider !== 'string' || !['codex', 'claude', 'gemini'].includes(progress.provider)
        || typeof progress.phase !== 'string' || !['queued', 'preparing', 'installing', 'verifying', 'complete'].includes(progress.phase)
        || typeof progress.message !== 'string' || !progress.message.trim() || progress.message.length > 300
        || /[\x00-\x1f\x7f]/u.test(progress.message)) return;
      listener(Object.freeze({ provider: progress.provider!, phase: progress.phase!, message: progress.message }));
    };
    ipcRenderer.on('agent:install-progress', handler);
    return () => { if (!active) return; active = false; ipcRenderer.removeListener('agent:install-progress', handler); };
  },
  // options.accountId: log in to a saved account that is not active yet (adding an account).
  agentLogin: (provider: AgentProvider, options?: { accountId?: string }): Promise<{ success: boolean; status?: AgentCliStatus; authState?: 'already_authenticated' | 'authenticated'; code?: string; message?: string }> =>
    options === undefined ? ipcRenderer.invoke('agent:login', provider) : ipcRenderer.invoke('agent:login', provider, options),
  // [2026-11-24] Saved accounts per agent: list / create a folder / switch the active one / remove.
  agentAccountList: (provider: AgentProvider): Promise<{ success: boolean; listing?: AgentAccountListing; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent-account:list', provider),
  agentAccountCreate: (provider: AgentProvider): Promise<{ success: boolean; accountId?: string; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent-account:create', provider),
  agentAccountSwitch: (provider: AgentProvider, accountId: string): Promise<{ success: boolean; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent-account:switch', provider, accountId),
  agentAccountRemove: (provider: AgentProvider, accountId: string): Promise<{ success: boolean; removedActive?: boolean; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent-account:remove', provider, accountId),
  onAgentLoginProgress: (listener: (progress: AgentLoginProgress) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: AgentLoginProgress): void => listener(progress);
    ipcRenderer.on('agent:login-progress', handler);
    return () => { ipcRenderer.removeListener('agent:login-progress', handler); };
  },
  agentLoginOpenBrowser: (provider: AgentProvider, sessionId: string): Promise<AgentLoginActionResult> =>
    ipcRenderer.invoke('agent:login-open-browser', provider, sessionId),
  agentLoginSubmitCode: (provider: AgentProvider, sessionId: string, attempt: number, code: string): Promise<AgentLoginActionResult> =>
    ipcRenderer.invoke('agent:login-submit-code', provider, sessionId, attempt, code),
  agentLoginCancel: (provider: AgentProvider, sessionId: string): Promise<AgentLoginActionResult> =>
    ipcRenderer.invoke('agent:login-cancel', provider, sessionId),
  // 계정 전환용 로그아웃 (다른 구독 계정으로 재로그인)
  agentLogout: (provider: AgentProvider): Promise<{ success: boolean; code?: string; message?: string }> =>
    ipcRenderer.invoke('agent:logout', provider),
  // 프록시 설정 여부 (다중계정 no-proxy 시 간격 자동 강화용)
  proxyIsConfigured: (): Promise<boolean> => ipcRenderer.invoke('proxy:isConfigured'),
  // ✅ [2026-03-11 FIX] generateImages 바인딩 추가 (누락으로 인한 연속발행 이미지 생성 실패 수정)
  generateImages: (options: any): Promise<GenerateImagesResult> =>
    ipcRenderer.invoke('automation:generateImages', options),
  // ✅ [2026-03-11 FIX] generateStructuredContent 바인딩 추가 (누락으로 인한 'is not a function' 에러 수정)
  generateStructuredContent: (request: { assembly: SourceAssemblyInput }): Promise<{ success: boolean; content?: StructuredContent; message?: string; imageCount?: number }> =>
    ipcRenderer.invoke('automation:generateStructuredContent', request),
  // ✅ [2026-02-13 SPEED] 개별 이미지 완성 시 실시간 수신 리스너
  onImageGenerated: (callback: (data: { image: any; index: number; total: number }) => void) => {
    const handler = (_event: any, data: { image: any; index: number; total: number }) => callback(data);
    ipcRenderer.on('automation:imageGenerated', handler);
    // cleanup 함수 반환
    return () => { ipcRenderer.removeListener('automation:imageGenerated', handler); };
  },
  // ✅ [LDB] 환경설정에서 확장에 넣을 연결 토큰을 읽는다.
  getLdbBridgeToken: (): Promise<{ ok: boolean; token: string }> => ipcRenderer.invoke('ldb:get-bridge-token'),
  // ✅ [LDB] 로그인 뒤 계정별 설정이 살아난 시점의 실제 켜짐 상태. 화면의 체크박스를 맞춘다.
  onLdbConnectRequest: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('ldb:connect-request', handler);
    return () => ipcRenderer.removeListener('ldb:connect-request', handler);
  },
  onLdbBridgeState: (callback: (state: { enabled: boolean }) => void) => {
    const handler = (_event: any, state: { enabled: boolean }) => callback(state);
    ipcRenderer.on('ldb:bridge-state', handler);
    return () => { ipcRenderer.removeListener('ldb:bridge-state', handler); };
  },
  // ✅ [LDB] LDB IMAGE ULTRA 확장이 보낸 완성 원고 수신 (발행 아님 — 글 목록에만 추가)
  onLdbPosts: (callback: (posts: any[], destination?: any) => Promise<number>) => {
    const handler = async (_event: any, posts: any[], requestId: string, destination?: any) => {
      try {
        const imported = await callback(posts, destination);
        ipcRenderer.send('ldb:import-posts-result', { requestId, ok: true, imported, ...(destination ? { selection: { accountId: destination.accountId, categoryId: destination.categoryId } } : {}) });
      } catch {
        ipcRenderer.send('ldb:import-posts-result', { requestId, ok: false });
      }
    };
    ipcRenderer.on('ldb:import-posts', handler);
    return () => { ipcRenderer.removeListener('ldb:import-posts', handler); };
  },
  // ✅ [LDB 2026-10-21] autoSave:'draft' 글만 — 메인이 ACK 뒤 요청하는 자동 임시저장(발행·예약 아님)
  onLdbAutoDraftSave: (callback: (request: { postId: string; accountId: string; categoryId: string }) => Promise<unknown>) => {
    const handler = async (_event: any, request: { postId: string; accountId: string; categoryId: string }, requestId: string) => {
      try {
        const outcome = await callback(request);
        ipcRenderer.send('ldb:auto-draft-save-result', { ...(outcome && typeof outcome === 'object' ? outcome : {}), requestId });
      } catch (error) {
        ipcRenderer.send('ldb:auto-draft-save-result', { requestId, status: 'failed', message: error instanceof Error ? error.message : '임시저장을 실행하지 못했습니다.' });
      }
    };
    ipcRenderer.on('ldb:auto-draft-save', handler);
    return () => { ipcRenderer.removeListener('ldb:auto-draft-save', handler); };
  },
  // ✅ [2026-02-12] 소제목별 이미지 자동 검색 (네이버 → 구글 폴백)
  searchImagesForHeadings: (payload: { headings: string[]; mainKeyword: string; sourceUrl?: string }): Promise<{ success: boolean; images: Record<string, string[]>; message?: string }> =>
    ipcRenderer.invoke('search-images-for-headings', payload),
  // [이슈 끝판왕 수집] 본문분석 쿼리팬아웃 + 다소스 하네스
  collectIssueImages: (payload: { title: string; headings: Array<{ title: string; body?: string }>; mainKeyword?: string; intro?: string; paidVisionCheck?: boolean; paidClaudePhotoRetry?: boolean; photoCheckMode?: 'selected' | 'agent-claude' | 'agent-codex' | 'caption' | 'api-gemini' | 'api-openai' | 'api-claude' }): Promise<{ success: boolean; images: Record<string, string[]>; candidates: Record<string, any[]>; sources?: Record<string, { sourceUrl: string; caption: string }>; widen?: { emptyCount: number; filledCount: number; lines: string[] }; stats?: any; message?: string; code?: string; visionUnavailable?: { reason: 'rate_limit' | 'login'; vendor: string } }> =>
    ipcRenderer.invoke('issue:collectImages', payload),
  // [이슈 끝판왕 수집] 실시간 진행 이벤트 구독 — cleanup 함수 반환
  onIssueCollectProgress: (callback: (info: { percent: number; message: string }) => void): (() => void) => {
    const handler = (_event: any, info: { percent: number; message: string }) => callback(info);
    ipcRenderer.on('issue:collectProgress', handler);
    return () => { ipcRenderer.removeListener('issue:collectProgress', handler); };
  },
  cancelIssueCollect: (): Promise<{ cancelled: boolean }> => ipcRenderer.invoke('issue:cancelCollect'), // [2026-12-16] progress window cancel → stops the running collection
  // [포커스 가드] 네이티브 팝업 닫힘 후 입력 라우팅 리셋 (dialogFocusGuard와 한 쌍)
  refocusWindow: (): Promise<{ success: boolean }> => ipcRenderer.invoke('window:refocus'),
  // [공식문서 캡처] 경제·지원금 글 공식 페이지 캡처 (옵트인)
  captureOfficialDocs: (payload: { title: string; headings: Array<{ title: string; body?: string }>; mainKeyword?: string }): Promise<{ success: boolean; captures: Array<{ heading: string; filePath: string; previewDataUrl: string; sourceUrl: string; summary: string }>; visitedPages?: any[]; stats?: any; message?: string }> =>
    ipcRenderer.invoke('doc:captureOfficial', payload),
  onDocCaptureProgress: (callback: (info: { percent: number; message: string }) => void): (() => void) => {
    const handler = (_event: any, info: { percent: number; message: string }) => callback(info);
    ipcRenderer.on('doc:captureProgress', handler);
    return () => { ipcRenderer.removeListener('doc:captureProgress', handler); };
  },
  checkFileExists: (filePath: string): Promise<boolean> => ipcRenderer.invoke('file:checkExists', filePath),
  // v2.10.107: batch — cleanupStaleImageReferences가 N IPC를 1 IPC로 단축
  checkFileExistsBatch: (filePaths: string[]): Promise<boolean[]> => ipcRenderer.invoke('file:checkExistsBatch', filePaths),

  readDir: (dirPath: string): Promise<string[]> => ipcRenderer.invoke('file:readDir', dirPath),
  readDirWithStats: (dirPath: string): Promise<Array<{ name: string; isFile: boolean; isDirectory: boolean; size: number; mtime: number; birthtime: number; ctime: number }>> => ipcRenderer.invoke('file:readDirWithStats', dirPath),
  getFileStats: (filePath: string): Promise<{ isFile: boolean; isDirectory: boolean; size: number; mtime: number; birthtime: number; ctime: number } | null> => ipcRenderer.invoke('file:getStats', filePath),
  deleteFolder: (folderPath: string): Promise<boolean> => ipcRenderer.invoke('file:deleteFolder', folderPath),
  // ✅ [2026-03-22] 로컬 폴더 이미지 리사이즈
  resizeImage: (filePath: string, maxWidth: number, maxHeight: number): Promise<{ success: boolean; filePath?: string; message?: string }> => ipcRenderer.invoke('localFolder:resizeImage', filePath, maxWidth, maxHeight),
  deleteFile: (filePath: string): Promise<{ success: boolean; message?: string }> => ipcRenderer.invoke('file:deleteFile', filePath),
  getUserHomeDir: (): Promise<string> => ipcRenderer.invoke('os:homedir'),
  // ✅ [v2.7.59] 기본 이미지 저장 경로 (Downloads/naver-blog-images)
  getDefaultImageSavePath: (): Promise<string> => ipcRenderer.invoke('path:getDefaultImageSavePath'),
  // ✅ [v2.7.95] 데이터 백업/복원
  backupCreate: (reason?: string): Promise<{ success: boolean; backupPath?: string; message?: string }> =>
    ipcRenderer.invoke('backup:create', reason),
  backupList: (): Promise<{ success: boolean; backups: Array<{ name: string; path: string; mtime: number }>; message?: string }> =>
    ipcRenderer.invoke('backup:list'),
  backupRestore: (backupPath: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('backup:restore', backupPath),
  openPath: (path: string): Promise<{ success: boolean; message?: string }> => ipcRenderer.invoke('shell:openPath', path),
  // [v2.11.136] 죽은 배선 복구: media:importMp4 핸들러는 완성돼 있었으나 preload
  // 미노출이라 렌더러가 "아직 준비 안 됨" 폴백만 탔다. AI 영상 mp4 자동 불러오기 활성화.
  importMp4: (payload: { sourcePath: string; dirPath: string }): Promise<{ success: boolean; filePath?: string; message?: string }> =>
    ipcRenderer.invoke('media:importMp4', payload),
  // [2026-09-06 R-A/C] Pre-publish image-set similarity measurement (aHash pairwise Hamming).
  reportImageDiversity: (paths: string[], postTitle?: string): Promise<{
    count: number; validCount: number; pairs: number; minHamming: number | null; meanHamming: number | null;
    threshold: number; nearDuplicatePairs: Array<{ a: number; b: number; distance: number }>; summary: string; skipped: number[];
  } | null> =>
    ipcRenderer.invoke('image:diversityReport', { paths, postTitle }),

  generateVeoVideo: (payload: {
    prompt: string;
    model?: string;
    durationSeconds?: number;
    aspectRatio?: '16:9' | '9:16' | '1:1' | 'original';
    negativePrompt?: string;
    imagePath?: string;
    image?: { imageBytes: string; mimeType: string };
    heading?: string;
  }): Promise<{ success: true; filePath: string; fileName: string } | { success: false; message?: string }> => ipcRenderer.invoke('gemini:generateVeoVideo', payload),

  listMp4Files: (payload: { dirPath: string }): Promise<{ success: boolean; files?: Array<{ name: string; fullPath: string; mtime: number; size: number }>; message?: string }> =>
    ipcRenderer.invoke('media:listMp4Files', payload),

  convertMp4ToGif: (payload: { sourcePath: string }): Promise<{ success: boolean; gifPath?: string; message?: string }> =>
    ipcRenderer.invoke('media:convertMp4ToGif', payload),
  createKenBurnsVideo: (payload: { imagePath: string; heading?: string; durationSeconds?: number; aspectRatio?: '16:9' | '9:16' | '1:1' | 'original' }): Promise<{ success: boolean; filePath?: string; fileName?: string; message?: string }> =>
    ipcRenderer.invoke('media:createKenBurnsVideo', payload),
  showOpenDialog: (options: any): Promise<{ canceled: boolean; filePaths: string[] }> => ipcRenderer.invoke('dialog:showOpenDialog', options),
  selectVideoFile: (): Promise<{ filePath: string } | null> => ipcRenderer.invoke('dialog:selectVideoFile'),
  getTutorialVideos: (): Promise<any[]> => ipcRenderer.invoke('tutorials:getVideos'),
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke('config:get'),
  saveConfig: (config: AppConfig): Promise<AppConfig> => ipcRenderer.invoke('config:set', config),
  // ✅ [v2.10.281] paste된 자유 형식 글 LLM 분류 (Gemini Flash-Lite)
  pasteClassify: (rawText: string): Promise<{ success: boolean; title?: string; body?: string; hashtags?: string; headings?: string[]; error?: string }> =>
    ipcRenderer.invoke('paste:classify', rawText),
  getLibraryImages: (category?: string, titleKeywords?: string[]): Promise<ImageLibraryItem[]> =>
    ipcRenderer.invoke('library:getImages', category, titleKeywords),
  getLibraryCategories: (): Promise<string[]> => ipcRenderer.invoke('library:getCategories'),
  deleteLibraryImage: (id: string): Promise<boolean> => ipcRenderer.invoke('library:deleteImage', id),
  collectLibraryImages: (options: { query: string; sources: string[]; count: number }): Promise<{ success: boolean; count: number; message?: string }> =>
    ipcRenderer.invoke('library:collectImages', options),
  batchCollectLibraryImages: (categories: string[]): Promise<{ success: boolean; count?: number; message?: string }> =>
    ipcRenderer.invoke('library:batchCollect', categories),
  getImageLibraryStats: (): Promise<{ totalImages: number; categories: number; totalSize: string; sources: Record<string, number> }> =>
    ipcRenderer.invoke('library:getStats'),
  autoCollectImages: (data: {
    title: string;
    keywords: string[];
    category: string;
    imageMode: 'full-auto' | 'semi-auto' | 'manual' | 'skip';
    selectedImageSource?: 'nano-banana-pro' | 'library';
  }): Promise<{
    success: boolean;
    images?: any[];
    totalCount?: number;
    headingCount?: number;
    error?: string;
  }> => ipcRenderer.invoke('auto-collect-images', data),
  applyImagePlacements: (data: {
    selections: Array<{ imageId: string; targetHeadingIndex: number; position: 'above' | 'below' }>;
    images: Array<{ id: string; thumbnailUrl: string; title: string; source: string }>;
  }): Promise<{
    success: boolean;
    inserted?: number;
    failed?: number;
    error?: string;
  }> => ipcRenderer.invoke('apply-image-placements', data),
  syncImageManager: (imageMap: Map<string, any[]>) => ipcRenderer.invoke('automation:syncImageManager', Object.fromEntries(imageMap)),
  collectImagesByTitle: (title: string, sources?: string[]): Promise<{ success: boolean; count: number; message?: string }> =>
    ipcRenderer.invoke('library:collectByKeywords', title),
  analyzeBlogCategories: async (blogId?: string): Promise<{ success: boolean; categories?: Array<{ id: string; name: string; postCount?: number }>; message?: string; error?: string }> => {
    try {
      // blogId가 없으면 현재 활성화된 계정의 정보를 가져와서 분석
      let targetBlogId = blogId;
      if (!targetBlogId) {
        const activeAccount = await ipcRenderer.invoke('account:getActive');
        if (activeAccount && activeAccount.account && activeAccount.account.blogId) {
          targetBlogId = activeAccount.account.blogId;
        }
      }

      if (!targetBlogId) {
        return { success: false, error: '분석할 블로그 ID를 찾을 수 없습니다.' };
      }

      return await ipcRenderer.invoke('blog:fetchCategories', targetBlogId);
    } catch (error) {
      return { success: false, error: (error as Error).message };
    }
  },

  // ✅ 폴더 선택 다이얼로그
  selectFolder: (options?: { title?: string; defaultPath?: string }): Promise<{ canceled: boolean; filePaths: string[] }> =>
    ipcRenderer.invoke('dialog:showOpenDialog', {
      properties: ['openDirectory'],
      title: options?.title || '폴더 선택',
      defaultPath: options?.defaultPath,
    }),
  collectImagesByKeywords: (keywords: string[], title: string, maxImages?: number): Promise<{ success: boolean; count: number; message?: string }> =>
    ipcRenderer.invoke('library:collectByKeywordsArray', keywords, title, maxImages),
  extractKeywordsFromTitle: (title: string): Promise<{ keywords: string[]; personNames: string[] }> =>
    ipcRenderer.invoke('library:extractKeywords', title),
  onLog: (callback: (message: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) => {
      callback(message);
    };
    ipcRenderer.on('automation:log', listener);
    return () => ipcRenderer.removeListener('automation:log', listener);
  },
  onStatus: (callback: (status: AutomationStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: AutomationStatus) => {
      callback(status);
    };
    ipcRenderer.on('automation:status', listener);
    return () => ipcRenderer.removeListener('automation:status', listener);
  },
  // ✅ [v2.7.43 SEC-V2-C2 CRITICAL 패치] 임의 채널 청취 차단
  //   기존: 모든 IPC 채널을 렌더러가 자유 구독 — 라이선스/세션/API 키 이벤트 노출 위험
  //   수정: 화이트리스트 채널만 허용 (외부 채널 시도 시 console.warn + 무시)
  on: (channel: string, callback: (...args: any[]) => void) => {
    const ALLOWED_CHANNELS: readonly string[] = [
      // 자동화 진행 상태
      'automation:status',
      'automation:progress',
      'automation:log',
      // 발행/콘텐츠
      'log-message',
      'progress-update',
      'content:generated',
      // 이미지 생성
      'image:progress',
      'image:generated',
      // 시스템
      'app:update-available',
      'app:update-downloaded',
      'app:show-notice',
      'app:shutdown-countdown',
      'window:focus',
      // 트레이/알림
      'tray:show-modal',
      // 라이선스 (메인→렌더러 갱신 알림)
      'license:status-changed',
      // ✅ [v2.7.57] 사용자 검증 로그에서 발견 — 누락 채널 추가
      'updater-log',          // electron-updater 로그 스트림
      'session:duplicate',    // 중복 로그인 감지
      'license:expired',      // 라이선스 만료 알림
      // ✅ [v2.10+ 누락 채널 화이트리스트화]
      'image-generation:log', // 이미지 생성 실시간 로그
      'main:console',         // 메인 → 렌더러 콘솔 미러링
      'automation:reset-fields', // 예약 발행 후 자동 초기화
      // ✅ [SPEC-IMAGE-RECOVERY-001] 자동 복구 시스템
      'recovery:show-modal',  // 차단형 모달 표시 요청
      // [v2.10.155] 좀비 정리 진행 모달 (종료 시)
      'cleanup-modal',        // main.ts _runFullCleanup 진행 상황
    ];
    if (!ALLOWED_CHANNELS.includes(channel)) {
      // eslint-disable-next-line no-console
      console.warn(`[preload] 차단된 채널 청취 시도: "${channel}". 화이트리스트 등록 필요.`);
      return () => { /* no-op */ };
    }
    const listener = (_event: Electron.IpcRendererEvent, ...args: any[]) => {
      callback(...args);
    };
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  sendLicenseCode: (code: string) => {
    ipcRenderer.send('license:code', code);
  },
  getLicense: async (): Promise<{ license: LicenseInfo | null }> => {
    try {
      return await ipcRenderer.invoke('license:get');
    } catch (error) {
      console.error('[Preload] License get error:', error);
      throw new Error(`라이선스 정보를 가져오는 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  verifyLicense: async (code: string, deviceId: string, email?: string): Promise<{ valid: boolean; license?: LicenseInfo; message?: string }> => {
    try {
      return await ipcRenderer.invoke('license:verify', code, deviceId, email);
    } catch (error) {
      console.error('[Preload] License verify error:', error);
      throw new Error(`라이선스 인증 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  verifyLicenseWithCredentials: async (userId: string, password: string, deviceId: string, options?: { takeoverSession?: boolean }): Promise<{ valid: boolean; license?: LicenseInfo; message?: string; code?: string; takeoverAvailable?: boolean; previousSessionTerminated?: boolean }> => {
    try {
      return await ipcRenderer.invoke('license:verifyWithCredentials', userId, password, deviceId, options);
    } catch (error) {
      console.error('[Preload] Verify license with credentials error:', error);
      throw new Error(`라이선스 인증 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  // 중복 로그인 감지 시 강제 로그아웃 이벤트 리스너
  onSessionForceLogout: (callback: (data: { message: string }) => void) => {
    const handler = (_event: any, data: { message: string }) => callback(data);
    ipcRenderer.on('session:forceLogout', handler);
    return () => { ipcRenderer.removeListener('session:forceLogout', handler); };
  },
  checkPatchFile: async (): Promise<boolean> => {
    try {
      return await ipcRenderer.invoke('license:checkPatchFile');
    } catch (error) {
      console.error('[Preload] Check patch file error:', error);
      return false;
    }
  },
  registerExternalInflowLicense: async (): Promise<{ success: boolean; message: string; expiresAt?: string }> => {
    try {
      return await ipcRenderer.invoke('license:registerExternalInflow');
    } catch (error) {
      console.error('[Preload] Register external inflow license error:', error);
      return { success: false, message: `외부 유입 라이선스 등록 중 오류: ${(error as Error).message}` };
    }
  },
  canUseExternalInflow: async (): Promise<boolean> => {
    try {
      return await ipcRenderer.invoke('license:canUseExternalInflow');
    } catch (error) {
      console.error('[Preload] Check external inflow access error:', error);
      return false;
    }
  },
  getDeviceId: async (): Promise<string> => {
    try {
      return await ipcRenderer.invoke('license:getDeviceId');
    } catch (error) {
      console.error('[Preload] Device ID get error:', error);
      throw new Error(`기기 ID를 가져오는 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  // ✅ [2026-02-05] 앱 버전 반환
  getAppVersion: async (): Promise<string> => {
    try {
      return await ipcRenderer.invoke('app:getVersion');
    } catch (error) {
      console.error('[Preload] App version get error:', error);
      return '';
    }
  },
  getActiveNotice: (): Promise<string> => ipcRenderer.invoke('app:getActiveNotice'),
  isPackaged: async (): Promise<boolean> => {
    try {
      return await ipcRenderer.invoke('app:isPackaged');
    } catch (error) {
      console.error('[Preload] isPackaged check error:', error);
      return false;
    }
  },
  // ✅ [2026-03-24] 캐시 관리 API
  getCacheSize: async (): Promise<{ images: number; generated: number; sessions: number; browser: number; total: number }> => {
    try {
      return await ipcRenderer.invoke('app:getCacheSize');
    } catch (error) {
      console.error('[Preload] getCacheSize error:', error);
      return { images: 0, generated: 0, sessions: 0, browser: 0, total: 0 };
    }
  },
  clearAppCache: async (category: 'images' | 'sessions' | 'all'): Promise<{ success: boolean; freedBytes: number; message: string }> => {
    try {
      return await ipcRenderer.invoke('app:clearCache', category);
    } catch (error) {
      console.error('[Preload] clearAppCache error:', error);
      return { success: false, freedBytes: 0, message: `캐시 삭제 실패: ${(error as Error).message}` };
    }
  },
  testLicenseServer: async (serverUrl?: string): Promise<{ success: boolean; message: string; response?: any }> => {
    try {
      return await ipcRenderer.invoke('license:testServer', serverUrl);
    } catch (error) {
      console.error('[Preload] testLicenseServer error:', error);
      return {
        success: false,
        message: `테스트 실패: ${(error as Error).message}`,
      };
    }
  },
  // ✅ 원클릭 네트워크 최적화
  networkOptimize: async (): Promise<{ success: boolean; message: string; results: string[] }> => {
    try {
      return await ipcRenderer.invoke('network:optimize');
    } catch (error) {
      console.error('[Preload] networkOptimize error:', error);
      return {
        success: false,
        message: `최적화 실패: ${(error as Error).message}`,
        results: [`❌ 오류: ${(error as Error).message}`],
      };
    }
  },
  checkLicenseStatus: async (): Promise<{ valid: boolean; reason: string; details?: any }> => {
    try {
      return await ipcRenderer.invoke('license:checkStatus');
    } catch (error) {
      console.error('[Preload] checkLicenseStatus error:', error);
      return {
        valid: false,
        reason: `상태 확인 실패: ${(error as Error).message}`,
      };
    }
  },
  adminConnect: async (): Promise<{ success: boolean; message: string }> => {
    try {
      return await ipcRenderer.invoke('admin:connect');
    } catch (error) {
      console.error('[Preload] adminConnect error:', error);
      return { success: false, message: `연결 실패: ${(error as Error).message}` };
    }
  },
  adminSyncSettings: async (): Promise<{ success: boolean; message: string; settings?: any }> => {
    try {
      return await ipcRenderer.invoke('admin:syncSettings');
    } catch (error) {
      console.error('[Preload] adminSyncSettings error:', error);
      return { success: false, message: `동기화 실패: ${(error as Error).message}` };
    }
  },
  adminSyncAccounts: async (): Promise<{ success: boolean; message: string }> => {
    try {
      return await ipcRenderer.invoke('admin:syncAccounts');
    } catch (error) {
      console.error('[Preload] adminSyncAccounts error:', error);
      return { success: false, message: `동기화 실패: ${(error as Error).message}` };
    }
  },
  adminSendReport: async (reportData: any): Promise<{ success: boolean; message: string }> => {
    try {
      return await ipcRenderer.invoke('admin:sendReport', reportData);
    } catch (error) {
      console.error('[Preload] adminSendReport error:', error);
      return { success: false, message: `전송 실패: ${(error as Error).message}` };
    }
  },
  adminCheckPermissions: async (): Promise<{ success: boolean; permissions?: any }> => {
    try {
      return await ipcRenderer.invoke('admin:checkPermissions');
    } catch (error) {
      console.error('[Preload] adminCheckPermissions error:', error);
      return { success: false, permissions: { isValid: false, error: (error as Error).message } };
    }
  },
  clearLicense: async (): Promise<void> => {
    try {
      return await ipcRenderer.invoke('license:clear');
    } catch (error) {
      console.error('[Preload] License clear error:', error);
      throw new Error(`라이선스 제거 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  logout: async (): Promise<{ success: boolean; message?: string }> => {
    try {
      return await ipcRenderer.invoke('auth:logout');
    } catch (error) {
      console.error('[Preload] Logout error:', error);
      return { success: false, message: (error as Error).message };
    }
  },
  revalidateLicense: async (serverUrl?: string): Promise<boolean> => {
    try {
      return await ipcRenderer.invoke('license:revalidate', serverUrl);
    } catch (error) {
      console.error('[Preload] License revalidation error:', error);
      return false;
    }
  },
  getLibraryImageData: (filePath: string): Promise<string | null> =>
    ipcRenderer.invoke('library:getImageData', filePath),
  saveImageToLocal: (filePath: string, suggestedName: string): Promise<boolean> =>
    ipcRenderer.invoke('library:saveImageToLocal', filePath, suggestedName),
  selectLocalImageFile: (): Promise<{ success: boolean; filePath?: string; previewDataUrl?: string; message?: string }> =>
    ipcRenderer.invoke('library:selectLocalImageFile'),
  openImagesFolder: (): Promise<{ success: boolean; path?: string; message?: string }> =>
    ipcRenderer.invoke('openImagesFolder'),
  // 네이버 데이터랩 API
  getDatalabTrendSummary: async (keyword: string) => {
    try {
      return await ipcRenderer.invoke('datalab:getTrendSummary', keyword);
    } catch (error) {
      console.error('[Preload] Datalab trend summary error:', error);
      throw new Error(`트렌드 분석 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  getDatalabSearchTrend: async (keywords: string[], startDate: string, endDate: string, timeUnit?: 'date' | 'week' | 'month') => {
    try {
      return await ipcRenderer.invoke('datalab:getSearchTrend', keywords, startDate, endDate, timeUnit);
    } catch (error) {
      console.error('[Preload] Datalab search trend error:', error);
      throw new Error(`검색 트렌드 조회 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  getDatalabRelatedKeywords: async (keyword: string) => {
    try {
      return await ipcRenderer.invoke('datalab:getRelatedKeywords', keyword);
    } catch (error) {
      console.error('[Preload] Datalab related keywords error:', error);
      throw new Error(`관련 키워드 조회 중 오류가 발생했습니다: ${(error as Error).message}`);
    }
  },
  // ✅ [v2.10.184 Phase 3.4] SERP 프로브 — 끝판왕 실측 검증
  probeSerp: async (req: { keyword: string; display?: number; mode?: string }) => {
    try {
      return await ipcRenderer.invoke('serp:probe', req);
    } catch (error) {
      console.error('[Preload] SERP probe error:', error);
      throw new Error(`SERP 프로브 실패: ${(error as Error).message}`);
    }
  },
  benchmarkSerp: async (req: { keyword: string; ourBody: string; ourTitle?: string; ourPrimaryKeyword?: string; display?: number; mode?: string }) => {
    try {
      return await ipcRenderer.invoke('serp:benchmark', req);
    } catch (error) {
      console.error('[Preload] SERP benchmark error:', error);
      throw new Error(`SERP benchmark 실패: ${(error as Error).message}`);
    }
  },
  // [2026-12-30] 「고쳐서 다시 쓰기」 on the comparison card.
  rewriteAgainstSerp: (req: { keyword: string; mode?: string; generator?: string; content: unknown }) => ipcRenderer.invoke('serp:rewrite', req),
  stopRewriteAgainstSerp: () => ipcRenderer.invoke('serp:rewriteStop'),
  // [2027-01-01] 「손님이 찾는 글감」 of the shop mode.
  findCustomerNeeds: (request: unknown) => ipcRenderer.invoke('business:needs', request),
  stopCustomerNeeds: () => ipcRenderer.invoke('business:needsStop'),
  savedCustomerNeeds: () => ipcRenderer.invoke('business:needsSaved'),
  onCustomerNeedsStep: (listener: (step: number, note: string) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, step: unknown, note: unknown): void => { if (typeof step === 'number') listener(step, String(note ?? '')); };
    ipcRenderer.on('business:needsStep', handler);
    return () => { ipcRenderer.removeListener('business:needsStep', handler); };
  },
  onRewriteStep: (listener: (step: number) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, step: unknown): void => { if (typeof step === 'number') listener(step); };
    ipcRenderer.on('serp:rewriteStep', handler);
    return () => { ipcRenderer.removeListener('serp:rewriteStep', handler); };
  },
  getSerpHistoryStats: async () => {
    try {
      return await ipcRenderer.invoke('serp:historyStats');
    } catch (error) {
      console.error('[Preload] SERP history stats error:', error);
      throw new Error(`SERP history 조회 실패: ${(error as Error).message}`);
    }
  },
  clearSerpHistory: async () => {
    try {
      return await ipcRenderer.invoke('serp:historyClear');
    } catch (error) {
      console.error('[Preload] SERP history clear error:', error);
      throw new Error(`SERP history 초기화 실패: ${(error as Error).message}`);
    }
  },
  probeDynamicSerp: async (req: { keyword: string; maxCards?: number }) => {
    try {
      return await ipcRenderer.invoke('serp:dynamicProbe', req);
    } catch (error) {
      console.error('[Preload] SERP dynamic probe error:', error);
      throw new Error(`SERP 동적 프로브 실패: ${(error as Error).message}`);
    }
  },
  trackPublishedPost: async (req: {
    publishedAt?: string;
    keyword: string;
    keywordSource?: string;
    mode: string;
    publishedUrl: string;
    title: string;
    evaluator: any;
    serpBenchmark?: any;
  }) => {
    try {
      return await ipcRenderer.invoke('publishedPost:track', req);
    } catch (error) {
      console.error('[Preload] trackPublishedPost error:', error);
      throw new Error(`발행 추적 실패: ${(error as Error).message}`);
    }
  },
  checkPublishedExposure: async (req: { hoursAfter?: 24 | 48 | 72; delayMs?: number }) => {
    try {
      return await ipcRenderer.invoke('publishedPost:checkExposure', req);
    } catch (error) {
      console.error('[Preload] checkPublishedExposure error:', error);
      throw new Error(`노출 확인 실패: ${(error as Error).message}`);
    }
  },
  getPublishedCalibration: async () => {
    try {
      return await ipcRenderer.invoke('publishedPost:calibration');
    } catch (error) {
      console.error('[Preload] getPublishedCalibration error:', error);
      throw new Error(`calibration 조회 실패: ${(error as Error).message}`);
    }
  },
  clearPublishedPosts: async () => {
    try {
      return await ipcRenderer.invoke('publishedPost:clear');
    } catch (error) {
      console.error('[Preload] clearPublishedPosts error:', error);
      throw new Error(`발행 데이터 초기화 실패: ${(error as Error).message}`);
    }
  },
  // 앱 환경
  getAppInfo: async (): Promise<{ isPackaged: boolean; e2eTest?: boolean }> => {
    try {
      return await ipcRenderer.invoke('app:getInfo');
    } catch (error) {
      return { isPackaged: false };
    }
  },
  // Excel 관련 API 제거됨
  // 소제목 이미지 관리 API
  applyHeadingImage: (heading: string, image: { provider: string; filePath: string; previewDataUrl: string; updatedAt: number; alt?: string; caption?: string }): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('heading:applyImage', heading, image),
  getHeadingImage: (heading: string): Promise<{ success: boolean; image?: { provider: string; filePath: string; previewDataUrl: string; updatedAt: number; alt?: string; caption?: string }; message?: string }> =>
    ipcRenderer.invoke('heading:getAppliedImage', heading),
  removeHeadingImage: (heading: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('heading:removeImage', heading),
  getAllHeadingImages: (): Promise<{ success: boolean; images?: Record<string, { provider: string; filePath: string; previewDataUrl: string; updatedAt: number; alt?: string; caption?: string }>; message?: string }> =>
    ipcRenderer.invoke('heading:getAllAppliedImages'),
  applyHeadingVideo: (heading: string, video: { provider: string; filePath: string; previewDataUrl: string; updatedAt: number }): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('heading:applyVideo', heading, video),
  getHeadingVideo: (heading: string): Promise<{ success: boolean; video?: { provider: string; filePath: string; previewDataUrl: string; updatedAt: number }; message?: string }> =>
    ipcRenderer.invoke('heading:getAppliedVideo', heading),
  getHeadingVideos: (heading: string): Promise<{ success: boolean; videos?: Array<{ provider: string; filePath: string; previewDataUrl: string; updatedAt: number }>; message?: string }> =>
    ipcRenderer.invoke('heading:getAppliedVideos', heading),
  removeHeadingVideo: (heading: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('heading:removeVideo', heading),
  getAllHeadingVideos: (): Promise<{ success: boolean; videos?: Record<string, Array<{ provider: string; filePath: string; previewDataUrl: string; updatedAt: number }>>; message?: string }> =>
    ipcRenderer.invoke('heading:getAllAppliedVideos'),
  // 예약 포스팅 관리 API
  getScheduledPosts: (): Promise<{ success: boolean; posts?: Array<{ id: string; title: string; scheduleDate: string; createdAt: string; status: string; publishMode?: string }>; message?: string }> =>
    ipcRenderer.invoke('schedule:getAll'),
  removeScheduledPost: (postId: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('schedule:remove', postId),
  // 썸네일 생성기 API
  saveThumbnailToLocal: (blobData: { type: string; data: number[] }, format: 'png' | 'jpg'): Promise<{ success: boolean; filePath?: string; message?: string }> =>
    ipcRenderer.invoke('thumbnail:saveToLocal', blobData, format),
  // 외부 URL 열기
  openExternalUrl: (url: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('openExternalUrl', url),

  // v2.7.18 (Phase 4): 100점 모드 토글 + 메트릭 조회
  getTitleQualityStats: (days?: number): Promise<any> =>
    ipcRenderer.invoke('title-quality:get-stats', days),
  setPremiumTitleMode: (enabled: boolean): Promise<{ ok: boolean; premiumTitleMode: boolean }> =>
    ipcRenderer.invoke('title-quality:set-premium', enabled),
  getPremiumTitleMode: (): Promise<{ premiumTitleMode: boolean }> =>
    ipcRenderer.invoke('title-quality:get-premium'),

  // v2.7.6: Flow 마라톤 (F12 콘솔에서 호출)
  //   await window.api.runFlowMarathon({ posts: 13, perPost: 8 })  // 100장 ≈ 13~15분
  //   window.api.onFlowMarathonProgress((evt) => console.log(evt))
  runFlowMarathon: (opts?: { posts?: number; perPost?: number; outputDir?: string; startFrom?: number; skipColdStartCleanup?: boolean; skipForceFreshContext?: boolean }): Promise<any> =>
    ipcRenderer.invoke('flow:run-marathon', opts || {}),
  stopFlowMarathon: (): Promise<{ ok: boolean; message: string }> =>
    ipcRenderer.invoke('flow:stop-marathon'),
  onFlowMarathonStarted: (cb: (data: any) => void) => {
    const handler = (_e: any, d: any) => cb(d);
    ipcRenderer.on('flow-marathon:started', handler);
    return () => ipcRenderer.removeListener('flow-marathon:started', handler);
  },
  onFlowMarathonImageGenerated: (cb: (data: any) => void) => {
    const handler = (_e: any, d: any) => cb(d);
    ipcRenderer.on('flow-marathon:image-generated', handler);
    return () => ipcRenderer.removeListener('flow-marathon:image-generated', handler);
  },
  onFlowMarathonPostCompleted: (cb: (data: any) => void) => {
    const handler = (_e: any, d: any) => cb(d);
    ipcRenderer.on('flow-marathon:post-completed', handler);
    return () => ipcRenderer.removeListener('flow-marathon:post-completed', handler);
  },
  onFlowMarathonFinished: (cb: (data: any) => void) => {
    const handler = (_e: any, d: any) => cb(d);
    ipcRenderer.on('flow-marathon:finished', handler);
    return () => ipcRenderer.removeListener('flow-marathon:finished', handler);
  },
  // 창 포커스
  focusWindow: async (): Promise<{ success: boolean; message?: string }> => {
    try {
      return await ipcRenderer.invoke('window:focus');
    } catch (error) {
      console.error('[Preload] Focus window error:', error);
      return { success: false, message: (error as Error).message };
    }
  },
  // ✅ 이미지 URL 다운로드 및 저장
  // ✅ [2026-02-02] category 파라미터 추가 - 카테고리별 폴더에 저장
  downloadAndSaveImage: (
    imageUrl: string,
    heading: string,
    postTitle?: string,
    postId?: string,
    category?: string
  ): Promise<{ success: boolean; filePath?: string; previewDataUrl?: string; savedToLocal?: string; message?: string }> =>
    ipcRenderer.invoke('image:downloadAndSave', imageUrl, heading, postTitle, postId, category),
  // [2026-11-11] Delete a reference-photo copy the app made (main refuses any path outside the reference-photo folder)
  deleteReferenceCopy: (filePath: string): Promise<{ success: boolean; deleted?: boolean; message?: string }> =>
    ipcRenderer.invoke('image:deleteReferenceCopy', filePath),
  clearReferenceCopies: (): Promise<{ success: boolean; deleted: number; skipped: number; failed: number }> =>
    ipcRenderer.invoke('image:clearReferenceCopies'),
  referenceCopyExists: (filePath: string): Promise<{ success: boolean; exists: boolean; reason?: 'missing' | 'outside' | 'not-file' | 'invalid' }> =>
    ipcRenderer.invoke('image:referenceCopyExists', filePath),
  // ✅ URL에서 이미지 수집
  collectImagesFromUrl: (url: string): Promise<{ success: boolean; images?: string[]; message?: string }> =>
    ipcRenderer.invoke('image:collectFromUrl', url),
  // ✅ 쇼핑몰에서 이미지 수집 (전용)
  collectImagesFromShopping: (url: string): Promise<{ success: boolean; images?: string[]; title?: string; message?: string }> =>
    ipcRenderer.invoke('image:collectFromShopping', url),
  // ✅ [2026-02-01] Gemini 3 기반 소제목-이미지 의미적 매칭
  matchImagesToHeadings: (images: string[], headings: string[]): Promise<{ success: boolean; matches?: number[]; message?: string }> =>
    ipcRenderer.invoke('image:matchToHeadings', images, headings),
  matchImages: (payload: { headings: any[]; collectedImages: any[]; scSubImageSource?: 'ai' | 'collected' }): Promise<{ success: boolean; assignments?: any[]; message?: string }> =>
    ipcRenderer.invoke('automation:matchImages', payload),
  // ✅ [2026-08-19] 노출된 글 URL → 구조 수치 블록 (원문 문장은 오지 않는다)
  analyzeExposedStructure: (url: string): Promise<{ success: boolean; block: string; profile?: any; message?: string }> =>
    ipcRenderer.invoke('structure:analyzeExposedUrl', url),
  // ✅ 네이버 이미지 검색 API
  searchNaverImages: (keyword: string): Promise<{ success: boolean; images?: any[]; message?: string }> =>
    ipcRenderer.invoke('image:searchNaver', keyword),
  // ✅ [v2.11.206] 네이버 지역검색 — 장소(지도) 블록을 발행 전에 확정하기 위한 창구
  searchPlaces: (query: string): Promise<{ success: boolean; items?: any[]; message?: string }> =>
    ipcRenderer.invoke('place:search', query),
  // ✅ [2026-09-10] leword 오늘의 글감(실검 틈새 보드) — 앱이 랜덤 시드로 키워드를 뽑던 것을 대체한다.
  //   preload 등록이 빠지면 조용히 죽는다(과거 실사고) — 화면에서 반드시 눌러 확인할 것.
  getLewordBoard: (): Promise<{ success: boolean; board?: any; message?: string }> =>
    ipcRenderer.invoke('leword:board'),
  // [2026-12-28] 첫 화면 「오늘의 홈판」 글감. force=true 면 10분 캐시를 건너뛴다.
  getHomefeedToday: (force?: boolean): Promise<{ success: boolean; board?: any; saved?: boolean; message?: string }> =>
    ipcRenderer.invoke('homefeed:today', force === true),
  // 글감 하나의 뉴스 사진(미리보기). 맞는 사진이 없으면 null.
  getHomefeedPicture: (id: string): Promise<{ image: string; source: string } | null> =>
    ipcRenderer.invoke('homefeed:picture', id),
  // [2026-12-29] 첫 화면 서랍: 추천 황금키워드('words') · 제휴 황금키워드('goods').
  getLewordShelf: (kind: 'words' | 'goods', force?: boolean): Promise<{ success: boolean; shelf?: any; saved?: boolean; message?: string }> =>
    ipcRenderer.invoke('leword:shelf', kind, force === true),
  // 내 제휴 링크: 발급 화면을 내 브라우저로 열고, 내가 복사한 링크가 올 때까지 기다린다. 발급 버튼은 앱이 누르지 않는다.
  openAffiliateIssue: (lane: string, word: string): Promise<{ success: boolean; first?: boolean; message?: string }> =>
    ipcRenderer.invoke('affiliate:open', lane, word),
  waitAffiliateLink: (lane: string): Promise<{ link?: string; space?: string; stopped?: string }> =>
    ipcRenderer.invoke('affiliate:wait', lane),
  takeAffiliateLink: (lane: string, text: string): Promise<{ link?: string; space?: string }> =>
    ipcRenderer.invoke('affiliate:take', lane, text),
  stopAffiliateWait: (): Promise<void> => ipcRenderer.invoke('affiliate:stop'),
  // [2026-12-30] 쿠팡 화면 가져오기: 내 브라우저로 열고, 내가 복사한 상품 화면이 올 때까지 기다린다. 앱이 쿠팡을 열어 읽지는 않는다.
  openCoupangPage: (link: string): Promise<{ success: boolean; message?: string }> => ipcRenderer.invoke('coupang:open', link),
  waitCoupangPage: (link: string): Promise<{ ok: boolean; stopped?: string; name?: string; price?: string; questions?: number; reviews?: number }> => ipcRenderer.invoke('coupang:wait', link),
  stopCoupangWait: (): Promise<void> => ipcRenderer.invoke('coupang:stop'),
  // [2026-12-30] 업체 정보: 저장 버튼을 누르면 파일로 남고, 앱이 켜질 때 불러온다.
  loadBusinessProfile: (): Promise<{ name?: string } | null> => ipcRenderer.invoke('business-profile:load'),
  saveBusinessProfile: (info: unknown): Promise<{ success: boolean; message?: string }> => ipcRenderer.invoke('business-profile:save', info),
  // [2027-01-01] 업체 명함: 얼굴 · 로고 사진과 미리보기
  loadBusinessCardPictures: (shop: string): Promise<{ face?: string; logo?: string }> => ipcRenderer.invoke('business-card:pictures', shop),
  saveBusinessCardPictures: (shop: string, pictures: unknown): Promise<{ success: boolean; message?: string }> => ipcRenderer.invoke('business-card:savePictures', shop, pictures),
  previewBusinessCard: (info: unknown, pictures: unknown): Promise<{ ok: boolean; error?: string; cards?: Array<{ place: 'middle' | 'end'; url: string }> }> => ipcRenderer.invoke('business-card:preview', info, pictures),
  // ✅ [100점 개선] AI 이미지 검색어 최적화 API
  optimizeImageSearchQuery: (title: string, heading: string): Promise<{
    success: boolean;
    optimizedQuery?: string;
    coreSubject?: string;
    broaderQuery?: string;
    category?: string;
    message?: string
  }> => ipcRenderer.invoke('image:optimizeSearchQuery', title, heading),
  // ✅ [100점 개선] 핵심 주제 추출 API  
  extractCoreSubject: (title: string): Promise<{ success: boolean; subject?: string; message?: string }> =>
    ipcRenderer.invoke('image:extractCoreSubject', title),
  // ✅ [100점 개선] URL에서 이미지 크롤링 API (뉴스, 블로그 등)
  crawlImagesFromUrl: (url: string): Promise<{ success: boolean; images?: string[]; title?: string; message?: string }> =>
    ipcRenderer.invoke('image:crawlFromUrl', url),
  // ✅ [100점 개선] 배치 검색어 최적화 API (Gemini 호출 1회로 모든 소제목 처리)
  batchOptimizeSearchQueries: (title: string, headings: string[]): Promise<{
    success: boolean;
    results?: Array<{ heading: string; optimizedQuery: string; broaderQuery: string }>;
    message?: string;
  }> => ipcRenderer.invoke('image:batchOptimizeSearchQueries', title, headings),
  // ✅ 여러 이미지 일괄 다운로드 및 저장
  downloadAndSaveMultipleImages: (
    images: Array<{ url: string; heading: string }>,
    title: string,
    options?: { destination?: 'title-subfolder' | 'configured-root' },
  ): Promise<{
    success: boolean;
    partial?: boolean;
    successCount?: number;
    failCount?: number;
    savedImages: any[];
    folderPath?: string;
    error?: string;
  }> =>
    ipcRenderer.invoke('image:downloadAndSaveMultiple', images, title, options),
  // 여러 플랫폼에서 콘텐츠 수집 (할루시네이션 방지)
  collectContentFromPlatforms: (keyword: string, options?: { maxPerSource?: number; targetDate?: string; skipBlogBodies?: boolean }): Promise<{ success: boolean; collectedText?: string; sourceCount?: number; urls?: string[]; message?: string; sourceDocuments?: unknown[]; searchStatus?: { overall: string; summary: string; perSource?: unknown[] } }> =>
    ipcRenderer.invoke('content:collectFromPlatforms', keyword, options),

  // 저장된 이미지 관리
  getSavedImagesPath: (): Promise<string> =>
    ipcRenderer.invoke('images:getSavedPath'),
  getSavedImages: (dirPath: string): Promise<{ success: boolean; images?: string[]; message?: string }> =>
    ipcRenderer.invoke('images:getSaved', dirPath),

  // ✅ 실시간 트렌드 알림 API
  startTrendMonitoring: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('trend:startMonitoring'),
  stopTrendMonitoring: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('trend:stopMonitoring'),
  getTrendStatus: (): Promise<{ isMonitoring: boolean; alertEnabled: boolean }> =>
    ipcRenderer.invoke('trend:getStatus'),
  setTrendAlertEnabled: (enabled: boolean): Promise<{ success: boolean; enabled: boolean }> =>
    ipcRenderer.invoke('trend:setAlertEnabled', enabled),
  getCurrentTrends: (): Promise<{ success: boolean; trends?: any[]; message?: string }> =>
    ipcRenderer.invoke('trend:getCurrentTrends'),
  setTrendInterval: (intervalMs: number): Promise<{ success: boolean; interval: number }> =>
    ipcRenderer.invoke('trend:setInterval', intervalMs),
  onTrendAlert: (callback: (alert: any) => void) => {
    const listener = (_event: unknown, alert: any) => callback(alert);
    ipcRenderer.on('trend:alert', listener);
    return () => ipcRenderer.removeListener('trend:alert', listener);
  },

  // ✅ 발행 후 성과 추적 API
  addPostToAnalytics: (url: string, title: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('analytics:addPost', url, title),
  startAnalyticsTracking: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('analytics:startTracking'),
  stopAnalyticsTracking: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('analytics:stopTracking'),
  getAnalyticsStatus: (): Promise<{ isTracking: boolean; postCount: number }> =>
    ipcRenderer.invoke('analytics:getStatus'),
  getAllTrackedPosts: (): Promise<{ success: boolean; posts?: any[]; message?: string }> =>
    ipcRenderer.invoke('analytics:getAllPosts'),
  getPostAnalytics: (): Promise<{ success: boolean; analytics?: any; message?: string }> =>
    ipcRenderer.invoke('analytics:getAnalytics'),
  updatePostMetrics: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('analytics:updateMetrics'),
  removeTrackedPost: (postId: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('analytics:removePost', postId),

  // ✅ 최적 시간 자동 예약 발행 API
  getOptimalPublishTimes: (count?: number, category?: string): Promise<{ success: boolean; times?: any[]; message?: string }> =>
    ipcRenderer.invoke('scheduler:getOptimalTimes', count, category),
  schedulePost: (title: string, keyword: string, scheduledAt: string): Promise<{ success: boolean; post?: any; message?: string }> =>
    ipcRenderer.invoke('scheduler:schedulePost', title, keyword, scheduledAt),
  scheduleAtOptimalTime: (title: string, keyword: string, category?: string): Promise<{ success: boolean; post?: any; message?: string }> =>
    ipcRenderer.invoke('scheduler:scheduleAtOptimal', title, keyword, category),
  cancelScheduledPost: (postId: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('scheduler:cancelSchedule', postId),
  getAllScheduledPosts: (): Promise<{ success: boolean; posts?: any[]; message?: string }> =>
    ipcRenderer.invoke('scheduler:getAllScheduled'),
  getPendingScheduledPosts: (): Promise<{ success: boolean; posts?: any[]; message?: string }> =>
    ipcRenderer.invoke('scheduler:getPending'),
  reschedulePost: (postId: string, newTime: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('schedule:reschedule', postId, newTime),
  retryScheduledPost: (postId: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('schedule:retry', postId),
  getSchedulerStats: (): Promise<{ success: boolean; stats?: any; message?: string }> =>
    ipcRenderer.invoke('scheduler:getStats'),
  cancelAllScheduled: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('scheduler:cancelAll'),

  // ✅ 키워드 경쟁도 분석 API
  analyzeKeyword: (keyword: string): Promise<{ success: boolean; analysis?: any; message?: string }> =>
    ipcRenderer.invoke('keyword:analyze', keyword),
  findBlueOceanKeywords: (baseKeyword: string, count?: number): Promise<{ success: boolean; keywords?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:findBlueOcean', baseKeyword, count),
  discoverBlueOceanKeywords: (count?: number): Promise<{ success: boolean; keywords?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:discoverBlueOcean', count),
  discoverGoldenKeywordsByCategory: (count?: number): Promise<{ success: boolean; categories?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:discoverGoldenByCategory', count),
  discoverGoldenKeywordsBySingleCategory: (categoryId: string, count?: number): Promise<{ success: boolean; category?: any; keywords?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:discoverGoldenBySingleCategory', categoryId, count),
  clearKeywordCache: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('keyword:clearCache'),

  // ✅ 베스트 상품 자동 수집 API
  getBestProductCategories: (platform?: string): Promise<{ success: boolean; categories?: any[] }> =>
    ipcRenderer.invoke('bestProduct:getCategories', platform),
  fetchCoupangBest: (categoryId?: string, maxCount?: number, useAdsPower?: boolean): Promise<any> =>
    ipcRenderer.invoke('bestProduct:fetchCoupang', categoryId, maxCount, useAdsPower),
  fetchNaverBest: (categoryId?: string, maxCount?: number, useAdsPower?: boolean): Promise<any> =>
    ipcRenderer.invoke('bestProduct:fetchNaver', categoryId, maxCount, useAdsPower),
  fetchAllBest: (categoryId?: string, maxCount?: number): Promise<any> =>
    ipcRenderer.invoke('bestProduct:fetchAll', categoryId, maxCount),
  clearBestProductCache: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('bestProduct:clearCache'),

  // ✅ 자동 내부링크 삽입 API (카테고리 지원)
  addPostToInternalLinks: (url: string, title: string, content?: string, category?: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('internalLink:addPost', url, title, content, category),
  findRelatedPosts: (title: string, content: string, maxResults?: number, categoryFilter?: string): Promise<{ success: boolean; links?: any[]; message?: string }> =>
    ipcRenderer.invoke('internalLink:findRelated', title, content, maxResults, categoryFilter),
  insertInternalLinks: (content: string, title: string, options?: any): Promise<{ success: boolean; result?: any; message?: string }> =>
    ipcRenderer.invoke('internalLink:insertLinks', content, title, options),
  getAllInternalLinkPosts: (): Promise<{ success: boolean; posts?: any[]; message?: string }> =>
    ipcRenderer.invoke('internalLink:getAllPosts'),
  getInternalLinkStats: (): Promise<{ success: boolean; stats?: any; message?: string }> =>
    ipcRenderer.invoke('internalLink:getStats'),
  // ✅ 카테고리별 글 조회 API (신규)
  getPostsByCategory: (category: string): Promise<{ success: boolean; posts?: any[]; message?: string }> =>
    ipcRenderer.invoke('internalLink:getPostsByCategory', category),
  getAllCategories: (): Promise<{ success: boolean; categories?: string[]; message?: string }> =>
    ipcRenderer.invoke('internalLink:getAllCategories'),
  updatePostCategory: (postId: string, category: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('internalLink:updatePostCategory', postId, category),
  // ✅ 기존 글 자동 카테고리 분류 API (신규)
  autoCategorizeAllPosts: (): Promise<{ success: boolean; updated?: number; total?: number; results?: any[]; message?: string }> =>
    ipcRenderer.invoke('internalLink:autoCategorize'),
  getUncategorizedPosts: (): Promise<{ success: boolean; posts?: any[]; message?: string }> =>
    ipcRenderer.invoke('internalLink:getUncategorized'),
  // ✅ 카테고리 정규화 API (영어/다른형식 → 표준 한글)
  normalizeAllCategories: (): Promise<{ success: boolean; updated?: number; total?: number; results?: any[]; message?: string }> =>
    ipcRenderer.invoke('internalLink:normalizeCategories'),

  // ✅ 썸네일 자동 생성 API
  generateThumbnailSvg: (title: string, options?: any, category?: string): Promise<{ success: boolean; svg?: string; message?: string }> =>
    ipcRenderer.invoke('thumbnail:generateSvg', title, options, category),
  getThumbnailStyles: (): Promise<{ success: boolean; styles?: string[]; message?: string }> =>
    ipcRenderer.invoke('thumbnail:getStyles'),
  getThumbnailCategories: (): Promise<{ success: boolean; categories?: string[]; message?: string }> =>
    ipcRenderer.invoke('thumbnail:getCategories'),
  // ✅ [2026-02-04] 수집 이미지에 텍스트 오버레이 적용 API
  createProductThumbnail: (
    imageUrl: string,
    text: string,
    options?: { position?: string; fontSize?: number; textColor?: string; opacity?: number }
  ): Promise<{ success: boolean; outputPath?: string; previewDataUrl?: string; message?: string }> =>
    ipcRenderer.invoke('thumbnail:createProductThumbnail', imageUrl, text, options),

  // ✅ 다중 블로그 관리 API
  addBlogAccount: (name: string, blogId: string, naverId?: string, naverPassword?: string, settings?: any): Promise<{ success: boolean; account?: any; message?: string }> =>
    ipcRenderer.invoke('account:add', name, blogId, naverId, naverPassword, settings),
  updateBlogAccount: (accountId: string, updates: any): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('account:update', accountId, updates),
  removeBlogAccount: (accountId: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('account:remove', accountId),
  setActiveBlogAccount: (accountId: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('account:setActive', accountId),
  getActiveBlogAccount: (): Promise<{ success: boolean; account?: any; message?: string }> =>
    ipcRenderer.invoke('account:getActive'),
  accountSafety: (accountId: string, action: string, version?: number, outcome?: string, token?: string, lookup?: string) =>
    ipcRenderer.invoke('account:safety', accountId, action, version, outcome, token, lookup),
  getAllBlogAccounts: (): Promise<{ success: boolean; accounts?: any[]; message?: string }> =>
    ipcRenderer.invoke('account:getAll'),
  // Generation-stop records (resume after a stop)
  generationStopList: (): Promise<{ success: boolean; records: any[] }> => ipcRenderer.invoke('generationStop:list'),
  generationStopSave: (record: unknown, options?: { notify?: boolean }): Promise<{ success: boolean; message?: string }> => ipcRenderer.invoke('generationStop:save', record, options),
  generationStopRemove: (id: string): Promise<{ success: boolean }> => ipcRenderer.invoke('generationStop:remove', id),
  generationStopNotify: (title: string, body: string): Promise<{ success: boolean }> => ipcRenderer.invoke('generationStop:notify', title, body),
  dailyPublishingRequest: (method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; body: Record<string, any> }> =>
    ipcRenderer.invoke('dailyPublishing:request', method, path, body),
  // 블로그별 초기 설정(2026-10-21)
  getBlogProfile: (accountId: string) => ipcRenderer.invoke('blogProfile:get', accountId),
  saveBlogProfile: (accountId: string, input: unknown, expectedVersion: number) => ipcRenderer.invoke('blogProfile:save', accountId, input, expectedVersion),
  exportBlogProfile: (accountId: string) => ipcRenderer.invoke('blogProfile:export', accountId),
  deleteBlogProfile: (accountId: string) => ipcRenderer.invoke('blogProfile:delete', accountId),
  importBlogPerformance: (accountId: string, fileName: string, csv: string) => ipcRenderer.invoke('blogPerformance:import', accountId, fileName, csv),
  getBlogPerformanceSummary: (accountId: string) => ipcRenderer.invoke('blogPerformance:summary', accountId),
  getBlogPerformancePending: (accountId: string) => ipcRenderer.invoke('blogPerformance:pending', accountId),
  addBlogPerformanceManual: (accountId: string, input: unknown) => ipcRenderer.invoke('blogPerformance:addManual', accountId, input),
  suggestBlogProfile: (accountId: string) => ipcRenderer.invoke('blogProfile:suggest', accountId),
  getNextBlogAccount: (): Promise<{ success: boolean; account?: any; message?: string }> =>
    ipcRenderer.invoke('account:getNext'),
  getBlogAccountStats: (accountId: string): Promise<{ success: boolean; stats?: any; message?: string }> =>
    ipcRenderer.invoke('account:getStats', accountId),
  getTotalBlogStats: (): Promise<{ success: boolean; stats?: any; message?: string }> =>
    ipcRenderer.invoke('account:getTotalStats'),
  toggleBlogAccount: (accountId: string): Promise<{ success: boolean; isActive?: boolean; message?: string }> =>
    ipcRenderer.invoke('account:toggle', accountId),
  recordBlogPublish: (accountId: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('account:recordPublish', accountId),
  getAccountCredentials: (accountId: string): Promise<{ success: boolean; credentials?: { naverId: string; naverPassword: string } | null; message?: string }> =>
    ipcRenderer.invoke('account:getCredentials', accountId),
  updateAccountCredentials: (accountId: string, naverId: string, naverPassword: string, clearPassword?: boolean): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('account:updateCredentials', accountId, naverId, naverPassword, clearPassword === true),
  updateAccountSettings: (accountId: string, settings: any): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('account:updateSettings', accountId, settings),
  getNextContentSource: (accountId: string): Promise<{ success: boolean; source?: { type: 'keyword' | 'url'; value: string } | null; message?: string }> =>
    ipcRenderer.invoke('account:getNextContentSource', accountId),
  // ✅ 이전글 목록 가져오기 API
  getRecentPosts: (blogId: string): Promise<{ success: boolean; posts?: Array<{ title: string; url: string; date?: string }>; message?: string }> =>
    ipcRenderer.invoke('blog:getRecentPosts', blogId),
  // ✅ 블로그 카테고리 분석 API
  fetchBlogCategories: (blogId: string): Promise<{ success: boolean; categories?: Array<{ id: string; name: string; postCount?: number }>; message?: string }> =>
    ipcRenderer.invoke('blog:fetchCategories', blogId),

  // ✅ 다중계정 동시발행 API
  multiAccountPublish: (accountIds: string[], options?: any): Promise<{ success: boolean; results?: any[]; summary?: { total: number; success: number; fail: number }; message?: string }> =>
    ipcRenderer.invoke('multiAccount:publish', accountIds, options),
  // ✅ 다중계정 발행 즉시 중지 API
  multiAccountCancel: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('multiAccount:cancel'),

  // ✅ AI 제목 A/B 테스트 API
  generateTitleCandidates: (keyword: string, category?: string, count?: number): Promise<{ success: boolean; result?: any; message?: string }> =>
    ipcRenderer.invoke('title:generateCandidates', keyword, category, count),
  evaluateTitle: (title: string, category?: string): Promise<{ success: boolean; evaluation?: any; message?: string }> =>
    ipcRenderer.invoke('title:evaluate', title, category),
  suggestTitleImprovements: (title: string): Promise<{ success: boolean; suggestions?: string[]; message?: string }> =>
    ipcRenderer.invoke('title:suggestImprovements', title),
  getTitleStyles: (): Promise<{ success: boolean; styles?: string[]; message?: string }> =>
    ipcRenderer.invoke('title:getStyles'),

  // ✅ 댓글 자동 답글 API
  addComment: (author: string, content: string, postUrl: string, postTitle: string): Promise<{ success: boolean; comment?: any; message?: string }> =>
    ipcRenderer.invoke('comment:add', author, content, postUrl, postTitle),
  generateCommentReply: (commentId: string, customAnswer?: string): Promise<{ success: boolean; reply?: string; message?: string }> =>
    ipcRenderer.invoke('comment:generateReply', commentId, customAnswer),
  markCommentReplied: (commentId: string, replyContent: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('comment:markReplied', commentId, replyContent),
  getPendingComments: (): Promise<{ success: boolean; comments?: any[]; message?: string }> =>
    ipcRenderer.invoke('comment:getPending'),
  getRepliedComments: (): Promise<{ success: boolean; comments?: any[]; message?: string }> =>
    ipcRenderer.invoke('comment:getReplied'),
  getCommentStats: (): Promise<{ success: boolean; stats?: any; message?: string }> =>
    ipcRenderer.invoke('comment:getStats'),
  generateBulkReplies: (): Promise<{ success: boolean; replies?: any[]; message?: string }> =>
    ipcRenderer.invoke('comment:generateBulk'),

  // ✅ 경쟁 블로그 분석 API
  analyzeCompetitors: (keyword: string): Promise<{ success: boolean; result?: any; message?: string }> =>
    ipcRenderer.invoke('competitor:analyze', keyword),
  analyzeCompetitorBlog: (blogId: string): Promise<{ success: boolean; result?: any; message?: string }> =>
    ipcRenderer.invoke('competitor:analyzeBlog', blogId),
  clearCompetitorCache: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('competitor:clearCache'),

  // ✅ AI 어시스턴트 API
  aiAssistantChat: (message: string): Promise<{ success: boolean; response?: string; actions?: any[]; suggestFollowUp?: string[]; error?: any }> =>
    ipcRenderer.invoke('aiAssistant:chat', message),
  aiAssistantGetWelcome: (): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke('aiAssistant:getWelcome'),
  aiAssistantClearChat: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('aiAssistant:clearChat'),
  aiAssistantRunAutoFix: (): Promise<{ success: boolean; fixResults?: any[]; message: string }> =>
    ipcRenderer.invoke('aiAssistant:runAutoFix'),

  // ✅ Admin PIN 검증 (환경변수 ADMIN_PIN)
  verifyAdminPin: (pin: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('admin:verifyPin', pin),

  // ✅ 비교표 이미지 생성 API
  generateComparisonTableImage: (options: {
    title?: string;
    products: Array<{
      name: string;
      price?: string;
      rating?: string;
      pros?: string[];
      cons?: string[];
      specs?: Record<string, string>;
      isRecommended?: boolean;
    }>;
    theme?: 'light' | 'dark' | 'gradient';
    accentColor?: string;
    width?: number;
    showRanking?: boolean;
  }): Promise<{ success: boolean; imagePath?: string; error?: string }> =>
    ipcRenderer.invoke('image:generateComparisonTable', options),

  // ✅ [2026-01-18] 커스텀 CTA 배너 생성 API
  generateCustomBanner: (options: {
    text: string;
    colorKey: string;
    sizeKey: string;
    animationKey: string;
    customImagePath?: string;
    customBgColor?: string;
  }): Promise<{ success: boolean; path?: string; message?: string }> =>
    ipcRenderer.invoke('image:generateCustomBanner', options),

  // ✅ [2026-01-19] 장단점 표 이미지 생성 API
  generateProsConsTable: (options: {
    productName: string;
    pros: string[];
    cons: string[];
  }): Promise<{ success: boolean; path?: string; message?: string }> =>
    ipcRenderer.invoke('image:generateProsConsTable', options),

  // ✅ [2026-01-24] 쇼핑커넥트 SEO 제목 생성 API
  // 네이버 자동완성 키워드를 활용하여 제품명에 세부 키워드 추가
  generateSeoTitle: (productName: string): Promise<{ success: boolean; title?: string; message?: string }> =>
    ipcRenderer.invoke('seo:generateTitle', productName),

  // ✅ [2026-02-08] 테스트 이미지 생성 API - engine, textOverlay 파라미터 추가
  generateTestImage: (options: { style: string; ratio: string; prompt: string; engine?: string; textOverlay?: { enabled: boolean; text: string } }): Promise<{ success: boolean; path?: string; previewDataUrl?: string; error?: string }> =>
    ipcRenderer.invoke('generate-test-image', options),

  // ✅ [2026-03-11] ADB IP 변경 API
  adbCheckDevice: (): Promise<{ connected: boolean; deviceId?: string; message: string }> =>
    ipcRenderer.invoke('adb:checkDevice'),
  adbChangeIp: (waitSeconds?: number): Promise<{ success: boolean; oldIp?: string; newIp?: string; message: string }> =>
    ipcRenderer.invoke('adb:changeIp', waitSeconds),
  adbGetCurrentIp: (): Promise<{ success: boolean; ip: string }> =>
    ipcRenderer.invoke('adb:getCurrentIp'),
  // ✅ [2026-03-11] ADB 자동 다운로드
  adbDownload: (): Promise<{ success: boolean; adbPath?: string; message: string }> =>
    ipcRenderer.invoke('adb:downloadAdb'),

  // ✅ [2026-03-13] AdsPower Local API
  adsPowerCheckStatus: (): Promise<{ running: boolean; message: string }> =>
    ipcRenderer.invoke('adspower:checkStatus'),
  adsPowerSetApiKey: (apiKey: string): Promise<{ success: boolean }> =>
    ipcRenderer.invoke('adspower:setApiKey', apiKey),
  adsPowerOpenBrowser: (profileId: string): Promise<{ success: boolean; ws?: string; message: string }> =>
    ipcRenderer.invoke('adspower:openBrowser', profileId),
  adsPowerCloseBrowser: (profileId: string): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke('adspower:closeBrowser', profileId),
  adsPowerListProfiles: (): Promise<{ success: boolean; profiles: any[]; message: string }> =>
    ipcRenderer.invoke('adspower:listProfiles'),
  adsPowerCreateProfile: (profileName: string): Promise<{ success: boolean; profileId?: string; serialNumber?: string; message: string }> =>
    ipcRenderer.invoke('adspower:createProfile', profileName),
  adsPowerDeleteProfile: (profileIds: string[]): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke('adspower:deleteProfile', profileIds),
  openExternalUrlDirect: (url: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('open-external-url', url),

  // ✅ [2026-03-13] AdsPower 토글 설정 → crawlerBrowser 전역 flag 동기화
  setAdsPowerEnabled: (enabled: boolean): Promise<{ success: boolean; enabled: boolean }> =>
    ipcRenderer.invoke('crawler:setAdsPowerEnabled', enabled),

  // ✅ [2026-03-17] 프록시(SmartProxy) 온/오프 토글
  setProxyEnabled: (enabled: boolean): Promise<{ success: boolean; enabled: boolean }> =>
    ipcRenderer.invoke('proxy:setEnabled', enabled),
  isProxyEnabled: (): Promise<{ enabled: boolean }> =>
    ipcRenderer.invoke('proxy:isEnabled'),
  getProxyStatus: (): Promise<{ enabled: boolean; configured: boolean; provider: string; endpoint: string }> =>
    ipcRenderer.invoke('proxy:getStatus'),
  // ✅ [v1.4.79] 사용자 수동 프록시 IP 저장/조회
  setManualProxy: (config: { host: string; port: number; username?: string; password?: string; scheme?: 'http' | 'https' | 'socks4' | 'socks5' } | null): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('proxy:setManual', config),
  getManualProxy: (): Promise<{ host: string; port: number; username?: string; password?: string } | null> =>
    ipcRenderer.invoke('proxy:getManual'),
  // ✅ [v1.4.79] 실전 검증 — 실제 프록시 경유 HTTP로 IP 우회 여부 확인
  verifyProxy: (config: { host: string; port: number; username?: string; password?: string }): Promise<{
    ok: boolean;
    myIp?: string;
    proxyIp?: string;
    matchesHost?: boolean;
    latencyMs?: number;
    message: string;
  }> =>
    ipcRenderer.invoke('proxy:verify', config),
  // ✅ [v1.4.79 P0-Gate] 발행 전 Chrome 실제 IP 확인 강제 게이트
  enforceProxyGate: (accountId: string, expectedHost?: string): Promise<{
    ok: boolean;
    actualIp?: string;
    expectedHost?: string;
    message: string;
  }> =>
    ipcRenderer.invoke('proxy:enforceGate', accountId, expectedHost),
  // ✅ [2026-03-27] 계정별 Sticky Session 프록시 자동 생성
  generateStickyProxy: (naverId: string): Promise<{ success: boolean; proxy?: { host: string; port: string; username: string; password: string }; message?: string }> =>
    ipcRenderer.invoke('proxy:generateSticky', naverId),
  // ✅ [2026-03-27] 전체 계정 일괄 Sticky Proxy 설정
  bulkSetupStickyProxy: (): Promise<{ success: boolean; message?: string; updated?: number; skipped?: number; total?: number }> =>
    ipcRenderer.invoke('proxy:bulkSetupSticky'),

  // ✅ [2026-03-16] ImageFX Google 로그인 사전 확인 API
  checkImageFxGoogleLogin: (): Promise<{ loggedIn: boolean; userName?: string; message: string }> =>
    ipcRenderer.invoke('imagefx:checkGoogleLogin'),
  // ✅ [SPEC-DROPSHOT-2026] 리더스 나노바나나 무제한 — 로그인 확인/로그인
  checkDropshotLogin: (): Promise<{ loggedIn: boolean; message: string; phase: string; ready: boolean; code?: string }> =>
    ipcRenderer.invoke('dropshot:check-login'),
  dropshotLogin: (): Promise<{ loggedIn: boolean; message: string; phase: string; ready: boolean; code?: string }> =>
    ipcRenderer.invoke('dropshot:login'),
  // [2026-10-10] 젠스파크 — 로그인 확인/로그인 창 (dropshot 과 같은 응답 모양)
  checkGensparkLogin: (): Promise<{ loggedIn: boolean; message: string; phase: string; ready: boolean; code?: string }> =>
    ipcRenderer.invoke('genspark:check-login'),
  openGensparkLogin: (): Promise<{ loggedIn: boolean; message: string; phase: string; ready: boolean; code?: string }> =>
    ipcRenderer.invoke('genspark:open-login'),
  // [2026-12-01] 인스타그램 세션 — 상태(읽기만) · 확인(숨긴 창) · 로그인 창 · 로그아웃(그 사이트 쿠키·저장소만)
  instagramStatus: (): Promise<{ state: string; checkedAt?: number; expiresAt?: number; busy: boolean }> =>
    ipcRenderer.invoke('instagram:status'),
  instagramCheck: (): Promise<{ state: string; message: string; checkedAt?: number; expiresAt?: number; code?: string }> =>
    ipcRenderer.invoke('instagram:check'),
  instagramOpenLogin: (): Promise<{ state: string; message: string; checkedAt?: number; expiresAt?: number; code?: string }> =>
    ipcRenderer.invoke('instagram:open-login'),
  instagramLogout: (): Promise<{ success: boolean; message: string }> =>
    ipcRenderer.invoke('instagram:logout'),
  // [2026-12-01] 로그인 연결 [로그아웃] — 그 엔진 전용 프로필의 그 사이트 쿠키·저장소만 지움
  dropshotLogout: (): Promise<{ success: boolean; message: string; code?: string }> =>
    ipcRenderer.invoke('dropshot:logout'),
  gensparkLogout: (): Promise<{ success: boolean; message: string; code?: string }> =>
    ipcRenderer.invoke('genspark:logout'),
  flowLogout: (): Promise<{ success: boolean; message: string; code?: string }> =>
    ipcRenderer.invoke('flow:logout'),
  // ✅ [v1.4.80] Flow 연결 테스트 (Nano Banana Pro)
  testFlowConnection: (): Promise<{ ok: boolean; message: string; userInfo?: { email?: string; name?: string } }> =>
    ipcRenderer.invoke('flow:testConnection'),

  // ImageFX 연결 테스트 — Flow와 별도 프로필. 세션 없으면 visible 브라우저 자동 표시
  checkFlowLogin: (): Promise<{ loggedIn: boolean; message: string; userInfo?: { email?: string; name?: string } }> =>
    ipcRenderer.invoke('flow:check-login'),
  flowLogin: (): Promise<{ loggedIn: boolean; message: string; userInfo?: { email?: string; name?: string } }> =>
    ipcRenderer.invoke('flow:login'),
  testImageFxConnection: (): Promise<{ ok: boolean; message: string; userInfo?: { email?: string; name?: string } }> =>
    ipcRenderer.invoke('imagefx:testConnection'),

  // ✅ [2026-03-16] ImageFX Google 계정 변경 API
  switchImageFxGoogleAccount: (): Promise<{ success: boolean; userName?: string; message: string }> =>
    ipcRenderer.invoke('imagefx:switchGoogleAccount'),

  // ✅ [v1.4.98] 스타일 미리보기 IPC — 모달 스타일 선택 UI용
  generateStylePreview: (options: { style: string; engine?: string }): Promise<{ success: boolean; path?: string; error?: string }> =>
    ipcRenderer.invoke('style-preview:generate', options),
  getStylePreviewCache: (): Promise<{ success: boolean; cache: Record<string, string> }> =>
    ipcRenderer.invoke('style-preview:getCache'),

  // SPEC-IMAGE-NARRATIVE-2026 Phase 4: Vision infer-and-write bridge
  // Sends base64 image payloads to main process and receives StructuredContent + imageMap.
  inferAndWrite: (payload: {
    images: Array<{ imageId: string; imageBase64: string; mimeType: string }>;
    provider?: string;
    mode?: string;
    targetChars?: number;
    toneStyle?: string;
    context?: unknown;
    plan?: unknown;
    reviewEdits?: unknown;
    manualTitle?: string;
    planOnly?: boolean;
    businessInfo?: unknown;
    searchWord?: string;
    /** The photo order and the thumbnail the person set on the screen. */
    arrange?: { keepOrder?: boolean; coverId?: string };
    requestId?: string;
  }): Promise<{ success: boolean; cancelled?: boolean; plan?: any; content?: any; imageMap?: Record<string, any[]>; cover?: string | null; message?: string }> =>
    ipcRenderer.invoke('vision:infer-and-write', payload),
  // Stop button for photo-mode inference — aborts the matching infer-and-write run.
  cancelInferAndWrite: (payload?: { requestId?: string; reason?: string }): Promise<{ success: boolean; aborted: number }> =>
    ipcRenderer.invoke('vision:cancel-infer-and-write', payload),

});

// ✅ electronAPI로도 동일한 API 노출 (renderer.ts 호환성)
contextBridge.exposeInMainWorld('electronAPI', {
  // [v2.11.135] 사진 모드 HEIC → JPEG 변환 + EXIF 추출 (imageNarrativeUpload.ts)
  convertHeic: (payload: { base64: string }): Promise<{ success: boolean; base64?: string; message?: string }> =>
    ipcRenderer.invoke('image-narrative:convert-heic', payload),
  extractExif: (payload: { base64: string; mimeType?: string }): Promise<Record<string, unknown>> =>
    ipcRenderer.invoke('image-narrative:extract-exif', payload),

  // 키워드 경쟁도 분석 API
  analyzeKeyword: (keyword: string): Promise<{ success: boolean; analysis?: any; message?: string }> =>
    ipcRenderer.invoke('keyword:analyze', keyword),
  findBlueOceanKeywords: (baseKeyword: string, count?: number): Promise<{ success: boolean; keywords?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:findBlueOcean', baseKeyword, count),
  discoverBlueOceanKeywords: (count?: number): Promise<{ success: boolean; keywords?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:discoverBlueOcean', count),
  discoverGoldenKeywordsByCategory: (count?: number): Promise<{ success: boolean; categories?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:discoverGoldenByCategory', count),
  discoverGoldenKeywordsBySingleCategory: (categoryId: string, count?: number): Promise<{ success: boolean; category?: any; keywords?: any[]; message?: string }> =>
    ipcRenderer.invoke('keyword:discoverGoldenBySingleCategory', categoryId, count),
  clearKeywordCache: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('keyword:clearCache'),

  // 베스트 상품 자동 수집 API
  getBestProductCategories: (platform?: string): Promise<{ success: boolean; categories?: any[] }> =>
    ipcRenderer.invoke('bestProduct:getCategories', platform),
  fetchCoupangBest: (categoryId?: string, maxCount?: number): Promise<any> =>
    ipcRenderer.invoke('bestProduct:fetchCoupang', categoryId, maxCount),
  fetchNaverBest: (categoryId?: string, maxCount?: number): Promise<any> =>
    ipcRenderer.invoke('bestProduct:fetchNaver', categoryId, maxCount),
  fetchAllBest: (categoryId?: string, maxCount?: number): Promise<any> =>
    ipcRenderer.invoke('bestProduct:fetchAll', categoryId, maxCount),
  clearBestProductCache: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('bestProduct:clearCache'),

  // 경쟁 블로그 분석 API
  analyzeCompetitors: (keyword: string): Promise<{ success: boolean; result?: any; message?: string }> =>
    ipcRenderer.invoke('competitor:analyze', keyword),
  analyzeCompetitorBlog: (blogId: string): Promise<{ success: boolean; result?: any; message?: string }> =>
    ipcRenderer.invoke('competitor:analyzeBlog', blogId),
  clearCompetitorCache: (): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('competitor:clearCache'),

  // AI 제목 A/B 테스트 API
  generateTitleCandidates: (keyword: string, category?: string, count?: number): Promise<{ success: boolean; result?: any; message?: string }> =>
    ipcRenderer.invoke('title:generateCandidates', keyword, category, count),
  evaluateTitle: (title: string, category?: string): Promise<{ success: boolean; evaluation?: any; message?: string }> =>
    ipcRenderer.invoke('title:evaluate', title, category),
  suggestTitleImprovements: (title: string): Promise<{ success: boolean; suggestions?: any; message?: string }> =>
    ipcRenderer.invoke('title:suggestImprovements', title),
  getTitleStyles: (): Promise<{ success: boolean; styles?: string[]; message?: string }> =>
    ipcRenderer.invoke('title:getStyles'),

  // 성과 추적 API
  addPostToTrack: (url: string): Promise<{ success: boolean; message?: string }> =>
    ipcRenderer.invoke('analytics:addPost', url),
  getAllTrackedPosts: (): Promise<{ success: boolean; posts?: any[]; message?: string }> =>
    ipcRenderer.invoke('analytics:getAllPosts'),


  // ✅ [2026-02-08] 테스트 이미지 생성 API - engine, textOverlay 파라미터 추가
  generateTestImage: (options: { style: string; ratio: string; prompt: string; engine?: string; textOverlay?: { enabled: boolean; text: string } }): Promise<{ success: boolean; path?: string; previewDataUrl?: string; error?: string }> =>
    ipcRenderer.invoke('generate-test-image', options),

  // [SPEC-IMAGE-MODEL-001 Phase 1] blob store IPC — main process manages bytes, renderer uses blob-ids only.
  blobs: {
    read: (blobId: string) =>
      ipcRenderer.invoke('blob:read', blobId),
    has: (blobId: string) =>
      ipcRenderer.invoke('blob:has', blobId),
    hasMany: (blobIds: string[]) =>
      ipcRenderer.invoke('blob:hasMany', blobIds),
    write: (bytes: Uint8Array, meta: { mimeType: string; width: number; height: number }) =>
      ipcRenderer.invoke('blob:write', bytes, meta),
    materializeTempFile: (blobId: string) =>
      ipcRenderer.invoke('blob:materializeTempFile', blobId),
  },

  // [SPEC-IMAGE-MODEL-001 Phase 6] migration IPC — dry-run, apply, restore
  migration: {
    imageModelV1: {
      dryRun: (input: { posts: any[] }) =>
        ipcRenderer.invoke('migration:imageModelV1:dryRun', input),
      apply: (input: { posts: any[] }) =>
        ipcRenderer.invoke('migration:imageModelV1:apply', input),
      restore: (backupPath: string) =>
        ipcRenderer.invoke('migration:imageModelV1:restore', backupPath),
    },
  },

  // ✅ [SPEC-IMAGE-RECOVERY-001] 차단형 모달 사용자 선택 결과 송신
  send: (channel: string, payload: unknown) => {
    const ALLOWED_SEND: readonly string[] = ['recovery:user-choice'];
    if (!ALLOWED_SEND.includes(channel)) {
      console.warn(`[preload] 차단된 send 채널: "${channel}"`);
      return;
    }
    ipcRenderer.send(channel, payload);
  },
});

type LicenseInfo = {
  licenseCode?: string; // 코드 방식일 때만 사용
  deviceId: string;
  verifiedAt: string;
  expiresAt?: string;
  isValid: boolean;
  licenseType?: 'trial' | 'standard' | 'premium';
  maxDevices?: number;
  authMethod?: 'code' | 'credentials'; // 인증 방식
  userId?: string; // 아이디/비밀번호 방식일 때 사용
};

