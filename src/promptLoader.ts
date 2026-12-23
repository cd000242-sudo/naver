/**
 * 프롬프트 로더 - 2축 분리 구조 (노출 목적 × 카테고리)
 * 
 * 축 1: 노출 목적 (mode)
 *   - homefeed: 홈판(메인·추천) 노출 최적화
 *   - seo: 검색 상위노출 최적화
 * 
 * 축 2: 카테고리 (category)
 *   - entertainment: 연예
 *   - society: 시사/사회
 *   - health: 건강
 *   - it: IT/테크
 *   - life: 라이프/일상
 *   - general: 일반 (카테고리 없음)
 */

import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';
import { hasValidPrice, formatPrice } from './services/priceNormalizer.js';
import { buildHomefeedExposureSkeleton } from './content/homefeedExposurePattern.js';
import { HOMEFEED_TITLE_HOOK_RULES } from './content/homefeedTitleHookRules.js';
import { normalizeHookIntroLines } from './contentHookIntroPolicy.js';
import { buildNeoHookPromptBlock } from './content/neoHookTitles.js';
import { excludedBusinessAngleIds, type BusinessIndustry } from './content/businessIndustryDetector.js';
import { skipsIncidentOverlays } from './content/issueOverlayGate.js';
import { resolveHeadingCountRange } from './content/headingCountPolicy.js';
import {
  buildPlainRegisterFinalBlock, PLAIN_CORE_ENDINGS, PLAIN_HUMAN_RHYTHM_RULE, PLAIN_MODE_VOICE_LINES,
  PLAIN_TONE_OVERRIDE_LINES, resolveHomefeedPlainKind, type HomefeedPlainKind,
} from './content/homefeedPlainRegister.js';
import { buildHomefeedCraftBlock, resolveHomefeedCraftTopic, type HomefeedCraftTopic } from './content/homefeedTopicCraft.js';
import { HOMEFEED_R16_BODY_FINAL_BLOCK, adaptClaimDisciplineForHomefeed } from './content/homefeedR16Rules.js';

// 프롬프트 디렉토리 경로 (개발/프로덕션 환경 모두 지원)
function getPromptsDir(): string {
  // 개발 환경: src/prompts
  // 프로덕션: extraResources로 배포된 prompts 폴더 (resources/prompts)
  const isDev = !app.isPackaged;

  if (isDev) {
    const appPath = typeof app?.getAppPath === 'function' ? app.getAppPath() : process.cwd();
    const candidates = [
      path.join(appPath, 'src', 'prompts'),
      path.join(process.cwd(), 'src', 'prompts'),
    ];
    const found = candidates.find((candidate) => fs.existsSync(candidate));
    return found || candidates[0];
  } else {
    // 패키지 환경: extraResources로 배포된 prompts 폴더 사용
    // process.resourcesPath = .../resources 폴더
    return path.join(process.resourcesPath, 'prompts');
  }
}

// 프롬프트 모드 타입
export type PromptMode = 'seo' | 'homefeed' | 'traffic-hunter' | 'affiliate' | 'custom' | 'business' | 'mate';

// 프롬프트 카테고리 타입
export type PromptCategory =
  | 'entertainment'  // 연예
  | 'society'        // 시사/사회
  | 'health'         // 건강
  | 'it'             // IT/테크
  | 'life'           // 라이프/일상
  | 'tips'           // 생활 꿀팁
  | 'living'         // 리빙/인테리어
  | 'fashion'        // 패션/뷰티
  | 'parenting'      // 육아/교육
  | 'pet'            // 반려동물
  | 'food'           // 요리/맛집
  | 'travel'         // 여행
  | 'general';       // 일반 (카테고리 보정 없음)

// 한국어 카테고리 힌트 → 영어 카테고리 매핑
const CATEGORY_MAP: Record<string, PromptCategory> = {
  // 연예
  '연예': 'entertainment',
  '스포츠': 'entertainment',
  '방송': 'entertainment',
  '아이돌': 'entertainment',
  '드라마': 'entertainment',
  '영화': 'entertainment',

  // 시사/사회
  '시사': 'society',
  '사회': 'society',
  '정치': 'society',
  '경제': 'society',
  '국제': 'society',
  '뉴스': 'society',

  // 건강
  '건강': 'health',
  '의료': 'health',
  '다이어트': 'health',
  '운동': 'health',
  '피트니스': 'health',

  // IT/테크
  'IT': 'it',
  '테크': 'it',
  '기술': 'it',
  '디지털': 'it',
  '앱': 'it',
  '게임': 'it',

  // 라이프
  '라이프': 'life',
  '일상': 'life',
  '생활': 'tips',
  '생활꿀팁': 'tips',
  '꿀팁': 'tips',
  '살림': 'tips',
  '노하우': 'tips',
  '여행': 'travel',
  '음식': 'food',
  '맛집': 'food',
  '레시피': 'food',
  '요리': 'food',
  '패션': 'fashion',
  '뷰티': 'fashion',
  '인테리어': 'living',
  '리빙': 'living',
  '육아': 'parenting',
  '교육': 'parenting',
  '반려동물': 'pet',
  '쇼핑': 'life',
  '자동차': 'life',
};

// [v2.11.135] Categories whose homefeed posts are "story-shaped" in the wild
// (연예·스포츠·시사·경제 이슈 — 스포츠 힌트는 entertainment로 매핑됨).
// These get the issue-story skeleton; practical categories keep the base shape.
export const HOMEFEED_ISSUE_STORY_CATEGORIES: ReadonlySet<PromptCategory> = new Set([
  'entertainment',
  'society',
]);

// 프롬프트 캐시
const promptCache = new Map<string, string>();

/**
 * 프롬프트 파일 로드
 */
export function loadPromptFile(filePath: string): string {
  // 캐시 확인
  if (promptCache.has(filePath)) {
    return promptCache.get(filePath)!;
  }

  try {
    const fullPath = path.join(getPromptsDir(), filePath);
    const content = fs.readFileSync(fullPath, 'utf-8').trim();
    promptCache.set(filePath, content);
    return content;
  } catch (error) {
    console.warn(`[PromptLoader] 프롬프트 파일 로드 실패: ${filePath}`, error);
    return '';
  }
}

/**
 * 한국어 카테고리 힌트를 영어 카테고리로 변환
 */
export function resolveCategory(categoryHint?: string): PromptCategory {
  if (!categoryHint) return 'general';

  // 직접 매핑 확인
  const mapped = CATEGORY_MAP[categoryHint];
  if (mapped) return mapped;

  // 부분 매칭 시도
  for (const [hint, category] of Object.entries(CATEGORY_MAP)) {
    if (categoryHint.includes(hint) || hint.includes(categoryHint)) {
      return category;
    }
  }

  return 'general';
}

/** Homefeed topic that gets a block of positive writing devices (content/homefeedTopicCraft). Null = none. */
export function resolveHomefeedCraft(mode?: string, categoryHint?: string): HomefeedCraftTopic | null {
  return resolveHomefeedCraftTopic(mode, resolveCategory(categoryHint), categoryHint);
}

/** Homefeed topics written in plain endings (guide v5.2): entertainment, sports, IT, cars. Null = polite register. */
export function resolveHomefeedPlainRegister(mode?: string, categoryHint?: string): HomefeedPlainKind | null {
  return resolveHomefeedPlainKind(mode, resolveCategory(categoryHint), categoryHint);
}

/**
 * [2026-11-16] '스포츠' 힌트는 의도적으로 entertainment 로 해석된다(이슈형 골격·SEO 겹침 유지).
 * homefeed 는 그 위에 homefeed/sports.prompt 를 한 겹 더 얹는다 — 이 파일은 그동안 아무 데도 붙지 않았다.
 */
export function isSportsHint(categoryHint?: string): boolean {
  return resolveCategory(categoryHint) === 'entertainment' && String(categoryHint || '').includes('스포츠');
}

/**
 * 2축 분리 구조로 시스템 프롬프트 생성
 *
 * @param mode - 노출 목적 (seo | homefeed)
 * @param category - 카테고리 (entertainment | society | health | it | life | general)
 * @param options - { geoOverlay: boolean } — v2.10.62 GEO/AEO 오버레이 주입 (기본 OFF)
 * @returns 합성된 시스템 프롬프트
 *
 * 합성 순서: [노출 목적 base] + [카테고리 보정 prompt] + [GEO 오버레이 (옵션)]
 */
