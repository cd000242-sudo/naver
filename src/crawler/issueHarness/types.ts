// src/crawler/issueHarness/types.ts
// Issue endgame image collection harness — shared types.
// Isolated from shopping/full-auto image pipelines by design (regression safety).

export type EditorialImageRole = 'portrait' | 'group' | 'primary-material' | 'daily-life' | 'recording' | 'performance';
export type EditorialEvidenceLevel = 'direct' | 'context' | 'portrait';

/** Per-heading query variants produced by the AI fanout step. */
export interface HeadingQuerySet {
  heading: string;
  /** Korean base query: subject + issue core words */
  koreanQuery: string;
  /** English query (romanized names) for overseas sources */
  englishQuery: string;
  /** Fandom-style query (e.g. "인물명 직찍") — main supply of clean fan photos */
  fandomQuery: string;
  /** Event/venue query (e.g. "시상식명 2026") — scene photos without the name */
  eventQuery: string;
  /** Wide fallback query when everything else returns nothing */
  broaderQuery: string;
  /**
   * AI-recommended image count for this heading (1~3). Default 1 — only
   * raised when the body clearly covers multiple scenes/steps/comparisons.
   */
  recommendedImages?: number;
  preferredRoles?: EditorialImageRole[];
  requiredRoles?: EditorialImageRole[];
  focusedQuery?: string;
  /** [2026-12-16] The one scene this paragraph needs ("who · doing what · where"), from the body's facts only. Unset when the model gave none (never made up). */
  sceneNeed?: string;
  /** [2026-12-17] Entity subject only. Set when this heading is about ANOTHER subject than the post's (another place / body): its queries, repair queries and clip-title check use this name. Unset → the main subject, as before. */
  sectionSubject?: string;
}

/** Result of the AI body analysis + query fanout. */
/**
 * [2026-09-17 사장님 라이브] 양수진(마담 논란) 글에 치어리더·아이돌 사진이 붙었다. 주체가 얼굴이
 * 알려진 공인이 아니면 "이름 + 직찍" 검색은 동명이인 연예인을 데려오고, 비전 판정도 그 사람을
 * 본인으로 오인한다. 주체 유형을 플랜에서 받아 검색어와 판정 규칙을 갈아 끼운다.
 * [2026-12-17] 'entity' = the subject is not a person or a team (a place, a public body, a company, a policy):
 * stricter clip choice, no Instagram account search, earlier give-up on repairs (entitySubject.ts).
 */
export type IssueSubjectType = 'celebrity' | 'public-figure' | 'private' | 'entity' | 'unknown';

export interface IssueQueryPlan {
  /** 주체 유형 — AI 플랜이 채운다. 휴리스틱 폴백은 'unknown'. */
  subjectType?: IssueSubjectType;
  /** Core subject (person/team) extracted from title+body */
  mainSubject: string;
  /** Romanized subject for overseas searches ("손흥민" → "Son Heung-min") */
  romanizedSubject: string;
  /**
   * [2026-08-17] 글 전체가 다루는 사건 요약 (1~2문장, 고유명사 포함).
   * 예: "배우 한다감이 시험관 시술로 임신에 성공했고, 미운 우리 새끼 방송에서
   * 남편이 눈물을 보인 장면이 화제". 검색어 생성과 Vision 관련성 판정의 기준 —
   * 소제목 문구만 보면 후킹 표현에 끌려 무관한 이미지가 들어온다(실측).
   */
  contextSummary: string;
  /** 사건의 무대가 되는 프로그램·행사 고유명사 (예: "미운 우리 새끼"). 없으면 '' */
  programName: string;
  querySets: HeadingQuerySet[];
  /** true when Gemini produced the plan, false when heuristics fallback was used */
  aiGenerated: boolean;
  /** Why the heading-text fallback ran (engine unusable / call failed); unset when the model answered. */
  fallbackReason?: string;
  /** [2026-12-25] Entity subject only: public pages that explain the post, captured before any photo search (officialPages.ts). */
  officialPages?: string[];
  officialQueries?: string[];
  /** [2026-12-28] The short words that find other posts about this very story (storyQuery.ts); left out when the model gave none. */
  storyQuery?: string;
}

