// [2026-11-03] Leonardo AI / DeepInfra / Prodia removed from the provider list (retired values are rejected by assertProvider).
// ✅ [2026-03-15] ImageFX 프로바이더 추가 (메인 무료 이미지 생성)
// ✅ [v1.4.80] 'flow' 추가 — Google Labs Flow (Nano Banana Pro 무료 쿼터 엔진)
// ✅ [v2.10.335] 나노바나나 3종 분리 — 'nano-banana'(2.5)/'nano-banana-2'(3.1)/'nano-banana-pro'(3-pro)
//   각각 별개 모델로 라우팅. v2.7.28의 통합 정규화는 제거됨.
// [2026-10-10] 'genspark' 추가 — 젠스파크 UI 자동화 엔진
// ✅ [v2.11.7] 'dropshot' 추가 — 리더스 나노바나나 무제한 (UI 자동화 엔진)
// [2026-11-03] 'collect-photos' 추가 — 관련 사진 찾기 (생성 아님: 뉴스·기사 실사진 수집, 저작권 동의 필요)
// [2026-11-03] 'codex-image' 추가 — Codex 구독 이미지 (ChatGPT 구독의 이미지 생성 도구, API 과금 없음)
// [2026-11-17] 'gemini-cli-image' 추가 — Gemini 구독 이미지 (Gemini CLI 의 이미지 생성 도구, API 과금 없음)
export type ImageProvider = 'naver' | 'loremflickr' | 'picsum' | 'placeholder' | 'nano-banana' | 'nano-banana-2' | 'nano-banana-pro' | 'nano-banana-pro-fallback' | 'imagen-4-fallback' | 'gemini-2.5-flash-fallback' | 'gemini-3.1-flash-lite-image-fallback' | 'gemini-3.1-flash-image-fallback' | 'gemini-3-pro-image-fallback' | 'gemini-3.1-flash-image-preview-fallback' | 'gemini-3-pro-image-preview-fallback' | 'imagen-4.0-generate-001-fallback' | 'gemini-2.5-flash-image-fallback' | 'openai-image' | 'dall-e-3' | 'collected-image' | 'collected-image-with-text' | 'imagefx' | 'flow' | 'dropshot' | 'genspark' | 'local-folder' | 'collect-photos' | 'codex-image' | 'gemini-cli-image' | 'muse-web-image';

export type ImageFallbackPolicy = 'engine-only' | 'ask' | 'guarantee';

export const IMAGE_FALLBACK_POLICIES: ImageFallbackPolicy[] = ['engine-only', 'ask', 'guarantee'];

export function normalizeImageFallbackPolicy(value: unknown): ImageFallbackPolicy {
  return IMAGE_FALLBACK_POLICIES.includes(value as ImageFallbackPolicy)
    ? value as ImageFallbackPolicy
    : 'engine-only';
}