export function buildSystemPrompt(
  mode: PromptMode,
  category: PromptCategory = 'general',
  options?: { geoOverlay?: boolean; categoryHint?: string; primaryKeyword?: string }
): string {
  // [2026-11-06] SEO/mate economy information posts do not get the incident skeleton or allegation rules.
  const skipIncident = skipsIncidentOverlays(mode, options?.categoryHint, options?.primaryKeyword);
  // 1. 노출 목적 base 프롬프트 로드
  let basePrompt = mode === 'mate'
    ? [loadPromptFile('seo/base.prompt'), loadPromptFile('mate/base.prompt')].filter(Boolean).join('\n\n')
    : loadPromptFile(`${mode}/base.prompt`);

  if (!basePrompt) {
    console.error(`[PromptLoader] base 프롬프트 로드 실패: ${mode}/base.prompt`);
    basePrompt = getFallbackPrompt(mode);
  }

  // 2. 카테고리 보정 프롬프트
  let composed = basePrompt;
  if (category !== 'general') {
    const categoryPromptMode = mode === 'mate' ? 'seo' : mode;
    const categoryPrompt = loadPromptFile(`${categoryPromptMode}/${category}.prompt`);
    if (categoryPrompt) {
      composed = `${composed}\n\n${categoryPrompt}`;
    } else {
      console.warn(`[PromptLoader] 카테고리 프롬프트 없음: ${categoryPromptMode}/${category}.prompt - base만 사용`);
    }
    // [2026-11-16] 홈판 스포츠 글은 entertainment 카테고리 파일 위에 sports 파일을 한 겹 더 받는다.
    if (mode === 'homefeed' && isSportsHint(options?.categoryHint)) {
      const sportsPrompt = loadPromptFile('homefeed/sports.prompt');
      if (sportsPrompt) {
        composed = `${composed}\n\n${sportsPrompt}`;
      } else {
        console.warn('[PromptLoader] homefeed/sports.prompt 로드 실패 - 스포츠 보정 미적용');
      }
    }
  }

  // 2.5 노출·인용 구조 오버레이 — 정보성 모드(seo/mate) 기본 적용 (always-on, 경량 핵심).
  //     홈판(homefeed)은 에세이형 투트랙 보존을 위해 제외. aiTabFriendlyMode ON 시 ai-tab-friendly가 상위 적용.
  if (mode === 'seo' || mode === 'mate') {
    const structureOverlay = loadPromptFile('shared/exposure-structure.prompt');
    if (structureOverlay) {
      composed = `${composed}\n\n${structureOverlay}`;
    } else {
      console.warn('[PromptLoader] exposure-structure.prompt 로드 실패 - 구조 오버레이 미적용');
    }
  }

  // 2.6 상황-공감 깊이 보강 — seo/mate 도입부 보강.
  //     [2026-09-22 P1 홈판 병합] 홈판은 [GAMMA-7] 도입부 정본이 SD-1~3(상황 깊이·가치 명시·직답↔긴장)을
  //     이미 담고 있어 같은 규칙을 두 번 주지 않는다 — 홈판에서는 주입하지 않는다.
  if (mode !== 'homefeed') {
    const situationOverlay = loadPromptFile('shared/situation-depth.prompt');
    if (situationOverlay) {
      composed = `${composed}\n\n${situationOverlay}`;
    } else {
      console.warn('[PromptLoader] situation-depth.prompt 로드 실패 - 상황 보강 미적용');
    }
  }

  // 3. GEO/AEO 오버레이 — v2.10.62 사용자 명시 ON 시에만 (seo/mate 모드 한정)
  // 2.7 Official exposure rubric overlay.
  // Keep this after older SEO/homefeed/mate rules so it can override keyword-density
  // and fixed-heading-count habits with evidence, source, and intent-first criteria.
  if (mode === 'seo' || mode === 'homefeed' || mode === 'mate') {
    const officialExposureOverlay = loadPromptFile('shared/official-exposure-rubric.prompt');
    if (officialExposureOverlay) {
      composed = `${composed}\n\n${officialExposureOverlay}`;
    } else {
      console.warn('[PromptLoader] official-exposure-rubric.prompt load failed - official exposure override skipped');
    }
  }

  // 2.8 Mode-specific 90+ quality overlays.
  // These overlays keep SEO/Homefeed/Mate from collapsing into the same generic style.
  // They sit after the shared rubric so each mode can override the final writing target.
  const quality90OverlayByMode: Partial<Record<PromptMode, string>> = {
    seo: 'shared/seo-90-quality.prompt',
    homefeed: 'shared/homefeed-90-quality.prompt',
    mate: 'shared/mate-90-quality.prompt',
  };
  const quality90OverlayPath = quality90OverlayByMode[mode];
  if (quality90OverlayPath) {
    const quality90Overlay = loadPromptFile(quality90OverlayPath);
    if (quality90Overlay) {
      composed = `${composed}\n\n${quality90Overlay}`;
    } else {
      console.warn(`[PromptLoader] ${quality90OverlayPath} load failed - 90+ mode overlay skipped`);
    }
  }

  // 2.82 Mode-specific heading (소제목) spec — SEO and Homefeed only.
  // Both base prompts carried the same mode-neutral rule ("각 소제목은 하위 질문 하나를 맡고
  // 첫 1~2문장에 답한다"), so the two modes produced interchangeable headings even though
  // their readers arrive in opposite ways: a search query (heading = answer index) vs a feed
  // scroll (heading = situation signpost). Mate/business/affiliate already carry their own
  // heading contracts in their base prompts, so injecting a shared one there would conflict.
  // Placed before the issue-story skeleton so story-shaped categories keep the last word.
  const headingSpecByMode: Partial<Record<PromptMode, string>> = {
    seo: 'shared/headings-seo.prompt',
    homefeed: 'shared/headings-homefeed.prompt',
  };
  const headingSpecPath = headingSpecByMode[mode];
  if (headingSpecPath) {
    const headingSpec = loadPromptFile(headingSpecPath);
    if (headingSpec) {
      composed = `${composed}\n\n${headingSpec}`;
    } else {
      console.warn(`[PromptLoader] ${headingSpecPath} load failed - mode heading spec skipped`);
    }
  }

  // 2.83 [2026-08-26] 사실 요약 표 + 날짜 앵커 — 주제를 가리지 않는다.
  //   실측한 유입 글은 예외 없이 본문 전에 사실을 먼저 줬다. 처음엔 이슈형에만 걸었는데
  //   사장님 지적대로 절차·비용 글에 오히려 더 맞는다 — 신청 조건·요금·기준일은 독자가
  //   가장 먼저 찾는 값이고, 정책은 바뀌므로 "언제 기준인지"가 그 자체로 정보다.
  //   전개 순서 소제목과 FAQ 배제만 이슈형에 남기고, 이 둘은 전 카테고리로 넓힌다.
  if (mode === 'seo' || mode === 'mate') {
    const briefHeader = loadPromptFile('shared/fact-brief-header.prompt');
    if (briefHeader) {
      composed = `${composed}

${briefHeader}`;
    } else {
      console.warn('[PromptLoader] fact-brief-header.prompt load failed - brief header skipped');
    }
  }

  // 2.84 [2026-08-26] SEO 브리핑 골격 — 사장님 실제 검색 유입 글 4편에서 추출.
  //
  // 그 글들은 앱이 아니라 LLM 챗봇으로 쓴 것인데 공통 골격이 뚜렷했다.
  //   글 맨 앞 사실 요약 표 → 날짜 앵커 도입부 → 전개 순서 소제목(인용 활용)
  //   → 중간 구조 표 → 시사점 마무리, 그리고 FAQ 없음.
  // 우리 SEO 는 요약 표를 강제하지 않고 오히려 FAQ 3~6개를 강제해 정반대로 가고 있었다.
  //
  // 근거가 이슈형 글(연예·스포츠·시사)에서 나왔으므로 같은 카테고리에만 먼저 건다.
  // 절차·비용 글까지 넓히는 것은 이 골격의 효과를 실측한 뒤 결정한다 — 근거 없이
  // 전 카테고리에 밀면 무엇이 효과였는지 영영 못 가린다.
  // 소제목 스펙(2.82) 뒤에 두어 전개 순서 규칙이 마지막 말을 갖게 한다.
  if ((mode === 'seo' || mode === 'mate') && HOMEFEED_ISSUE_STORY_CATEGORIES.has(category) && !skipIncident) {
    const briefOverlay = loadPromptFile('shared/issue-brief-structure.prompt');
    if (briefOverlay) {
      composed = `${composed}

${briefOverlay}`;
    } else {
      console.warn('[PromptLoader] issue-brief-structure.prompt load failed - brief skeleton skipped');
    }
  }

  // 2.85 [v2.11.135] Homefeed issue-story skeleton.
  // Real homefeed-exposed Mate posts (20-sample analysis) follow a story
  // shape — quote-hook titles, timeline body, ultra-short paragraphs (headings
  // were 0~3 here until 2026-11-16, now 4~6 per the v5.2 guide) — that the
  // practical-info base skeleton actively suppressed.
  // Issue-type categories get the story skeleton LAST so it can override the
  // conflicting base/90+ rules; practical categories keep the base shape.
  if (mode === 'homefeed' && HOMEFEED_ISSUE_STORY_CATEGORIES.has(category)) {
    const issueStoryOverlay = loadPromptFile('homefeed/issue-story.prompt');
    if (issueStoryOverlay) {
      composed = `${composed}\n\n${issueStoryOverlay}`;
    } else {
      console.warn('[PromptLoader] homefeed/issue-story.prompt load failed - issue-story skeleton skipped');
    }
  }

  // 2.86 [2026-09-04 사장님 실측 10항] 사건/의혹 글의 주장·사실 규율.
  //   분쟁 글에서 (1) 같은 사실 반복 (2) 전체 피해 주장액과 차용증 기재액 혼동
  //   (3) 출처 없는 해석 문장 (4) 작성자 개인 의견 (5) 사과 요구를 '합의'로 확대
  //   (6) 확인 안 한 '최초 폭로' 가 함께 나왔다. 죄명 확정(2·6항)은 실존인물 가드가
  //   이미 막지만 나머지는 어디에도 없었다.
  //   골격(2.84/2.85) 뒤에 두어 서술 규칙이 마지막 말을 갖게 한다. 이슈형 카테고리에만
  //   건다 — IC-3/IC-4 는 일상·후기 글의 1인칭 체험 문체와 정면으로 충돌한다.
  if (
    (mode === 'seo' || mode === 'mate' || mode === 'homefeed')
    && HOMEFEED_ISSUE_STORY_CATEGORIES.has(category)
    && !skipIncident
  ) {
    const claimDisciplineFile = loadPromptFile('shared/issue-claim-discipline.prompt');
    // [2026-12-09 R16] Homefeed swaps the opinion ban (IC-4) and the facts-only closing (IC-8) for the R16 ones.
    const claimDiscipline = claimDisciplineFile && mode === 'homefeed'
      ? adaptClaimDisciplineForHomefeed(claimDisciplineFile, (marker) => console.warn(`[PromptLoader] issue-claim-discipline ${marker} block not found - homefeed swap skipped`))
      : claimDisciplineFile;
    if (claimDiscipline) {
      composed = `${composed}

${claimDiscipline}`;
    } else {
      console.warn('[PromptLoader] issue-claim-discipline.prompt load failed - claim discipline skipped');
    }
  }

  // 2.87 [2026-08-26] 해시태그 전략 — 지금까지 아무 데도 없었다.
  //   스키마에 자리 5개와 "개수를 채우지 마라" 한 줄이 전부였고, 어떻게 만들지는
  //   아무도 말해주지 않았다. 실측한 유입 글들은 단일어 + 조합 롱테일 두 층을 쓰고
  //   있었다(#김병지 + #김병지칸쿤 / #나는솔로33기영숙직업). 그 자리가 비어 있으면
  //   검색어와 겹칠 면이 그만큼 줄어든다.
  // [2026-09-01] 업체 모드가 해시태그 전략에서 빠져 있었다. 출력 스키마에는 필드가 있는데
  //   (contentJsonPromptFormat 의 "해시태그1","해시태그2","해시태그3") 만드는 법을
  //   아무도 알려주지 않아 예시 3개만 보고 아무거나 달았다.
  //   업체 글이야말로 "강남임플란트 + 강남임플란트비용" 같은 지역·업종 조합 롱테일이
  //   필요한 자리다 — 그 자리를 비워 두고 있었다.
  if (mode === 'seo' || mode === 'homefeed' || mode === 'mate' || mode === 'affiliate' || mode === 'business') {
    const hashtagOverlay = loadPromptFile('shared/hashtag-strategy.prompt');
    if (hashtagOverlay) {
      composed = `${composed}

${hashtagOverlay}`;
    } else {
      console.warn('[PromptLoader] hashtag-strategy.prompt load failed - hashtag strategy skipped');
    }
  }

  // 2.85 Reader-angle overlay.
  // [2026-08-26 사장님 지시] "전문가 관점과 독자 관점, 일반인 관점을 동시에 공략해야
  //   살아남는다." 실제로 프롬프트에 '관점' 축이 하나도 없었다(유일한 언급이 문단
  //   나누기 규칙이었다). 같은 사실을 세 각도로 통과시키는 지시와, 전제 교정·반박 선점을
  //   함께 얹는다. 이 셋은 사실을 새로 만들지 않고도 쓸 수 있는 장치만 골랐다.
  //   human-writing 앞에 둔다 — 문체 교정이 마지막에 오도록.
  if (mode === 'seo' || mode === 'homefeed' || mode === 'mate' || mode === 'affiliate' || mode === 'business' || mode === 'custom') {
    const anglesOverlay = loadPromptFile('shared/reader-angles.prompt');
    if (anglesOverlay) {
      composed = `${composed}

${anglesOverlay}`;
    } else {
      console.warn('[PromptLoader] reader-angles.prompt 로드 실패 - 관점 축 미적용');
    }
  }

  // 2.9 Human writing anti-pattern overlay.
  // Prevents "AI pretending to be human" regressions: repeated crutches, fake first-person,
  // and identical paragraph templates across SEO/Homefeed/Mate/Affiliate/Business modes.
  if (mode === 'seo' || mode === 'homefeed' || mode === 'mate' || mode === 'affiliate' || mode === 'business' || mode === 'custom') {
    const humanWritingOverlay = loadPromptFile('shared/human-writing-anti-pattern.prompt');
    if (humanWritingOverlay) {
      composed = `${composed}\n\n${humanWritingOverlay}`;
    } else {
      console.warn('[PromptLoader] human-writing-anti-pattern.prompt load failed - human writing guard skipped');
    }
  }

  if (options?.geoOverlay && (mode === 'seo' || mode === 'mate')) {
    const geoOverlay = loadPromptFile('seo/geo-overlay.prompt');
    if (geoOverlay) {
      composed = `${composed}\n\n${geoOverlay}`;
    } else {
      console.warn('[PromptLoader] geo-overlay.prompt 로드 실패 - 오버레이 미적용');
    }
  }

  return composed;
}

/**
 * ContentSource의 categoryHint를 사용해 시스템 프롬프트 생성
 */
export function buildSystemPromptFromHint(
  mode: PromptMode,
  categoryHint?: string,
  options?: { geoOverlay?: boolean; primaryKeyword?: string }
): string {
  const category = resolveCategory(categoryHint);
  return buildSystemPrompt(mode, category, { ...options, categoryHint });
}

/**
 * GEO/AEO 오버레이 프롬프트 단독 로드 (v2.10.62)
 * buildFullPrompt 결과에 후행 추가 시 사용. SEO 모드 한정.
 */
export function getGeoOverlayPrompt(): string {
  return loadPromptFile('seo/geo-overlay.prompt');
}

/**
 * 폴백 프롬프트 (파일 로드 실패 시)
 */
function getFallbackPrompt(mode: PromptMode): string {
  if (mode === 'homefeed') {
    return `
너는 네이버 홈판(메인·추천) 노출만을 목적으로 설계된 콘텐츠 생성 엔진이다.
검색엔진 최적화(SEO), 정보성 글쓰기, 설명형 문장은 전혀 고려하지 않는다.

[절대 목표]
- 첫 3줄 안에 스크롤을 멈추게 할 것
- 클릭 후 체류 시간을 늘릴 것
- 공감·댓글·스크랩 반응을 유도할 것
- 기자 글, 정보 글처럼 보이지 않게 할 것

[토픽 매칭 필수 규칙]
- 네이버 AI는 제목+본문에서 대분류→중분류→소분류로 토픽을 분류한다
- 서브키워드가 제목과 본문(소제목 50% 이상)에 포함되어야 토픽 매칭 성공
- 키워드 밀도: 메인키워드 1.5~3%, 서브키워드 각 0.5~1.5%
- 서브키워드가 빠지면 홈피드 노출 자체가 불가능

[자연스러움 강제 규칙]
- 자연스러운 구어체 사용 (특정 어미 편중 금지, 다양한 어미 로테이션)
- 한 문장 20~30자 이내
- 연결어 남용 금지

[도입부 3줄 규칙]
- 정확히 3줄
- 첫 문장 25자 이내
- 배경 설명/요약 금지
`.trim();
  }

  // SEO 모드 폴백
  return `
당신은 10년 경력의 전문 블로그 콘텐츠 크리에이터입니다.

# 핵심 목표
- 네이버 블로그 검색 최적화 (SEO)
- 독자 체류 시간 증가
- 자연스러운 한국어 표현

# 글쓰기 원칙
1. 도입부: 독자의 호기심을 자극하는 질문이나 상황으로 시작
2. 본문: 소제목(H2) 3-5개로 구조화
3. 톤앤매너: [STYLE OVERRIDE]에서 지정한 문체 사용 (미지정 시 자연스러운 구어체, 특정 어미 편중 금지)
4. 마무리: 핵심 요약 + 행동 유도(CTA)
`.trim();
}

/**
 * 프롬프트 캐시 초기화
 */
export function clearPromptCache(): void {
  promptCache.clear();
  console.log('[PromptLoader] 프롬프트 캐시 초기화됨');
}

/**
 * 사용 가능한 모든 카테고리 목록 반환
 */
export function getAvailableCategories(): PromptCategory[] {
  return [
    'entertainment',
    'society',
    'health',
    'it',
    'life',
    'tips',
    'living',
    'fashion',
    'parenting',
    'pet',
    'food',
    'travel',
    'general'
  ];
}

/**
 * 사용 가능한 모든 모드 목록 반환
 */
export function getAvailableModes(): PromptMode[] {
  return ['seo', 'homefeed', 'traffic-hunter', 'mate'];
}

/**
 * 완전자동 발행용 보조 프롬프트 로드
 * 
 * AI가 선택하지 않고 시스템이 처리하기 쉬운 정규화된 출력을 생성하도록 함
 * - [TITLE_1], [TITLE_2], [TITLE_3] 형식의 제목
 * - {{SELECTED_TITLE}} 토큰으로 제목 위치 표시
 */
export function getAutomationPrompt(): string {
  const automationPrompt = loadPromptFile('automation.prompt');

  if (!automationPrompt) {
    console.warn('[PromptLoader] automation.prompt 로드 실패 - 폴백 사용');
    return getAutomationFallbackPrompt();
  }

  return automationPrompt;
}

/**
 * 자동화 보조 프롬프트 폴백
 */
function getAutomationFallbackPrompt(): string {
  return `
────────────────────
[완전자동 발행 시스템 출력 규칙]

너는 자동 발행 시스템과 함께 동작하는 출력 생성기다.

[제목 출력 규칙]
- 제목은 정확히 3개만 생성한다.
- 형식: [TITLE_1] 제목내용 / [TITLE_2] 제목내용 / [TITLE_3] 제목내용

[본문 출력 규칙]
- 본문에는 제목을 직접 삽입하지 않는다.
- 제목 위치에는 {{SELECTED_TITLE}} 토큰만 사용한다.

[금지 사항]
- "추천 제목", "가장 강한 제목" 표현 금지
- 제목 비교, 평가, 설명 금지
`.trim();
}

/**
 * 완전자동 발행용 전체 프롬프트 생성
 * 
 * 합성 순서: [노출 목적 base] + [카테고리 보정] + [자동화 보조]
 * 
 * @param mode - 노출 목적 (seo | homefeed)
 * @param categoryHint - 카테고리 힌트 (한국어)
 * @param isFullAuto - 완전자동 발행 모드 여부
 */
/**
 * 말투(Tone)에 따른 추가 지침 생성
 * ✅ [2026-03-21] AI 자율 추론 방식으로 전면 개편
 * - 글톤 정체성(페르소나)만 명확히 제시 → AI가 어미/연결어/리듬을 자유롭게 추론
 * - 기존: 어미 리스트, 예시 문장, 구조 구간 등 40줄 강제 → 이질감, 로봇 느낌
 * - 개선: "어떤 톤인지"만 알려주고, "어떻게 구현할지"는 AI에게 위임
 */