/** One candidate image found by any source adapter. */
export interface IssueCandidateImage {
  url: string;
  thumbnailUrl?: string;
  sourceName: string;
  query: string;
  width?: number;
  height?: number;
  /*
   * [2026-09-12] 캡션·출처 페이지 제목. 예전에는 버렸다 — 그래놓고 "이 사진이 이 글과
   * 맞는가" 를 Vision API 로 다시 샀다. 네이버 이미지 API 는 항목마다 title 을 주고,
   * 그 값은 원문 캡션에 가깝다. 텍스트로 알 수 있는 것을 그림으로 되사지 않는다.
   */
  caption?: string;
  /** Raw extraction provenance, not a claim that the photo fulfills an editorial role. */
  articlePhotoKind?: 'body' | 'og';
  /** This photo's own alt/caption text; excludes the article headline. */
  photoCaption?: string;
  /** 이미지가 실린 문서 주소(있으면). 도메인·경로도 약한 신호가 된다. */
  pageUrl?: string;
  /** Ready-made source line placed under the photo (e.g. "사진 : JTBC 아는 형님" for a captured broadcast scene). */
  credit?: string;
  /** Verified section suitability and visual quality, when the selected checker supplied scores. */
  relevanceScore?: number;
  qualityScore?: number;
  verifiedRoles?: EditorialImageRole[];
  evidenceLevel?: EditorialEvidenceLevel;
  /** Placed although it carries a watermark / text overlay, because the heading had no clean photo (the source line names where it came from). */
  creditedFallback?: boolean;
  /** [2026-12-16] Placed as a plain portrait because no photo showed the heading's needed scene (sceneNeed). Display only. */
  portraitSubstitute?: boolean;
  /** Explicit source publication metadata, never an inferred photo capture date. */
  sourcePublishedAt?: string;
  publicationDateSource?: 'news-api' | 'article-meta' | 'instagram-post';
  sceneOrigin?: { videoId: string; videoUrl: string; second: number; channelName: string; videoTitle: string };
}

/** Common interface every source adapter implements. */
export interface IssueSourceAdapter {
  name: string;
  /** True only when the existing session can search without interactive login or another model request. */
  canPrepareNext?(): boolean;
  search(query: string, maxImages: number, context?: { heading?: string }): Promise<IssueCandidateImage[]>;
  /** Releases what the source keeps for the whole run (the scene source's browser); the collector calls it at the end. */
  dispose?(): Promise<void>;
}

/** Input for one heading: title plus the body paragraph under it. */
export interface IssueHeadingInput {
  title: string;
  body?: string;
}

export interface IssueCollectPayload {
  title: string;
  headings: IssueHeadingInput[];
  mainKeyword?: string;
  /** 서론/도입부 — 사건 맥락이 가장 진하게 담긴 부분이라 별도로 전달한다. */
  intro?: string;
  /** [2026-11-03] The whole article body - read by the plan model when the headings carry no paragraphs of their own. */
  articleBody?: string;
}

/** Real-time progress event emitted while the harness runs. */
export interface IssueProgressInfo {
  /** 0~100 overall progress */
  percent: number;
  /** Human-readable Korean status line for the progress modal */
  message: string;
}

/**
 * Narrows one collection run (2026-11-03 "관련 사진 찾기"): only the named source adapters run and a candidate must
 * pass `candidateFilter` before it enters the funnel. Without a scope every source runs, as before.
 */
export interface IssueHarnessScope {
  allowedSources?: readonly string[];
  candidateFilter?: (candidate: IssueCandidateImage) => boolean;
}