export interface ImageRequestItem {
  heading: string;
  prompt: string;
  /** Exact article-level anchors used to prevent generic section imagery. */
  articleTitle?: string;
  globalSubject?: string;
  articleContext?: string;
  sectionContent?: string;
  /** The scene the writer marked for this heading (content/photoNotes.ts). Only the real-photo search reads it. */
  photoHint?: string;
  englishPrompt?: string; // 영어 프롬프트 (선택사항)
  /** Shared context wrapping 이전의 영어 장면 힌트. 영어 전용 엔진에서 문맥을 보존한다. */
  sourceEnglishPrompt?: string;
  /*
   * [2026-09-01] 다양성 힌트에 쓸 소제목 순번.
   *
   * 생성기는 `for (let i = 0; i < items.length; i++)` 의 i 로 각도 · 조명 · 색을 돌리는데,
   * 호출자가 이미지를 한 장씩 넘기면 i 가 언제나 0 이라 0번 힌트(bird-eye view)만 나온다.
   * 사장님 실측 "왜 전부 다 위에서 내려다보는 전신샷만 나오니?" 의 원인이 이것이다.
   * 없으면 생성기가 기존대로 루프 인덱스를 쓴다.
   */
  diversityIndex?: number;
  isThumbnail?: boolean; // ✅ 썸네일 여부 (첫 번째 소제목만 true)
  allowText?: boolean; // ✅ 상세페이지/인포그래픽 등 텍스트 포함 허용
  category?: string; // ✅ 카테고리 (이미지 스타일 결정용)
  referenceImagePath?: string; // 로컬 참조 이미지 경로
  referenceImageUrl?: string; // 원격 참조 이미지 URL
  referenceImageList?: string[]; // URL reference list for UI-based img2img engines
  visualQueries?: string[]; // ✅ AI가 생성한 시각적 검색 키워드 (사람 같은 수집용)
  /**
   * [SPEC-NAVER-IMAGE-2026] Section role chosen by the set-level planner. Only set for engines that
   * switch off their own camera/colour rotation for it (director/roleDirectives.engineHonorsVisualRole).
   */
  visualRole?: string;
  /** [SPEC-NAVER-IMAGE-2026] Cover brief lines for a thumbnail item (director/thumbnailStrategy). */
  coverDirection?: string[];
  /** [SPEC-NAVER-IMAGE-2026 V1 §9] Exact short phrase a text-drawing engine renders on the thumbnail. */
  thumbnailText?: string;
  /**
   * [2026-10-08 사장님] Set only on the thumbnail director's cover: 'poster' = the engine draws the whole
   * title as a poster (thumbnailText is the title), 'photo' = a text-free cover. Either way the cover
   * gets the natural photo look instead of the random camera rotation. The image studio and manual
   * tools never set it, so their own prompts stay as they were.
   */
  coverStyle?: 'poster' | 'photo';
  /** [2026-10-08] Heading drawn verbatim on this section image (generateImages sets it; "소제목 글자 넣기"). */
  headingText?: string;
  /** [2026-10-20] Image look for this item ('stock' = Orbit look, default from config; generateImages sets it). */
  imageLook?: 'stock' | 'editorial';
  /**
   * [2026-11-07] Make this section image an animated GIF (GPT Image 2.6 only; image/animatedGifPolicy decides).
   * Thumbnails stay still images whatever this says.
   */
  animatedGif?: boolean;
}

/**
 * [SPEC-NAVER-IMAGE-2026] Renderer hints for the thumbnail director (director/thumbnailDirectorGate).
 * Its presence is the opt-in: only article-thumbnail requests carry it. Requests without it (manual
 * thumbnail tools, the image studio) pass through untouched.
 */
export interface ThumbnailDirectorRequest {
  /** The prompt is the user's own (regeneration or a saved manual prompt) — never replace it with the title. */
  keepPrompt?: boolean;
  /** One sentence the title, thumbnail and intro must all say (click reason); falls back to the title. */
  cardPromise?: string;
  /** Photos already placed in this post, sent only while the thumbnail slot is empty. */
  realImages?: Array<{
    filePath?: string;
    provider?: string;
    source?: string;
    isCollected?: boolean;
    aiGenerated?: boolean;
    heading?: string;
  }>;
  /** A number card may be baked in — only where the no-overlay flag survives to publish. */
  allowBakedText?: boolean;
  /** 'auto' | 'include' | 'exclude' (image tab only; other flows keep their own checkbox). */
  textMode?: string;
}