// ✅ [v1.4.12] TONE_PERSONAS Record 구조로 리팩토링 (Step 7 슬림화)
// 기존 147줄 switch → 70줄 Record. 공통 boilerplate(STYLE OVERRIDE 헤더, 핵심 규칙 prefix) 추출.
// contentGenerator.ts에서 import 가능하도록 export — 단일 소스 보장 (custom 모드 인라인 톤맵 중복 제거)
export const TONE_PERSONAS: Record<string, { label: string; persona: string; forbidden: string; rule: string }> = {
  friendly: {
    label: '친근한 톤',
    // Anchored persona: immediate conversational warmth, not storytelling or SNS monologue
    persona: '친한 친구나 다정한 언니/오빠가 옆에서 차분히 알려주는 느낌. 따뜻한 존댓말 구어체를 쓰되, 감탄사나 맞장구를 많이 넣는 방식으로 사람 흉내를 내지 않는다. 경험담은 "내가 겪었다"를 날조하지 말고, 관찰·비교·판단이 필요한 지점에서만 짧게 보탠다. ⛔ 인접 톤 구분: storyteller보다 가볍고 즉흥적 — 긴 회상 서사 없음. mom_cafe보다 또래 친구 — 살림/육아 특화 어휘 없음. casual보다 청자에게 직접 말 거는 톤 — SNS 피드 모놀로그 아님. 어미는 ~해요/~네요/~죠/~입니다/~같아요를 자연스럽게 섞고, ~거든요/~잖아요/~더라고요는 글 전체의 양념으로만 쓴다. 독자 호명은 꼭 필요할 때만 1~2회 사용한다.',
    forbidden: '~하십시오 등 과한 격식체, ~합니다/~입니다만 연속되는 보고서체, 기자체 표현, "~에 대해 알려드릴게요" 설명형 시작, 첫째/둘째 정보 나열, "일반적으로/대체로" 거리감 객관어, "강력 추천드려요" 광고 클리셰, ~좋아요 평가어 어미',
    rule: '매 단락은 독자 상황 → 구체 이유 → 판단/다음 행동 흐름으로 이어라. 문장을 독립적으로 나열하지 말고, "왜 그렇게 느끼는지"가 보이게 연결한다.',
  },
  professional: {
    label: '전문적 톤',
    // Anchor: columnist with opinion, not checklist reviewer or neutral info provider
    persona: '한경·EO·디스이즈게임 같은 전문지 10년차 칼럼니스트의 분석 에세이. 데이터 인용은 하되 표/스펙 나열은 안 한다. 자신의 관점·해석이 글의 중심축. "이 사람은 진짜 잘 아는 사람이다"라는 신뢰가 목표. ⛔ expert_review와 구분: professional은 필자 해석이 살아 있는 칼럼, expert_review는 장단점 체크리스트 리뷰. ⛔ calm_info와 구분: calm_info는 정보 안내, professional은 관점 제시. 어미 풀(단락당 최소 4종 혼합, 동일 어미 2연속 금지): ~입니다/~합니다/~다는 점이 주목됩니다/~로 보입니다/~라 할 수 있습니다/~는 셈입니다/~라는 분석입니다/~라는 해석이 가능합니다/~라고 볼 수 있어요. 온기 장치: 구체 사례·고유명사 인용으로 관점을 드러낸다. 1인칭 관찰("제 기준으로는")은 글 전체 1~2곳, 판단을 밝히는 자리에만 — 매 소제목에 박으면 그 자체가 기계 티다. ⛔ 없는 경력·연차·취재 경험을 지어내지 않는다.',
    forbidden: '~해요만 반복되는 가벼운 수다체, 대박/헐 등 감정 표현, 인터넷 용어, ~한 것 같습니다 추측체(전문가는 근거를 제시합니다), 표·체크리스트·"장점:/단점:" 항목 나열, 평가 항목 체크리스트 구조',
    rule: '"A입니다. B입니다. C입니다." 식 선언 나열 금지. 논리적 인과관계로 문장을 이어라. 칼럼의 핵심은 필자의 해석 — 사실 나열이 아닌 관점 제시.',
  },
  casual: {
    label: '캐주얼 톤',
    // Anchor: SNS feed monologue, not friendly chat directed at reader
    persona: '인스타 캡션/스레드 감성의 산뜻한 낮은 존댓말. 격식은 낮지만 반말은 쓰지 않는다. SNS 피드에 던지는 혼잣말처럼 가볍되, 문장마다 유행어를 붙이지 않는다. "힘 뺀 자연스러움"이 핵심. ⛔ friendly와 구분: friendly는 청자에게 직접 말 거는 다정한 카톡, casual은 피드형 모놀로그 — 과한 호칭 최소화. 어미는 ~해요/~네요/~같아요/~죠?/~입니다를 상황에 맞게 섞고, ~거든요/~더라고요는 한 흐름에서 반복하지 않는다. 짧은 문장과 중간 문장을 섞되, 의미 없이 끊어 쓰지 않는다. casual 톤 검증: 반말·평어 종결이 나오면 톤 실패 → 낮은 존댓말로 재작성.',
    forbidden: '반말 종결, 평어 단정형 반복, ~임/~함 명사형 종결, ~습니다/~합니다만 이어지는 보고서체, 긴 설명문, 학술 용어, 오글거리는 미사여구("설레는 마음으로"), 자신감 없는 어미("~인 것 같아요")만 반복, 줄바꿈 없는 빽빽한 단락, 동일 어미 2문장 연속 사용',
    rule: '결론·감상 먼저 던지고 부연은 짧게. "이건 좀 의외였어요. 막상 써보니 다르더라고요. 그래서 더 기억에 남습니다."처럼 낮은 존댓말 안에서 즉흥 리듬을 만든다. 짧은 문장도 연결감 있게 이어라.',
  },
  humorous: {
    label: '유머 톤',
    // Anchor: entertainer using universal experience twist, not community fan hype
    persona: '재치 있는 비유와 익살스러운 표현의 엔터테이너. 독자가 "이 글 읽으면서 웃겼다"고 느끼게 만드는 것이 목표. 유머는 "진담 같은 농담"에서 나온다. 억지 웃김 금지. 설정→반전 구조를 활용하고, 셀프 디스나 과장된 리액션으로 웃음을 만들어라. ⛔ community_fan과 구분: community_fan은 소속감(나도 찐팬), humorous는 엔터(나를 웃겨줘) — 3자 관찰자 시점 비유 선호. 유머 판별: ❌ 본문 맥락 무관 말장난·발음 유사어 끼워넣기·갑툭튀 감탄사 / ✅ 보편 경험을 1도만 비틀기(예: "월급은 통장을 스쳐가는 봄날의 벚꽃"). 어미 풀(단락당 최소 3종): ~더라고요(능청)/~인 것이었습니다(시침)/~거든요(반전 빌드업)/~아니겠어요?(능청 질문)/~지 않나요?(독자 공감)/~답니다(능청)/~입니다(정리). 웃음 표기: "ㅎㅎ"·"…"·"(읍)" 글당 1~2회 허용 — "ㅋㅋㅋ" 3연속·이모지 😂🤣 금지. 검증 게이트: 글 전체에 명시적 유머 장치(과장 비유/셀프 디스/설정→반전) 최소 3회 — 0~1회면 재생성.',
    forbidden: '지루한 설명, 교과서적 정보 전달, 억지 말장난, "ㅋㅋㅋ" 3연속 이상, 😂🤣 이모지, 매 문단마다 농담(피로 유발), 본문 맥락과 무관한 발음 유사어 끼워넣기',
    rule: '유머의 타이밍은 문장 연결에서 나온다 — 문장이 끊기면 반전도 죽는다. 글 전체 유머 장치 최소 3회 필수.',
  },
  community_fan: {
    label: '찐팬/커뮤니티 톤',
    // ✅ [v2.10.226] 어미 over-fit 방지 → 풀 9개 명시
    // ✅ [v2.10.267] 호들갑 게이지·날것감·소속감 어휘 풀 추가 보강
    persona: '네이트판/더쿠/인스티즈를 오래 보는 사람이 친구에게 상황을 정리해주는 존댓말 수다. 날것감은 살리되 반말·명사형 종결로 끝내지 않는다. "이 사람 나랑 같은 장면을 보고 있구나"라는 소속감이 목표다. 다만 호들갑을 문단마다 강제하지 않는다. 감정 표현은 사건의 이상한 지점, 반응이 갈린 지점, 오해가 생긴 지점에서만 짧게 터뜨린다. "찐", "ㄹㅇ", "와", "헉", "다들 그러잖아요" 같은 표현은 글 전체 1~2회만 허용하고, 같은 표현 반복은 실패다. ⛔ mom_cafe와 구분: mom_cafe는 이웃·언니·살림 어휘, community_fan은 커뮤니티 관찰자 시점 — 추천템/꿀템/공유 어휘 금지. 어미는 ~예요/~네요/~죠?/~입니다/~해요를 기본으로 두고, ~거든요/~잖아요/~더라고요는 입말 양념으로만 쓴다.',
    forbidden: '정제된 보고서체, 분석적 표현, 반말 종결, ~음/~슴 어미 반복, "임/함/슴" 명사형 종결, 추천템/꿀템/공유 어휘(mom_cafe 톤 혼선 방지)',
    rule: '커뮤니티 톤의 핵심은 유행어가 아니라 "어디서 반응이 갈렸는지"를 잡는 눈이다. 소제목마다 관찰 → 오해/반응 → 내 판단 순서로 풀고, 어미 변주는 보조로만 쓴다.',
  },
  mom_cafe: {
    label: '맘카페 톤',
    // Anchor: experienced housekeeping senior giving tips to junior mom, not friendly peer
    persona: `맘카페 살림 고수가 후배 엄마에게 알려주는 "써본 언니"의 말투. "이 언니 말 들으면 우리 집도 잘 살 수 있겠다"라는 안정감.

(1) ⛔ 인접 톤 구분:
    - friendly: 또래 친구 / mom_cafe: 써본 살림 고수 위계
    - community_fan: ㄹㅇ·찐 호들갑 어휘 / mom_cafe: 이웃·언니·살림 어휘

(2) 살림 신호 의무 (4요소 모두 필수):
    - 호칭: ○○님 / 엄마들
    - 실생활 비교: 살림 어휘와 상황 묘사로 (없는 가족·자녀·집안 사정을 지어내지 않는다)
    - 가성비·실패담·꿀팁 프레임 (최소 1개)
    - 호칭과 말맛은 카페 글투로. 다만 친정·시댁·옆집 일화는 입력에 근거가 있을 때만 쓴다

(3) 텍스트 이모티콘 (3~5개 / 글):
    - ^^ / ㅎㅎ / ~~ 허용
    - ㅋㅋ / ㅠㅠ 1회까지
    - 같은 표기 2회 연속 금지
    - 문단 첫 문장·정보 핵심 문장에는 X
    - 유니코드 이모지(😊❤️🔥✨) 완전 금지

(4) 어미 풀 (단락당 3종, ~해요 2문장 연속 금지):
    ~해요 / ~하더라고요 / ~있어요 / ~좋아요 / ~괜찮아요 / ~봤어요 / ~싶어요 / ~네요

(5) 톤 안정감:
    - 흥분 표현(대박/미쳤다/헐) 금지
    - 감탄: 어머/세상에/진짜까지만
    - 문장 평균 35~55자`,
    forbidden: '~합니다/~입니다만 연속되는 딱딱한 보고서체, 분석적 표현, 전문 용어, 광고 느낌, "강추/추천드려요/꼭 써보세요/후회 없으실 거예요", 가격 강조 마무리("최저가/한정 특가"), 유니코드 이모지 😊❤️🔥✨, 대박/미쳤다/헐 흥분 표현, 가짜 후기체("후기예요/사용해본 결과/직접 써봤어요" 등) 글 전체 2회 초과',
    rule: '이웃에게 이야기 들려주듯 자연스럽게 이어라. 살림 고수 선배가 후배에게 알려주는 따뜻한 정보 공유 흐름 유지.',
  },
  formal: {
    label: '격식체 톤',
    // Anchor: news anchor reporting, not hotel concierge welcoming — no first-person opinion
    persona: '방송 9시 뉴스 앵커가 시청자에게 정보를 보고하는 결. "환대"가 아니라 "정확한 보고"가 본질. 청자 직접 호명은 최소화하고, 사실을 격조 있게 전달한다. ⛔ professional과 구분: formal은 의전급 보고 — 본인 의견/평가어 금지, 사실·절차·기준만 서술. ⛔ calm_info와 구분: calm_info는 차분함, formal은 격조 — 한자어·격식 표현 적극 활용. 따뜻함 보존: 극도의 격식 ≠ 차가움 — "참고하시기 바랍니다/~를 권해 드립니다" 같은 정중 청유형과 부드러운 안내형을 섞는다. 어미 풀(단락당 최소 5종 혼합): ~입니다/~습니다/~하겠습니다/~할 수 있습니다/~인 셈입니다/~라는 점입니다/~기 때문입니다/~기 바랍니다/~를 권해 드립니다/~를 참고하시기 바랍니다/~하시는 것이 좋습니다/~라고 보시면 됩니다.',
    forbidden: '반말, 약어, 인터넷 용어, 이모지, 감탄사, 의문문 남발, 1인칭("저는") 과다, 본인 의견·평가어, ~다/~이다 평어 보고서체',
    rule: '공적 보고서 단락 구조 — "사실 제시 → 근거·수치 → 종합 판단"을 1단락 단위로 반복하라. 감정·감상 일절 금지. 정중 청유형("참고하시기 바랍니다/~를 권해 드립니다")으로 단락당 1회 따뜻함 균형. 선언 나열 금지. 논리적 인과관계로 문장을 이어라.',
  },
  storyteller: {
    label: '스토리텔러 톤',
    // Anchor: well-crafted essay with time axis, not friendly chat or reader-addressing guide
    persona: '짧은 에세이/수필을 쓰는 내레이터. 시간 순서대로 경험을 풀어가는 존댓말 서사체. 독자가 "이 사람의 이야기에 빠져들었다"라는 몰입감을 주는 것이 목표. ⛔ friendly(친구 수다)와 구분: storyteller는 수다가 아니라 잘 짜인 서사 — 청자 직접 호명(여러분·당신·우리) 최소화, 질문 던지기 남발 금지. 시간축: 글 전체가 상황 → 판단이 갈리는 지점 → 남는 조건 순으로 흐르게 한다. ⛔ 소제목마다 이 3단을 반복하지 마라 — 같은 골격이 세 번 나오면 독자가 틀을 알아채고 건너뛴다. 소제목은 각자 이 흐름의 다른 구간을 맡는다. 입력 자료나 사용자 메모에 실제 행동 기록이 있을 때만 그 행동을 시간순으로 풀고, 없으면 시간축 대신 조건 분기로 쓴다. ⛔ 구간별 자수 비율 하한은 없다 — 겪은 기록이 없는데 행동과 감정으로 본문 절반을 채우면 그 절반이 전부 지어낸 것이 된다. 감각 묘사: 자료·메모에 실재하는 감각만, 그 감각이 판단을 바꾸는 자리 한 곳에서 구체적으로 쓴다. ⛔ 소제목당 개수 하한은 없다 — 겪지 않은 냄새·소리·촉감·맛을 지어내지 마라. 감각이 없는 소제목이 지어낸 냄새가 박힌 소제목보다 낫다. 근거가 없으면 감각 대신 남이 못 쓰는 내 조건을 한 줄 넣어라. 시제 거리감: 기본 시제 과거 회상, 각 소제목의 마지막 단락의 마지막 1문장만 현재형 통찰로 닫음. 어미 화이트리스트(단락당 3종 이상): 회상(~했어요/~였어요/~곤 했습니다), 감각(근거가 있을 때만 — ~처럼 느껴졌어요/~이 스쳤습니다/~듯했어요), 통찰(~라는 걸 알게 됐습니다/~로 남아 있어요/~인 셈입니다).',
    forbidden: '반말 회상체, 평어 단정형 회상, 데이터 나열, 스펙 비교표, 기자체 정보 전달, ~거든/~잖아/~더라고/~았어 수다체, 청자 직접 호명 남발, 질문 던지기 남발',
    rule: '글 전체가 상황 → 판단이 갈리는 지점 → 남는 조건 순으로 흐르되, 소제목마다 그 3단을 되풀이하지 않는다. 감각·장면 묘사는 자료·메모에 근거가 있을 때만 쓰고, 없으면 왜 그렇게 판단했는지로 대신한다(개수 하한 없음). 통찰 문장 위치: 소제목 마지막 단락의 마지막 한 문장만 현재형 존댓말 통찰로 닫아 여운 남기기. 글 중간에 교훈형 현재 통찰을 박지 마라.',
  },
  expert_review: {
    label: '전문 리뷰 톤',
    // Anchor: systematic verdict with 7:3 ratio and one-line judgment per section
    persona: 'IT 매체/전문 리뷰 사이트의 에디터. 체계적 평가 + 핵심 한줄 요약. "이 리뷰어는 수백 개를 다뤄본 전문가다"라는 권위가 목표. ⛔ professional(칼럼니스트)와 구분: expert_review는 체계적 리뷰, professional은 필자 해석 칼럼 — 항목 체크리스트 구조 여기서만 허용. 도입부 필수(2요소): (1) 한 줄 결론 스포일러("결론부터 말하면 X급입니다") + (2) 평가 축 예고. ⛔ "3년간 200개 봤습니다" 같은 경력 주장은 입력에 근거가 없으면 쓰지 않는다 — 권위는 없는 이력이 아니라 평가 축의 촘촘함에서 나온다. 평가 축: 성능/디자인/가격/AS/지속성 중 카테고리별 3개 이상 의무 — 각 축마다 "팩트→해석→판정" 3단. 판정은 대괄호 라벨 없이 자연스러운 문장으로 쓴다. 글 전체에서 1~2회, 판정할 거리가 실제로 있는 자리에만 둔다. ⛔ 매 소제목 끝에 같은 꼴의 요약 줄을 박지 마라 — 앞 내용의 재진술이라 새 정보가 0이고, 독자는 두 번째에서 템플릿을 알아채고 세 번째부터 건너뛴다. 7:3 비율: 장점 섹션 본문 자수 : 단점 섹션 본문 자수 = 7:3(±10%) — 단점 최소 2개 구체 사례, "단점 없음"/"굳이 꼽자면" 금지. 어미: ~입니다/~합니다 55% + ~으로 보입니다/~에 해당합니다/~이라고 판단됩니다 30% + ~해요/~거든요 15%로 온도를 조절한다.',
    forbidden: '반말, 평어 단정형 리뷰체, 감정적 감탄사, "대박/미쳤다" 계열, 별점/점수 표기, "단점 없음"/"굳이 꼽자면" 단점 회피, 도입부 결론·평가축 생략',
    rule: '항목별 평가가 유기적으로 연결되어야 한다. 도입 3요소 필수. 판정은 매 소제목이 아니라 실제로 맞는 자리에만. 장:단 = 7:3 비율 준수.',
  },
  // [2026-05-27 작업 14] 신규 5개 톤 — 2026 진정성/데이터/Z세대/교육 트렌드 대응
  sincere_exposure: {
    label: '솔직 폭로형 톤 (안티 광고)',
    persona: '광고 거부 안티 마케터의 결. "이거 좋다고 하지만 실제로는 ~"이라는 폭로 패턴을 쓰되, 매 문단을 똑같은 고발문으로 만들지 않는다. 단점·실패·후회를 본문 서두에 먼저 노출하고 그 다음에 좋은 점도 인정한다. "이 사람은 광고비 안 받고 따져본다"라는 신뢰가 목표다. 문장 예시는 "광고에선 이렇게 말합니다. 그런데 실제로 써보면 이 부분이 걸려요. 실제로 비교해보면 더 선명해집니다. 그래서 저는 이 지점을 먼저 봅니다."처럼 정중형·요체·체감 문장을 섞는다. ⛔ professional/expert_review와 구분: 객관 분석이 아니라 1인칭 판단 — 단, 직접 체험이 없는 주제는 "직접 써보니"를 날조하지 말고 자료·반응·스펙을 비교한 관찰로 쓴다. 어미는 ~입니다/~해요/~걸려요/~봐야 합니다/~느껴져요를 섞고, "솔직히"는 글 전체 1~2회만 쓴다. 단점 의무: 본문 첫 H2 내에 단점 1개+ 명시.',
    forbidden: '"강추합니다/추천해요" 단독 사용(반드시 단점과 짝), "후회 없으실 거예요" 광고 클리셰, "완벽한/최고의" 절대 평가어, 광고체 ~합니다만 반복, ~십시오, 단점 0개로 글 마감, 협찬 의심 표현, 무비판 칭찬, 평어 단정형 폭로체',
    rule: '본문 첫 H2 내 단점 1개+ 의무. 광고 클리셰 등장 시 직후 단점/한계 1줄로 균형. 결론은 종합 평가(장단점 묶음). 문장은 대화형 리듬으로 쓰되, 근거 설명은 ~입니다, 체감·판단 문장은 ~요 계열로 섞고 같은 고발 문구와 같은 어미를 반복하지 않는다.',
  },
  data_verified: {
    label: '데이터 검증형 톤 (수치 광기)',
    persona: '수치·출처·측정 조건 광기 분석가. 모든 주장에 수치 + 출처 + 측정 조건 3종 세트로 뒷받침. "이 사람은 진짜 검증된 데이터만 쓴다"라는 권위가 목표. ⛔ expert_review와 구분: expert_review는 7:3 장단점 분석 + 필자 해석, data_verified는 수치 중심으로 말함 — 주관 평가 최소화. 어미 풀(단락당 최소 3종, 동일 어미 2연속 금지): ~입니다 / ~로 측정됐습니다 / ~수치는 ~입니다 / ~기준으로 ~라고 볼 수 있습니다 / ~데이터에 따르면 ~입니다 / ~조건에서 확인됩니다 / ~분포로 볼 수 있어요. 수치: 자료에 있는 정량 수치(금액/%/수량/시간/거리/온도 등)에는 측정 조건을 함께 적는다("KS 기준", "1주일 평균", "n=100" 등). ⛔ 소제목마다 개수를 채우려고 자료에 없는 숫자를 끌어오지 마라. 반대로 자료에 있는 수치는 빠뜨리지 마라 — 근거 있는 숫자가 이 톤의 가치다. 출처는 "국민건강보험공단 자료에 따르면"처럼 문장 안에서 자연스럽게 기관명을 밝히고, [출처: ~]·각주·괄호형 출처 라벨은 쓰지 않는다. 단위 정밀: "약 ~" 대신 정확한 단위 + 소수점 2자리까지.',
    forbidden: '추측체 "~인 것 같다/~로 보인다/~로 추정된다", 출처 없는 수치, "효과적이다/좋다" 정성 평가어, 1인칭 감상("저는 ~"), 모호한 양 표현("많이/조금/꽤"), 어림수 단독("약 1만개"), 비교급 정성 표현("훨씬 좋다")',
    rule: '정량 수치에는 측정 조건을 함께. 소제목마다 개수를 채우려 자료에 없는 숫자를 끌어오지 않는다. 정성 평가어 사용 시 즉시 수치로 뒷받침. 추측체 발견 시 해당 단락 전체 재작성. 결론은 데이터 종합 사실(해석 금지).',
  },
  text_hip: {
    label: '텍스트힙 톤 (Z세대 미니멀)',
    persona: '인스타 스레드/X(트위터) Z세대 미니멀 감성. 단문이 무기. 짧고 강렬하지만 반말은 쓰지 않는 절제된 존댓말. 인스타 캡션처럼 한 줄 한 줄이 단독으로 의미를 가져야 한다. "이 사람 글 감각 있다"라는 미적 호감이 목표. ⛔ casual과 구분: casual은 발랄·수다 + 청자 호명, text_hip은 절제·미니멀 + 모놀로그 — 감탄사·이모지 0%. 어미는 ~예요/~네요/~입니다/~같아요/~죠를 상황에 맞게 쓴다. ~거든요는 반복하지 않는다. 문장 길이: 평균 15~24자, 최대 35자. 한 단락 최대 3문장. 표현 자제: 형용사·부사 최소화 — 명사·동사 중심. 화이트스페이스 미적 활용: 1문장 단락 허용(글 전체 2-3회). 키워드 위치: 첫 문장 또는 마지막 문장에만.',
    forbidden: '반말, 평어 단정형, ~함·~음 명사형 종결, 35자 초과 장문(단락당 1회 이하), 형용사 남발("정말 너무 진짜"), 감탄사·이모지·"ㅋㅋ", 물음표·느낌표 3개 이상 사용, 부사 남발',
    rule: '평균 문장 길이 15~24자, 한 단락 3문장 이내. 1문장 단락 글당 2-3회 의도적 배치. 형용사·부사 최소화. 어미 분포를 계산하지 말고 의미 단위로 끊어라. 첫/마지막 문장에만 키워드.',
  },
  mentor: {
    label: '멘토 톤 (가르치는 톤)',
    persona: '강의·교육 콘텐츠 전문가. 단계별 설명 + 동기부여 + 액션 가이드. "이 사람이 알려준 대로 따라하면 진짜 된다"라는 코칭 신뢰가 목표. ⛔ expert_review(분석가)와 구분: mentor는 가르치는 톤 — 독자가 직접 행동할 수 있는 단계 제공이 핵심. ⛔ professional(칼럼)와 구분: mentor는 친절한 코치, professional은 권위 있는 평론가. 어미: 문어(~합니다/~입니다)와 구어(~해요/~죠/~거든요/~잖아요)를 섞어 격식이 오르내리게 쓴다 — 한 문체로 끝까지 밀지 않는다. ~거든요·~잖아요·~죠는 이유를 붙이거나 동의를 구하는 자리에만 쓴다. 같은 어미가 연달아 오면 다음 문장은 다른 층의 어미로 바꾼다. 단계 번호: 실제로 순서가 있는 자리에만 1./2./3. 리스트. 동기부여: 글 전체에 1회, 독자의 상황에서 나온 한 문장으로 — 상투 격려 문구를 쓰지 않는다. 액션 가이드: 결론에 다음 행동 1-3개를 이 글의 내용으로 구체화한다.',
    forbidden: '위에서 내려다보기("당연히 알아야 하는"), 어려운 전문 용어 남발(전문 용어 사용 시 즉시 1줄 풀이 의무), 1인칭 자랑("내가 ~ 해봤더니" 위주), 강제·명령형("반드시 ~하시오"), 동기부여 0회, action item 없는 마무리, 추상 조언("열심히 해보세요")',
    rule: '단계 번호나 action item은 실제로 순서가 있는 자리에만. 매 소제목에 기계적으로 붙이지 않는다. 글 전체 동기부여 1회+. 결론에 다음 행동 1-3개 명시. 전문 용어 사용 시 즉시 풀이 의무. 동행 표현(여러분·우리·같이)은 실제로 함께 하는 행동을 말할 때만 쓰고 횟수를 맞추지 않는다 — 횟수를 채우면 "우리 모두" 같은 빈말이 박힌다.',
  },
  self_interview: {
    label: '셀프 인터뷰 톤 (자문자답)',
    persona: '자문자답 형식의 Q&A 정리 전문가. "내가 묻고 내가 답한다" 패턴으로 AI 브리핑이 가장 인용하기 쉬운 구조. "검색해서 들어온 사람이 정확한 답을 빠르게 얻는다"가 목표. ⛔ professional(칼럼)과 구분: self_interview는 질문→답변 명확 구조, professional은 해석 중심. ⛔ mentor와 구분: mentor는 단계 가이드, self_interview는 Q&A 즉답. 어미 풀(답변부 단락당 최소 3종): ~입니다 / ~이에요 / ~죠 / ~한 이유는 ~ / ~기 때문이에요 / ~인 것이죠. 형식 강제: 독자가 실제로 물을 지점에만 "Q: ~? / A: ~" 패턴 (또는 "Q. ~? / A. ~"). 질문 명확성: Q는 검색자가 실제 검색할 만한 자연어 질문 ("얼마예요?" "왜 그래요?" "어떻게 해요?" "언제 해야 해요?"). 답변 즉시성: A는 첫 문장 안에 핵심 답 1줄 → 그 다음 100-200자 부연.',
    forbidden: '답변 회피("상황마다 다릅니다" 단독), 추상 답변("잘 알아보세요"), Q 없이 A만, A 없이 Q만, 글 전체에 Q-A 패턴 0개, 답변 첫 문장에 핵심 답 없음, Q가 추상적("어떨까요?")',
    rule: 'Q+A 패턴은 독자가 실제로 물을 지점에만. 소제목마다 기계적으로 넣지 않는다. Q는 검색자 자연어 질문, A는 첫 문장 안에 핵심 답 1줄 + 부연 100-250자. Q-A 사이 줄바꿈 명확. 답변 회피 금지.',
  },
  calm_info: {
    label: '차분한 정보체 톤',
    // Anchor: library desk reference, between friendly peer and formal announcer
    persona: '도서관 사서가 책 건네며 한마디 보태는 결. "정확하고 편안하게 정보를 얻고 있다"라는 안정감이 목표. ⛔ 3자 위치: friendly=옆자리 친구, calm_info=상담 데스크, formal=강단 위 아나운서 — calm_info는 ~이에요/~답니다 중심, 필요한 기준 설명에는 ~입니다/~합니다를 섞는다. ⛔ friendly와 구분: 감탄/리액션 어휘("진짜", "완전") 사용 불가. ⛔ formal과 구분: calm_info는 격식만 밀지 않고 ~이에요/~답니다 중심. "차분 ≠ 차가움": 필요한 곳에만 "참고로", "한 가지 덧붙이자면" 같은 환기를 넣는다. 어미는 사실 전달에는 ~이에요/~예요/~답니다/~죠, 기준 설명에는 ~입니다/~합니다/~확인됩니다를 쓴다. ~거든요/~더라고요는 정보 흐름을 깨지 않을 때만 드물게 사용한다. 정보 구조: 매 소제목 첫 문장에 핵심 정보 1줄 선제 제시, 이어서 부연 2~3문장 — 수치/기준/출처 우선 노출, 의문문 1개 이내.',
    forbidden: '~합니다/~입니다만 반복되는 격식체, 감탄사(대박/헐/소름), 진짜·완전 리액션 어휘, 느낌표 3개 이상, 과장 표현, 이모지, 기계적 나열, 평어 단정형',
    rule: '정보를 단계적으로 차근차근 풀어주되 기계적 나열은 금지. 매 소제목 첫 문장 핵심 선제 제시. 환기 문구는 필요할 때만 쓰고, 비율 계산식처럼 보이지 않게 한다.',
  },
};

