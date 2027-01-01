import { cp, mkdir, access, readFile, writeFile, readdir } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { sanitizeRendererRuntimeDependency } from './rendererRuntimeDependencyInline.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const sourceDir = path.join(projectRoot, 'public');
const targetDir = path.join(projectRoot, 'dist', 'public');
const rendererBundle = path.join(projectRoot, 'dist', 'renderer', 'renderer.js');
const rendererTarget = path.join(targetDir, 'renderer.js');

await mkdir(targetDir, { recursive: true });
// public 폴더의 모든 파일을 dist/public으로 복사
await cp(sourceDir, targetDir, { recursive: true, force: true });

// ✅ prompts 폴더 복사 (2축 분리 구조 프롬프트 파일)
const promptsSourceDir = path.join(projectRoot, 'src', 'prompts');
const promptsTargetDir = path.join(projectRoot, 'dist', 'prompts');
try {
  await access(promptsSourceDir);
  await mkdir(promptsTargetDir, { recursive: true });
  await cp(promptsSourceDir, promptsTargetDir, { recursive: true, force: true });
  console.log('📦 Copied prompts folder to dist/prompts');
} catch (e) {
  console.warn('⚠️ prompts folder not found or copy failed:', e.message);
  throw e;
}

// ✅ assets 폴더 복사 (시스템 트레이 아이콘 등)
const assetsSourceDir = path.join(projectRoot, 'assets');
const assetsTargetDir = path.join(projectRoot, 'dist', 'assets');
try {
  await access(assetsSourceDir);
  await mkdir(assetsTargetDir, { recursive: true });
  await cp(assetsSourceDir, assetsTargetDir, { recursive: true, force: true });
  console.log('📦 Copied assets folder to dist/assets');
} catch (e) {
  console.warn('⚠️ assets folder not found or copy failed:', e.message);
}

// Content policy is a runtime contract. Keep the packaged copy byte-equal to
// the repository default so development and installed builds use one policy.
const policySourceDir = path.join(projectRoot, 'config');
const policyTargetDir = path.join(projectRoot, 'dist', 'config');
try {
  await access(path.join(policySourceDir, 'content_policy.yaml'));
  await mkdir(policyTargetDir, { recursive: true });
  await cp(policySourceDir, policyTargetDir, { recursive: true, force: true });
  console.log('📦 Copied content policy to dist/config');
} catch (e) {
  console.warn('⚠️ content policy copy failed:', e.message);
}

// index.html의 CSP를 public/index.html에서 읽어와서 동기화
const sourceIndexPath = path.join(sourceDir, 'index.html');
const indexPath = path.join(targetDir, 'index.html');
try {
  // 원본 public/index.html에서 CSP 추출
  const sourceHtmlContent = await readFile(sourceIndexPath, 'utf-8');
  const cspMatch = sourceHtmlContent.match(/<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>/i);

  if (cspMatch) {
    // 원본의 CSP 태그 추출
    const cspMetaTag = cspMatch[0];

    // dist/index.html 읽기
    let htmlContent = await readFile(indexPath, 'utf-8');

    // 기존 CSP 태그가 있으면 제거하고 원본의 CSP로 교체
    htmlContent = htmlContent.replace(/<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>/gi, '');

    // <head> 태그를 찾아서 그 다음에 추가
    if (htmlContent.includes('<head>')) {
      htmlContent = htmlContent.replace('<head>', `<head>\n    ${cspMetaTag}`);
    } else if (htmlContent.includes('<head ')) {
      // <head 속성> 형태인 경우
      htmlContent = htmlContent.replace(/(<head[^>]*>)/, `$1\n    ${cspMetaTag}`);
    }

    await writeFile(indexPath, htmlContent, 'utf-8');
    console.log('✅ Updated Content-Security-Policy meta tag from public/index.html');
  } else {
    console.warn('⚠️ CSP meta tag not found in source public/index.html');
  }
} catch (error) {
  console.warn('⚠️ Could not sync CSP meta tag to index.html:', error.message);
}

// styles.css가 이미 복사되었으므로 추가 작업 불필요
// (public/styles.css에 모든 스타일이 포함되어 있음)