export interface GenerateImagesOptions {
  provider: ImageProvider;
  /** Exact model selected in the UI when a provider exposes multiple models. */
  imageModel?: string;
  items: ImageRequestItem[];
  styleHint?: string;
  postTitle?: string;
  /** Optional article-level context inherited by every image item. */
  articleTitle?: string;
  globalSubject?: string;
  articleContext?: string;
  postId?: string; // ✅ 글 ID (폴더 구조용)
  regenerate?: boolean; // ✅ 재생성 모드 (다른 이미지 선택)
  sourceUrl?: string; // ✅ 크롤링한 원본 URL (이미지 수집용)
  articleUrl?: string; // ✅ 뉴스 기사 URL (이미지 수집용)
  isFullAuto?: boolean; // ✅ 풀오토 모드 (100% 성공률 보장)
  referenceImagePath?: string; // ✅ 전역 참조 이미지 경로 (모든 이미지에 공통 적용)
  isShoppingConnect?: boolean; // ✅ 쇼핑커넥트 모드 여부
  /** [2026-12-28] "관련 사진 찾기" only: every image slot of one article is in this request, so the full collection job runs. */
  collectWholeArticle?: boolean;
  /**
   * [2026-11-15] "관련 사진 찾기" only: how the found photos are checked on a re-run the owner chose after the check
   * engine stopped. Absent = follow the text engine (unchanged). Other engines ignore it.
   */
  photoCheckMode?: import('../crawler/issueHarness/photoCheckMode.js').PhotoCheckMode;
  /** One explicitly confirmed, interactive retry. Never saved in settings. */
  paidClaudePhotoRetry?: boolean;
  /**
   * [2026-11-11] Codex subscription image only: the user's own reference photos (max 3), each marked person or product.
   * Paths must sit inside an app-managed image folder (same rule as the shopping reference). When present they are the
   * only references — the shopping representative photo is not mixed in. Other engines ignore it.
   */
  userReferenceImages?: Array<{ path: string; role: 'person' | 'product' }>;
  collectedImages?: string[]; // ✅ 수집된 이미지 URL 목록
  crawledImages?: string[]; // ✅ [2026-01-28] 크롤링에서 수집된 이미지 URL (img2img 참조용)
  stopCheck?: () => boolean; // ✅ [100점 수정] 중지 여부 확인 콜백
  thumbnailTextInclude?: boolean; // ✅ [2026-01-28] 1번 이미지에 텍스트 포함 여부
  /**
   * [2026-10-08] Set by the article publish paths (renderer generateImagesWithCostSafety, main auto path):
   * these items are the post's section images, so "소제목 글자 넣기" may draw their heading. The image
   * studio and other tools never set it.
   */
  articleSectionImages?: boolean;
  /**
   * [2026-10-10] Genspark publish "prefetch" only: return the images that finished even when some items failed,
   * so the caller regenerates just the missing slots (no re-generating — or double charging — the ones that worked).
   */
  allowPartialResults?: boolean;
  category?: string; // ✅ [2026-02-12] 전체 배치의 카테고리 (items에 개별 category 없을 때 폴백)
  isContinuousMode?: boolean;
  isMultiAccount?: boolean;
  forceSequential?: boolean;
  /**
   * 선택 엔진 실패/부적합 시 동작.
   * - engine-only: 선택 엔진만 사용, 자동 대체 금지
   * - ask: 선택 엔진 우선, 대체가 필요하면 renderer에서 사용자 확인
   * - guarantee: 결과 보장 우선, 허용된 대체 경로 자동 사용
   */
  imageFallbackPolicy?: ImageFallbackPolicy;
  /**
   * [SPEC-NAVER-IMAGE-2026] The article's full section heading list. Lets a one-item call get the
   * same visual role it would get inside a batch (director/sectionRoleAssignment).
   */
  sectionPlanHeadings?: string[];
  /** [SPEC-NAVER-IMAGE-2026] Thumbnail candidates + judge (lone thumbnail calls only). */
  thumbnailDirector?: ThumbnailDirectorRequest;
  /**
   * [NAVER FULL AUTO] The homefeed image strategy wants every generated image of this call N x N
   * (800). main runs the call inside image/squareImageTarget so every engine's saved file matches.
   */
  targetSquareSize?: number;
  /**
   * [2026-12-02 v2.11.420] Homefeed body calls want every generated image this frame (800x1067, portrait 3:4).
   * main ignores it for a call that carries a thumbnail item (image/squareImageTarget resolveCallImageFrameTarget).
   */
  targetImageFrame?: { width: number; height: number };
}

export interface GeneratedImage {
  // ---- new fields (SPEC-IMAGE-MODEL-001 Phase 2) ----
  // NOTE: optional now for safe backward compat with legacy in-memory objects
  // that did not go through writeImageFile in Phase 2+.
  // These will become required after Phase 6 migration completes (Phase 7 upgrade).
  /** ULID — primary key for blob store lookup. Non-optional after Phase 6 migration. */
  blobId?: string;
  /** MIME type: image/png | image/jpeg | image/webp. Non-optional after Phase 6 migration. */
  mimeType?: string;
  /** Image width in pixels. Non-optional after Phase 6 migration. */
  width?: number;
  /** Image height in pixels. Non-optional after Phase 6 migration. */
  height?: number;
  /** Byte size for integrity check. Non-optional after Phase 6 migration. */
  byteSize?: number;
  /** SHA-256 hex digest — dedup key for migration. Non-optional after Phase 6 migration. */
  sha256?: string;
  /** Creation timestamp (epoch ms). Non-optional after Phase 6 migration. */
  createdAt?: number;