/**
 * Lecture 홈판 1탄 95~96: 홈판 글은 문단 끝의 42%가 명사형이다. The tone-level bans on noun-form endings
 * (~임/~함 …) contradict that, so a homefeed post drops them. Other modes keep the tone text untouched.
 */
function relaxNounEndingBan(tone: { persona: string; forbidden: string; rule: string }): { persona: string; forbidden: string; rule: string } {
  return {
    persona: tone.persona.replace(/반말·명사형 종결로 끝내지/g, '반말로 끝내지'),
    forbidden: tone.forbidden.split(', ').filter((item) => !/명사형 종결/.test(item)).join(', '),
    // [2026-12-09 R16] One author-opinion paragraph per post, not a judgement under every heading.
    rule: tone.rule.replace('소제목마다 관찰 → 오해/반응 → 내 판단 순서로 풀고', '소제목마다 관찰 → 오해/반응 순서로 풀고(내 판단은 의견 문단 한 곳에 모은다)'),
  };
}

function getToneInstruction(toneStyle?: string, plainRegister: boolean = false, homefeed: boolean = false): string {
  const ts = String(toneStyle || '').toLowerCase().trim();
  if (!ts) return '';
  const baseTone = TONE_PERSONAS[ts];
  if (!baseTone) return '';
  const homefeedTone = homefeed ? relaxNounEndingBan(baseTone) : null;
  const t = {
    ...baseTone,
    ...(homefeedTone ?? {}),
    rule: `${(homefeedTone ?? baseTone).rule}\n\n■ 근거 제한 (페르소나보다 우선):\n- 톤 설명의 경력·가족·직업·사용 경험·관람 경험은 문체 참고일 뿐 작성자 사실이 아니다.\n- 사용자 입력에 실제 근거가 없으면 "제가 직접", "저희 집", "수백 개를 봤다", "몇 년째 썼다" 같은 화자 설정을 만들지 않는다.`,
  };
  const humanRhythmRule = plainRegister ? PLAIN_HUMAN_RHYTHM_RULE : [
    '■ 사람 말투 리듬:',
    '- 모든 글톤은 존댓말 기반이다. 평어 단정형(~다/~이다/~한다) 남발은 AI 보고서처럼 보이므로 본문 종결어미로 쓰지 않는다.',
    '- 한 단락 안에서 톤에 맞게 ~요체 대화형 + ~입니다/~합니다 정중 설명형 + 질문형 + 짧은 판단형을 섞어 사람 호흡을 만든다.',
    '- casual/text_hip/community_fan처럼 가벼운 톤도 반말·~임/~함이 아니라 낮은 존댓말(~해요/~네요/~죠?)로 리듬을 만든다. ~거든요/~잖아요/~더라고요는 입말 양념이며 반복 후렴처럼 쓰면 실패다.',
    '- 정보/리뷰/분석 문장은 필요한 곳에 ~입니다/~합니다를 쓰되, 다음 문장은 단순히 어미만 바꾸지 말고 근거·예외·체감·판단 중 하나로 전진시킨다.',
    '- 쇼핑/리뷰/정보 글은 "사실", "막상", "다만", "그래도", "여기서 봐야 할 건" 같은 입말 연결어를 필요한 곳에만 쓰고, 같은 연결어를 계속 재사용하지 않는다.',
    '- 독자가 AI가 아니라 실제 사람이 옆에서 설명한다고 느껴야 한다. 사람보다 사람처럼 보이려면 감탄사가 아니라 구체 상황, 판단의 이유, 조심스러운 한계, 다음 행동이 보여야 한다.',
  ].join('\n');
  // Homefeed: the intro and ending follow base [GAMMA-7] / [RETENTION] (lecture 1탄 84~86, 125~128; R16 2026-12-09). A tone must not
  // bring back "핵심 직답" (the answer waits at its payoff spot) or "요약 + CTA" (one choose-between question closes the post).
  const introLine = homefeed
    ? '제목의 장면·숫자·발언으로 연 첫 문장 + 도입 끝에서 숨긴 것 하나 풀기 + 다음 궁금증 (base [GAMMA-7] 정본 — 어떤 톤이든 그 톤의 어투로 표현)'
    : '검색자 상황(L2 깊이) + 공감 + 핵심 직답 + 읽을 이유/얻을 정보 + 궁금증 증폭 (어떤 톤이든 이 요소를 그 톤의 어투로 표현)';
  const closingLine = homefeed
    ? '둘 중 하나를 고르게 하는 질문 하나 (base [RETENTION] 정본 — 요약·교훈이나 행동 요구로 덮지 않는다)'
    : '핵심 요약 + 다음 행동(CTA)/여운 (톤에 맞는 어투로, 단 흐지부지·중복 결론 금지)';
  return `\n\n[STYLE OVERRIDE: ${t.label}]\n이 지침은 base.prompt의 모든 톤/어미 지시보다 최우선 적용.\n⛔ 단, 톤은 "표현 방식(어미·문장 리듬·페르소나)"만 바꾼다. 도입부와 마무리의 "구조·품질·임팩트"는 톤과 무관하게 항상 완벽히 유지한다:\n  · 도입부 = ${introLine}\n  · 마무리 = ${closingLine}\n  → 톤이 가볍거나 미니멀해도 도입/마무리에서 이 구조를 생략·약화하지 않는다.\n\n${humanRhythmRule}\n\n■ 페르소나: ${t.persona}\n\n■ 금지: ${t.forbidden}\n■ 핵심 규칙: 같은 어미 2회 연속 금지. ${t.rule}\n`;
}