export interface IssueHarnessOptions {
  /** Interactive AI collection: keep pursuing empty sections with scored alternatives. */
  pursueSectionPhotos?: boolean;
  /** Defer browser-only fallback sources until targeted queries have run. */
  quickSourcePass?: boolean;
  sceneResearch?: ReturnType<typeof import('./sceneResearch.js').createSceneResearch>;
  scenePhotos?: IssueCandidateImage[];
  inspectedSceneUrls?: Set<string>;
  /** How many images to place per heading (default 1) */
  perHeadingTarget?: number;
  /** Hard cap of candidates kept per heading (default 60) */
  maxCandidatesPerHeading?: number;
  /**
   * 검색어 플랜(텍스트) 호출자 — 고른 글생성 엔진으로 배선된다(textRoute.ts).
   * 없으면 휴리스틱 플랜으로 내려간다(무료).
   */
  planCaller?: import('./textRoute.js').IssuePlanCaller;
  /** 플랜을 만든 엔진 이름 — 로그·화면 표기용. */
  planEngineLabel?: string;
  /** [2026-11-03] Caller-visible notices (for example the plan-fallback warning) - display only. */
  log?: (message: string) => void;
  /**
   * Vision 게이트 경로 — 사용자가 고른 글생성 엔진을 따라간다(visionRoute.ts).
   * null/미지정이면 Vision 을 아예 돌리지 않고 무료 캡션 게이트만 쓴다.
   */
  visionRoute?: import('./visionRoute.js').IssueVisionRoute | null;
  /** Shared across initial collection and bounded repair; inspected is cumulative. */
  visionBudget?: import('./visionGate.js').VisionGateBudget;
  /** Per-invocation inspection allowance within the unchanged shared budget. */
  visionInspectionLimit?: number;
  /** Attempted downloads, including failures, shared per heading across runs. */
  attemptedUrlsByHeading?: Map<string, Set<string>>;
  /** [2026-12-05] Photos rejected ONLY for a watermark / overlay, per heading, shared across runs; the caller applies them once at the end (creditedFallback.ts). */
  creditedFallbackSink?: import('./creditedFallback.js').CreditedFallbackSink;
  /** Called at each pipeline stage — wired to the renderer progress modal. */
  onProgress?: (info: IssueProgressInfo) => void;
  /** Optional narrowing of sources and candidates; the daily post and the issue tab leave it out. */
  scope?: IssueHarnessScope;
  /**
   * [2026-11-29] Capture scenes of broadcasters' own YouTube clips first (youtube-scene source). Callers pass the
   * owner's setting (config.youtubeSceneCapture, on unless turned off); left out it stays off (no browser).
   */
  youtubeSceneCapture?: boolean;
  /** External collection-session owner disposes this shared source. */
  youtubeSceneSession?: import('./sources/youtubeSceneSource.js').YoutubeSceneSourceSession;
  /**
   * [2026-12-01] Photos from the people's own Instagram posts through the saved sub-account session (instagram source).
   * Callers pass config.instagramPhotoCapture (on unless turned off); left out it stays off (no browser).
   */
  instagramPhotoCapture?: boolean;
  instagramSourceSession?: import('./sources/instagramSource.js').InstagramSourceSession;
  onInstagramLoginRequired?: () => Promise<boolean>;
  /** [2026-12-25] Epoch ms after which no further repair round starts (the round that is running finishes). */
  softStopAt?: number;
  /** Stops the run when it is cancelled: scene captures between moments, the collector before the next source and heading. */
  signal?: AbortSignal;
  /** [2026-12-16] What the owner watches of the scene captures: a visible browser window and each kept scene. Left out: hidden. */
  sceneCaptureView?: import('./sceneCaptureView.js').SceneCaptureView;
  /** [2026-12-16] The photos just placed under a heading, with their bytes (display only: the progress window's "가져온 사진"). */
  onPhotosPlaced?: (heading: string, photos: readonly import('./candidateFetcher.js').FetchedCandidate[]) => void;
  /** [2026-12-01] A search plan made earlier (the second, widened run reuses the first run's plan instead of asking the model again). */
  plan?: IssueQueryPlan;
  /** [2026-12-01] Post-wide list of placed photos, shared across runs so a widened run cannot place the same photo twice. */
  phashRegistry?: import('./funnel.js').PhashRegistry;
}

export interface IssueHarnessStats {
  totalCandidates: number;
  afterFilter: number;
  perSource: Record<string, number>;
  aiPlanUsed: boolean;
  /** 플랜을 만든 엔진 이름. 휴리스틱이면 비어 있다. */
  planEngine?: string;
  /** Why the search plan fell back to heading text (unset when the model's plan was used). */
  planFallbackReason?: string;
  /** R3 funnel stats */
  visionUsed?: boolean;
  /** 실제로 판정한 벤더 라벨 — 어디로 청구됐는지 화면에 그대로 보여 준다. */
  visionVendor?: string;
  /** 구독 CLI라 API 과금이 0인가. */
  visionFree?: boolean;
  visionInspected?: number;
  cleanTotal?: number;
  perceptualDuplicates?: number;
  /** 무료 워터마크·로고 픽셀 검사로 제외된 후보 수. */
  watermarkRejected?: number;
  /** Headings filled with a credited, watermarked photo because no clean one existed (set only when above 0). */
  creditedFallbacks?: number;
}

export interface IssueHarnessResult {
  /** heading → placed image URLs (top pick first) */
  images: Record<string, string[]>;
  /** heading → all surviving candidates (renderer saves them to disk) */
  candidates: Record<string, IssueCandidateImage[]>;
  stats: IssueHarnessStats;
}