  // ---- existing (legacy, deprecated by SPEC-IMAGE-MODEL-001 Phase 7) ----
  heading: string;
  /**
   * @deprecated SPEC-IMAGE-MODEL-001 Phase 7. Use `blobId` for new code.
   * Absolute fs path — superseded by blob store. Will be removed after migration usage stabilizes.
   */
  filePath: string;
  /**
   * @deprecated SPEC-IMAGE-MODEL-001 Phase 7. Use `blobId` + blob.read() for new code.
   * Base64 data URL — superseded by blob store. Will be removed after migration usage stabilizes.
   */
  previewDataUrl: string;
  provider: ImageProvider;
  /**
   * @deprecated SPEC-IMAGE-MODEL-001 Phase 7. Use `blobId` for new code.
   * Documents mirror path — superseded by blob store. Will be removed after migration usage stabilizes.
   */
  savedToLocal?: string;
  /**
   * @deprecated SPEC-IMAGE-MODEL-001 Phase 7. Use `blobId` for new code.
   * http(s)/blob display URL — superseded by blob store. Will be removed after migration usage stabilizes.
   */
  url?: string;
  sourceUrl?: string; // ✅ 원본 출처 URL (alt 태그에 출처 표시용)
  /** [2026-11-03] Source credit line for collected photos ("출처: 언론사"); publish puts it in the photo caption. */
  caption?: string;
  originalIndex?: number; // ✅ [2026-01-24] 원래 items 배열의 인덱스 (필터링 후에도 위치 추적)
  /** [2026-11-07] true when the saved file is an animated GIF (raw bytes, never recoded). */
  animated?: boolean;
  isThumbnail?: boolean; // ✅ [2026-03-18 FIX] 썸네일 여부 (서론 위 이미지 배치에 사용)
  requestedProvider?: string; // 사용자가 선택/요청한 엔진
  actualProvider?: string; // 실제 산출물을 만든 엔진 또는 대체 출처
  fallbackUsed?: boolean;
  fallbackReason?: string;
  imageFallbackPolicy?: ImageFallbackPolicy;
  /** [SPEC-NAVER-IMAGE-2026] Publish must not overlay copy: it is already in the image, or none is wanted. */
  disableTextOverlay?: boolean;
  /** [SPEC-NAVER-IMAGE-2026 FINAL §3] true when the final copy is in the pixels (director/thumbnailTextState). */
  textRendered?: boolean;
  /** [SPEC-NAVER-IMAGE-2026] Composed from a real photo the user placed — never AI-marked. */
  isCollected?: boolean;
  /** [SPEC-NAVER-IMAGE-2026] One-line hint for the user (e.g. put real photos in first). */
  directorNotice?: string;
  /**
   * [NAVER FULL AUTO] What the thumbnail director built: 'real-pair' (two real photos side by side),
   * 'real' (one real photo) or 'ai'. Labels the result preview (image/fullAuto/fullAutoImageAsset).
   */
  assetKind?: string;
}

// ✅ [v1.4.80] 'flow' 추가 — assertProvider 통과 허용 (Google Labs Flow 엔진 활성화)
// ✅ [v2.8.2] 'dall-e-3' 추가 — UI 옵션은 v2.7.15부터 있었지만 ALLOWED_PROVIDER에서 누락되어 assertProvider 실패 후 폴백되던 회귀 차단
// ✅ [v2.10.335] 'nano-banana'·'nano-banana-2' 추가 — 나노바나나 3종 분리 (각각 별개 모델 라우팅)
// ✅ [v2.11.7] 'dropshot' 추가 — assertProvider 통과 허용 (리더스 나노바나나 무제한 엔진)
export const ALLOWED_PROVIDER: ImageProvider[] = ['naver', 'loremflickr', 'picsum', 'placeholder', 'nano-banana', 'nano-banana-2', 'nano-banana-pro', 'nano-banana-pro-fallback', 'imagen-4-fallback', 'gemini-2.5-flash-fallback', 'gemini-3.1-flash-lite-image-fallback', 'gemini-3.1-flash-image-fallback', 'gemini-3-pro-image-fallback', 'gemini-3.1-flash-image-preview-fallback', 'gemini-3-pro-image-preview-fallback', 'imagen-4.0-generate-001-fallback', 'gemini-2.5-flash-image-fallback', 'openai-image', 'dall-e-3', 'collected-image', 'collected-image-with-text', 'imagefx', 'flow', 'dropshot', 'genspark', 'local-folder', 'collect-photos', 'codex-image', 'gemini-cli-image', 'muse-web-image'];

export function assertProvider(provider: string): asserts provider is ImageProvider {
  if (!ALLOWED_PROVIDER.includes(provider as ImageProvider)) {
    throw new Error(`지원하지 않는 이미지 제공자입니다: ${provider}`);
  }
}



