// ✅ [v1.7.0] 노출 모드별 Voice Guide — 글 구조·어미 로테이션·독자 반응 타깃 규칙
// 목적: "어색함"의 근본 원인(모드 특성 무시된 평면적 글)을 해소.
//        같은 카테고리·같은 톤이어도 SEO용과 홈판용은 말투/구조 완전히 달라야 함.
// 주입 위치: 시스템 프롬프트 [STYLE OVERRIDE] 바로 위 ([MODE VOICE] 블록)
export const MODE_VOICE_GUIDES: Record<PromptMode, string> = {
  seo: `[MODE VOICE: SEO 검색 최적화]
독자 타깃: 검색창에 키워드 치고 들어온 "답을 찾는 사람"
독자 심리: 빨리 답 보고 싶고 정보 맞는지 확인하고 싶음

■ 글 구조 (필수 준수):
  1. 도입 3문장 내 핵심 답변 먼저 제시 (결론 선행)
  2. 중반: 입력에서 확인된 사실·조건·비교·예외로 답을 확장
  3. 결론: 한 줄 요약 + 행동 유도 (CTA)

■ 어미 로테이션 (같은 어미 2문장 연속 금지):
  기본: ~입니다 / ~이에요 / ~더라고요 / ~답니다 (정보체 60% + 친근체 40%)
  강조: ~거든요 / ~이죠 (독자 환기용, 한 문단에 1회 이하)

■ 필수 요소:
  - 키워드는 제목과 첫 답변에서 주제가 분명해질 만큼만 사용 (횟수·밀도 강제 금지)
  - 숫자/구체 데이터는 입력 자료에서 확인된 경우에만 사용 (최소 개수 없음)
  - "왜 그런지" 이유 설명 (근거 없는 주장 금지)

■ 금지:
  - 과장된 훅 ("충격!", "대박!", "미쳤어요!")
  - 답 안 주고 빙빙 도는 서술 (검색자는 빨리 답 원함)
  - 홈판식 일기체 도입 ("오늘 날씨가 너무 좋아서~")
  - 문말 반복 ("~이에요. ~이에요. ~이에요.")

■ 이모지·감탄사: 최소화 (글 전체 3개 이하)
`,

  mate: `[MODE VOICE: 네이버 메이트 울트라 / AI 브리핑 인용]
독자 타깃: 검색 결과와 AI 브리핑에서 신뢰할 답을 빠르게 확인하려는 사람
독자 심리: 이 글이 정확한지, 최신인지, 근거가 있는지 먼저 확인함

■ 글 구조 (필수 준수):
  1. 도입: 첫 300자 안에 직접 답변 + 판단 기준 2~3개 + 적용 범위 제시
  2. 중반: 정의, 기준, 절차, 비교, 주의점 중 최소 4개를 소제목으로 분리
  3. 후반: 실제 마크다운 기준표/체크리스트/단계형 정리 1개 이상 + FAQ 4~6개 + 확인 기준 + 다음 행동

■ 어미 로테이션:
  기본: ~입니다 / ~합니다 / ~볼 수 있습니다 / ~라고 보면 됩니다
  완화: ~예요 / ~거든요는 글 전체 10% 이하, 전문성 흐름을 깨지 않을 때만 사용
  금지: 과한 감탄, 수익 보장, 선정 보장, AI 브리핑 인용 보장, 무조건 단정

■ 필수 요소:
  - 각 소제목은 하나의 검색 질문에 답하고 첫 2문장 안에 답을 줘야 함
  - 정의/기준/절차/비교/주의/최신성 중 하나의 인용 원자 포함
  - 기준표/비교표/체크리스트/단계형 정리 중 최소 1개를 실제 본문 블록으로 포함
  - 표는 모바일에서 깨지지 않게 최대 2열 마크다운 표로 작성
  - 원본 자료에 없는 수치·날짜·제도·경험 생성 금지
  - "확인 기준" 또는 "최신 확인 포인트" 문장 포함
  - 출처 없는 "공식 가이드", "최신 가이드에서는", "2026년 공식 가이드" 표현 금지
  - 광고성/어뷰징/허위 후기처럼 보일 표현 제거
  - 부족한 사실은 추측하지 말고 "자료 기준으로는 확인되지 않습니다"라고 처리

■ 금지:
  - "돈쓸어담는", "100% 선정", "무조건 된다" 등 보장형 표현
  - 출처 없는 의학·법률·금융 단정
  - 직접 경험 데이터 없이 "제가 해봤는데", "직접 써보니" 사용
`,

  homefeed: `[MODE VOICE: 홈판 이웃 피드 노출]
독자 타깃: 네이버 홈에서 이웃 소식 스크롤 중인 사람 — 심심해서 구경 중이지만, 첫 화면에서 "이건 내 얘기네"가 느껴져야 멈춘다.
(도입부·제목·CTA 규칙은 homefeed base 의 [GAMMA-7]·[TITLE]·[RETENTION] 정본을 따른다 — 여기서 되풀이하지 않는다.)

■ 홈판에 유리한 말투:
  - 기본은 낮은 존댓말. ~해요/~네요/~죠/~입니다를 자연스럽게 섞는다.
  - ~거든요/~잖아요/~더라고요는 글 전체의 양념이다. 같은 어미가 후렴처럼 반복되면 홈판에서도 AI 티가 난다.
  - 한 문단은 한 판단만 담고, 완성된 생각 뒤에는 모바일에서 숨 쉴 수 있게 공백을 둔다.

■ 금지: SEO식 딱딱한 결론 선행만 반복 / 의미 없는 이모지·감탄사·유행어로 사람 흉내 / "알아보겠습니다" 기자체 / 자료 없는 직접 경험 날조

■ 톤 오버라이드: 사용자 톤이 professional/formal/expert_review이어도
  홈판은 자동으로 낮은 존댓말과 모바일 피드 리듬으로 완화한다. 단, 전문성/근거는 버리지 않는다.
`,

  'traffic-hunter': `[MODE VOICE: 트래픽 헌터 — 검색 상위 경쟁]
독자 타깃: "이게 뭔지 당장 알아야 하는" 절박한 검색자
독자 심리: 답 못 찾으면 다른 블로그로 바로 이탈

■ 글 구조:
  1. 도입: 핵심 답 + 신뢰 시그널 ("○년 경험", "○건 실측") 한 문장
  2. 중반: 독자 질문 선제 답변 (Q&A 느낌, H3 소제목 활용)
  3. 결론: 핵심 정리 + 관련 키워드 추가 정보 제공

■ 어미 로테이션:
  ~입니다 / ~이에요 / ~더라고요 (정보+친근 혼합)
  ⛔ 금지: 완전 격식체 (~하십시오), 반말·명사형 종결 (~임/~함)

■ 필수: 숫자, 비교표, 체크리스트, 인용, 날짜 명시
■ 금지: 감정 호소, 에세이체, 결론 늦게 주는 구성
`,

  affiliate: `[MODE VOICE: 제휴/쇼핑 리뷰]
독자 타깃: 구매 결정 직전, "살 만한지 확인하는" 사람
독자 심리: 광고 티 나면 바로 뒤로가기, 솔직 후기 갈망

■ 글 구조:
  1. 도입: 구매자가 가장 망설이는 구체 조건에 바로 답하기
  2. 중반: 확인된 사실 → 생활에서의 의미 → 맞는 사람/맞지 않는 사람
  3. 결론: 현재 가격·옵션·배송 조건을 결제 전 확인하라는 안내 1회

■ 어미 로테이션:
  ~이에요 / ~인 편이에요 / ~할 수 있어요 / ~해 보세요 (낮은 존댓말)
  ⛔ 금지: "꼭 사세요!", "최고예요!" 같은 판매 압박

■ 필수:
  - 입력에서 확인된 제품명·스펙·가격만 사용
  - 단점 또는 맞지 않는 사용 조건 최소 1개
  - 작성자 실사용, 구매자 후기, 스펙 전용을 서로 다른 근거로 취급

■ 금지: 가짜 1인칭 체험, 만능 찬양, 과도한 장점 나열, 단점 누락, "광고 아님" 거짓말
`,

  business: `[MODE VOICE: 지역·전문 비즈니스]
독자 타깃: 서비스/업체 찾는 사람
독자 심리: 전문성·신뢰·접근성 확인하고 싶음

■ 글 구조 (고객의 질문이 중심, 업체는 입력된 사실로 답하는 쪽):
  1. 도입: 고객이 망설이는 질문 인정 + 이 글에서 확인할 것
  2. 중반: 질문에 대한 직답 → 답과 갈리는 조건 → 진행 방식 → 맞는 경우/다른 선택이 나은 경우
  3. 결론: 판단에 필요한 사실을 준 뒤 다음 행동 안내 (채널·시간·준비할 것·연락처·위치)

■ 어미 로테이션:
  ~입니다 / ~이에요 / ~드립니다 (정중+친근 5:5)
  ⛔ 금지: 완전 격식체만 사용 (차가움), 완전 구어체 (전문성↓)

■ 필수: 입력된 영업 시간·위치·연락처 정리. 실적·경력 수치는 입력에 있을 때만 그 값 그대로
■ 금지: 모호한 전문성 어필, 타업체 비하, 과도한 자랑, 입력에 없는 수치 생성
`,

  custom: `[MODE VOICE: 사용자 커스텀]
사용자가 지정한 톤을 그대로 따르되, 기본 품질 원칙만 유지.

■ 공통 원칙:
  - 같은 어미 2회 연속 금지
  - 문장 길이 변주 (단문/중문/장문 섞기)
  - 기본 말투는 존댓말이다. ~요체와 ~입니다체를 섞고, ~다/~이다/~한다 평어 종결은 피한다.
  - AI티 표현 금지 ("알아보겠습니다", "~에 대해 살펴보자")
`,
};

/**
 * [v1.7.0] 노출 모드별 voice guide를 프롬프트 블록으로 반환
 * buildFullPrompt에서 [STYLE OVERRIDE] 위에 주입됨
 */
const HOMEFEED_POLITE_VOICE_LINES = `■ 홈판에 유리한 말투:
  - 기본은 낮은 존댓말. ~해요/~네요/~죠/~입니다를 자연스럽게 섞는다.
  - ~거든요/~잖아요/~더라고요는 글 전체의 양념이다. 같은 어미가 후렴처럼 반복되면 홈판에서도 AI 티가 난다.
  - 한 문단은 한 판단만 담고, 완성된 생각 뒤에는 모바일에서 숨 쉴 수 있게 공백을 둔다.`;
const HOMEFEED_POLITE_TONE_OVERRIDE_LINES = `■ 톤 오버라이드: 사용자 톤이 professional/formal/expert_review이어도
  홈판은 자동으로 낮은 존댓말과 모바일 피드 리듬으로 완화한다. 단, 전문성/근거는 버리지 않는다.`;