try {
  await access(rendererBundle);
  const rendererSource = await readFile(rendererBundle, 'utf-8');

  // scheduleAndUI.js도 복사
  const scheduleAndUIBundle = path.join(projectRoot, 'dist', 'renderer', 'scheduleAndUI.js');
  let scheduleAndUISource = '';
  try {
    await access(scheduleAndUIBundle);
    scheduleAndUISource = await readFile(scheduleAndUIBundle, 'utf-8');
  } catch (e) {
    console.warn('⚠️ scheduleAndUI.js not found');
  }

  // categoryPrompts.js도 복사
  const categoryPromptsBundle = path.join(projectRoot, 'dist', 'renderer', 'categoryPrompts.js');
  let categoryPromptsSource = '';
  try {
    await access(categoryPromptsBundle);
    categoryPromptsSource = await readFile(categoryPromptsBundle, 'utf-8');
  } catch (e) {
    console.warn('⚠️ categoryPrompts.js not found');
  }

  // automationHelpers.js도 복사
  const automationHelpersBundle = path.join(projectRoot, 'dist', 'renderer', 'automationHelpers.js');
  let automationHelpersSource = '';
  try {
    await access(automationHelpersBundle);
    automationHelpersSource = await readFile(automationHelpersBundle, 'utf-8');
  } catch (e) {
    console.warn('⚠️ automationHelpers.js not found');
  }

  // performanceUtils.js도 복사
  const performanceUtilsBundle = path.join(projectRoot, 'dist', 'renderer', 'performanceUtils.js');
  let performanceUtilsSource = '';
  try {
    await access(performanceUtilsBundle);
    performanceUtilsSource = await readFile(performanceUtilsBundle, 'utf-8');
  } catch (e) {
    console.warn('⚠️ performanceUtils.js not found');
  }

  // ✅ runtime modules imported directly by renderer.ts.
  // 누락 시 dist/public/renderer.js에서 require가 제거된 뒤 함수만 남아 ReferenceError가 발생한다.
  const runtimeDir = path.join(projectRoot, 'dist', 'runtime');
  const runtimeModules = [
    // Renderer settings/prompt modules import text-model helpers directly.
    // CommonJS imports are stripped below, so the registry must exist first.
    'geminiTextModelNormalization.js',
    'imageProviderMigration.js',
    'imageStudioPreferences.js',
    // [2026-11-03] 이미지 탭 ↔ 메인 풀오토 이미지 설정 한몸 — 엔진·썸네일 문구 저장 규칙 (순수 파일, 모든 렌더러 모듈보다 앞)
    'imageSettingsSync.js',
    // [2026-11-03] 지원이 끝난 이미지 엔진 선택값 보류/재선택 (renderer.ts · multiAccountManager · retiredImageEngineGate 가 사용)
    'retiredImageEngines.js',
  ];
  let runtimeSource = '';
  for (const runtimeFile of runtimeModules) {
    const runtimePath = path.join(runtimeDir, runtimeFile);
    try {
      await access(runtimePath);
      let content = await readFile(runtimePath, 'utf-8');
      content = content
        .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
        .replace(/^exports\.\w+\s*(=\s*exports\.\w+\s*)*=\s*void\s+0;\s*$/gm, '')
        .replace(/exports\.(\w+)\s*=\s*void\s+0;\s*/g, '')
        .replace(/exports\.(\w+)\s*=\s*\1;/g, '')
        .replace(/^(\s*)exports\.(\w+)\s*=\s*(\{|\[|function|class|new\s)/gm, '$1const $2 = $3')
        .replace(/^(\s*)exports\.(\w+)\s*=\s*([^;=]+);/gm, (match, indent, name, value) => {
          if (value.trim() === name) return '';
          if (value.includes('exports.')) return '';
          return `${indent}const ${name} = ${value};`;
        })
        .replace(/exports\.default\s*=/g, '// exports.default =')
        .replace(/module\.exports\s*=/g, '// module.exports =');
      content = content.replace(/exports\.(\w+)/g, '$1');
      content = content.replace(/const\s+\{[^}]+\}\s*=\s*require\([^)]+\);\s*/g, '');
      content = content.replace(/const\s+\w+\s*=\s*require\([^)]+\);\s*/g, '');
      runtimeSource += `\n// ===== runtime/${runtimeFile} inlined =====\n${content}\n`;
      console.log(`📦 Inlined runtime/${runtimeFile}`);
    } catch (e) {
      console.warn(`⚠️ runtime/${runtimeFile} not found`);
    }
  }

  // ✅ [2026-01-25] utils 모듈들 복사 (모듈화 후 번들링 필수)
  // renderer.ts에서 import하는 모든 utils 모듈 포함 (100% 완전성)
  const utilsDir = path.join(projectRoot, 'dist', 'renderer', 'utils');
  const utilsModules = [
    'browserPreviewBridge.js',
    // 기본 유틸리티 (의존성 없음)
    'pipelineRunCoordinator.js',
    'hashtagUtils.js',
    'publishInterruptionPolicy.js',
    'errorAndAutosave.js',
    'safeExecute.js',
    'appProgressModal.js',  // [2026-08-23] #generation-modal 공용 드라이버 — 글생성/페러프레이징/소제목 분석이 함께 쓴다
    'htmlUtils.js',
    'headingKeyUtils.js',
    'storageUtils.js',
    'ftcModeTransition.js', // 공정위 문구는 사용자 소유 — 모드 변경 시 원문 보존
    'brokenImageRegistry.js',  // [Phase 1-2/v2.10.135] ERR_FILE_NOT_FOUND 영구 차단 — window.isBrokenImage/markBrokenImage 노출
    'dateUtils.js',
    'titleUtils.js',
    'errorUtils.js',
    'categoryNormalizeUtils.js',
    'realBlogCategoryPolicy.js',
    'previousPostScope.js',
    'textFormatUtils.js',
    'time24Select.js',  // ✅ [2026-03-24] 예약 시간 선택 UI 컴포넌트 (continuousPublishing, scheduleManager, multiAccountManager에서 사용)
    // ✅ [v2.10.83 HOTFIX] 의존 없는 pure utils — accountSettingsManager/renderer.ts보다 *먼저* inline 필수.
    //   누락 시 ReferenceError: clearPlanMemo / runWhenIdle / initShoppingConnectObserver is not defined.
    'idleInit.js',           // renderer.ts가 runWhenIdle 호출 (v2.10.82)
    'geminiPlanMemo.js',     // accountSettingsManager가 clearPlanMemo 호출 (v2.10.76)
    'shoppingConnectEvents.js', // renderer.ts가 initShoppingConnectObserver 호출 (v2.10.82)
    // ✅ [v2.10.84 HOTFIX] 과금 안전 SSOT — renderer.ts:53 import { isImageSkipEnabled, syncImageSkipUI }
    //   누락 시 renderer 발행 흐름에서 ReferenceError → 이미지 스킵 가드 우회 → 유료 API 호출 + 과금.
    'imageSkipCheck.js',
    // 중간 유틸리티 (기본에 의존)
    'kenBurnsStyles.js',
    'imageHelpers.js',
    'imageCostUtils.js',
    'shoppingConnectUtils.js',
    'shoppingImageLocalSave.js',
    // [2026-11-11] 쇼핑 수집 → 풀 정리(풀오토 + 이미지 탭 URL 수집 공용). shoppingImageLocalSave 를 쓰므로 그 뒤에 로드.
    //   식별자는 shoppingCollect / ShoppingCollect 접두사로 유일.
    'shoppingCollectToPool.js',
    // [2026-11-11] Codex 참고 사진 목록 규칙 + 지금 글 보관소 (fullAutoUtils·headingImageGen 이 import — 먼저 로드). 식별자는 codexRef/CODEX_REFERENCE 접두사로 유일.
    'codexReferenceImageList.js',
    // [2026-11-11] 이미지 탭 요청에 참고 사진을 한 곳에서 붙이는 판단 (costAndAutoGen 이 import — 먼저 로드). codexRef 접두사로 유일.
    'codexReferenceCentral.js',
    // [2026-11-11] 가져온 원고(반자동)의 글 표식 (renderer.ts 가 import — 먼저 로드). importedManuscript 접두사로 유일.
    'importedManuscriptStamp.js',
    // ✅ [2026-05-18] scSubImageSource 키 충돌 분리: mode/engine 정규화 헬퍼
    //   HeadingImageSettings/continuousPublishing/imageManagementTab/multiAccountManager에서 import.
    //   누락 시 renderer ReferenceError → 메인 풀오토 "수집 이미지 사용" 분기 회귀.
    'subImageMode.js',
    'geminiModelSync.js',
    'fullAutoUtils.js',
    'promptOverrideUtils.js',
    'veoSafetyUtils.js',
    'videoProviderUtils.js',
    // 상위 유틸리티 (여러 모듈에 의존)
    'uiManagers.js',
    // ✅ 에이전트 모드 사전 가드 — contentGeneration.ts에서 import (toastManager 의존 → uiManagers 뒤).
    'agentModeGuard.js',
    'agentProductPolicyUi.js',
    'agentStatusRefreshCoordinator.js',
    'agentLoginCodePrompt.js',
    'apiClient.js',
    'postStorageUtils.js',
    'contentPolicyContext.js',
    // ✅ [SPEC-IMAGE-MODEL-001 Phase 3] localStorage display field absolutepath strip utility.
    //   postManager.ts:saveGeneratedPostFromData / saveGeneratedPost / updatePostImages에서 import.
    //   누락 시 postManager.ts ReferenceError → 게시물 저장 흐름 전체 회귀.
    'imageStorageNormalize.js',
    // ✅ [SPEC-IMAGE-MODEL-001 Phase 4] Safe thumbnail URL extraction + blob batch validate helper.
    //   postListUI.ts:extractDisplayUrl / validateBlobReferences에서 import.
    //   누락 시 postListUI.ts ReferenceError → 게시물 목록 렌더링 전체 회귀.
    'imageDisplayHelpers.js',
    'errorHandlerUtils.js',
    'stabilityUtils.js',
    'headingVideoPreviewUtils.js',
    'veoVideoUtils.js',
    'dialogFocusGuard.js',  // ✅ [2026-08-17] alert/confirm 포커스 가드 (조기 로드)
    'semiAutoImageSearch.js',
    'semiAutoHeadingExtractor.js',
    'headingMarkup.js',
    'articleTableUtils.js',
    'articleTableClipboard.js',
    // UI/이벤트 관련 (마지막에 로드)
    'categoryModalUtils.js',
    'appEventsHandler.js',
    // [2026-11-24] 계정 목록 — settingsAgentOverview 가 import 하므로 먼저 로드. settingsAgentAcct 접두사로 유일.
    'settingsAgentAccounts.js',
    // [2026-12-01] One login word per agent + per-agent folds - settingsAgentOverview / settingsModal import them (agentLoginState* · settingsAgentFold* prefixes).
    'agentLoginState.js',
    'settingsAgentFold.js',
    'settingsAgentOverview.js',
    // [2026-12-01] Saved-login lines of the 로그인 관리 window (modules/loginManageDialog imports them; View first). Prefix loginHub* keeps names unique.
    'settingsLoginHubView.js',
    'settingsLoginHub.js',
    'settingsModal.js',
  ];
  let utilsSource = '';
  for (const utilFile of utilsModules) {
    const utilPath = path.join(utilsDir, utilFile);
    try {
      await access(utilPath);
      let content = await readFile(utilPath, 'utf-8');
      // CommonJS exports 제거 - 더 정교한 처리
      content = content
        .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
        // ✅ [FIX] 체인된 void 0 선언 제거 (exports.a = exports.b = exports.c = void 0;)
        .replace(/^exports\.\w+\s*(=\s*exports\.\w+\s*)*=\s*void\s+0;\s*$/gm, '')
        // exports.xxx = void 0; 제거 (단일 선언)
        .replace(/exports\.(\w+)\s*=\s*void\s+0;\s*/g, '')
        // exports.xxx = xxx; 제거 (이미 정의된 변수 재할당)
        .replace(/exports\.(\w+)\s*=\s*\1;/g, '')
        // exports.xxx = ClassName.getInstance(); 형태 처리
        .replace(/exports\.(\w+)\s*=\s*(\w+)\.getInstance\(\);/g, 'const $1 = $2.getInstance();')
        // exports.xxx = {...}; 형태는 const xxx = {...}; 로 변환 (중요!)
        // exports.xxx = function... 형태도 const xxx = function...으로 변환
        .replace(/^(\s*)exports\.(\w+)\s*=\s*(\{|\[|function|class|new\s)/gm, '$1const $2 = $3')
        // 남은 exports.xxx = 값; 형태 처리
        .replace(/^(\s*)exports\.(\w+)\s*=\s*([^;=]+);/gm, (match, indent, name, value) => {
          // 이미 처리됐거나, 다른 exports를 참조하면 삭제
          if (value.trim() === name) return '';
          if (value.includes('exports.')) return '';
          return `${indent}const ${name} = ${value};`;
        })
        .replace(/exports\.default\s*=/g, '// exports.default =')
        .replace(/module\.exports\s*=/g, '// module.exports =');
      // ✅ [FIX] 남은 exports.XXX 참조를 XXX로 변환 (읽기 참조)
      content = content.replace(/exports\.(\w+)/g, '$1');
      // require 문 제거 (utils 간 의존성)
      content = content.replace(/const\s+\{[^}]+\}\s*=\s*require\([^)]+\);\s*/g, '');
      content = content.replace(/const\s+\w+\s*=\s*require\([^)]+\);\s*/g, '');
      utilsSource += `\n// ===== ${utilFile} inlined =====\n${content}\n`;
      console.log(`📦 Inlined utils/${utilFile}`);
    } catch (e) {
      console.warn(`⚠️ utils/${utilFile} not found`);
    }
  }

  // ✅ [2026-01-25] components 모듈들 복사 (UI 컴포넌트)
  // renderer.ts에서 import하는 모든 components 포함
  const componentsDir = path.join(projectRoot, 'dist', 'renderer', 'components');
  const componentModules = [
    // [2026-09-02] 그리드 타일 클릭 → ‹ › 뷰어. ProgressModal 이 부른다
    'ProgressImageViewer.js',
    'ProgressModal.js',
    'VeoProgressOverlay.js',
    'PromptEditModal.js',
    'HeadingImageSettings.js',
    // ✅ [v2.10.85 HOTFIX] SPEC-IMAGE-RECOVERY-001 차단형 모달 — renderer.ts:1490에서
    //   dynamic import 했지만 인라인 빌드에서 404 silent fail → IP 차단/시간 한도 등
    //   복구 모달이 안 떠 사용자가 무한 재시도 → 자원 낭비/접근 차단 심화.
    'RecoveryBlockingModal.js',
    'RecoveryFollowupActions.js',
  ];
  let componentsSource = '';
  for (const compFile of componentModules) {
    const compPath = path.join(componentsDir, compFile);
    try {
      await access(compPath);
      let content = await readFile(compPath, 'utf-8');
      // CommonJS exports 제거 - 더 정교한 처리
      content = content
        .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
        // ✅ [FIX] 체인된 void 0 선언 제거
        .replace(/^exports\.\w+\s*(=\s*exports\.\w+\s*)*=\s*void\s+0;\s*$/gm, '')
        .replace(/exports\.(\w+)\s*=\s*void\s+0;\s*/g, '')
        .replace(/exports\.(\w+)\s*=\s*\1;/g, '')
        .replace(/exports\.(\w+)\s*=\s*(\w+)\.getInstance\(\);/g, 'const $1 = $2.getInstance();')
        // exports.xxx = {...}; 형태는 const xxx = {...}; 로 변환
        .replace(/^(\s*)exports\.(\w+)\s*=\s*(\{|\[|function|class|new\s)/gm, '$1const $2 = $3')
        // exports.xxx = 값; 형태는 const xxx = 값;으로 변환
        .replace(/^(\s*)exports\.(\w+)\s*=\s*([^;=]+);/gm, (match, indent, name, value) => {
          if (value.trim() === name) return '';
          if (value.includes('exports.')) return '';
          return `${indent}const ${name} = ${value};`;
        })
        .replace(/exports\.default\s*=/g, '// exports.default =')
        .replace(/module\.exports\s*=/g, '// module.exports =');
      // ✅ [FIX] 남은 exports.XXX 참조를 XXX로 변환
      content = content.replace(/exports\.(\w+)/g, '$1');
      // require 문 제거
      content = content.replace(/const\s+\{[^}]+\}\s*=\s*require\([^)]+\);\s*/g, '');
      content = content.replace(/const\s+\w+\s*=\s*require\([^)]+\);\s*/g, '');
      // ✅ [FIX] window fallback 선언 제거 (const xxx = window.xxx || {...})
      // 다른 모듈에서 이미 정의된 변수와 충돌 방지
      content = content.replace(/^const\s+(\w+)\s*=\s*window\.\1\s*\|\|\s*\{[^}]*\};\s*$/gm, '// $1 uses global from other module');
      content = content.replace(/^const\s+(\w+)\s*=\s*window\.\1\s*\|\|[^;]+;\s*$/gm, '// $1 uses global from other module');
      componentsSource += `\n// ===== ${compFile} inlined =====\n${content}\n`;
      console.log(`📦 Inlined components/${compFile}`);
    } catch (e) {
      console.warn(`⚠️ components/${compFile} not found`);
    }
  }
  // utils에 components 추가
  utilsSource += componentsSource;

  // Renderer modules import these shared image-policy files from outside
  // src/renderer. The CommonJS concatenator removes require(), so their
  // implementations must be inlined before every renderer consumer.
  const rendererRuntimeDependencyFiles = [
    {
      // [2026-10-10] 젠스파크 모델 표 — gensparkLoginUi 가 값으로 가져온다(순수 파일, import 없음).
      label: 'image/genspark/gensparkModels.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'genspark', 'gensparkModels.js'),
    },
    {
      // [2026-09-10] 에이전트 모델 후보 목록 — agentModelSelect 가 값으로 가져온다.
      //   렌더러 밖(runtime/) 모듈이라 등록하지 않으면 tsc/빌드는 통과하고 화면에서만 터진다.
      label: 'runtime/agentModelPolicy.js',
      filePath: path.join(projectRoot, 'dist', 'runtime', 'agentModelPolicy.js'),
    },
    {
      label: 'automation/ftcDisclosurePresets.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'ftcDisclosurePresets.js'),
    },
    {
      // [2026-08-26] 키워드 앞배치 판정 — contentGeneration 이 값으로 가져온다.
      //   등록하지 않으면 tsc/lint 는 통과하고 런타임에서만 터진다(인라인 번들 계약).
      label: 'content/keywordTitlePrefixPolicy.js',
      filePath: path.join(projectRoot, 'dist', 'content', 'keywordTitlePrefixPolicy.js'),
    },
    {
      // [2026-11-05] 업종 판정 + 각도 제외 표 — businessAngleRotation 이 값으로 가져온다(import 0 인 순수 파일, 최상위 이름은 BIZ_IND_ 접두로 유일).
      label: 'content/businessIndustryDetector.js',
      filePath: path.join(projectRoot, 'dist', 'content', 'businessIndustryDetector.js'),
    },
    {
      // [2026-10-22] 요청사항 합치기(mergeCustomPrompt) — contentGeneration · 연속발행 · 다중계정 · 풀오토가 값으로 가져온다.
      label: 'contentRequestSections.js',
      filePath: path.join(projectRoot, 'dist', 'contentRequestSections.js'),
    },
    {
      label: 'automation/publishFailureClassifier.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'publishFailureClassifier.js'),
    },
    {
      // [2026-10-09] richTextPaste(렌더러 번들)가 붙여넣기 도착 대기 헬퍼를 import 한다 — 등록 누락이면 런타임 ReferenceError.
      label: 'automation/pasteArrival.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'pasteArrival.js'),
    },
    {
      // [2026-11-27] richTextPaste(렌더러 번들)가 막대 없는 표를 마크다운 표로 바꾸는 헬퍼를 import 한다.
      label: 'automation/barePipeTable.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'barePipeTable.js'),
    },
    {
      // [2026-11-29] richTextPaste(렌더러 번들)가 새 서식 문단 그리기(renderModernParagraph)를 import 한다.
      //   import 0 인 순수 파일, 최상위 이름은 modern/MODERN_ 접두로 유일.
      label: 'automation/modernInlineFormat.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'modernInlineFormat.js'),
    },
    {
      // [2026-12-17] richTextPaste(렌더러 번들)가 "항목 : 값" 줄 묶기(mergeLabelValueRuns · tightenLabelValueRuns)를 import 한다.
      //   import 0 인 순수 파일, 최상위 이름은 labelValue/LABEL_VALUE_ 로 유일.
      label: 'automation/labelValueLines.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'labelValueLines.js'),
    },
    {
      // [2026-12-30] richTextPaste(렌더러 번들)가 문단 정렬 값(PARAGRAPH_ALIGN)을 import 한다.
      //   import 0 인 순수 파일, 최상위 이름은 PARAGRAPH_ALIGN 접두로 유일.
      label: 'automation/paragraphAlign.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'paragraphAlign.js'),
    },
    {
      // [2026-08-26] 붙여넣기 줄바꿈 미리보기 — fullAutoFlow 가 값으로 가져온다.
      //   미리보기와 발행 결과가 갈리지 않도록 같은 함수를 쓴다.
      label: 'automation/richTextPaste.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'richTextPaste.js'),
    },
    {
      label: 'content/mobileLineBalance.js',
      filePath: path.join(projectRoot, 'dist', 'content', 'mobileLineBalance.js'),
    },
    {
      // [2026-09-01] 소제목별 카메라 시점 순환 — fullAutoFlow 가 값으로 가져온다.
      //   등록하지 않으면 tsc/lint/유닛테스트는 전부 통과하고 런타임에서만 ReferenceError 로 터진다.
      label: 'image/imageViewpointRotation.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'imageViewpointRotation.js'),
    },
    {
      // [2026-08-26] 에이전트 잔여 배찌 문구 — agentQuotaBadge 가 값으로 가져온다.
      label: 'agentCli/usageBadge.js',
      filePath: path.join(projectRoot, 'dist', 'agentCli', 'usageBadge.js'),
    },
    {
      // [2026-11-03] Default agent model + the card's status-line text - agentQuotaBadge / agentModelSelect / priceInfoModal import it.
      label: 'agentCli/agentModelDefaults.js',
      filePath: path.join(projectRoot, 'dist', 'agentCli', 'agentModelDefaults.js'),
    },
    {
      label: 'runtime/textModelConstants.js',
      filePath: path.join(projectRoot, 'dist', 'runtime', 'textModelConstants.js'),
    },
    {
      // [2026-09-03 가드] 렌더러 3곳(contentGeneration·priceInfoModal·imageNarrativeQuickMode)이 import 하는데 번들에 정의가 없었다.
      //   textModelConstants·geminiTextModelNormalization 뒤에 온다 — 상위 const 가 그 값을 참조한다.
      // [2026-09-10] modelRegistry 가 값으로 가져온다 — 반드시 그 **앞에** 인라인돼야 한다.
      label: 'runtime/openaiReasoningFamily.js',
      filePath: path.join(projectRoot, 'dist', 'runtime', 'openaiReasoningFamily.js'),
    },
    {
      label: 'runtime/modelRegistry.js',
      filePath: path.join(projectRoot, 'dist', 'runtime', 'modelRegistry.js'),
    },
    {
      label: 'image/contextualImagePrompt.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'contextualImagePrompt.js'),
    },
    {
      label: 'image/referenceImagePolicy.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'referenceImagePolicy.js'),
    },
    {
      label: 'image/shoppingReferenceGeneration.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'shoppingReferenceGeneration.js'),
    },
    {
      // [2026-09-02] 쇼핑커넥트 OpenAI 이미지 모델 교정 — 렌더러 두 경로가 import 한다
      label: 'image/openaiImageModelReconcile.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'openaiImageModelReconcile.js'),
    },
    {
      // [2026-09-03 런타임 ReferenceError] richTextPaste(렌더러 번들)가 paragraphGroupSizes 를 import 한다 — 등록 누락이었다
      label: 'content/sentenceParagraphs.js',
      filePath: path.join(projectRoot, 'dist', 'content', 'sentenceParagraphs.js'),
    },
    {
      // [2026-09-03 가드] licenseUI 가 import — 번들에 정의가 없었다(FREE_TRIAL_DAILY_PUBLISH_LIMIT 호출만 존재).
      label: 'freeTrialPolicy.js',
      filePath: path.join(projectRoot, 'dist', 'freeTrialPolicy.js'),
    },
    {
      // [2026-09-03 가드] scheduleManager 가 import — 번들에 정의가 없었다(selectScheduledPostCandidate 호출만 존재).
      label: 'scheduler/scheduledPostLookupPolicy.js',
      filePath: path.join(projectRoot, 'dist', 'scheduler', 'scheduledPostLookupPolicy.js'),
    },
    {
      label: 'image/publishImageSequence.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'publishImageSequence.js'),
    },
    {
      label: 'shared/previousPostPolicy.js',
      filePath: path.join(projectRoot, 'dist', 'shared', 'previousPostPolicy.js'),
    },
    {
      label: 'shared/categoryTaxonomy.js',
      filePath: path.join(projectRoot, 'dist', 'shared', 'categoryTaxonomy.js'),
    },
    {
      // [2026-08-19] continuousPublishing 이 최소 발행 간격 정책을 쓴다.
      //   여기 등록하지 않으면 번들에서 import 가 걷히고 런타임에 ReferenceError 가 난다.
      label: 'automation/publishIntervalPolicy.js',
      filePath: path.join(projectRoot, 'dist', 'automation', 'publishIntervalPolicy.js'),
    },
    // [NAVER FULL AUTO 2026-09-24] 완전자동 이미지 코어 — pipelineConfig · publishingHandlers ·
    //   continuousPublishing · multiAccountManager · costAndAutoGen 이 값으로 가져온다.
    //   의존 순서: policy → slots → decision → request → runner, queueStatus · asset 은 policy 만 본다.
    {
      label: 'image/fullAuto/fullAutoImagePolicy.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'fullAutoImagePolicy.js'),
    },
    {
      label: 'image/fullAuto/fullAutoImageSlots.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'fullAutoImageSlots.js'),
    },
    {
      label: 'image/fullAuto/fullAutoPublishDecision.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'fullAutoPublishDecision.js'),
    },
    {
      label: 'image/fullAuto/fullAutoImageRequest.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'fullAutoImageRequest.js'),
    },
    {
      // [2026-10-10] 젠스파크 발행 이미지 "미리 한꺼번에" 판단(순수 파일, import 없음) — multiAccountManager 가 값으로 가져온다.
      label: 'image/fullAuto/gensparkBodyPrefetch.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'gensparkBodyPrefetch.js'),
    },
    {
      // [2026-12-28] The whole-article photo request (pure file): multiAccountManager and headingImageGen import it by value.
      label: 'image/fullAuto/collectPhotosJob.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'collectPhotosJob.js'),
    },
    {
      label: 'image/fullAuto/fullAutoImageRunner.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'fullAutoImageRunner.js'),
    },
    {
      label: 'image/fullAuto/fullAutoQueueStatus.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'fullAutoQueueStatus.js'),
    },
    {
      label: 'image/fullAuto/fullAutoImageAsset.js',
      filePath: path.join(projectRoot, 'dist', 'image', 'fullAuto', 'fullAutoImageAsset.js'),
    },
    // [2026-11-24] 생성 멈춤 창 · 이어 가기 — 순수 파일(식별자 gstop 접두 유일). 의존 순서: stopClassifier → stageGate → resumeRecord · shoppingSlots.
    {
      label: 'generationStop/stopClassifier.js',
      filePath: path.join(projectRoot, 'dist', 'generationStop', 'stopClassifier.js'),
    },
    {
      label: 'generationStop/stageGate.js',
      filePath: path.join(projectRoot, 'dist', 'generationStop', 'stageGate.js'),
    },
    {
      label: 'generationStop/resumeRecord.js',
      filePath: path.join(projectRoot, 'dist', 'generationStop', 'resumeRecord.js'),
    },
    {
      label: 'generationStop/shoppingSlots.js',
      filePath: path.join(projectRoot, 'dist', 'generationStop', 'shoppingSlots.js'),
    },
  ];

  let rendererRuntimeDependencySource = '';
  for (const dependency of rendererRuntimeDependencyFiles) {
    await access(dependency.filePath);
    const content = sanitizeRendererRuntimeDependency(
      await readFile(dependency.filePath, 'utf-8'),
    );
    rendererRuntimeDependencySource += `\n// ===== ${dependency.label} inlined =====\n${content}\n`;
    console.log(`Inlined ${dependency.label}`);
  }

  // ✅ [2026-02-24] modules 디렉토리 인라인 (renderer.ts에서 추출된 대규모 모듈)
  const modulesDir = path.join(projectRoot, 'dist', 'renderer', 'modules');
  const modulesFiles = [
    'museWebConnect.js',
    // [2026-09-02] 수집 이미지 → 모달 미리보기 형태 변환 · 프롬프트대로 루프의 자리 추적 (function 선언만이라 순서 무관)
    'collectedImagePreview.js',
    'headingControlPanel.js',
    'sentenceEndingControl.js',    // [2026-12-27] 말투 칸 아래 「말끝」 고르기 — 의존 없음(쓰는 모듈보다 먼저)
    'publishFlowChooser.js',       // [2026-10-13] 글 발행하기 탭 흐름 선택(가져오기/앱 생성) — 의존 없음
    'bodyEmphasisControl.js',

    'photoModeReset.js',
    'imagePreviewBatch.js',
    'imagePickerPreview.js', // Shared large preview for image replacement/addition grids.
    // ✅ [Phase 5B] renderer.ts에서 추출된 모듈 (의존성 순서: 유틸→DOM캐시→이미지→포스트→기능)
    'rendererUtils.js',            // 5B-1: 이벤트리스너, DOM캐시, 디바운스, 버튼, 로깅
    'imageSettingsSyncUi.js',      // [2026-11-03] 이미지 설정 변경 알림 → 화면 다시 그리기 (imageSettingsSync 뒤, 쓰는 모듈 앞)
    'unifiedDOMCache.js',          // 5B-2: UnifiedDOMCache 객체
    'headingImageCaption.js',      // Selected-photo source field; uses imageHelpers utilities above.
    'imageManagerCore.js',         // 5B-3: ImageManager + imageHistoryStack
    'imageSyncService.js',         // 5B-4: 이미지 동기화 서비스
    'costAndAutoGen.js',           // 5B-6: 비용 안전 + 자동 이미지 생성
    'ldbDestinationSelection.js', // Actual account/category renderer selection
    'ldbDraftImport.js', // Draft and heading image receiver for the extension bridge
    'ldbHandoffPresentation.js', // Navigate to the completed article/image handoff
    'ldbAutoDraftSave.js', // Opt-in LDB auto draft save through the semi-auto handler
    'postManager.js',              // 5B-5: 포스트 CRUD (renderer.ts에서 삭제된 함수들)
    'contentPreviewAndLibrary.js', // 5B-7: 이미지 라이브러리 + 탭 + 템플릿
    // ✅ [2026-02-26] renderer.ts에서 import하는 모든 모듈 완전 포함
    'promptTranslation.js',
    'paywallSystem.js',
    'enhancedFetch.js',
    'credentialsSave.js',
    'charCountDisplay.js',
    'tutorialsTab.js',
    'apiGuideModals.js',
    // [2026-11-03] 에이전트 원버튼 연결 흐름 + 기동 게이트 칩/정렬 — priceInfoModal·startupEngineGate 가 쓰므로 먼저 로드
    //   (agentLoginCodePrompt 는 utils 블록에서 이미 앞에 있다). 식별자는 agentConnect 접두사로 유일.
    'agentConnectFlow.js',
    'agentConnectGate.js',
    'priceInfoModal.js',
    'agentQuotaBadge.js',          // [2026-08-26] 에이전트 구독 잔여 배찌
    'noticeAdmin.js',
    'imageAiDisclosureSetting.js',
    'codexReferenceImages.js',  // [2026-11-11] 이미지 탭 참고 사진 칸 (imageManagementTab·headingImageGen 이 import — 먼저 로드)
    'imageManagementTab.js',
    'guideModals.js',
    'dashboardUI.js',
    'tailUIUtils.js',
    'formUtilities.js',
    'aiAssistant.js',
    'scheduleDistributor.js',  // ✅ [2026-03-17] 예약 시간 분산 유틸리티 (continuousPublishing보다 먼저 로드 필수)
    'localFolderImageLoader.js', // ✅ [2026-03-23] 로컬 폴더 이미지 로더 (continuousPublishing/publishingHandlers에서 window 전역 호출 필요)
    // ✅ [v2.10.84 HOTFIX] OpenAI 이미지 가드 — publishingHandlers/continuousPublishing이 호출.
    //   이전: 3곳에서 await import('./openaiImageGuard.js') dynamic import 사용 →
    //   renderer 인라인 빌드에서 .js 파일이 없어 404 → catch silent fail → OpenAI 가드 우회 → 과금 위험.
    //   수정: 정적 inline + 호출지점에서 동적 import 제거 (static import로 변경).
    'openaiImageGuard.js',
    // [2026-11-07] 연속발행·다중계정 시작 전 에이전트/Codex 이미지 연결 확인 — 두 모듈이 호출하므로 먼저 로드
    //   (agentConnectFlow·agentConnectGate 는 위에서 이미 로드). 식별자는 publishPreflight 접두사로 유일.
    'publishStartPreflight.js',
    // [2026-11-24] 생성이 멈췄을 때 막는 창 + 이어 가기 관문 (continuousPublishing · multiAccountManager · fullAutoFlow 가 호출 — 먼저 로드). 식별자는 generationStop 접두사로 유일.
    'generationStopModal.js',
    'generationStopGate.js',
    'generationStopImages.js',
    'continuousStopResume.js',
    'fullAutoStopResume.js',      // [2026-11-24] single full-auto: saved stop record + resume (fullAutoFlow · publishingHandlers import it)
    'multiAccountStopResume.js',  // [2026-11-24] multi-account: saved stop record + queue restore (multiAccountManager imports it)
    'generationStopResumeCard.js',
    'pipelineConfig.js',  // [Phase 7.1] 발행 파이프라인 설정 단일 해석처 (publishingHandlers/continuousPublishing/multiAccountManager보다 먼저 로드)
    'accountPauseModal.js',  // [2026-10-09] 메인 화면 발행 중 계정 멈춤 안내 패널 (continuousPublishing/fullAutoFlow 가 import)
    'accountConnectPanel.js',  // [2026-11-03] 🔗 네이버 계정 연결 칸 (accountManageWindow 가 import — 먼저 로드, 메인 화면 #naver-connect-slot 에도 스스로 붙음)
    'accountManageForm.js',  // [2026-10-09] ⚙️ 계정 관리 창의 수정 폼 (accountManageWindow 가 import — 먼저 로드)
    'blogPerformancePanel.js',  // [2026-10-21] 📊 블로그 성과 칸 (blogProfileForm 이 import — 먼저 로드)
    'blogProfileForm.js',  // [2026-10-21] 🧭 블로그 설정 폼 (accountManageWindow 가 import — 먼저 로드)
    'accountManageWindow.js',  // [2026-10-09] ⚙️ 계정 관리 창 (accountPauseModal 의 [풀기] 패널을 쓰므로 그 뒤에 로드)
    'dailyPublishingPanel.js',
    // [2026-12-01] 로그인 관리 window - after agentConnectFlow (agent [로그인]) and the utils above. Prefixes loginManageAgent* / loginManage*.
    'loginManageAgents.js',
    'loginManageDialog.js',
    'quickAgentSelector.js',
    'continuousPublishModeHelpers.js',  // ✅ 연속발행 publishMode 해석 헬퍼 (continuousPublishing보다 먼저 로드)
    'continuousPublishing.js',
    'thumbnailStudioCore.js',
    'thumbnailGenerator.js',
    'intervalJitter.js',  // ✅ [2026-05-23 A5] 발행 간격 jitter 유틸 (multiAccountManager보다 먼저 로드 필수)
    'featureLockModal.js',  // ✅ [2026-05-25 v2.10.353] Pro 기능 잠금 모달 (continuousPublishing/multiAccountManager보다 먼저 로드 필수 — window 글로벌 등록)
    'accountSafetyControls.js',
    'multiAccountManager.js',
    // ✅ [이슈 끝판왕 수집] 저작권 동의 모달 + 수집 모드 (headingImageGen보다 먼저 로드 — declare 참조)
    'issueCollectConsent.js',
    'photoCheckChoice.js',      // [2026-11-15] photo-check choice window + retry loop (issueCollectMode / headingImageGen use it)
    'issueCollectArticle.js',   // [2026-11-03] intro + whole article body for the plan model (before issueCollectMode)
    'imageOnlyReset.js',        // [2026-12-02 v2.11.422] "이미지만 초기화" button + one-picture-replaces-the-slot helper (headingImageGen uses it)
    'issueCollectPlacement.js', // [2026-12-02 v2.11.421] slot decision (AI picture gives way to a real photo) + summary line (before issueCollectMode)
    'issueCollectGallery.js',   // [2026-12-16] progress window "가져온 사진" row (issueCollectMode calls it — before issueCollectMode)
    'issueCollectMode.js',
    // ✅ [공식문서 캡처] 경제·지원금 글 공식 페이지 캡처 모드
    'docCaptureMode.js',
    'headingImageContext.js',
    'headingImageGen.js',
    'imageDisplayGrid.js',
    'accountSettingsManager.js',  // ✅ [2026-03-24] 계정별 설정 관리 (licenseUI보다 먼저 로드 필수 - onAccountLogin/onAccountLogout 의존)
    'globalResetPlan.js',         // ✅ [2026-09-23] 전체 초기화 정책 (licenseUI보다 먼저 로드 필수 - collectWorkStorageKeys 의존)
    'licenseUI.js',
    'scheduleManager.js',
    'localImageModals.js',
    'postListUI.js',
    'videoManager.js',
    'businessAngleRotation.js',  // [2026-06-12] 업체홍보 각도 로테이션 (fullAutoFlow보다 먼저 로드 — window 전역 등록)
    'publishingHandlers.js',
    'fullAutoFlow.js',
    'titleCandidateChips.js',  // [2026-09-30] 반자동 제목 후보 칩 — contentGeneration/postListUI 가 import
    'contentGeneration.js',
    'undoImageChange.js',
    'formAndAutomation.js',
    'thumbnailPreview.js',
    'titleGeneration.js',
    'bestProductModal.js',  // ✅ [2026-03-13] 베스트 상품 수집기 모듈 추가
    // ✅ [SPEC-IMAGE-NARRATIVE-2026 Phase 3] Image narrative mode modules
    'photoArrangeGrid.js',
    'imageNarrativeUpload.js',
    'imageNarrativeReview.js',
    // [2026-09-10] 사진 추론 중지(requestId 슬롯) — imageNarrativeMode/QuickMode/formAndAutomation 이 import
    'visionInferCancel.js',
    // [2026-12-30] 사진 글의 종류 단추. 식별자 photoKind / PHOTO_KIND_ 접두사 (imageNarrativeMode 보다 먼저)
    'photoKindPicker.js',
    'imageNarrativeMode.js',
    'imageNarrativeQuickMode.js',
    // [2026-11-03] 기동 게이트의 화면 마크업 + 이미지 엔진 칸 — startupEngineGate 가 쓰므로 먼저 로드
    //   (이미지 칸이 쓰는 imageCollectEngineConsent 는 아래에서 로드되지만 호출 시점에만 참조한다)
    'startupEngineGateView.js',
    'startupImageEngineGate.js',
    // [2026-09-10] 글생성 엔진 선택 창. [2026-11-17] 기동 때는 더 이상 띄우지 않는다(저장 함수는 아래 모듈이 쓴다)
    'startupEngineGate.js',
    // [2026-11-17] 기동 시 기본 엔진 적용 + CLI 자동 점검·설치 (renderer.ts 시작 시 호출)
    'startupAgentAutoSetupBanner.js',
    'startupAgentAutoSetup.js',
    // [2026-11-03] 지원이 끝난 이미지 엔진을 쓰던 사용자에게 한 번 뜨는 재선택 안내 (renderer.ts 시작 시 호출)
    'retiredImageEngineGate.js',
    // ✅ [v2.11.206] 장소(지도) 미리 확정 UI — 사진 모드 장소 블록
    'placePicker.js',
    'lewordPickApply.js',
    'lewordBoardPicker.js',
    // [2026-12-28] 첫 화면 「오늘의 홈판」. 식별자 todayHome / TODAY_HOME_ 접두사. 자료 → 모양 → 채우기 → 창 → 화면 순서
    'todayHomeData.js',
    // [2026-12-30] 상위 글 비교 카드의 「고쳐서 다시 쓰기」. 식별자 serpRewrite / SERP_REWRITE_ 접두사
    'serpRewrite.js',
    // [2026-12-30] 쿠팡 화면 가져오기. 식별자 coupangGrab / COUPANG_GRAB_ 접두사
    'coupangGrab.js',
    // [2026-12-30] 저장해 둔 업체 정보 불러오기. 식별자 businessProfile / BUSINESS_PROFILE_ 접두사
    'businessProfile.js',
    // [2027-01-01] 업체 명함 꾸미기. 식별자 bizCardPicture / bizCardForm 접두사
    'businessCardPicture.js',
    'businessCardForm.js',
    'todayHomeView.js',
    'todayHomeBlogCategories.js',
    'todayHomeImages.js',
    'todayHomeTitle.js',
    'todayHomeRun.js',
    'todayHomeApply.js',
    'todayHomeSheetView.js',
    'todayHomeSheet.js',
    'todayHomePictures.js',
    'todayHomeShelf.js',
    'todayHomeShelfView.js',
    'todayHomeLinkView.js',
    'todayHomeLink.js',
    'todayHomeBoard.js',
    // [2027-01-01] 업체 홍보 모드의 「손님이 찾는 글감」. 식별자 custNeeds / CUST_NEEDS_ 접두사
    'customerNeedsView.js',
    'customerNeedsSheet.js',
    'agentModelSelect.js',
    // [2026-11-04] 에이전트 글 검수 방식 선택 (priceInfoModal 이 import)
    'agentHarmonyChoice.js',
    // ✅ [SPEC-DROPSHOT-2026] 이미지 생성 스튜디오 (멀티엔진 대량 생성 서브탭)
    'imageGenStudio.js',
    'imageGenStudioCore.js',
    'imageGenStudioLightbox.js',
    'dropshotLoginUi.js',
    // [2026-10-10] 젠스파크 로그인·모델 행
    'gensparkLoginUi.js',
    // [2026-11-03] 관련 사진 찾기 엔진 저작권 동의 게이트 (renderer.ts 가 import)
    'imageCollectEngineConsent.js',
    // [2026-11-03] 소제목 텍스트 포함하기 체크박스 (imageManagementTab·HeadingImageSettings 가 import). 식별자 headingTextSetting 접두사
    'headingImageTextSetting.js',
    // [2026-11-07] 움짤로 만들기 체크박스 + 소제목 카드 "움짤로" 버튼 (imageManagementTab·HeadingImageSettings·imageDisplayGrid 가 import).
    //   식별자 animatedGif / ANIMATED_GIF 접두사. 체크박스 모듈이 카드 모듈보다 먼저 와야 한다(카드가 값을 가져다 쓴다).
    'headingImageAnimatedSetting.js',
    'animatedGifCard.js',
      'articleTableComposer.js',
      'contentPolicyDashboard.js',
      'revenueOperationsDashboard.js',
      'exposedStructureRef.js',
      'aiExperienceToggleGate.js',
  ];
  let modulesSource = rendererRuntimeDependencySource;
  for (const modFile of modulesFiles) {
    const modPath = path.join(modulesDir, modFile);
    try {
      await access(modPath);
      let content = await readFile(modPath, 'utf-8');
      // CommonJS exports 제거 - 더 정교한 처리
      content = content
        .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
        // ✅ [FIX] 체인된 void 0 선언 제거
        .replace(/^exports\.\w+\s*(=\s*exports\.\w+\s*)*=\s*void\s+0;\s*$/gm, '')
        .replace(/exports\.(\w+)\s*=\s*void\s+0;\s*/g, '')
        .replace(/exports\.(\w+)\s*=\s*\1;/g, '')
        .replace(/exports\.(\w+)\s*=\s*(\w+)\.getInstance\(\);/g, 'const $1 = $2.getInstance();')
        // exports.xxx = {...}; 형태는 const xxx = {...}; 로 변환
        .replace(/^(\s*)exports\.(\w+)\s*=\s*(\{|\[|function|class|new\s)/gm, '$1const $2 = $3')
        // exports.xxx = 값; 형태는 const xxx = 값;으로 변환
        .replace(/^(\s*)exports\.(\w+)\s*=\s*([^;=]+);/gm, (match, indent, name, value) => {
          if (value.trim() === name) return '';
          if (value.includes('exports.')) return '';
          return `${indent}const ${name} = ${value};`;
        })
        .replace(/exports\.default\s*=/g, '// exports.default =')
        .replace(/module\.exports\s*=/g, '// module.exports =');
      // ✅ [FIX] 남은 exports.XXX 참조를 XXX로 변환
      content = content.replace(/exports\.(\w+)/g, '$1');
      // require 문 제거
      content = content.replace(/const\s+\{[^}]+\}\s*=\s*require\([^)]+\);\s*/g, '');
      content = content.replace(/const\s+\w+\s*=\s*require\([^)]+\);\s*/g, '');
      // ✅ [FIX] window fallback 선언 제거
      content = content.replace(/^const\s+(\w+)\s*=\s*window\.\1\s*\|\|\s*\{[^}]*\};\s*$/gm, '// $1 uses global from other module');
      content = content.replace(/^const\s+(\w+)\s*=\s*window\.\1\s*\|\|[^;]+;\s*$/gm, '// $1 uses global from other module');
      modulesSource += `\n// ===== modules/${modFile} inlined =====\n${content}\n`;
      console.log(`📦 Inlined modules/${modFile}`);
    } catch (e) {
      console.warn(`⚠️ modules/${modFile} not found`);
    }
  }
  // utilsSource에 modules 추가
  utilsSource += modulesSource;

  // CommonJS를 ES 모듈로 변환
  let sanitized = rendererSource
    // __esModule 제거
    .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
    // require를 제거 (나중에 인라인으로 대체됨)
    .replace(/const\s+(\w+)\s*=\s*require\(["']([^"']+)["']\);\s*/g, '')
    // import 문도 제거 (나중에 인라인으로 대체됨)
    .replace(/import\s+\*\s+as\s+\w+\s+from\s+["']\.\/scheduleAndUI\.js["'];\s*/g, '')
    .replace(/import\s+\{[^}]+\}\s+from\s+["']\.\/scheduleAndUI\.js["'];\s*/g, '')
    .replace(/import\s+\{[^}]+\}\s+from\s+["']\.\/performanceUtils\.js["'];\s*/g, '')
    // exports.xxx를 export로 변환
    .replace(/exports\.(\w+)\s*=/g, 'export const $1 =')
    // exports.default를 export default로 변환
    .replace(/exports\.default\s*=/g, 'export default')
    // module.exports를 export로 변환
    .replace(/module\.exports\s*=/g, 'export default')
    // ⚠️ 위험한 정규식 제거됨 (SyntaxError 원인 해결)
    // require('electron') 같은 코드도 제거 (renderer에서 사용 불가)
    .replace(/require\(['"]electron['"]\)/g, 'null')
    // 남아있는 모든 require 호출 제거
    .replace(/require\([^)]+\)/g, 'null');

  // scheduleAndUI.js가 있다면 인라인으로 포함
  if (scheduleAndUISource) {
    // scheduleAndUI.js를 ES 모듈로 변환
    let scheduleAndUISanitized = scheduleAndUISource
      .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
      // exports.xxx = void 0; 제거 (선언만 하고 나중에 할당하는 패턴)
      .replace(/exports\.(\w+)\s*=\s*void\s+0;\s*/g, '')
      // exports.xxx = xxx; 제거 (이미 선언된 함수를 재할당하는 패턴)
      .replace(/exports\.(\w+)\s*=\s*\1;\s*/g, '')
      // exports.xxx = { ... } 형태를 const xxx = { ... }로 변환
      .replace(/exports\.(\w+)\s*=\s*(\{[\s\S]*?\});/g, (match, name, value) => {
        // 이미 function으로 선언되어 있으면 제거
        if (scheduleAndUISource.includes(`function ${name}(`)) {
          return '';
        }
        return `const ${name} = ${value};`;
      })
      // exports.xxx = 다른값; 형태 처리
      .replace(/exports\.(\w+)\s*=\s*([^;]+);/g, (match, name, value) => {
        // 이미 function으로 선언되어 있으면 제거
        if (scheduleAndUISource.includes(`function ${name}(`)) {
          return '';
        }
        return `const ${name} = ${value};`;
      })
      .replace(/exports\.default\s*=/g, '// exports.default =')
      .replace(/module\.exports\s*=/g, '// module.exports =');

    // require("./scheduleAndUI.js") 제거
    sanitized = sanitized.replace(/const\s+scheduleAndUI_js_1\s*=\s*require\(["'][^"']+["']\);\s*/g, '');
    sanitized = sanitized.replace(/const\s+\w+\s*=\s*require\(["']\.\/scheduleAndUI\.js["']\);\s*/g, '');

    // scheduleAndUI_js_1.initClockAndCalendar() -> initClockAndCalendar()
    sanitized = sanitized.replace(/scheduleAndUI_js_1\.(\w+)/g, '$1');
    sanitized = sanitized.replace(/scheduleAndUI_js_1\[["'](\w+)["']\]/g, '$1');
    // (0, scheduleAndUI_js_1.initClockAndCalendar)() -> initClockAndCalendar()
    sanitized = sanitized.replace(/\(0,\s*scheduleAndUI_js_1\.(\w+)\)/g, '$1');
    sanitized = sanitized.replace(/\(0,\s*scheduleAndUI_js_1\[["'](\w+)["']\]\)/g, '$1');
    // Object.keys(scheduleAndUI_js_1.externalLinks) -> Object.keys(externalLinks)
    sanitized = sanitized.replace(/(\w+)\(scheduleAndUI_js_1\.(\w+)\)/g, '$1($2)');

    // scheduleAndUI 내용을 앞에 추가
    sanitized = `// scheduleAndUI.js inlined\n${scheduleAndUISanitized}\n\n${sanitized}`;
  }

  // categoryPrompts.js 인라인 처리
  if (categoryPromptsSource) {
    let categoryPromptsSanitized = categoryPromptsSource
      .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
      // exports.xxx = void 0; 제거 (선언만)
      .replace(/exports\.(\w+)\s*=\s*void\s+0;\s*/g, '')
      // exports.xxx = ClassName; 제거 (클래스는 이미 정의되어 있음)
      .replace(/exports\.(\w+)\s*=\s*\1;\s*/g, '')
      // exports.xxx = { ... } 형태는 유지하되 클래스가 아닌 경우만
      .replace(/exports\.(\w+)\s*=\s*(\{[\s\S]*?\});/g, (match, name, value) => {
        // 클래스나 함수가 이미 정의되어 있으면 exports 문만 제거
        if (categoryPromptsSource.includes(`class ${name}`) || categoryPromptsSource.includes(`function ${name}(`)) {
          return '';
        }
        return `const ${name} = ${value};`;
      })
      // exports.xxx = 다른값; 형태 처리 (클래스가 아닌 경우만)
      .replace(/exports\.(\w+)\s*=\s*([^;]+);/g, (match, name, value) => {
        // 클래스나 함수가 이미 정의되어 있으면 exports 문만 제거
        if (categoryPromptsSource.includes(`class ${name}`) || categoryPromptsSource.includes(`function ${name}(`)) {
          return '';
        }
        // 클래스 이름과 같은 경우도 제거 (exports.CategoryPromptTemplates = CategoryPromptTemplates;)
        if (value.trim() === name) {
          return '';
        }
        return `const ${name} = ${value};`;
      })
      .replace(/exports\.default\s*=/g, '// exports.default =')
      .replace(/module\.exports\s*=/g, '// module.exports =');

    // require("./categoryPrompts.js") 제거
    sanitized = sanitized.replace(/const\s+categoryPrompts_js_1\s*=\s*require\(["'][^"']+["']\);\s*/g, '');
    sanitized = sanitized.replace(/const\s+\w+\s*=\s*require\(["']\.\/categoryPrompts\.js["']\);\s*/g, '');

    // categoryPrompts_js_1.CategoryPromptTemplates -> CategoryPromptTemplates
    sanitized = sanitized.replace(/categoryPrompts_js_1\.(\w+)/g, '$1');
    sanitized = sanitized.replace(/categoryPrompts_js_1\[["'](\w+)["']\]/g, '$1');
    sanitized = sanitized.replace(/\(0,\s*categoryPrompts_js_1\.(\w+)\)/g, '$1');
    sanitized = sanitized.replace(/\(0,\s*categoryPrompts_js_1\[["'](\w+)["']\]\)/g, '$1');

    // categoryPrompts 내용을 앞에 추가
    sanitized = `// categoryPrompts.js inlined\n${categoryPromptsSanitized}\n\n${sanitized}`;
  }

  // automationHelpers.js 인라인 처리
  if (automationHelpersSource) {
    let automationHelpersSanitized = automationHelpersSource
      .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
      // exports.xxx = void 0; 제거 (선언만) - 여러 개가 한 줄에 있을 수 있음
      .replace(/exports\.(\w+)(\s*=\s*exports\.\w+)*\s*=\s*void\s+0;\s*/g, '')
      // exports.xxx = ClassName; 제거 (클래스는 이미 정의되어 있음)
      .replace(/exports\.(\w+)\s*=\s*\1;\s*/g, '')
      // exports.xxx = { ... } 형태는 유지하되 클래스가 아닌 경우만
      .replace(/exports\.(\w+)\s*=\s*(\{[\s\S]*?\});/g, (match, name, value) => {
        // 클래스나 함수가 이미 정의되어 있으면 exports 문만 제거
        if (automationHelpersSource.includes(`class ${name}`) || automationHelpersSource.includes(`function ${name}(`)) {
          return '';
        }
        return `const ${name} = ${value};`;
      })
      // exports.xxx = 다른값; 형태 처리 (클래스가 아닌 경우만)
      .replace(/exports\.(\w+)\s*=\s*([^;]+);/g, (match, name, value) => {
        // 클래스나 함수가 이미 정의되어 있으면 exports 문만 제거
        if (automationHelpersSource.includes(`class ${name}`) || automationHelpersSource.includes(`function ${name}(`)) {
          return '';
        }
        // 클래스 이름과 같은 경우도 제거 (exports.HashtagGenerator = HashtagGenerator;)
        if (value.trim() === name) {
          return '';
        }
        return `const ${name} = ${value};`;
      })
      .replace(/exports\.default\s*=/g, '// exports.default =')
      .replace(/module\.exports\s*=/g, '// module.exports =');

    // require("./automationHelpers.js") 제거
    sanitized = sanitized.replace(/const\s+automationHelpers_js_1\s*=\s*require\(["'][^"']+["']\);\s*/g, '');
    sanitized = sanitized.replace(/const\s+\{[^}]+\}\s*=\s*require\(["']\.\/automationHelpers\.js["']\);\s*/g, '');
    sanitized = sanitized.replace(/const\s+\w+\s*=\s*require\(["']\.\/automationHelpers\.js["']\);\s*/g, '');

    // automationHelpers_js_1.HashtagGenerator -> HashtagGenerator
    sanitized = sanitized.replace(/automationHelpers_js_1\.(\w+)/g, '$1');
    sanitized = sanitized.replace(/automationHelpers_js_1\[["'](\w+)["']\]/g, '$1');
    sanitized = sanitized.replace(/\(0,\s*automationHelpers_js_1\.(\w+)\)/g, '$1');
    sanitized = sanitized.replace(/\(0,\s*automationHelpers_js_1\[["'](\w+)["']\]\)/g, '$1');

    // automationHelpers 내용을 앞에 추가
    sanitized = `// automationHelpers.js inlined\n${automationHelpersSanitized}\n\n${sanitized}`;
  }

  // performanceUtils.js 인라인 처리
  if (performanceUtilsSource) {
    let performanceUtilsSanitized = performanceUtilsSource
      .replace(/Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);\s*/g, '')
      // exports.xxx = void 0; 제거
      .replace(/exports\.(\w+)(\s*=\s*exports\.\w+)*\s*=\s*void\s+0;\s*/g, '')
      // exports.xxx = ClassName; 제거 (클래스는 이미 정의되어 있음)
      .replace(/exports\.(\w+)\s*=\s*\1;\s*/g, '')
      // exports.xxx = new ClassName(); 형태 처리
      .replace(/exports\.(\w+)\s*=\s*new\s+(\w+)\(\);/g, (match, name, className) => {
        // 이미 const로 선언되어 있으면 exports 문만 제거
        if (performanceUtilsSource.includes(`const ${name} = new ${className}()`)) {
          return '';
        }
        return `const ${name} = new ${className}();`;
      })
      // exports.xxx = 다른값; 형태 처리
      .replace(/exports\.(\w+)\s*=\s*([^;]+);/g, (match, name, value) => {
        // 클래스나 함수가 이미 정의되어 있으면 exports 문만 제거
        if (performanceUtilsSource.includes(`class ${name}`) || performanceUtilsSource.includes(`function ${name}(`)) {
          return '';
        }
        // 클래스 이름과 같은 경우도 제거
        if (value.trim() === name) {
          return '';
        }
        // 이미 const로 선언되어 있으면 exports 문만 제거
        if (performanceUtilsSource.includes(`const ${name} =`)) {
          return '';
        }
        return `const ${name} = ${value};`;
      })
      .replace(/exports\.default\s*=/g, '// exports.default =')
      .replace(/module\.exports\s*=/g, '// module.exports =');

    // require("./performanceUtils.js") 제거
    sanitized = sanitized.replace(/const\s+performanceUtils_js_1\s*=\s*require\(["'][^"']+["']\);\s*/g, '');
    sanitized = sanitized.replace(/const\s+\{[^}]+\}\s*=\s*require\(["']\.\/performanceUtils\.js["']\);\s*/g, '');
    sanitized = sanitized.replace(/const\s+\w+\s*=\s*require\(["']\.\/performanceUtils\.js["']\);\s*/g, '');

    // performanceUtils_js_1.xxx -> xxx
    sanitized = sanitized.replace(/performanceUtils_js_1\.(\w+)/g, '$1');
    sanitized = sanitized.replace(/performanceUtils_js_1\[["'](\w+)["']\]/g, '$1');
    sanitized = sanitized.replace(/\(0,\s*performanceUtils_js_1\.(\w+)\)/g, '$1');

    // performanceUtils 내용을 가장 앞에 추가
    sanitized = `// performanceUtils.js inlined\n${performanceUtilsSanitized}\n\n${sanitized}`;
  }

  // ✅ [2026-01-25] utils 모듈들을 가장 앞에 추가 (의존성 순서 주의)
  // [2026-09-03 TDZ] 앞에 붙일수록(prepend) 번들에서 뒤로 간다. runtime 모듈(import 0)이 번들 최상단에 오도록 utils 를 먼저 붙이고 runtime 을 나중에 붙인다.
  //   반대였을 때: 의존 파일 modelRegistry 의 상위 const 가 GEMINI_TEXT_MODELS 를 선언 전에 읽어 `Cannot access before initialization` 으로 렌더러가 죽었다.
  if (utilsSource) {
    sanitized = `// ===== UTILS MODULES INLINED =====\n${utilsSource}\n// ===== END UTILS MODULES =====\n\n${sanitized}`;
  }

  if (runtimeSource) {
    sanitized = `// ===== RUNTIME MODULES INLINED =====\n${runtimeSource}\n// ===== END RUNTIME MODULES =====\n\n${sanitized}`;
  }

  // ✅ [2026-01-25] 모든 남은 _js_N 모듈 참조 제거 — [2026-09-03] 같은 모듈을 두 import 문으로 들이면 tsc 가 _js_2 를 낸다(renderer.ts 의 settingsModal) (categoryModalUtils, appEventsHandler 등)
  // (0, xxx_js_\d+.functionName)() -> functionName()
  // Only unwrap calls; slice(0, importedConstant) must retain its argument list.
  sanitized = sanitized.replace(/\(0,\s*(\w+)_js_\d+\.(\w+)\)(?=\s*\()/g, '$2');
  // xxx_js_\d+.functionName -> functionName
  sanitized = sanitized.replace(/(\w+)_js_\d+\.(\w+)/g, '$2');
  // xxx_js_\d+['functionName'] -> functionName
  sanitized = sanitized.replace(/(\w+)_js_\d+\[["'](\w+)["']\]/g, '$2');

  // ✅ [2026-03-24] tsc가 .js 확장자 없이 import한 모듈에 대해 _1 suffix를 사용하는 패턴 정리
  // time24Select_1.createTime24Select → createTime24Select 등
  // (0, time24Select_1.functionName)() -> functionName()
  sanitized = sanitized.replace(/\(0,\s*time24Select_1\.(\w+)\)/g, '$1');
  // time24Select_1.functionName -> functionName
  sanitized = sanitized.replace(/time24Select_1\.(\w+)/g, '$1');

  // 브라우저 번들에서 실행할 수 없는 호출만 제거한다.
  // appEventsHandler는 위에서 인라인되므로 초기화 호출을 제거하면 IPC 이벤트가 전부 끊긴다.
  const utilsFunctionsToComment = [
    'initCategorySelectionListener',
    'cleanupAllMemoryManagers',
  ];
  utilsFunctionsToComment.forEach(funcName => {
    // funcName(); 형태의 호출 주석 처리
    const callPattern = new RegExp(`^(\\s*)(${funcName})\\(\\);`, 'gm');
    sanitized = sanitized.replace(callPattern, '$1// [BROWSER] $2();');
  });

  // ✅ [2026-01-25] 모든 utils 모듈이 인라인되므로 fallback 불필요
  // 중복 선언 오류 방지를 위해 fallback 제거
  const fallbackDefinitions = `
// ===== [BROWSER NOTE] =====
// 모든 utils 및 components 모듈이 인라인되어 별도 fallback 불필요
`;
  sanitized = fallbackDefinitions + sanitized;

  // ✅ [v2.10.41] 정규식 기반 console.log drop 폐기 → no-op 교체로 전환
  //   v2.10.32~40 정규식은 다양한 syntax 케이스를 못 잡음 (사용자 보고: SyntaxError 반복)
  //   근본 해결: 코드를 한 글자도 안 건드리고, 렌더러 시작 시 console 메서드를 no-op으로 교체
  //
  //   원리: 빈 함수로 console.log/info/debug 덮어쓰기 (warn/error는 보존)
  //     - 코드 원본 100% 보존 → syntax error 발생 자체가 불가능
  //     - 모든 console.log 호출(어디 위치든) 자동으로 no-op 실행 → IPC 부하 0
  //     - 정규식이 못 잡던 화살표 본문, 중첩 호출, 객체 인자 등도 100% 차단
  //
  //   기본 ON. ECC_KEEP_CONSOLE_LOG=1로 옵트아웃 (디버깅 시).
  if (process.env.ECC_KEEP_CONSOLE_LOG !== '1') {
    const noopPrelude = `// ✅ [v2.10.41] console.log/info/debug no-op 교체 — IPC 부하 차단 (warn/error는 보존)
(function(){
  if (typeof window !== 'undefined' && !window.__ECC_KEEP_CONSOLE_LOG) {
    var _noop = function(){};
    try { console.log = _noop; } catch(e) {}
    try { console.info = _noop; } catch(e) {}
    try { console.debug = _noop; } catch(e) {}
  }
})();
`;
    sanitized = noopPrelude + sanitized;
    console.log('📉 [v2.10.41] console.log/info/debug no-op 교체 (코드 무수정, syntax 영구 안전)');
  } else {
    console.log('📋 [v2.10.41] ECC_KEEP_CONSOLE_LOG=1 → console.log 보존');
  }

  // ✅ APP_VERSION inject (renderer.ts:3 'runtime/version.generated.js' import는 inline 누락 →
  //   require → null 치환 + version_generated_js_1.APP_VERSION → APP_VERSION 치환 후 미정의)
  let appVersion = 'unknown';
  try {
    const versionFilePath = path.join(projectRoot, 'src', 'runtime', 'version.generated.ts');
    const versionContent = await readFile(versionFilePath, 'utf-8');
    const m = versionContent.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
    if (m) appVersion = m[1];
  } catch {
    // 누락 시 'unknown'으로 fallback (renderer 동작은 유지, 버전 표시만 unknown)
    console.warn('⚠️ src/runtime/version.generated.ts not found — APP_VERSION="unknown"');
  }

  const finalRenderer = `// Auto-generated by copy-static.mjs to run inside the renderer (ES module context)
const APP_VERSION = '${appVersion}';
${sanitized}`;

  // Runtime-only helpers can be referenced after CommonJS imports are stripped.
  // Fail the build here instead of shipping a renderer-only ReferenceError.
  const REQUIRED_RENDERER_RUNTIME_SYMBOLS = [
    'normalizeGeminiTextModelId',
    'collapseDuplicateLeadingYearTitle',
    'applyKeywordPrefixToTitle',
    'buildContextAwarePromptCacheKey',
    'compactImageContextText',
    'enrichImageItemsWithArticleContext',
    'resolveSectionContentForImage',
    'shouldUseStructuredImageContext',
    'deduplicateReferenceImages',
    'extractShoppingReferenceSource',
    'isShoppingReferenceImageEngine',
    'resolveShoppingImageGenerationPolicy',
    'resolveShoppingRepresentativeReference',
    'resolveShoppingCollectedImagePlacement',
    'resolveUsableShoppingReferenceSource',
    'createShoppingRepresentativeThumbnail',
    'normalizePublishImageSequence',
  ];
  const missingRuntimeSymbols = REQUIRED_RENDERER_RUNTIME_SYMBOLS.filter((symbol) => {
    const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return !new RegExp(`\\bfunction\\s+${escaped}\\s*\\(`).test(finalRenderer);
  });
  if (missingRuntimeSymbols.length > 0) {
    throw new Error(
      `Renderer runtime helper missing after inlining: ${missingRuntimeSymbols.join(', ')}`,
    );
  }

  const REQUIRED_RENDERER_RUNTIME_VALUES = [
    'CLAUDE_MODELS',
    'FTC_DISCLOSURE_PRESETS',
    'OPENAI_TEXT_MODELS',
  ];
  const missingRuntimeValues = REQUIRED_RENDERER_RUNTIME_VALUES.filter((symbol) => {
    const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return !new RegExp(`\\b(?:const|let|var)\\s+${escaped}\\s*=`).test(finalRenderer);
  });
  if (missingRuntimeValues.length > 0) {
    throw new Error(
      `Renderer runtime value missing after inlining: ${missingRuntimeValues.join(', ')}`,
    );
  }

  // Required side-effect initializers must survive CommonJS stripping and inlining.
  // A missing call leaves the UI running but silently disconnects main-process events.
  const REQUIRED_RENDERER_BOOTSTRAP_CALLS = [
    {
      name: 'initAllAppEventHandlers',
      pattern: /\binitAllAppEventHandlers\s*\(\s*\)\s*;/,
    },
  ];
  const missingBootstrapCalls = REQUIRED_RENDERER_BOOTSTRAP_CALLS
    .filter(({ pattern }) => !pattern.test(finalRenderer))
    .map(({ name }) => name);
  if (missingBootstrapCalls.length > 0) {
    throw new Error(
      `Renderer bootstrap call missing after inlining: ${missingBootstrapCalls.join(', ')}`,
    );
  }

  // Content Quality V3 publication provenance crosses several files that are
  // concatenated into one browser script. Verify the assembled, pre-minified
  // source so a missing module, order drift, or CommonJS rewrite cannot strip
  // the fail-closed marker/capability before the renderer invokes main.
  const REQUIRED_CONTENT_QUALITY_V3_RENDERER_OUTPUT_TOKENS = [
    'executeUnifiedAutomation',
    'executeFullAutoFlow',
    'executeSemiAutoFlow',
    '_contentQualityV3PostId',
    '_contentQualityV3Required',
    '_contentQualityV3PublishHandoff',
    'runAutomation',
  ];
  const REQUIRED_CONTENT_QUALITY_V3_RENDERER_RELAY_PATTERNS = [
    {
      name: 'unified publication entrypoint',
      pattern: /\basync\s+function\s+executeUnifiedAutomation\s*\(\s*formData\s*\)/,
    },
    {
      name: 'full-auto publication delegation',
      pattern: /\breturn\s+await\s+executeFullAutoFlow\s*\(\s*formData\s*\)/,
    },
    {
      name: 'semi-auto publication delegation',
      pattern: /\breturn\s+await\s+executeSemiAutoFlow\s*\(\s*formData\s*\)/,
    },
    {
      name: 'durable V3 post identity relay',
      pattern: /_contentQualityV3PostId\s*:\s*structuredContent\?\._contentQualityV3PostId/,
    },
    {
      name: 'V3 required marker relay',
      pattern: /_contentQualityV3Required\s*:\s*structuredContent\?\._contentQualityV3Required/,
    },
    {
      name: 'V3 one-shot handoff relay',
      pattern: /_contentQualityV3PublishHandoff\s*:\s*structuredContent\?\._contentQualityV3PublishHandoff/,
    },
    {
      name: 'main automation IPC dispatch',
      pattern: /\.call\s*\(\s*['"]runAutomation['"]\s*,\s*\[\s*payload\s*\]/,
    },
  ];
  const missingContentQualityV3RendererRelay = REQUIRED_CONTENT_QUALITY_V3_RENDERER_RELAY_PATTERNS
    .filter(({ pattern }) => !pattern.test(finalRenderer))
    .map(({ name }) => name);
  if (missingContentQualityV3RendererRelay.length > 0) {
    throw new Error(
      `Content Quality V3 renderer relay missing after inlining: ${missingContentQualityV3RendererRelay.join(', ')}`,
    );
  }

  // ✅ [SPEC-STABILITY-2026 6.1] 단일 스코프 식별자 충돌 스캔 — 중복 시 빌드 FAIL
  //   v2.10.85 RecoveryBlockingModal 사고 부류: tsc/eslint/esbuild 전부 미검출,
  //   런타임 SyntaxError로만 드러남. concat 직후 원본에서만 잡을 수 있다.
  //   우회: ECC_SKIP_IDENTIFIER_SCAN=1
  if (process.env.ECC_SKIP_IDENTIFIER_SCAN !== '1') {
    const { findDuplicateTopLevelIdentifiers, filterAgainstBaseline } = await import('./bundleIdentifierScan.mjs');
    const baselineRaw = await readFile(path.join(projectRoot, 'scripts', 'bundle-identifier-baseline.json'), 'utf-8');
    const baseline = JSON.parse(baselineRaw).legacyDuplicateFunctions || [];
    const allDuplicates = findDuplicateTopLevelIdentifiers(finalRenderer);
    const duplicates = filterAgainstBaseline(allDuplicates, baseline);
    const legacyCount = allDuplicates.length - duplicates.length;
    if (duplicates.length > 0) {
      console.error('\n❌ [6.1 IDENTIFIER] 번들 top-level 식별자 신규 중복 — 빌드 중단:');
      for (const dup of duplicates) {
        console.error(`   - ${dup.name} (${dup.kinds.join('/')}) @ lines ${dup.lines.join(', ')}`);
      }
      console.error('   단일 스코프 concat에서 중복 선언은 런타임 SyntaxError/silent override입니다.');
      console.error('   임시 우회 (위험): ECC_SKIP_IDENTIFIER_SCAN=1 npm run build\n');
      process.exit(1);
    }
    console.log(`✅ [6.1 IDENTIFIER] 번들 식별자 신규 충돌 0건 (레거시 동결 ${legacyCount}건 — Phase 7 정리 대상)`);
  }

  // ✅ [v2.10.80] esbuild minify — 저사양 노트북 첫 로드 가속
  //   목적: 3MB+ renderer.js 파싱/컴파일 시간 단축 (V8 lazy parse 효과 ↑, GC 부담 ↓).
  //   옵션: minifyWhitespace + minifySyntax만. minifyIdentifiers는 *제거* —
  //   renderer 곳곳에서 `(window as any).functionName` 같은 동적 lookup이 있어
  //   identifier mangling 시 깨질 위험. 식별자 보존하면 안전 + ~30-40% 크기 감소.
  let toWrite = finalRenderer;
  if (process.env.ECC_SKIP_MINIFY !== '1') {
    try {
      const { transform } = await import('esbuild');
      const beforeBytes = Buffer.byteLength(finalRenderer, 'utf-8');
      const result = await transform(finalRenderer, {
        loader: 'js',
        minifyWhitespace: true,
        minifySyntax: true,
        // ✅ [v2.10.99] minifyIdentifiers: true + keepNames: true 조합
        //   - local 변수/parameter만 mangling, 함수/클래스 *이름은 유지*
        //   - (window as any).funcName 동적 lookup은 string property access라 영향 없음
        //   - 추가 30~40% 크기 감소 → V8 파싱/컴파일 시간 비례 감소
        //   - 사용자 측정: SEVERE 2099ms (renderer.js V8 평가) → 예상 1200ms 이하
        minifyIdentifiers: true,
        keepNames: true,
        // [v2.10.112 REVERT] pure 옵션 제거 — 사용자 보고 main-add-account-btn / ma-add-account-btn 클릭 미반응.
        //   esbuild의 pure가 side-effect 가능 호출을 보수적으로 제거 안 한다지만,
        //   일부 hot-path 함수 호출이 의도치 않게 제거됐을 가능성. 회귀 차단 위해 원복.
        //   console.log 인자 평가 비용은 runtime no-op만으로 충분 (v2.10.41).
        target: 'chrome120', // Electron 31의 Chromium
        legalComments: 'none',
      });
      toWrite = result.code;
      const afterBytes = Buffer.byteLength(toWrite, 'utf-8');
      const pct = ((1 - afterBytes / beforeBytes) * 100).toFixed(1);
      console.log(`📦 [v2.10.80] esbuild minify: ${(beforeBytes / 1024).toFixed(0)}KB → ${(afterBytes / 1024).toFixed(0)}KB (-${pct}%)`);
    } catch (mErr) {
      console.warn('⚠️ esbuild minify 실패 — 원본 코드 그대로 사용:', mErr.message);
      toWrite = finalRenderer;
    }
  } else {
    console.log('📋 [v2.10.80] ECC_SKIP_MINIFY=1 → minify 생략');
  }

  const missingContentQualityV3RendererOutput =
    REQUIRED_CONTENT_QUALITY_V3_RENDERER_OUTPUT_TOKENS
      .filter((token) => !toWrite.includes(token));
  if (missingContentQualityV3RendererOutput.length > 0) {
    throw new Error(
      `Content Quality V3 renderer output missing after minification: ${missingContentQualityV3RendererOutput.join(', ')}`,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ✅ [v2.10.86] 인라인 회귀 자동 검증 (v2.10.83~85 같은 종류 회귀 영구 차단)
  //
  // 검사 항목:
  //   1. src/renderer/{utils,modules,components}/*.ts vs 인라인 리스트 비교
  //      - 누락된 파일이 *어디서든 import되면* → ERROR (빌드 실패)
  //      - 누락 + 미사용 → WARN (빌드 통과, 향후 사용 대비 알림만)
  //   2. dynamic import 'import("./..."")' 사용 검사 → ERROR (인라인 빌드 silent fail 위험)
  //
  // 우회: ECC_SKIP_INLINE_VERIFY=1 환경변수
  // ═══════════════════════════════════════════════════════════════════════════
  if (process.env.ECC_SKIP_INLINE_VERIFY !== '1') {
    const rendererRoot = path.join(projectRoot, 'src', 'renderer');
    const errors = [];
    const warnings = [];

    // 재귀로 모든 .ts 파일 수집 (.d.ts 제외)
    async function walkTs(dir) {
      const entries = await readdir(dir, { withFileTypes: true });
      const out = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          out.push(...(await walkTs(full)));
        } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
          out.push(full);
        }
      }
      return out;
    }
    const allRendererTs = await walkTs(rendererRoot);

    // helper: 코멘트/문서 라인 skip 후 검사 (false positive 차단)
    const isCommentLine = (line) => {
      const t = line.trim();
      return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
    };
    const hasNonCommentMatch = (content, re) => {
      for (const line of content.split('\n')) {
        if (isCommentLine(line)) continue;
        if (re.test(line)) return true;
        re.lastIndex = 0; // global 플래그 사용 안 하지만 안전
      }
      return false;
    };
    const collectNonCommentMatches = (content, re) => {
      const out = [];
      for (const line of content.split('\n')) {
        if (isCommentLine(line)) continue;
        const matches = [...line.matchAll(re)];
        for (const m of matches) out.push(m[0]);
      }
      return out;
    };

    // 1) 인라인 리스트 vs 실제 파일 비교
    const checkedDirs = [
      { dir: 'utils', listed: utilsModules },
      { dir: 'modules', listed: modulesFiles },
      { dir: 'components', listed: componentModules },
    ];
    for (const { dir, listed } of checkedDirs) {
      const srcDir = path.join(rendererRoot, dir);
      let entries;
      try {
        entries = await readdir(srcDir);
      } catch {
        continue;
      }
      const actualTs = entries.filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'));
      for (const tsName of actualTs) {
        const jsName = tsName.replace(/\.ts$/, '.js');
        if (listed.includes(jsName)) continue;
        // 누락 — import 사용 여부 확인 (코멘트 라인 제외)
        const baseName = tsName.replace(/\.ts$/, '');
        const importRe = new RegExp(
          `(from|import\\()\\s*['"][^'"\\n]*\\/${baseName.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}(\\.js)?['"]`,
        );
        const usedBy = [];
        const selfPath = path.join(srcDir, tsName);
        for (const fullPath of allRendererTs) {
          if (fullPath === selfPath) continue;
          const content = await readFile(fullPath, 'utf-8');
          if (hasNonCommentMatch(content, importRe)) usedBy.push(path.relative(projectRoot, fullPath));
        }
        if (usedBy.length > 0) {
          errors.push(
            `${dir}/${jsName} — 인라인 리스트에 없는데 import됨:\n      ${usedBy.join('\n      ')}`,
          );
        } else {
          warnings.push(`${dir}/${jsName} — 인라인 리스트에 없음 (현재 사용 안 됨)`);
        }
      }
    }

    // 2) dynamic import 검사 (인라인 빌드에서 silent fail 위험, 코멘트 제외)
    const dynImportRe = /(?<!\.\w)import\(\s*['"]\.[^'"]+['"]\s*\)/g;
    for (const fullPath of allRendererTs) {
      const content = await readFile(fullPath, 'utf-8');
      const matches = collectNonCommentMatches(content, dynImportRe);
      if (matches.length === 0) continue;
      const rel = path.relative(projectRoot, fullPath);
      errors.push(
        `Dynamic import (인라인 빌드 silent fail 위험): ${rel}\n      ${matches.join('\n      ')}`,
      );
    }

    if (warnings.length > 0) {
      console.warn('\n⚠️  [v2.10.86 VERIFY] 경고:');
      for (const w of warnings) console.warn('   - ' + w);
    }
    if (errors.length > 0) {
      console.error('\n❌ [v2.10.86 VERIFY] 인라인 회귀 위험 발견 — 빌드 중단:\n');
      for (const e of errors) console.error('   - ' + e + '\n');
      console.error('   해결: scripts/copy-static.mjs의 inline 리스트에 누락 파일 추가');
      console.error('   또는: dynamic import를 top-level static import로 변경');
      console.error('   임시 우회 (위험): ECC_SKIP_INLINE_VERIFY=1 npm run build\n');
      process.exit(1);
    }
    console.log('✅ [v2.10.86 VERIFY] 인라인 리스트 + dynamic import 검증 통과');
  } else {
    console.log('📋 [v2.10.86 VERIFY] ECC_SKIP_INLINE_VERIFY=1 → 검증 생략');
  }

  await writeFile(rendererTarget, toWrite, 'utf-8');
  console.log('📦 Copied renderer bundle to dist/public/renderer.js (sanitized for browser)');
} catch (error) {
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
  } else {
    throw error;
  }
  console.warn('⚠️ Renderer bundle not found; skipping copy to dist/public');
}

console.log('📦 Copied static assets to dist/public');