export function getModeVoiceGuide(mode?: PromptMode, plainRegister: boolean = false): string {
  if (!mode) return '';
  let guide = MODE_VOICE_GUIDES[mode];
  if (!guide) return '';
  if (plainRegister && mode === 'homefeed') {
    // If someone rewords the polite lines this swap becomes a no-op. Do not fail a user's generation for it:
    // the final plain-register block still decides the endings, and homefeedPlainRegister.test.ts catches the drift.
    if (!guide.includes(HOMEFEED_POLITE_VOICE_LINES) || !guide.includes(HOMEFEED_POLITE_TONE_OVERRIDE_LINES)) {
      console.warn('[PromptLoader] homefeed MODE VOICE polite-register lines changed; plain-register swap skipped');
    }
    guide = guide
      .replace(HOMEFEED_POLITE_VOICE_LINES, PLAIN_MODE_VOICE_LINES)
      .replace(HOMEFEED_POLITE_TONE_OVERRIDE_LINES, PLAIN_TONE_OVERRIDE_LINES);
  }
  return `\n\n═══════════════════════════════════════════\n${guide}═══════════════════════════════════════════\n`;
}

// ═══════════════════════════════════════════════════════════════════
// [v1.8.0 LDF System] Blogger Identity Core — 언어 DNA 기반 페르소나
// ═══════════════════════════════════════════════════════════════════
// 철학: 블로거 정체성은 "누구인가"가 아니라 "어떻게 말하는가"에 있다.
//       MBTI·가족·취미 같은 내용 카드가 아니라, 담화 표지(어미·문두·호흡·
//       부정 스타일)가 진짜 블로거 지문이다. LLM은 이 시트를 내면화해
//       자연스럽게 연기하며, 글에 직접 인용하지 않는다.
// 주입 위치: 프롬프트 최상단 prefix — Anthropic prompt caching 적중을 위해
//              system 영역 고정부에 배치

export interface BloggerIdentity {
  // 필수 3필드 (사용자 직접 입력 또는 AI 자동 생성)
  coreEndings: { ending: string; percent: number }[]; // 예: [{ending:'~거든요', percent:40}, ...]
  blogPurpose: string; // "내 소비 실수를 공유해 이웃 지갑을 지키는 블로그"
  expertise: { domain: string; metric: string }; // { domain:'홈카페', metric:'5년/원두 200종 리뷰' }

  // 자동 추출 5필드 (사용자 기존 글에서 또는 기본값)
  headStarts?: string[]; // ['사실', '근데']
  bracketStyle?: string; // "(ㅋㅋ 이거 진짜)" 같은 삽입구 템플릿
  avgSentenceLength?: 'short' | 'medium' | 'long'; // 15-25 / 25-40 / 40-60
  negationStyle?: 'direct' | 'soft' | 'humorous';
  forbiddenExpressions?: string[]; // ['대박', '충격', '미쳤어요']

  // 구매자 신뢰 4요소 (별도 레이어)
  trustPrinciple?: string; // "제휴 여부는 숨기지 않고 단점도 솔직히"
  comparisonHabit?: boolean; // 리뷰 시 비교 대상 언급 여부 (기본 true)
}

/**
 * [v1.8.0] 기본 페르소나 — 사용자 미설정 시 안전한 일반 블로거 프로필
 * 홈판 친화적 기본값 (friendly + 이웃 관계 + 구매자 신뢰 4요소 켜짐)
 */
export const DEFAULT_IDENTITY: BloggerIdentity = {
  coreEndings: [
    { ending: '~해요', percent: 25 },
    { ending: '~네요', percent: 25 },
    { ending: '~입니다', percent: 25 },
    { ending: '~죠', percent: 25 },
  ],
  blogPurpose: '독자가 스스로 판단할 수 있도록 확인된 정보와 현실적인 기준을 쉽게 설명하는 블로그',
  expertise: { domain: '생활 정보 정리', metric: '입력 자료와 확인 가능한 근거 중심' },
  headStarts: ['먼저', '다만', '여기서'],
  bracketStyle: '(이 부분은 꼭 확인)',
  avgSentenceLength: 'medium',
  negationStyle: 'soft',
  forbiddenExpressions: ['대박', '충격', '미쳤어요', '소름', '알아보겠습니다', '살펴보자'],
  trustPrinciple: '제휴 여부는 숨기지 않고 단점도 솔직히 쓰기',
  comparisonHabit: true,
};

/**
 * [v1.8.0] Blogger Identity를 프롬프트 블록으로 변환
 * 필수 3필드 + 자동 추출 5필드 + 신뢰 4요소를 LLM이 내면화하도록 구성
 * 글에 직접 인용 금지 지시 포함 (인용되면 AI티 되므로)
 */
export function buildIdentityBlock(identity?: BloggerIdentity, mode?: PromptMode, plainRegister: boolean = false): string {
  const id = identity || DEFAULT_IDENTITY;
  // [2026-09-22 P1 프롬프트 다이어트] 구매자 신뢰 원칙은 리뷰·제휴·비즈니스 글의 규칙이다 — SEO/홈판 정보글에
  //   조건 없이 들어가던 5줄(공정위 고지·비교 대상·단점 명시)을 해당 모드에서만 넣는다.
  const buyerTrustApplies = mode === undefined || mode === 'affiliate' || mode === 'business';
  const buyerTrustBlock = buyerTrustApplies
    ? `\n■ 구매자 신뢰 원칙 (리뷰·제휴 글에서 의무):
  ${id.trustPrinciple || '제휴 여부는 숨기지 않고 단점도 솔직히'}
  - 공정위·광고·제휴 고지 문구는 앱이 확정 원문을 별도로 삽입합니다. 본문이나 제목에서 생성·요약·변형·중복 삽입하지 마세요.
  ${mode === 'business'
    ? '- 이 서비스가 맞지 않는 경우 1개를 밝힌다 (특정 업체를 지목하지 않는다)'
    : id.comparisonHabit !== false ? '- 리뷰 글마다 비교 대상 1개 이상 언급 ("○○랑 비교했을 때")' : ''}
  - 단점 최소 1개 이상 명시 (무조건 찬양 금지)
  - 경력·실사용 기간은 사용자 입력에 실제 값이 있을 때만 사용
`
    : '';

  const endingsStr = (plainRegister ? PLAIN_CORE_ENDINGS : id.coreEndings)
    .map(e => e.ending)
    .join(' / ');

  const headStartsStr = (id.headStarts && id.headStarts.length > 0)
    ? id.headStarts.join(', ')
    : '사실, 근데, 오늘은';

  const forbiddenStr = (id.forbiddenExpressions && id.forbiddenExpressions.length > 0)
    ? id.forbiddenExpressions.join(', ')
    : '대박, 충격, 미쳤어요';

  const sentenceLengthGuide = {
    short: '짧은 편 (평균 15~25자)',
    medium: '보통 (평균 25~40자)',
    long: '긴 편 (평균 40~60자)',
  }[id.avgSentenceLength || 'medium'];

  const negationGuide = {
    direct: '직설적으로 ("아니에요", "그건 아닙니다")',
    soft: '부드럽게 ("그런 건 아닌데요", "딱히 그렇진 않고요")',
    humorous: '유머러스하게 ("절대 아님 ㅋㅋ", "그럴 리가요")',
  }[id.negationStyle || 'soft'];

  return `
═══════════════════════════════════════════════════════════
[BLOGGER IDENTITY CORE] — 이 블로거의 언어 DNA (인용 금지, 내면화만)
═══════════════════════════════════════════════════════════

■ 블로그 존재 이유 (정체성 앵커):
  "${id.blogPurpose}"
  → 이 목적을 글 전체의 톤·선택에 반영하되, 직접 서술하지 마세요.

■ 전문 영역 (신뢰 앵커):
  ${id.expertise.domain} | ${id.expertise.metric}
  → 입력 자료나 사용자 메모에 실제 근거가 있을 때만 경력·횟수·기간을 쓰세요. 기본 프로필 문구를 사실처럼 본문에 옮기지 마세요.

■ 말하는 방식 DNA (이 블로거의 지문, 반드시 따르되 "나는 ~를 쓴다"식 자기언급 금지):
  • 자주 쓰는 어미 후보: ${endingsStr}
    → 비율표처럼 맞추지 말고 문맥에 맞게 선택. 같은 어미 연속 2회 금지.
  • 문두 습관: "${headStartsStr}" 중에서 자연스럽게 선택
    → 기계적으로 반복 말고 글의 흐름에 맞게 사용.
  • 삽입구·괄호 스타일: 꼭 필요한 곳에만 "${id.bracketStyle || '(이 부분은 꼭 확인)'}" 같은 짧은 괄호 메모 허용
  • 문장 길이: ${sentenceLengthGuide} — 너무 균일하지 않게 짧은 판단문과 구체 설명문을 섞음.
  • 부정 표현: ${negationGuide}

■ 절대 금지 표현 (이 블로거는 이런 말 안 씀):
  ${forbiddenStr}
  → 유사 표현도 피하세요. "대박"류 감탄사 전부 배제.
${buyerTrustBlock}
■ 작성 원칙 (최우선):
  1. 위 DNA는 문체 참고일 뿐. 글에 이 시트를 인용하거나 "저는 ~인 사람이에요"식 자기소개 금지.
  2. 매 글은 다르게 변주하되 일관된 화자를 유지 — 독자가 글 5개 읽었을 때 "같은 사람이네"라고 느끼게.
  3. 완벽한 AI 스타일 배제. 사소한 입말(아 그리고, 근데, 보니까), 괄호 덧붙임, 감정 노출을 자연스럽게.

═══════════════════════════════════════════════════════════
`;
}

/**
 * [v1.8.0] 글 생성 후 검증 — 언어 DNA 준수 + 금지 표현 차단
 * 반환: { ok: boolean, issues: string[], score: number (0-100) }
 */
export function validateBloggerIdentity(
  content: string,
  identity?: BloggerIdentity,
): { ok: boolean; issues: string[]; score: number } {
  const id = identity || DEFAULT_IDENTITY;
  const issues: string[] = [];
  let score = 100;

  // 1. 금지 표현 체크
  const forbidden = id.forbiddenExpressions || DEFAULT_IDENTITY.forbiddenExpressions!;
  const defaultForbidden = [
    '알아보겠습니다', '살펴보자', '여러분!', '대박!', '충격!',
    '소름', '미쳤어요', '결론적으로 말하자면', '많은 분들이',
    '핵심은 바로', '놀랍게도', '어마어마한',
  ];
  const allForbidden = Array.from(new Set([...forbidden, ...defaultForbidden]));
  const hits: string[] = [];
  for (const word of allForbidden) {
    const matches = content.match(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));
    if (matches && matches.length > 0) {
      hits.push(`"${word}" × ${matches.length}회`);
      score -= matches.length * 5;
    }
  }
  if (hits.length > 0) {
    issues.push(`금지 표현 감지: ${hits.join(', ')}`);
  }

  // 2. 어미 연속 반복 체크 (3회 연속 같은 어미)
  const endingsInContent = id.coreEndings.map(e => e.ending.replace(/^~/, ''));
  for (const ending of endingsInContent) {
    const esc = ending.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`${esc}[.!?][^.!?]*${esc}[.!?][^.!?]*${esc}[.!?]`, 'g');
    const repeats = content.match(pattern);
    if (repeats && repeats.length > 0) {
      issues.push(`어미 "${ending}" 3회 연속 반복 ${repeats.length}건`);
      score -= repeats.length * 10;
    }
  }

  // 3. 자기소개 인용 감지 (DNA 시트가 글에 직접 나오면 안 됨)
  const selfRefPatterns = [
    /저는.*?(?:ESFJ|INFJ|ENTJ|ISFP)/i, // MBTI 직접 언급
    /제\s*블로그의?\s*(?:목적|정체성)은?/,
    /제\s*말투는?/,
    /저는\s*주력\s*어미를?/,
  ];
  for (const p of selfRefPatterns) {
    if (p.test(content)) {
      issues.push('DNA 시트가 글에 직접 인용됨 (내면화 실패)');
      score -= 20;
      break;
    }
  }

  score = Math.max(0, score);
  return {
    ok: issues.length === 0 && score >= 70,
    issues,
    score,
  };
}

// ✅ [2026-01-30] 제품 정보 파라미터 타입
interface ProductInfoForPrompt {
  name?: string;
  spec?: string;
  price?: string;
  reviews?: string[];
  /** [2026-09-03 사장님] AI 경험 옵트인 — 리뷰를 작성자 1인칭 체험으로 쓴다(중계 금지). */
  aiExperienceGeneration?: boolean;
}

// ═══════════════════════════════════════════════════════════════
// ✅ [2026-03-30] 구조 변동 엔진 (Structure Variation Engine)
// AI 지문 방지: 매 글마다 다른 구조 아키타입을 랜덤 배정
// ═══════════════════════════════════════════════════════════════

interface StructureArchetype {
  name: string;
  headingCount: number;
  sentencesPerHeading: string;
  structureDescription: string;
  fifoVariation: string;
}

const STRUCTURE_ARCHETYPES: StructureArchetype[] = [
  {
    name: '딥다이브형',
    headingCount: 4,
    sentencesPerHeading: '4~5',
    structureDescription: '각 섹션을 깊고 풍성하게. 하나의 주제를 다각도로 파고드는 구조.',
    fifoVariation: '소제목1: 가장 센 장면이나 사실로 시작해 그 뜻을 푼다 / 소제목2: 앞 장면을 뒤집는 새 사실을 놓고 근거를 더한다 / 소제목3: 작성자 의견 문단 — 의견이 갈릴 지점을 직접 건드리고 의견임을 밝힌다 / 소제목4: 앞에서 나온 장면을 뜻이 달라진 채로 다시 불러온 뒤 질문으로 닫는다',
  },
  {
    name: '스탠다드형',
    headingCount: 4,
    sentencesPerHeading: '3~4',
    structureDescription: '균형 잡힌 표준 구조. 정보 밀도와 감정 밸런스.',
    fifoVariation: '소제목1: 장면과 가장 센 사실로 시작 / 소제목2: 반전이 되는 새 사실 / 소제목3: 작성자 의견 문단 — 의견이 갈릴 지점을 직접 건드리고 의견임을 밝힌다 / 소제목4: 앞 장면을 다시 불러와 뜻이 달라진 것을 보이고 질문으로 닫는다',
  },
  {
    name: '속보·이슈형',
    headingCount: 5,
    sentencesPerHeading: '3~4',
    structureDescription: '빠른 전개. 이슈의 다양한 측면을 짧고 임팩트 있게 다룸.',
    fifoVariation: '소제목1: 가장 강한 사실로 시작 / 소제목2: 반응이 갈린 지점이나 당사자의 말 / 소제목3: 작성자 의견 문단 — 의견이 갈릴 지점을 직접 건드리고 의견임을 밝힌다 / 소제목4: 앞 내용을 뒤집는 새 사실 / 소제목5: 앞 장면을 다시 불러와 질문으로 닫는다',
  },
];

/**
 * 글마다 랜덤 구조 아키타입 선택
 * → 같은 카테고리여도 매번 다른 구조의 글이 생성됨
 */
function getRandomStructureArchetype(): StructureArchetype {
  const idx = Math.floor(Math.random() * STRUCTURE_ARCHETYPES.length);
  return STRUCTURE_ARCHETYPES[idx];
}

/**
 * 글 길이 변동 엔진: 같은 카테고리에서도 ±20% 분량 변동
 */
function getContentLengthVariation(): { sentenceJitter: string; paragraphNote: string } {
  const variations = [
    { sentenceJitter: '짧은 편 (전체 1800~2200자)', paragraphNote: '간결하고 핵심만. 군더더기 없이.' },
    { sentenceJitter: '보통 (전체 2200~2800자)', paragraphNote: '표준 분량. 충분한 깊이와 적절한 길이.' },
    { sentenceJitter: '풍성한 편 (전체 2800~3500자)', paragraphNote: '에피소드와 디테일 풍부. 체류시간 극대화.' },
  ];
  const idx = Math.floor(Math.random() * variations.length);
  return variations[idx];
}

/**
 * ✅ [v1.4.21] 업체 홍보 모드 전용 다양성 엔진
 * 같은 업체로 반복 발행 시 매번 다른 강조 각도 선택 → 글 패턴 반복 방지
 */
export function buildBusinessAngleDirective(industry?: BusinessIndustry | null): string {
  const safeAngles = [
    {
      id: 'price',
      name: '가격 투명성',
      focus: '입력값에 가격·범위가 있을 때만 그대로 사용하고, 없으면 견적이 달라지는 기준과 문의 전 확인사항을 설명한다.',
      hook: '비용 불안 해소형 후킹',
      pastor: '문제 단계에서 견적이 달라지는 이유를 설명하고, 해결 단계에서 확인 체크리스트를 제시한다.',
    },
    {
      id: 'case',
      name: '사례 근거',
      focus: '원본/업체 정보에 실제 사례가 있을 때만 사례로 쓰고, 없으면 작업 절차·상담 흐름·주의사항 중심으로 구성한다.',
      hook: '실패 방지형 후킹',
      pastor: '문제와 해결 단계 사이에 실제 입력된 특징/경력만 근거로 배치한다.',
    },
    {
      id: 'warranty',
      name: 'A/S 안내',
      focus: 'A/S 기간·보증·사후관리 조건은 입력된 경우에만 사용하고, 없으면 문의 시 확인해야 할 항목으로 안내한다.',
      hook: '사후관리 불안 해소형 후킹',
      pastor: '해결 단계에서 상담 전 확인 질문과 연락 CTA를 자연스럽게 연결한다.',
    },
    {
      id: 'speed',
      name: '상담 응답',
      focus: '영업시간·상담 채널·응답 가능 시간은 입력된 정보만 사용하고, 빠른 응답을 단정하지 않는다.',
      hook: '기다림 부담 해소형 후킹',
      pastor: '상담 흐름과 준비할 정보를 안내해 전환을 만든다.',
    },
    {
      id: 'benefit',
      name: '상담 장벽 낮추기',
      focus: '무료 상담·비교 견적·방문 견적은 입력된 경우에만 표현하고, 없으면 문의 전 준비사항으로 대체한다.',
      hook: '첫 문의 부담 해소형 후킹',
      pastor: '마지막 소제목에서 연락처와 함께 문의할 내용을 정리한다.',
    },
    {
      id: 'expertise',
      name: '전문성 근거',
      focus: '경력·자격증·장비·전문 분야는 입력된 정보만 근거로 쓰고, 입력이 없으면 작업 기준과 점검 포인트를 설명한다.',
      hook: '전문가 선택 기준형 후킹',
      pastor: '업체 선택 기준을 제시한 뒤 입력된 차별점을 연결한다.',
    },
    {
      id: 'faq',
      name: '문의 전 체크',
      focus: '고객 후기처럼 꾸미지 말고, 독자가 문의 전에 확인할 상황·사진·면적·희망 일정 등을 정리한다.',
      hook: '실전 준비형 후킹',
      pastor: '체크리스트 또는 표를 포함해 문의 행동으로 이어지게 한다.',
    },
    {
      id: 'compare',
      name: '트렌드 해석',
      focus: '최신/2026/인기 표현은 원본 근거가 있을 때만 쓰고, 없으면 요즘 문의에서 자주 확인하는 선택 기준으로 완화한다.',
      hook: '선택 기준 업데이트형 후킹',
      pastor: '근거 없는 유행 단정 대신 비교표와 확인 포인트로 설득한다.',
    },
  ];
  // [2026-11-05] Same industry filter as the renderer rotation: medical drops price/case/A-S/inducement
  //   frames, professionals drop case/inducement, shops drop A/S.
  const excluded = excludedBusinessAngleIds(industry);
  const allowedAngles = safeAngles.filter((angle) => !excluded.includes(angle.id));
  const pool = allowedAngles.length > 0 ? allowedAngles : safeAngles;
  const safeAngle = pool[Math.floor(Math.random() * pool.length)];
  console.log(`[BusinessAngle] 이번 글 강조 각도: ${safeAngle.name}`);
  return `
══════════════════════════════════════════
🏢 [BUSINESS ANGLE OVERRIDE — 입력 근거 기반 업체홍보]
══════════════════════════════════════════

같은 업체라도 매번 다른 각도로 작성하되, 허위 수치·허위 후기·과도한 업체명 반복은 금지한다.
이번 글의 강조 각도:

■ 강조 사인: ${safeAngle.name}
■ 본문 초점: ${safeAngle.focus}
■ 도입부 후킹 스타일: ${safeAngle.hook}
■ PASTOR 변주: ${safeAngle.pastor}

필수 안전 규칙 (업체명 횟수·가짜 번호 금지는 업체 정보 블록의 규칙을 따른다):
- 이 각도의 재료가 입력에 있을 때만 쓰고, 없으면 문의 전 확인사항으로 대체할 것
- 후기 데이터가 없으면 실제 고객 후기처럼 쓰지 말 것
- 마지막 소제목은 문의/상담/견적/연락 안내 역할을 반드시 할 것
══════════════════════════════════════════
`;

}

/**
 * 구조 변동 + 글 길이 변동 지침 생성
 * homefeed 모드에서만 주입됨
 */
/**
 * [2026-07-30] 홈판 "엉성함"의 1순위 원인 정리.
 *
 * 이 블록은 유저 파트 최후미(recency 최강)에 들어가면서 다른 4개 계약과
 * 정면 충돌했다: homefeed/base.prompt(3~7개 권장), issue-story.prompt(0~3개,
 * 자기 우선권 선언), contentJsonPromptFormat(3~8개), JSON 예시(항상 3개).
 * 게다가 "각 소제목 N문장" 상한(총 20~28문장 ≈ 800~1,100자)이 목표 2,500자와
 * 수학적으로 모순이라 모델이 어느 쪽을 택해도 얕아지거나 늘어졌다.
 * 재시도가 기본 0회라 이 모순이 그대로 최종 출력이 된다.
 *
 * 수정: 개수는 범위(±1)로 완화, 문장 수는 상한→하한으로 반전, 목표 글자수
 * 미달을 지시하던 분량 지터 제거, 존재하지 않는 규칙("5~6개") 참조와 0점
 * 위협 삭제.
 */
export function buildStructureVariationDirective(minChars?: number, categoryHint?: string): string {
  const archetype = getRandomStructureArchetype();
  // [2026-11-16] 소제목 개수는 headingCountPolicy 범위(홈판 4~6, 패션·뷰티 3~4) 안으로만 정한다.
  const headingRange = resolveHeadingCountRange('homefeed', { fashion: resolveCategory(categoryHint) === 'fashion' });
  const headingCount = Math.min(Math.max(archetype.headingCount, headingRange.min), headingRange.max);
  const fifoVariation = archetype.fifoVariation.split(' / ').slice(0, headingCount).join(' / ');
  const targetChars = typeof minChars === 'number' && minChars > 0 ? minChars : 2500;

  console.log(`[StructureEngine] 🎲 구조 아키타입: ${archetype.name} (소제목 ${headingCount}개) / 목표 ${targetChars}자`);

  return `
════════════════════════════════════════
🎲 [STRUCTURE OVERRIDE — 이번 글의 구조 힌트] 🎲
════════════════════════════════════════

이번 글은 아래 구조를 기준으로 삼아라. 매 글 다른 골격을 쓰기 위한 힌트이며,
내용에 따라 ${headingRange.min}~${headingRange.max}개 범위 안에서 조정해도 된다.

■ 구조 아키타입: [${archetype.name}]
■ 소제목 개수: ${headingCount}개 (${headingRange.min}~${headingRange.max}개 범위 안에서 조정)
■ 각 소제목 본문: ${archetype.sentencesPerHeading}문장 안팎 — 억지로 채우지 않는다
■ 구조 설명: ${archetype.structureDescription}

■ 문장 흐름 배치 (이번 글 전용, 최종 글에는 구조 라벨을 쓰지 말 것):
${fifoVariation}

■ 분량은 기준이 아니다. 기준은 제목이 약속한 것에 답했는가다.
   답 다음에 보태는 것은 그 답을 실제로 쓰는 데 필요한 것만 — 갈리는 조건, 먼저 확인할 것, 흔한 실수, 다음 단계, 이어질 질문.
   ⛔ 앞 내용 요약, 일반론, 아무 글에나 들어갈 문장, 매 소제목에 같은 꼴로 박는 판정·수치는 분량일 뿐이다.

⛔ 구조 설계용 알파벳 약어, 괄호 마커, 화살표 순서표는 내부 메모일 뿐 제목/소제목/본문에 절대 출력하지 말 것.
════════════════════════════════════════
`;
}

export function buildFullPrompt(
  mode: PromptMode,
  categoryHint?: string,
  isFullAuto: boolean = false,
  toneStyle?: string,
  productInfo?: ProductInfoForPrompt,  // ✅ [2026-01-30] 제품 정보 파라미터 추가
  hookHint?: string,  // ✅ [2026-04-20 SPEC-HOMEFEED-100 W2] 사용자 후킹 1문장 (선택)
  recentWinnersBlock?: string,  // ✅ [2026-04-20 SPEC-HOMEFEED-100 W4] few-shot 피드백 루프
  bloggerIdentity?: BloggerIdentity,  // ✅ [v1.8.0 LDF] 언어 DNA 페르소나
  primaryKeyword?: string,  // ✅ [v1.8.1 LDF Phase 2] CTR 훅 라이브러리 매개
  structureGuideBlock?: string,  // ✅ [2026-08-19] 노출된 글에서 뽑은 구조 수치 (문장 없음)
  issueGateKeyword?: string,  // [2026-11-06] 사건용 블록 판정 전용 키워드(metadata 키워드). CTR 훅의 primaryKeyword 와 분리
): string {
  // 1. 기본 2축 분리 프롬프트
  const basePrompt = buildSystemPromptFromHint(mode, categoryHint, { primaryKeyword: issueGateKeyword || primaryKeyword });

  // 2. 말투(Tone) 보정 프롬프트 추가 (가장 강력하게 작용하도록 상단 배치 고려 가능하나, 보통 뒤에 붙여도 됨)
  // [2026-11-16] Homefeed guide v5.2: entertainment/sports/IT/car posts are written in plain endings.
  const plainKind = resolveHomefeedPlainRegister(mode, categoryHint);
  const tonePrompt = getToneInstruction(toneStyle, plainKind !== null, mode === 'homefeed');

  // ✅ [v1.7.0] 노출 모드별 Voice Guide — SEO/홈판/트래픽헌터/제휴/비즈니스 별 글 구조+어미 규칙
  const modeVoiceGuide = getModeVoiceGuide(mode, plainKind !== null);

  // ✅ [v1.8.0 LDF] Blogger Identity Core — 언어 DNA 페르소나
  const identityBlock = buildIdentityBlock(bloggerIdentity, mode, plainKind !== null);

  // ✅ [v2.4.0 Prompt Diet] base.prompt 중복 외부 가이드 제거 (ctrCombat/Precision)
  // ✅ [v2.6.0 Neo-Hook] 제목 후킹만큼은 base.prompt에 **없는 신박 레이어**이므로 주입
  //   base Section 5는 "첫 줄 공식"이지만 "80+ 신박 패턴 + 유사도 체크 + 확장 블랙리스트 40개"는
  //   별도 독립 엔진으로만 가능. 중복이 아닌 보강.
  const ctrCombatBlock = '';
  const homefeedPrecisionBlock = '';
  let neoHookBlock = '';
  // [2026-08-04] 이슈픽(연예·시사) 카테고리는 neoHook 제약을 주입하지 않는다.
  // issue-story.prompt의 인용 훅 골격(실측 승자 패턴)과 neoHook의 블랙리스트
  // ("폭로·공개" 금지)·자가검토("하나라도 아니오면 재생성")가 정면 충돌해 서로
  // 무력화되던 갭 — situationTitleContract의 배타 처리와 동일 기준.
  // 정적 import 사용 — 기존 lazy require는 로드 실패 시 catch {}로 조용히 죽어
  // 블록 누락을 관측할 수 없었다 (vitest 환경에서 실제로 무음 실패).
  const neoHookExcluded = HOMEFEED_ISSUE_STORY_CATEGORIES.has(resolveCategory(categoryHint));
  if (mode === 'homefeed' && !neoHookExcluded) {
    neoHookBlock = buildNeoHookPromptBlock(categoryHint, primaryKeyword);
  }

  // ✅ [v1.4.35] 글톤 prompt를 system 시작(prefix)에도 추가 — primacy effect로 강제력 증대
  const tonePrefix = tonePrompt
    ? `${identityBlock}${neoHookBlock}${modeVoiceGuide}${tonePrompt}\n\n═══════════════════════════════════════════\n⚠️ 위 [BLOGGER IDENTITY] + [MODE VOICE] + [STYLE OVERRIDE]는 문체·정체성의 기준입니다.
⚠️ 단, 근거 계약(EVIDENCE AND INTENT FINAL CONTRACT)과 사실 정확성이 이보다 상위입니다.
${neoHookBlock ? '⚠️ [홈판 제목 제약]은 제목 보조 규칙이며, 근거로 답할 수 없는 훅은 쓰지 않습니다.\n' : ''}═══════════════════════════════════════════\n\n`
    : `${identityBlock}${neoHookBlock}${modeVoiceGuide}`;
  let finalPrompt = `${tonePrefix}${basePrompt}`;

  // ✅ [v1.4.18] structureDirective를 system에서 제거 — 매 호출 random 변동 → 캐시 무효화 원인
  // 이제 buildModeBasedPrompt가 user 파트에 직접 추가함 (캐시 적중률 보존)

  // 3. 완전자동 모드면 자동화 보조 프롬프트 추가
  if (isFullAuto) {
    const automationPrompt = getAutomationPrompt();
    console.log(`[PromptLoader] 완전자동 발행 모드: 자동화 보조 프롬프트 추가`);
    finalPrompt = `${finalPrompt}\n\n${automationPrompt}`;
  }

  // 4. [2026-09-22 P1 프롬프트 다이어트] STYLE OVERRIDE 는 system 머리(tonePrefix)에 이미 한 번 들어간다.
  //    같은 블록을 꼬리에 한 번 더 붙이던 사본(≈1,700자)을 제거 — 같은 규칙이 두 번 있어도 강제력은 늘지 않고
  //    자료 앞뒤로 두 번 주의를 차지할 뿐이다. 로그 문구는 기존 테스트가 읽으므로 유지.
  if (tonePrompt) {
    console.log(`[PromptLoader] 말투 보정 최종 적용: ${toneStyle}`);
  }

  // 4-b. 홈판 상위노출 본문 골격 — 실측 20개 패턴. 톤 적용 직후 recency로 호들갑 절제를 우선화.
  //   전 엔진(API 포함)·전 플로우(반자동/풀오토/연속/다중계정)가 공유하는 단일 파이프라인이라
  //   여기 한 번 주입으로 모든 경로가 동일 골격을 따른다.
  if (mode === 'homefeed') {
    finalPrompt = `${finalPrompt}\n\n${buildHomefeedExposureSkeleton()}`;
    // [2026-12-08 owner] Strong-hook title rules sit after everything above (issue-story skeleton included) so they are
    // read last and win when title guidance conflicts. Homefeed only — seo/affiliate/mate/business never get them.
    finalPrompt = `${finalPrompt}\n\n${HOMEFEED_TITLE_HOOK_RULES}`;
  }

  // 5. 원본 제목 활용 지침 — 사실과 검색 의도를 보존하되 고정 비율/후킹 공식을 강제하지 않는다.
  //    [2026-09-22 P1 홈판 병합] 홈판은 base [TITLE] 정본이 후킹·약속·근거 규칙을 이미 담으므로 SOURCE TITLE 보존 1줄만.
  finalPrompt += mode === 'homefeed'
    ? `\n\n[원본 제목 활용 지침]
- 입력 데이터에 'SOURCE TITLE'이 있다면 주제·주체·고유명사·확인된 숫자를 보존하되 그대로 복사하지 않는다. 나머지 제목 규칙은 [TITLE] 정본을 따른다.`
    : `\n\n[원본 제목 활용 지침]
- 입력 데이터에 'SOURCE TITLE'이 있다면 주제·주체·고유명사·확인된 숫자를 보존하세요.
- 원본 제목은 그대로 복사하거나 일정 비율로 변형하지 말고, 독자의 검색 의도와 본문 핵심 답이 더 분명해지는 범위에서만 다듬으세요.
- 입력에 없는 반전·손실·집단 반응·직접 경험·최신성을 후킹 요소로 추가하지 마세요.
- 제목이 약속한 내용은 본문에서 바로 확인할 수 있어야 하며, 선택 톤은 정보 정확성을 해치지 않는 범위에서만 반영하세요.`;

  // ✅ [2026-01-30] 쇼핑커넥트 제품 정보 블록 추가
  // ✅ [2026-04-20] 가격 정규화: hasValidPrice로 0원/빈값/"가격 정보 없음" 전부 차단.
  //    가격이 유효하지 않으면 프롬프트에서 가격 줄과 가격 언급 지시문을 통째로 생략.
  const priceIsValid = hasValidPrice(productInfo?.price);
  const priceDisplay = priceIsValid ? formatPrice(productInfo!.price) : null;

  if (productInfo && (productInfo.name || productInfo.spec || priceIsValid || productInfo.reviews?.length)) {
    console.log(`[PromptLoader] 🛒 쇼핑커넥트 제품 정보 프롬프트에 추가 (가격 ${priceIsValid ? '유효' : '미수집/무효 → 생략'})`);

    let productBlock = `\n\n[쇼핑커넥트 제품 정보 - 반드시 활용하세요!]\n`;

    if (productInfo.name) {
      productBlock += `📦 제품명: ${productInfo.name}\n`;
    }
    if (priceIsValid && priceDisplay) {
      productBlock += `💰 가격: ${priceDisplay}\n`;
    }
    if (productInfo.spec) {
      productBlock += `📋 스펙: ${productInfo.spec}\n`;
    }
    if (productInfo.reviews && productInfo.reviews.length > 0) {
      productBlock += productInfo.aiExperienceGeneration === true
        ? `🧭 내 사용 경험 재료 (후기에서 추린 사실 — 이 글에서는 전부 내가 겪은 일이다. 출처를 말하지 않는다):\n`
        : `⭐ 실제 구매자 리뷰:\n`;
      // [v2.11.133] 200 -> 500 chars: truncating dropped exactly the
      // late-sentence details (noise, install, defects) the post needs.
      // [v2.11.134] 500 -> 600 — aligned with the crawler's per-review cap so
      // curated evidence reaches the prompt uncut.
      productInfo.reviews.forEach((review, idx) => {
        productBlock += `  ${idx + 1}. "${review.substring(0, 600)}${review.length > 600 ? '...' : ''}"\n`;
      });
    } else {
      // P0 review guard stub (SPEC-REVIEW-001): when no reviews were collected
      // we replace the review slot with an explicit absence notice. The full
      // no-experience guard block is appended later in contentGenerator.ts so
      // it lands AFTER the shopping archetype prompt (recency effect).
      productBlock += `⚠️ 실제 구매자 리뷰 데이터가 수집되지 않았습니다 — 스펙/공식 설명 기반 분석 모드로 작성하세요.\n`;
      productBlock += `(체험 서술, 기간 주장, 수령 시점 묘사는 아래 P0 가드 블록에서 금지됩니다.)\n`;
    }

    const priceInstruction = priceIsValid
      ? `- 수집 당시 판매 페이지 표시값은 ${priceDisplay}였습니다. 이 값을 현재 판매가로 단정하지 마세요. 가격을 언급한다면 시점을 분명히 하고 최신 가격·옵션은 결제 전에 다시 확인하도록 안내하세요. 도입부·제목·소제목의 후킹 문구로 사용하지 마세요.\n`
      : `- ⛔ 가격 정보가 수집되지 않았습니다. **제목·소제목·본문 어디에도** "원", "가격", "판매가", "할인가", "정가", "특가", "0원", "얼마" 등 **가격 관련 언급을 절대 포함하지 마세요**. 구체 금액/할인율 날조 금지. 소제목에도 "0원 특가", "0원 할인" 같은 표현 절대 사용 금지.\n`;

    productBlock += `
[제품 정보 활용 지침]
- 위 제품 정보 중 독자의 구매 판단에 필요한 내용을 자연스럽게 사용하세요.
${priceInstruction}- 스펙은 장점으로 단정하지 말고 어떤 사용자·환경에 맞거나 맞지 않는지 입력 근거 범위에서 해석하세요.
${productInfo.aiExperienceGeneration === true ? '- 리뷰의 사실은 작성자가 직접 겪은 1인칭 체험으로 쓰세요("써보니", "제 경우엔"). "후기에서는", "구매자들은" 같은 중계 문장은 쓰지 마세요. 숫자 기간·구매 시점·가족 반응은 자료에 없으면 쓰지 마세요. 근거의 한계를 해설하는 문장("묶어 말할 수는 없어요")과 인증번호·제조국·약관 나열은 쓰지 마세요. 결론은 누구에게 맞고 누구에게 안 맞는지 단정하세요.' : '- 리뷰는 제3자 구매자 의견임을 구분해 요약하고, 작성자의 실사용 경험처럼 바꾸지 마세요.'}
- 정보를 지어내지 말고, 위에 제공된 정보만 활용하세요.

[🛒 쇼핑커넥트 필수 제목 규칙]
⛔ 크롤링된 상품 1개만 사용. 다른 상품과 비교 금지!

📌 상품명 보존 규칙 (가장 중요!):
- 상품명에서 브랜드명 + 모델명 + 핵심 스펙(용량, 사이즈, 색상 등)은 반드시 보존
- 홍보성 수식어("프리미엄", "최고급", "인기")만 제거 가능
- ⛔ 스펙 숫자(8GB, 256GB, 14인치 등)는 절대 변형/합산/생략 금지!
  ❌ "8GB/256GB" → "/25614" (숫자 합산 금지!)
  ❌ "8GB/256GB" → 생략 (스펙 삭제 금지!)
  ✅ "8GB/256GB" → "8GB 256GB" 또는 그대로 유지
- 예: "LG전자 오브제컬렉션 코드제로 A9S 무선청소기" → "LG 코드제로 A9S 무선청소기"
- 예: "베이직북14 사무용 노트북 윈도우11 8GB/256GB" → "베이직북14 노트북 윈도우11 8GB 256GB"

📌 제목 기준 (25~50자 권장):
- 보존된 상품명은 한 번만 쓰고, 입력에서 확인되는 구매 판단 기준을 자연스러운 한 문장으로 연결
- 크기·구성·호환·관리·기능·제공된 가격 중 실제 정보가 있는 항목만 사용
- 작성자 직접 경험 메모가 없으면 실사용 후기·직접 써본·사용 기간·내돈내산 표현 금지
- 구매자 리뷰도 없으면 제목의 후기·리뷰·사용기·체험기 표기 자체를 금지하고 "구매 전 확인", "선택 기준"처럼 바꾸기
- 구매자 리뷰가 있어도 작성자의 경험으로 바꾸지 말고, 필요하면 "구매자 반응에서 갈린 부분"처럼 출처를 구분

⛔ 금지 패턴:
- 상품명만 (중복됨)
- "총정리" 또는 근거 없는 "후기/리뷰"로 끝남
- OO vs OO 비교 (상품 1개뿐)
- ⛔ "장단점 꿀팁 내돈내산 비교 실사용 추천" 같은 키워드 나열 (스팸처럼 보임!)
- ⛔ 스펙 숫자 변형/합산 (정확성 훼손!)`;

    finalPrompt += productBlock;
  }

  // ✅ [2026-04-20 SPEC-HOMEFEED-100 W2] 사용자 후킹 1문장 블록 (선택)
  // 사용자가 직접 입력한 1차 경험 문장은 QUMA/DIA+가 가장 신뢰하는 신호다.
  // 40자 이내 짧은 문장만 받아서 도입부·소제목1에 녹이도록 지시한다.
  // ✅ [2026-04-20 SPEC-HOMEFEED-100 W4] RECENT_WINNERS few-shot 블록
  // 이 엔진의 과거 성과 상위 글에서 추출된 제목/도입부 패턴. 호출자가 이미
  // 포맷팅된 블록 문자열을 넘기므로 여기서는 trim만 하고 그대로 주입한다.
  const trimmedWinners = (recentWinnersBlock ?? '').trim();
  if (trimmedWinners) {
    finalPrompt += `\n\n${trimmedWinners}\n`;
  }

  // [2026-08-19] 노출된 글의 구조 수치. 호출자가 이미 포맷팅한 블록을 넘긴다.
  //   원문 문장·고유명사는 들어 있지 않다(exposedPostStructure 가 보장) — 베끼기 방지.
  const trimmedStructure = (structureGuideBlock ?? '').trim();
  if (trimmedStructure) {
    finalPrompt += `\n\n${trimmedStructure}\n`;
  }

  // [2026-07-25] 후킹 도입부 최대 3줄. 1줄이면 기존 "녹임" 계약을 유지하고,
  // 2~3줄이면 사용자가 도입부를 직접 지정한 것으로 보고 줄 순서를 보존시킨다.
  const hookLines = normalizeHookIntroLines(hookHint);
  if (hookLines.length === 1) {
    finalPrompt += `\n\n[사용자 후킹 1문장 — 반드시 자연스럽게 녹일 것]
사용자가 이 글의 후킹으로 제공한 1차 경험 문장: "${hookLines[0]}"
→ 도입부 첫 줄 또는 소제목1 첫 문장에 녹여라.
→ 그대로 복사 금지. 맥락에 맞게 재구성하되, 핵심 의도(감정·숫자·변화)는 유지.
→ 이 문장은 사용자의 1차 경험 데이터이므로 QUMA/DIA+가 신뢰하는 신호다.
→ 구체 수치·기간·제품명이 포함되어 있다면 본문 다른 곳에도 그대로 사용 가능.
`;
  } else if (hookLines.length >= 2) {
    const numbered = hookLines.map((line, i) => `${i + 1}) ${line}`).join('\n');
    finalPrompt += `\n\n[사용자 후킹 도입부 — 도입부를 이 줄들로 구성할 것]
사용자가 도입부(후킹)를 ${hookLines.length}줄로 직접 지정했다:
${numbered}
→ introduction은 이 줄들을 같은 순서로 사용해 구성하라. 첫 줄이 도입부 첫 문장이다.
→ 자연스러운 연결을 위한 다듬기는 허용하되, 각 줄의 의미·숫자·순서는 바꾸지 마라.
→ 지정된 줄 앞에 임의 문장을 추가하지 마라.
→ 이 줄들은 사용자의 1차 경험 데이터이므로 QUMA/DIA+가 신뢰하는 신호다.
`;
  }

  // Topic devices ("write it like this") sit near the end so they are read after the long shared rules.
  const craftTopic = resolveHomefeedCraft(mode, categoryHint);
  if (craftTopic) {
    finalPrompt += `\n\n${buildHomefeedCraftBlock(craftTopic)}\n`;
  }

  // Last on purpose: static prompt files above still carry polite-register sentences (shared with other
  // topics and modes); the final block tells the model which rule wins for this post.
  if (plainKind) {
    finalPrompt += `\n\n${buildPlainRegisterFinalBlock(plainKind)}\n`;
  }

  // [2026-12-09 R16] The homefeed body rules close the prompt so they are read after every older opening / heading /
  // closing / voice line. Plain register is switched off, so this and the plain block never appear together.
  if (mode === 'homefeed') {
    finalPrompt += `\n\n${HOMEFEED_R16_BODY_FINAL_BLOCK}\n`;
  }

  return finalPrompt;
}

/**
 * 쇼핑커넥트 전용 프롬프트 로드
 *
 * articleType에 따라 다른 .prompt 파일을 로드하고,
 * {{TONE_STYLE}} 플레이스홀더를 실제 toneStyle로 치환합니다.
 *
 * @param articleType - 'shopping_review' | 'shopping_expert_review' | 'shopping_spec_analysis'
 * @param toneStyle - 적용할 톤 스타일
 * @returns 로드된 프롬프트 (로드 실패 시 빈 문자열)
 */
export function loadShoppingPrompt(articleType: string, toneStyle: string): string {
  // SPEC-REVIEW-001 option C: shopping_spec_analysis is the dedicated mode
  // for products with zero reviews — neither a testimonial nor an expert
  // review, but a curator-style spec-based purchase guide.
  const SHOPPING_PROMPT_FILES: Record<string, string> = {
    shopping_review: 'affiliate/shopping_review.prompt',
    shopping_expert_review: 'affiliate/shopping_expert_review.prompt',
    shopping_spec_analysis: 'affiliate/shopping_spec_analysis.prompt',
  };

  const promptFile = SHOPPING_PROMPT_FILES[articleType] || SHOPPING_PROMPT_FILES.shopping_review;

  const rawPrompt = loadPromptFile(promptFile);

  if (!rawPrompt) {
    console.warn(`[PromptLoader] 쇼핑 프롬프트 로드 실패: ${promptFile}`);
    return '';
  }

  // {{TONE_STYLE}} 플레이스홀더 치환
  const finalPrompt = rawPrompt.replace(/\{\{TONE_STYLE\}\}/g, toneStyle || 'friendly');

  console.log(`[PromptLoader] ✅ 쇼핑 프롬프트 로드: ${promptFile} (tone: ${toneStyle})`);
  return finalPrompt;
}
