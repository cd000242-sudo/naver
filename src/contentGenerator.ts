import { generateMuseWebText } from './museWeb/index.js';
import { runMuseCodeText } from './agentCli/museCode.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import Anthropic from '@anthropic-ai/sdk';
import { stripAiConclusionOpenersFromContent } from './content/aiConclusionOpener.js';
// [SPEC-BLUEPRINT-2026 Phase 2] 본문 호출 전 설계도 — 인용·사실·상황·소제목을 재료로 넘긴다.
import { generateBlueprint } from './content/blueprint/generateBlueprint';
import { renderBlueprintMaterial, missingQuoteSignalWarning } from './content/blueprint/renderBlueprintMaterial';
import { splitByCentralMention } from './content/eventCohesion.js';
import { insertBlueprintIntoPrompt } from './content/blueprint/insertBlueprintIntoPrompt';
import { stripMaterialNarrationFromContent } from './content/materialNarrationStrip.js';
import { stripResearchNoteChatter } from './content/researchNoteHygiene.js';
import { applyReviewMaterialHygiene } from './content/reviewMaterialHygiene.js';
import { recordQualityLedger } from './content/qualityLedger.js';
import OpenAI from 'openai';
// ✅ [2026-05-25 v2.10.356] OpenAI RPM preemptive throttler + 누진 backoff
// ✅ [2026-06-02] 호출 간 최소 간격(10s) + 30→60→90→120 누진 backoff
import {
  openaiRpmThrottler,
  getQuotaBackoffMs,
  getOpenAiMinIntervalMs,
  getOpenAiMaxCompletionTokens,
  getOpenAiRateLimitPatienceMs,
  getOpenAiRateLimitWaitMs,
  isOpenAiHardQuotaError,
} from './utils/openaiRpmThrottler.js';
import type { ImageNarrativeContext } from './imageNarrative/types.js';
// ✅ [2026-01-25] Perplexity 추가
import { generatePerplexityContent, translatePerplexityError } from './perplexity.js';
// ✅ [v2.7.52] modelRegistry SSOT
import {
  CLAUDE_MODELS,
  GEMINI_TEXT_MODELS,
  OPENAI_TEXT_MODELS,
  isAgentTextProvider,
  resolveTextModelProfile,
  resolveTextModelProfileForVendor,
  supportsClaudeTemperature,
} from './runtime/modelRegistry.js';
import { getGeminiFreeTierLimit, formatGeminiFreeTierSummary } from './geminiQuotaPolicy.js';
import {
  allowsPaidEmptyResponseRetry,
  buildGeminiKeyExecutionPlan,
  resolveContentGenerationCostPolicy,
  type ContentGenerationCostPolicy,
} from './geminiCostOptimizer.js';

import JSON5 from 'json5';
import { getGeminiModel } from './gemini.js';
import { trackApiUsage } from './apiUsageTracker.js';
import { claudeEffortField, describeClaudeResponse, effortAfterTruncation, finalizeClaudeTruncation, initialClaudeEffort, isClaudeEffortRejectionError, rememberClaudeEffortRejected } from './content/claudeEffortRequest.js';
import {
  buildOpenAiSearchResponseParams,
  extractOpenAiResponseText,
  readOpenAiResponseUsage,
} from './openaiResponses.js';
// ✅ [2026-02-11] getRelatedKeywords import 제거 — 인라인 템플릿 전용이었음
import { app, BrowserWindow } from 'electron';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { JSON_SCHEMA_DESCRIPTION } from './contentGenerator/schema';
import { humanizeContent, humanizeHtmlContent, analyzeAiDetectionRisk, resetHumanizerLog } from './aiHumanizer.js';
import { resolveHumanizeIntensity } from './contentHumanizationPolicy.js';
import { optimizeContentForNaver, optimizeHtmlForNaver, analyzeNaverScore, resetOptimizerLog, detectCategory } from './contentOptimizer.js';
import { analyzeContentBySemantic, isLlmRubricEnabled } from './contentSemanticScoring.js';
import { buildPersonaCard } from './authgrDefense.js';
import { selfCritiqueAndRewrite, isSelfCritiqueEnabled } from './contentSelfCritique.js';
import { buildSystemPromptFromHint, buildFullPrompt, loadShoppingPrompt, getGeoOverlayPrompt, resolveCategory, resolveHomefeedPlainRegister, HOMEFEED_ISSUE_STORY_CATEGORIES, loadPromptFile, type PromptMode } from './promptLoader.js';
import { resolveHomefeedIssueHint } from './content/homefeedIssueHint.js';
import { computeHomefeedTitleQuoteIssues } from './content/homefeedTitleQuoteUse.js';
import { computeHomefeedTitleGateIssues, judgeTitleReplacement } from './content/homefeedTitleGate.js';
import { HARMONY_NO_PACKET_LOG, createHarmonyRepairGate, harmonyPreservesTitlePromise, llmTitlePatchSkipLog, shouldRunLlmTitlePatch } from './content/agentRepairPolicy.js';
import { shouldRestoreKeptDraft } from './content/regenerationRestorePolicy.js';
import type { AgentHarmonyContext } from './agentCli/agentHarmonyEnvelope.js';
import { buildCompactPromptFromSource, deskContextFromSource, resolveCompactMode } from './content/compactPrompt/compactSelect.js';
import { businessTagsFor, saysJob, settleBusinessTitle } from './content/businessLocal/businessArticle.js';
import { takeAngleNotes } from './content/compactPrompt/compactAngleRules.js';
import { finishDraftOnce } from './content/compactPrompt/compactUnfinished.js';
import type { CompactMode } from './content/compactPrompt/compactOutput.js';
import { searchWith, studySource } from './content/searchStudy/studySource.js';
import { screenTitles } from './content/searchStudy/studyBlock.js';
import type { SearchStudy } from './content/searchStudy/studyTypes.js';
import type { LivedStory } from './content/livedStories/livedStories.js';
import { livedStoriesFor, withLivedStories } from './content/livedStories/livedSource.js';
import { searchedWordsFor } from './content/shoppingTitle/searchedSource.js';
import { outfitFor, withOutfit } from './content/outfitShopping/outfitSource.js';
import type { OutfitFinds } from './content/outfitShopping/outfitTypes.js';
import { buildSearchedWordsBlock, type TitleWords } from './content/shoppingTitle/shoppingTitleRules.js';
import { passTimeoutMs } from './content/deskEdit/passTime.js';
import { withoutSupplement } from './crawler/textResearch/supplementMark.js';
import { createHarmonySwapGuard, handleAgentHarmonyResponse, readAgentHarmony, recallAgentHarmony, resolveAgentHarmonyRequest, restoreAgentHarmony, updateAgentHarmonyPacket } from './content/agentHarmony/harmonyRuntime.js';
import { isReviewAvailable, isReviewGuardEnabled, buildReviewGuardBlock } from './content/reviewGuard.js';
import { isGeneralContentGuardEnabled, hasGroundingSource, buildGeneralContentGuardBlock } from './content/generalContentGuard.js';
import { isCelebrityFactGuardEnabled, isCelebrityContext, buildCelebrityFactGuardBlock, detectCelebrityAssertionRisk } from './content/celebrityAssertionSanitizer.js';
import { isFactDisciplineGuardEnabled, appendFactDisciplineGuard } from './content/factDisciplineGuard.js';
import { appendPublicInfoFactTable, shouldRequireFactTable } from './content/publicInfoFactTable.js';
import {
  assessQuality90Gate,
  isQuality90Mode,
  toPlainRegisterDirective,
} from './content/quality90Gate.js';
import {
  auditAffiliateAuthenticity,
  buildAffiliateAuthenticityContract,
  buildAffiliatePurchaseIntentContract,
  buildAffiliateReviewIntentContract,
  buildAffiliateTitleEvidenceDirective,
  classifyAffiliateEvidence,
  resolveAffiliateContentLengthTarget,
} from './content/affiliateAuthenticity.js';
import { auditAffiliateReviewDepth } from './content/affiliateReviewDepth.js';
import { buildAffiliateConversionStructureContract } from './content/affiliateConversionStructure.js';
import { describeGroundingDecision, isGroundingExplicitlyEnabled } from './content/groundingCostPolicy.js';
import { buildSituationDepthContract } from './content/situationDepthContract.js';
import { homefeedSearchBrief } from './content/homefeedSearchBrief.js';
import { HOMEFEED_VOICE, editHomefeedProse } from './content/homefeedProse.js';
import { buildExperienceVoice, buildHomefeedMemoData, homefeedVoiceCheck, prepareExperienceVoice } from './content/experienceVoice.js';
import { clarifySceneDialogue, currentStoryBrief, findCardSubject, SCENE_REVIEW, STORY_DEPTH, useFullScenes } from './content/homefeedStoryBrief.js';
import { buildSituationTitleContract, type SituationTitleMode } from './content/situationTitleContract.js';
import { selectBestTitleCandidate } from './content/titleCandidateSelection.js';
import { isHomefeedQuoteGrounded } from './content/homefeedTitleRank.js';
import { normalizeSummaryRows, appendSummaryTable } from './content/summaryTable.js';
import { stripSourceNoise } from './content/sourceNoiseFilter.js';
import {
  buildEvidenceAndIntentFinalContract,
  buildEvidenceMetaLeakRule,
  buildTitleEvidenceFinalContract,
  hasExplicitFirstPartyEvidence,
} from './content/evidenceIntegrity.js';
// ✅ [2026-04-20 SPEC-HOMEFEED-100/SEO-100] 실전 통합 훅
import { validateContent as runValidationPipeline } from './services/contentValidationPipeline.js';
import { loadAeoRules } from './aeoRulesManager.js';
import { isFeatureEnabled } from './services/featureFlagConfig.js';
// ✅ [v1.4.48 Stage A.2] require() 혼용 제거 → 정적 import로 통일 (모듈 인스턴스 단일 보장)
import { processAutoPublishContent, getRecentPeriods, recordSelectedTitle, type TitleSelectionResult } from './titleSelector.js';
import { trendAnalyzer } from './agents/trendAnalyzer.js';
import { loadConfig, getConfigSync } from './configManager.js';
import { isMaskedSecretValue } from './security/secretValueUtils.js';
import { runContentPipeline } from './contentPipeline/facade.js';
import { validatePublishableContent } from './contentPipeline/resultContract.js';
import {
  assertResolvedContentGeneratorProviderAllowed,
  type AgentProductPolicyContext,
} from './agentCli/productPolicy.js';
import {
  buildContentQualityV3Prompt,
  createContentQualityV3InitialPromptOptions,
} from './contentQualityV3/prompt.js';
import { CONTENT_QUALITY_V3_OUTPUT_SCHEMA } from './contentQualityV3/schema.js';
import {
  resolveContentQualityV3GeminiGroundingOverride,
  supportsContentQualityV3NativeSchema,
} from './contentQualityV3/providerPolicy.js';
import {
  CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY,
  createContentQualityV3GeminiRequestEnvelope,
  createContentQualityV3GeminiSdkRequest,
  type ContentQualityV3StrictSingleCallPolicy,
} from './contentQualityV3/geminiRequestContract.js';
import { shouldRunLegacySemanticPostDraftMutation } from './contentQualityV3/postDraftMutationPolicy.js';
import {
  finalizeContentQualityV3Draft,
  materializeContentQualityV3ForLegacyConsumers,
  recoverContentQualityV3BodyHtml,
} from './contentQualityV3/finalizer.js';
import { resolveContentQualityV3TitleContract } from './contentQualityV3/titleContract.js';
import { evaluateContentQualityV3AffiliateGuard } from './contentQualityV3/affiliateGuard.js';
import { stripModelGeneratedShoppingDisclosures } from './contentShoppingDisclosure.js';
import {
  enforceContentQualityV3BusinessGuard as enforceSharedContentQualityV3BusinessGuard,
} from './contentQualityV3/businessGuard.js';
import { resolveProductionContentQualityV3Activation } from './contentQualityV3/releaseActivation.js';
import { resolveBusinessIndustry } from './content/businessIndustryDetector.js';
import {
  registerContentQualityV3GeneratedContent,
  type ContentQualityV3PublicationIssueCode,
} from './contentQualityV3/publicationBoundary.js';
import {
  GEMINI_MAX_OUTPUT_TOKENS,
  buildGeminiGenerationConfig,
  resolveGeminiEmptyResponseRetryTemperature,
  resolveGeminiMaxOutputTokens,
} from './contentGeminiSamplingPolicy.js';
// [Phase 3-1/v2.10.139] god file 분해 1단계 — pure string helper 추출
import {
  removeEmojis,
  stripAllFormatting,
  stripInternalMarkers,
  removeOrdinalHeadingLabelsFromBody,
  normalizeTitleWhitespace,
  normalizeBodyWhitespacePreserveNewlines,
} from './contentTextHelpers';
// [Phase 3-5/v2.10.143] 제목 cleanup helper 5개 모두 활성화 — contentGenerator.ts 원본 정의 제거 완료
import {
  stripOrdinalHeadingPrefix,
  sanitizeTitleSpecialChars,
  cleanupStartingTitleTokens,
  cleanupTrailingTitleTokens,
  cleanupColonQuotePattern,
} from './contentTitleHelpers';
import { removeDuplicatePhrases as removeDuplicatePhrasesFromTitle } from './contentTitleDuplicateRemoval.js';
import {
  buildGeminiBillingBlockMessage,
  classifyGeminiBillingBlock,
} from './geminiBillingBlock.js';
import {
  buildSameEngineRecoveryInstruction,
  isTerminalContentGenerationError,
} from './contentGenerationFailurePolicy.js';
import { assessCustomPromptAdherence } from './contentPromptAdherence.js';
import { buildCustomPromptReminderBlock, buildRequestChecklistBlock } from './contentRequestSections.js';
import { appendRequestedLengthReminder, describeRequestedLength, parseRequestedBodyLength, raiseMinCharsForRequest } from './contentRequestedLength.js';
import {
  buildOpenAiGenerationFailureMessage,
  classifyOpenAiFailure,
  classifyOpenAiDiagnosticError,
  formatWaitBudgetKo,
  formatWaitDurationKo,
  isOpenAiConnectionIssue,
  normalizeErrorMessage,
  readHeaderValue,
  sanitizeOpenAiProviderMessage,
  sanitizeOpenAiUrlForLog,
  safeStringifyError,
} from './contentErrorDiagnostics.js';
import { getAutoToneByCategory } from './contentTonePolicy.js';
import { sanitizeStructuredContentClaims } from './contentClaimSanitizer.js';
import { normalizeContentTableBlocks } from './content/tableBlockNormalizer.js';
import { applyPostDraftFactCheck } from './content/postDraftFactCheck.js';
import { applyIssueDisciplineAudit } from './content/issueDisciplineAudit.js';
import { checkTitleAnswer, describeTitleAnswer } from './content/titleAnswerCheck.js';
import { describeIntroFix, describeIntroFixStart, judgeIntroFix } from './content/homefeedIntroFixVerdict.js';
import { HOMEFEED_OPENING_SCENE_RULE } from './content/homefeedR16Rules.js';
import type { PreviousPostHookRegister } from './automation/previousPostHookPhrases.js';
// [2026-09-06 사장님] 제목의 궁금증을 본문이 안 풀면 한 번 다시 쓴다 — 기준 1번의 재생성 연결.
import { TITLE_ANSWER_RETRY_FLOOR, buildTitleAnswerRetryInstruction, shouldRetryForTitleAnswer } from './content/titleAnswerRetry.js';
import { checkVerdictStructure, describeVerdictStructure } from './content/verdictStructure.js';
import {
  buildThroughlineDirective,
  describeThroughline,
  isThroughlineJudgeEnabled,
  judgeThroughline,
  type ThroughlineJudgement,
} from './content/throughlineJudge.js';
import {
  auditReviewVoice,
  buildReviewVoiceDirective,
  describeReviewVoice,
  isAffiliateFirstPersonVoice,
  type ReviewVoiceAudit,
} from './content/reviewVoiceAudit.js';
import { appendParaphraseUpgradeBlock, hasParaphraseUpgradeBrief } from './content/paraphraseUpgradeBlock.js';
import {
  detectDuplicateContent,
  removeRepeatedFullContent,
  validateHeadingOrder,
} from './contentDuplicateHeuristics.js';
import { buildUrlModeDirective } from './contentUrlModeDirective.js';
import { buildKeywordFactChecklist } from './content/sourceFactChecklist.js';
import { buildQualityGateGroundingText } from './content/qualityGateGrounding.js';
import { checkTitlePayoff, describeTitlePayoff } from './content/titlePayoffCheck.js';
import { stampGenerationMode } from './content/generationModeStamp.js';
import { resolveTitleLengthRange } from './content/titleLengthPolicy.js';
import { buildTitleDiagnosticsLines } from './content/titleDiagnostics.js';
import { describePublicReactionClaims, findUngroundedReactionClaims } from './content/publicReactionClaim.js';
import { describeUngroundedNumbers, findUngroundedNumbers } from './content/numericGroundingCheck.js';
import { auditExperienceSentences, describeExperienceAudit } from './content/experienceSentenceContract.js';
import { analyzeHeadingSkeletons, describeHeadingSkeletonWarnings } from './content/headingSkeletonVariety.js';
import { describeCrossSectionRepeats, findCrossSectionRepeats } from './content/crossSectionRepetition.js';
import { describePipelineMetricLeaks, findPipelineMetricLeaks } from './content/pipelineMetricLeak.js';
import { describeMaterialLabelLeaks, findMaterialLabelLeaks } from './content/materialLabelLeak.js';
import { auditAttributionVoice, describeAttributionVoice } from './content/attributionVoiceAudit.js';
import { auditTitleQuote, describeTitleQuote } from './content/titleQuoteAudit.js';
import { resolveTitleQuoteKeep } from './content/titleQuoteKeep.js';
import { buildTitlePeriodRule } from './content/titlePeriodGrounding.js';
import { describeFutureDatedPastClaims, findFutureDatedPastClaims } from './content/futureDatedPastClaim.js';
import { buildFactVerificationReport } from './content/factVerificationReport.js';
import { buildRecentWinnersBlock } from './contentRecentWinnersBlock.js';
import {
  applyManualTitleOverride,
  normalizeManualTitleOverride,
} from './contentManualTitlePolicy.js';
import { appendClaudeStrongAbstentionBlock } from './contentPromptAddons.js';
import {
  appendAiTabFriendlyPrompt,
  loadAiTabFriendlyPrompt,
  shouldApplyAiTabFriendlyPrompt,
} from './contentAiTabPrompt.js';
import { resolvePromptTemperature } from './contentTemperaturePolicy.js';
import { buildContentJsonOutputFormat } from './contentJsonPromptFormat.js';
import { buildCustomModeOverridePrompt } from './contentCustomModePrompt.js';
import { applyFactCheckHardConstraint } from './contentFactCheckConstraint.js';
import { appendReviewAnalysisPrompt } from './contentReviewAnalysisPrompt.js';
import { appendShoppingOfficialSafetyGuard } from './contentShoppingPromptAddons.js';
import {
  buildContentExpansionRetryInstruction,
  shouldRunFinalQualityEvaluation,
} from './contentLengthRetryPolicy.js';
import {
  prependDuplicatePatternRetryInstruction,
  prependFaithfulnessRetryInstruction,
  prependInvalidJsonResponseInstruction,
  prependJsonParseRetryInstruction,
  prependSectionDistinctnessRetryInstruction,
  prependValidationRetryInstruction,
} from './contentRetryPromptPolicy.js';
import {
  getClaudeContentTimeoutMs,
  getContentProviderTimeoutMs,
  getOpenAiContentTimeoutMs,
} from './contentProviderTimeoutPolicy.js';
import {
  readNonNegativeIntegerEnv,
  readNonNegativeMsEnv,
  readOptionalNonNegativeMsEnv,
} from './contentEnvNumberPolicy.js';
import { getProviderRateLimitWaitMs } from './providerRateLimitWaitPolicy.js';
import {
  createContentGenerationAbortError,
  createProviderTimeoutSignal,
  sleepWithAbort,
  throwIfContentGenerationAborted,
  withProviderTimeout,
} from './contentAbortTimeoutPolicy.js';
import { translateGeminiError } from './contentGeminiErrorPolicy.js';
import {
  DEFAULT_GENERATION_SUBMISSION_MODE,
  shouldAllowAutomaticProviderRetry,
  type GenerationSubmissionMode,
} from './generation/submissionPolicy.js';
import {
  BudgetExceededError,
  enforceGeminiBudgetSafety,
} from './contentGeminiBudgetSafety.js';
export { BudgetExceededError } from './contentGeminiBudgetSafety.js';
import { waitForGeminiUsageMetadata } from './contentGeminiUsageMetadata.js';
import { fixUtf8Encoding } from './contentEncodingPolicy.js';
import { buildGeminiModelChain } from './contentGeminiModelPolicy.js';
import { resolveGeminiPromptCacheEligibility } from './contentGeminiCacheEligibility.js';
import {
  getGeminiPromptCacheKey,
  getGeminiResultCacheKey,
  isStructuralGeminiCacheError,
} from './contentGeminiCachePolicy.js';
import {
  isGeminiCacheSupportedForKey,
  markGeminiCacheUnsupported,
} from './contentGeminiCacheSupportRegistry.js';
import {
  deleteCachedGeminiPrompt,
  getCachedGeminiPrompt,
  pruneExpiredGeminiPromptCaches,
  setCachedGeminiPrompt,
} from './contentGeminiPromptCache.js';
import { invokeGeminiStreamWithCacheFallback } from './contentGeminiCacheStreamFallback.js';
import {
  getCachedGeminiResult,
  setCachedGeminiResult,
} from './contentGeminiResultCache.js';
import { ProviderRequestGate } from './contentProviderRequestGate.js';
import { optimizeForViral } from './contentViralOptimizer.js';
import {
  detectBannedHeadingPatterns as detectBannedHeadingPatternsImpl,
  resolveShoppingConnectQualityDisposition,
  SHOPPING_CONNECT_PUBLISH_MIN_SCORE,
  SHOPPING_CONNECT_TARGET_SCORE,
  validateShoppingConnectContent as validateShoppingConnectContentImpl,
} from './contentShoppingConnectValidation.js';
import {
  optimizeHeadingsForMode,
  syncHeadingsWithBodyPlain,
  snapshotHeadingTitles,
} from './contentHeadingOptimizer.js';
import { characterCount, visibleCharacterCount } from './contentTextMetrics.js';
import { formatPrice } from './services/priceNormalizer.js';
import { cleanEscapeSequences } from './contentEscapeCleanup.js';
import { filterExaggeratedContent } from './contentExaggerationFilter.js';
import { removeDuplicateHeadings } from './contentDuplicateCleanup.js';
import { validateSeoContent } from './contentSeoValidator.js';
import { validateHomefeedContent } from './contentHomefeedValidator.js';
import {
  sanitizeContentFakeSources,
  sanitizeContentHtmlTags,
  sanitizeContentMetaCritique,
} from './contentSanitizers.js';
export {
  classifyGeminiBillingBlock,
  isGeminiPrepaidCreditsDepletedError,
} from './geminiBillingBlock.js';
export type { GeminiBillingBlockKind } from './geminiBillingBlock.js';
export { buildGeminiModelChain } from './contentGeminiModelPolicy.js';
// [Phase 3-6/v2.10.144] 제목 품질 validator 4개 추출
import {
  computeSeoTitleCriticalIssues,
  computeHomefeedTitleCriticalIssues,
  computeHomefeedTitleHookFloorIssues,
  computeAffiliateTitleCriticalIssues,
  computeHomefeedIntroCriticalIssues,
} from './contentTitleValidators';
// [Phase 3-13/v2.10.159] selectTitleFormula 추출 — 이전 FORMULAS imports는 contentTitleSelector 내부로 이동
import { selectTitleFormula } from './contentTitleSelector';
// [Phase 3-14/v2.10.160] 제목 prefix helpers 추출 (buildTitlePrefixCandidates는 내부 helper만, 외부 노출 안 함)
import {
  stripReviewTitlePrefixFromHeading,
  stripSelectedTitlePrefixFromHeadings,
  stripLeadingSubjectHookFromHeadings,
} from './contentTitlePrefixHelpers';
// [Phase 3-15/v2.10.161] 본문 hook 추출 (homefeed/seo 품질 게이트)
import {
  applyHomefeedNarrativeHookBlock,
  applySeoQualityHookBlock,
} from './contentBodyHooks';
// [Phase 3-16~19/v2.10.162~165] StructuredContent 변환 + 일반 helper
import {
  applyOrdinalHeadingMarkerFix,
  removeEmojisFromContent,
  normalizeContentLineBreaks,
  // [v2.10.393] ensureContentParagraphBreaks 재활성화 (한국어 종결어미 한정 split).
  //   contentBodyTransforms.ts의 정규식이 (?<=[가-힣][.!?])로 영문 약어/소수점 회귀 차단.
  ensureContentParagraphBreaks,
  homefeedParagraphSentences,
  readerOrderTextForEvaluation,
  limitRegexOccurrences,
  truncateHeadingTitles,
  removeInternalStructureMarkersFromContent,
} from './contentBodyTransforms';
// [Phase 3-17/v2.10.163] 제목 안전성 검증 helper는 contentStructuredValidator.ts에서 사용
// [Phase 3-18/v2.10.164] 키워드 전처리 helper
import { getPrimaryKeywordFromSource, getSecondaryKeywordsFromSource, preprocessLongKeyword } from './contentKeywordHelpers';
import { isSearchDrivenTitleMode } from './content/titleModeObjective.js';
import { compareTitleWithSerp } from './analytics/serpTitleBenchmark.js';
import { stripStoreTagBrackets, stripOptionCombo } from './contentTitleHelpers';
// [SPEC-PROMPT-2026-REFRESH Phase 1/v2.10.231] 일반론 도망 감지 + 인용 토큰 밀도 측정
import { detectPlatitudes } from './contentPlatitudeDetector';
// [Gap C 시맨틱 / SPEC-REVIEW-001 확장] 옵트인 섹션 변별 판정 (기본 OFF, ungrounded 1회 호출)
import { isSemanticDistinctnessJudgeEnabled, judgeSectionDistinctness } from './content/sectionDistinctnessJudge';
// [Phase 3-20/v2.10.166] 키워드 prefix + review title (applyKeywordPrefixToTitle는 내부 helper)
import {
  applyKeywordPrefixToStructuredContent,
  sanitizeReviewTitle,
} from './contentKeywordPrefix';
import { applyHeadingKeywordPatch, resolveHeadingKeywordPatchMax } from './contentHeadingKeywordPatch';
import {
  applyKeywordAsTitleLock,
  resolveKeywordAsTitleValue,
} from './contentKeywordTitlePolicy';
import { collapseDuplicateLeadingYearTitle } from './contentTitleYearGuard';
// [Phase 3-21/v2.10.167] SEO+homefeed 결과 병합 (finalizeStructuredContent export 통해 cycle 안전)
import { mergeSeoWithHomefeedOverlay } from './contentMergeOverlay';
// [Phase 3-8/v2.10.146] 제목 품질 scoring data + retry feedback
import {
  buildTitleRetryFeedback,
} from './contentTitleQuality';
// [Phase 3-9/v2.10.147] evaluateTitleQuality 추출
import { evaluateTitleQuality, evaluateTitleQualityDetailed } from './contentTitleEvaluator';
// [Phase 3-10~11/v2.10.148~149] review helper 5개 추출
import {
  isReviewArticleType,
  sanitizeReviewHeadingTitle,
  getReviewProductName,
  extractLikelyProductNameFromTitle,
  normalizeReviewProductName,
} from './contentReviewHelpers';
// [Phase 3-12/v2.10.150] 상품 카테고리 감지 추출
import {
  detectProductCategory,
  type ProductCategory,
  type ProductCategoryResult,
} from './contentProductCategory';
// [Phase 3-2/v2.10.140, Phase 7.4-q] re-export — 기존 외부 호출자 호환 유지
export { stripAllFormatting, stripInternalMarkers, removeOrdinalHeadingLabelsFromBody };
import { splitPromptByMarker, adjustForPerplexity } from './promptSplitter.js';
import { safeParseJson, cleanJsonOutput, tryFixJson, fixJsonAtPosition } from './jsonParser';
import { recoverLooseStructuredContentFields } from './contentStructuredRecovery';
import { validateStructuredContent } from './contentStructuredValidator';
import { isOpenAiReasoningModel } from './runtime/openaiReasoningFamily.js';
import { auditAffiliateTitleShape, isStoreProductShapedKeyword } from './content/affiliateTitleShape.js';
import { resolveBlueprintMaterial, groundBlueprintMaterial } from './content/materialBudget.js';
import {
  buildGeminiEmptyResponseUserMessage,
} from './contentGenerationUserGuidance';
// [2026-09-22 audit P0-6] runId-scoped on-disk snapshots (A search raw … G published payload).
import {
  createGenerationRun,
  getActiveGenerationRun,
  setActiveGenerationRun,
  withActiveRun,
} from './quality/generationRunStore.js';
import { OutputTruncatedError, isTruncatedFinishReason, raisedOutputBudget } from './content/outputTruncation.js';
import { OpenAiEmptyTruncationError, finalizeOpenAiTruncation, isOpenAiEmptyTruncation, isQuotaExceededMessage } from './content/openaiEmptyTruncation.js';
import { contentTextOf, recordPostProcessStep } from './content/postProcessTrace.js';
import { buildAttributionEvidence } from './content/attributionEvidence.js';
import { prepareSourceMaterial, formatResearchStatsLine } from './content/sourcePipeline.js';
import { PartialResponseError } from './jsonParser.js';
import { STRUCTURED_CONTENT_SCHEMA, assertResponseComplete, describeCompleteness, writerStopReason } from './content/structuredResponseContract.js';
import { describeIntegrity, evaluatePipelineIntegrity } from './content/pipelineIntegrityGate.js';
import { findProbe, rememberProbe, rememberWriting } from './content/rivalRewrite/recentWriting.js';
import { wordsForFirstPage } from './content/rivalRewrite/rivalWords.js';
import { buildEndingFinalBlock, withSentenceEnding, type SentenceEnding } from './content/sentenceEnding.js';
import { keptEnding } from './content/deskEdit/keptEnding.js';
import { withInstructionTitle } from './content/instructionTitle.js';
import { takePhotoNotes } from './content/photoNotes.js';
import { maybeRunQualityLoop } from './quality/critique/generatorHook.js';
import {
  buildRegenerationFallbackMetadata,
  describeRegenerationFallback,
  describeRegenerationStart,
  isUserAbortFailure,
  type RegenerationFallbackMetadata,
} from './content/regenerationFallback.js';
import type { QualityLoopSummary } from './quality/critique/types.js';

// ✅ [v1.4.51] Gemini 빈 응답 전용 에러 클래스 — finishReason별 대응 위해
// SAFETY/RECITATION → 재시도 금지, MAX_TOKENS → 설정 조정 후 재시도, OTHER → 일반 재시도
export class GeminiEmptyResponseError extends Error {
  constructor(
    message: string,
    public readonly finishReason: string,
    public readonly promptTokens: number = 0,
    public readonly thinkingTokens: number = 0,
    public readonly outputTokens: number = 0
  ) {
    super(message);
    this.name = 'GeminiEmptyResponseError';
  }
  /** 재시도해도 의미없는 영구 실패인지 (SAFETY/RECITATION) */
  get isPermanent(): boolean {
    return this.finishReason === 'SAFETY' || this.finishReason === 'RECITATION';
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ✅ [2026-04-20 SPEC-HOMEFEED-100 W1 / SEO-100 W1] 실전 통합 훅
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
/**
 * Post-generation validator log. Non-blocking, analysis only.
 * Runs after a successful generation to:
 *   1) emit critical/warning issues to the log
 *   2) attach validation metrics to the returned content so publishMeta
 *      can correlate features × issues
 * ✅ [v1.4.77] 0원 아티팩트 감지 시 ZeroPriceArtifactError throw (상위에서 재생성 트리거)
 * 이외 critical 이슈는 여전히 non-blocking (로그만). Never mutates content.
 */
export class ZeroPriceArtifactError extends Error {
  constructor(public readonly detail: string) {
    super(`0원 아티팩트 감지 — 발행 차단: ${detail}`);
    this.name = 'ZeroPriceArtifactError';
  }
}

// [Phase 7.4-q] stripInternalMarkers -> contentTextHelpers.ts

/**
 * [2026-08-26] 클릭 계약의 뒷절반 — 제목이 부른 클릭을 본문이 갚는가.
 *
 * 앞절반(제목이 클릭을 부르는가)은 evaluateTitleQuality 가 이미 본다. 갚는지는
 * 아무 코드도 보지 않았다. 제목이 "이유"를 꺼내고 도입부가 이유를 한 번도 다루지
 * 않아도 통과했다.
 *
 * 상환 구간은 도입부 + 첫 소제목 본문이다 — 첫 화면에서 못 받으면 독자는 떠난다.
 * 경고만 남기고 발행은 그대로 간다(사장님: 발행 차단 게이트 추가 금지).
 */
/**
 * [2026-08-28] 제목이 꺼낸 말을 본문이 답했는가.
 *
 * logTitlePayoff 는 설계상 **도입부만** 본다. 그래서 제목을 도입부에서
 * 그대로 되눐면 상환율 100% 가 나온다. 실측(gemini-3.1-flash-lite, 513자)에서
 * "해외 남성 아티스트 최초 기록"을 도입부만 복창하고 본문은 공연 일정만
 * 다뤄는데도 100% 가 찍혔다. 그 간극을 메운다. 경고 전용.
 *
 * 주: 두 검사 모두 h.title 을 쓴다 — 예전에 logTitlePayoff 가 h.heading 을 읽어
 * 첫 소제목이 상환 구역에서 빠지던 결함은 2026-09-04 에 고쳤다.
 */
function logTitleAnswer(content: any, source: any): void {
  try {
    const headings = Array.isArray(content?.headings) ? content.headings : [];
    const result = checkTitleAnswer({
      title: content?.selectedTitle || content?.title || '',
      primaryKeyword: getPrimaryKeywordFromSource(source as any),
      introduction: String(content?.introduction || ''),
      body: [
        ...headings.map((h: any) => `${h?.title || ''}\n${h?.content || ''}`),
        content?.conclusion,
      ].filter(Boolean).join('\n'),
    });
    const line = describeTitleAnswer(result);
    if (line) console.log(line);
    if (result.checked) (content as any).__titleAnswer = result;
  } catch (err) {
    console.log('[TitleAnswer] 검사 생략:', err instanceof Error ? err.message : err);
  }
}

/**
 * [2026-09-06 R2] 관점 계약의 구조 검사. 본문 호출은 headings 앞에 finalVerdict 를 세우고
 * conclusion 은 거기로 돌아오기로 계약했다. 여기서는 두 자리가 비었는지만 본다 — 실제로
 * 돌아왔는지는 R3 서브모델 판정 몫이다(어휘 겹침은 두 번 실측해 버렸다). 경고 전용.
 */
function logVerdictStructure(content: any): void {
  try {
    const result = checkVerdictStructure(content);
    console.log(describeVerdictStructure(result));
    (content as any).__verdictStructure = result;
  } catch (err) {
    console.log('[Verdict] 검사 생략:', err instanceof Error ? err.message : err);
  }
}

function logTitlePayoff(content: any, source: any): void {
  try {
    const firstSection = Array.isArray(content?.headings) ? content.headings[0] : null;
    const result = checkTitlePayoff({
      title: content?.selectedTitle || content?.title || '',
      primaryKeyword: getPrimaryKeywordFromSource(source as any),
      // [2026-09-04] 필드는 title 이다 — heading 을 읽던 탓에 첫 소제목이 상환 구역에서 빠져 있었다(주석에만 남아 있던 결함).
      payoffZone: [content?.introduction, firstSection?.title, firstSection?.content]
        .filter(Boolean)
        .join('\n'),
    });
    const line = describeTitlePayoff(result);
    if (line) console.log(line);
    if (result.checked) (content as any).__titlePayoff = result;

    // 모델이 스스로 적어 낸 클릭 사유도 같은 잣대로 본다. 사전분석은 본문에 실리지
    // 않고 버려지는 값이라, 여기서 보지 않으면 지켜졌는지 알 길이 없다.
    const declared = String(content?.preWritingAnalysis?.clickReason || '').trim();
    if (declared) {
      const reason = checkTitlePayoff({
        title: declared,
        primaryKeyword: getPrimaryKeywordFromSource(source as any),
        payoffZone: [content?.introduction, ...(Array.isArray(content?.headings)
          ? content.headings.map((h: any) => `${h?.title || h?.heading || ''}\n${h?.content || ''}`)
          : [])].filter(Boolean).join('\n'),
      });
      if (reason.checked && reason.coverage < 0.5) {
        console.log(`[TitlePayoff] ⚠️ 선언한 클릭 사유를 본문이 받지 않았다 — ${reason.message}`);
      }
    }
  } catch (err) {
    console.log('[TitlePayoff] 검사 생략:', err instanceof Error ? err.message : err);
  }
}

/*
 * [2026-09-30] Fake quotes and demand-only titles (owner guideline K02 §3/§8).
 * The shared title contract now bans a made-up declarative wrapped in quotes and the
 * "눈길 간 건 따로 / 먼저 봐야 할 게 / 알려진 건 여기까지" family. Log-only: no rewrite,
 * no extra LLM call, no publish block. The hit rate decides whether a repair step is worth adding.
 */
function logTitleQuoteAudit(content: any, source: any): void {
  try {
    const candidates = Array.isArray(content?.titleCandidates)
      ? content.titleCandidates.map((c: any) => String(c?.text || c || '')).filter(Boolean)
      : [];
    const line = describeTitleQuote(auditTitleQuote({
      title: content?.selectedTitle || content?.title || '',
      candidates,
      sourceText: String(source?.rawText || ''),
    }));
    if (line) console.warn(line);
  } catch (err) {
    console.log('[TitleQuote] 검사 생략:', err instanceof Error ? err.message : err);
  }
}

/**
 * [2026-08-27] 자료에 없는 여론 서술을 알린다.
 *
 * 실측: 원문 인용을 100% 살린 글이 그와 별개로 "계속 회자되는", "반응이 달라졌습니다"
 * 처럼 원문에 없는 반응을 세 군데 지어냈다. 인물·숫자 날조보다 눈에 덜 띄지만 실존
 * 인물 글에서는 더 위험하다 — 독자가 확인할 수 없고 당사자에게 불리하게 작동한다.
 *
 * 경고만 낸다. 사장님이 보고 지우면 되고, 발행은 그대로 간다.
 */
function logPublicReactionClaims(content: any, source: any): void {
  try {
    const body = [
      content?.introduction,
      ...(Array.isArray(content?.headings)
        /*
         * [2026-09-01] h.heading 은 존재하지 않는 필드다 — 실제 필드는 h.title 이다
         * (HeadingPlan, contentGenerator.ts:2101). 그래서 이 감사용 본문에 소제목이
         * 한 글자도 들어가지 않았고, 아래 감사기 여섯 개가 전부 소제목을 못 봤다.
         * :456 주석이 이 결함을 이미 알고 있었는데 한 곳만 국소 우회했다.
         */
        ? content.headings.map((h: any) => `${h?.title || h?.heading || ''} ${h?.content || ''}`)
        : []),
      content?.conclusion,
    ].filter(Boolean).join('\n');
    const claims = findUngroundedReactionClaims(body, source?.rawText);
    const message = describePublicReactionClaims(claims);
    if (message) {
      console.warn(`[ReactionClaim] ⚠️ ${message}`);
      for (const claim of claims) console.warn(`[ReactionClaim]   · ${claim.sentence}`);
    }

    /*
     * [2026-08-27] 사실 보존은 100%인데 그 사실들이 잘못 조합된다.
     *   자료의 "16시간 공복" 과 "파운드" 가 "약 16파운드 안팎의 체지방 감량" 으로 엮이고,
     *   근거 있는 "16파운드"·"16시간" 옆에 "최소 16개월 동안" 이 끼어든다.
     * 근거 게이트는 "자료에 있는가"만 보고 "자료에서 그렇게 쓰였는가"는 보지 않았다.
     * 수치는 단위까지 같아야 같은 사실이다.
     */
    const ungrounded = findUngroundedNumbers(body, source?.rawText);
    const numberMessage = describeUngroundedNumbers(ungrounded);
    if (numberMessage) console.warn(`[NumberCheck] ⚠️ ${numberMessage}`);

    /*
     * [2026-08-31] 경험 문장 3요소 계약 감사.
     *
     * 경험 생성을 껐어도 돌린다. 모델이 스스로 체험 문장을 쓰는 경우가 있고,
     * 그때야말로 "누가 봐도 AI 가 적었구나" 하는 문장이 나오기 때문이다.
     *
     * 제약 · 유보 · 비교 셋을 갖추지 못한 체험 문장과, 체험 문장이 너무 많은 경우를
     * 함께 본다. 경고만 낸다 — 문장을 고치거나 지우지 않고 발행도 막지 않는다.
     */
    const experienceAudit = auditExperienceSentences(body);
    for (const line of describeExperienceAudit(experienceAudit)) {
      console.warn(`[Experience] ${line}`);
    }

    /*
     * [2026-09-01] 소제목 골격이 전부 같으면 그 자체가 기계 서명이다.
     * 실측에서 6개 중 6개가 "수치 나열, 명사형 설명구" 였다.
     * headings-seo.prompt 는 이미 금지하고 있었는데도 그랬다 — 재는 장치가 있어야 지켜진다.
     */
    // 제목도 같이 본다. 제목이 소제목과 같은 골격이면 검색 결과 첫 줄부터 기계 티가 난다
    // (실측: "가을철 환절기 비염 예방, 습도 숫자가 제각각일 때 기준" — 소제목과 같은 틀이었다).
    const headingList = [
      String(content?.title || ''),
      ...(Array.isArray(content?.headings)
        // [2026-09-01] h.title 이 실제 필드다. heading 만 읽어 소제목이 전부 빈 문자열이 됐고,
        //   하한(3개)에 걸려 이 감지기는 한 번도 발화하지 못했다.
        ? content.headings.map((h: any) => String(h?.title || h?.heading || ''))
        : []),
    ].filter(Boolean);
    const skeleton = analyzeHeadingSkeletons(headingList);
    for (const line of describeHeadingSkeletonWarnings(skeleton)) {
      console.warn(`[HeadingVariety] ⚠️ ${line}`);
    }

    /*
     * [2026-09-01] 섹션 간 반복. 문단 단위 중복 제거는 문단 안만 보므로
     * 결론이 앞 섹션 문장을 거의 그대로 옮겨도 아무도 보지 않았다.
     * 지우지 않고 어디와 어디가 겹치는지만 알린다.
     */
    const repeats = findCrossSectionRepeats(
      Array.isArray(content?.headings)
        ? content.headings.map((h: any) => ({ heading: String(h?.title || h?.heading || ''), content: String(h?.content || '') }))
          .concat([{ heading: '마무리', content: String(content?.conclusion || '') }])
        : [],
    );
    for (const line of describeCrossSectionRepeats(repeats)) {
      console.warn(`[SectionRepeat] ⚠️ ${line}`);
    }

    /*
     * [2026-09-01] 파이프라인 내부 수치 누출. "사진 검색 결과 419개" 같은 값이
     * 근거처럼 실린다. 근거 게이트로는 못 잡는다 — 그 숫자가 실제로 자료에 있기 때문이다.
     * "자료에 있는가" 가 아니라 "독자에게 뜻이 있는가" 를 묻는 자리가 따로 필요하다.
     */
    for (const line of describePipelineMetricLeaks(findPipelineMetricLeaks(body))) {
      console.warn(`[MetricLeak] ⚠️ ${line}`);
    }

    /*
     * [2026-09-01] 자료 라벨 누출. "상위 글에서", "참고 자료에 따르면" 은
     * 우리가 자료를 부르는 내부 명칭이라 독자는 알아듣지 못한다.
     * 자료 헤더에서 그 용어를 뺐지만, 모델이 스스로 만들어 쓸 수도 있어 함께 잰다.
     */
    for (const line of describeMaterialLabelLeaks(findMaterialLabelLeaks(body))) {
      console.warn(`[LabelLeak] ⚠️ ${line}`);
    }

    /*
     * [2026-09-30] Document-narrator voice ("~라고 적혀 있습니다", "읽는 편이 맞겠습니다").
     * The prompts (source preambles, H6, human-writing overlay) now ban it, but a rule only
     * holds when something measures it. Log-only: no rewrite, no extra LLM call, no publish
     * block. The hit rate decides whether a repair step is worth adding.
     */
    const attributionVoice = describeAttributionVoice(auditAttributionVoice(body));
    if (attributionVoice) console.warn(attributionVoice);

    /*
     * [2026-09-01] 아직 오지 않은 날을 과거형으로 쓴 문장.
     * 근거 게이트로는 못 잡는다 — 그 날짜가 자료에 실제로 있기 때문이다.
     * 독자가 그 날짜에 맞춰 움직이면 아무 일도 없다. 신뢰가 한 번에 무너진다.
     */
    for (const line of describeFutureDatedPastClaims(findFutureDatedPastClaims(body))) {
      console.warn(`[DateClaim] ⚠️ ${line}`);
    }

    /*
     * [2026-08-28] 집필 후 검증 패스. 외부 LLM 팩트체크 규칙의 12항은 본문 끝에
     * 검증 푸터를 붙이라고 하지만, 근거 메타 서술의 본문 노출은 라이브 실측에서
     * 이탈을 만들었다(evidenceIntegrity.buildEvidenceMetaLeakRule). 같은 정보를
     * 로그·리포트로만 낸다. 본문은 건드리지 않고 발행도 막지 않는다.
     */
    const factReport = buildFactVerificationReport(body, source?.rawText);
    if (factReport.checked) {
      (content as any).__factVerification = factReport;
      const level = factReport.issues.length > 0 ? console.warn : console.log;
      level(`[FactVerify] ${factReport.issues.length > 0 ? '⚠️' : '✅'} ${factReport.summaryLine}`);
      for (const issue of factReport.issues) {
        console.warn(`[FactVerify]   · ${issue.kind}: ${issue.examples.join(', ')}`);
      }
    }
  } catch (err) {
    console.log('[ReactionClaim] 검사 생략:', err instanceof Error ? err.message : err);
  }
}

function runPostGenValidator(content: any, source: any): void {
  // [2026-08-26] 글이 자기 모드를 기억하게 한다. 발행 시점 계약(해시태그 상한 등)은
  // 화면에 골라진 모드를 보므로, 불러와 발행할 때 어긋나도 알 길이 없었다.
  stampGenerationMode(content, source?.contentMode);
  // [2026-08-27 Phase 0] 제목 재료를 로그에 드러낸다. 평가기가 100점을 준 제목을
  //   사장님이 "클릭 안 하겠다"고 했는데, 재료가 약한 건지 재료를 못 살린 건지
  //   가릴 근거가 로그에 없었다. 채점 축을 만들기 전에 이걸 먼저 본다.
  for (const line of buildTitleDiagnosticsLines(content)) console.log(line);
  logTitlePayoff(content, source);
  logTitleQuoteAudit(content, source);
  logTitleAnswer(content, source);
  logVerdictStructure(content);
  logPublicReactionClaims(content, source);
  // [2026-09-15] Quality ledger — every finalized draft leaves one JSONL line (scores/decision/warnings).
  //   Records only; never blocks, never calls a model. This is the single place all legacy returns pass.
  recordQualityLedger(content, source, () => app.getPath('userData'));
  if (!isFeatureEnabled('validator')) return;
  let result: any;
  try {
    const mode: 'homefeed' | 'seo' = source?.contentMode === 'seo' ? 'seo' : 'homefeed';
    const mainKeyword = getPrimaryKeywordFromSource(source as any) || source?.title || '';
    // ✅ [SPEC-AEO-EXPOSURE-2026 R2] external rules — file absent → DEFAULT (unchanged behavior).
    // Read per call so aeo_rules.json edits take effect without a rebuild (beta tuning).
    const aeoRules = loadAeoRules(path.join(app.getPath('userData'), 'aeo_rules.json'));
    result = runValidationPipeline(content, {
      skipFingerprint: true, // 속도 우선 — fingerprint는 이미 authgrDefense가 별도 수행
      mode,
      mainKeyword,
      title: content?.selectedTitle || content?.title || '',
      imageCount: Array.isArray(content?.headings) ? content.headings.length : 0,
      aeoRules,
    });
    (content as any).__validationResult = result;
    if (result.metrics.criticalIssueCount > 0) {
      console.warn(
        `[Validator] ⚠️ Critical ${result.metrics.criticalIssueCount}건: ` +
          result.issues
            .filter((i: any) => i.severity === 'critical')
            .map((i: any) => i.message)
            .join(' | '),
      );
    } else if (result.metrics.totalIssueCount > 0) {
      console.log(`[Validator] ℹ️ 이슈 ${result.metrics.totalIssueCount}건 (비차단)`);
    } else {
      console.log('[Validator] ✅ 이슈 없음');
    }
  } catch (err) {
    if (err instanceof ZeroPriceArtifactError) throw err; // 내부 throw는 그대로 전파
    console.error('[Validator] 파사드 호출 실패, 발행 계속:', err);
    return;
  }
  // ✅ [v1.4.77] 0원 아티팩트는 blocking 게이트 — 단, 가격이 실제로 등장하는 쇼핑/제휴 맥락에서만.
  //   이 게이트의 목적은 "가격 크롤 실패 → 0원" 아티팩트 차단(쇼핑커넥트/리뷰). 정보성 글
  //   (SEO/홈피드/정책 등)의 "정부기여금 0원·수수료 0원" 같은 정당한 사실은 절대 차단하지 않는다.
  const zeroPriceIssue = result?.issues?.find(
    (i: any) => i.category === 'price_artifact' && i.severity === 'critical',
  );
  if (zeroPriceIssue) {
    const url = typeof source?.url === 'string' ? source.url : '';
    const isPriceContext =
      source?.contentMode === 'affiliate' ||
      source?.isReviewType === true ||
      source?.isShoppingConnectMode === true ||
      /(smartstore\.naver|brand\.naver|naver\.me|coupang|aliexpress|11st|gmarket)/i.test(url);
    if (isPriceContext) {
      throw new ZeroPriceArtifactError(zeroPriceIssue.message || '본문/소제목에 0원 패턴');
    }
    // 비쇼핑(정보성) 맥락: 차단하지 않고 로그만 — 0원은 정당한 사실일 수 있음.
    console.warn(`[Validator] ℹ️ 0원 아티팩트 감지(비쇼핑 맥락 — 발행 차단 안 함): ${zeroPriceIssue.message}`);
  }
}

// [Phase 7.4-u] recent winners prompt block -> contentRecentWinnersBlock.ts

// [Phase 3-1/v2.10.139] removeEmojis 함수는 contentTextHelpers.ts로 추출됨 (god file 분해).

// [Phase 3-2/v2.10.140] stripAllFormatting 함수는 contentTextHelpers.ts로 추출됨 (god file 분해).
//   외부 호출자 (naverBlogAutomation.ts, contentGenerator.test.ts)는 contentGenerator.ts의
//   re-export를 통해 변경 없이 작동.

// [Phase 3-4/v2.10.142] stripOrdinalHeadingPrefix → contentTitleHelpers.ts

// [Phase 7.4-q] removeOrdinalHeadingLabelsFromBody -> contentTextHelpers.ts

// [Phase 3-5/v2.10.143] sanitizeTitleSpecialChars → contentTitleHelpers.ts

// [Phase 3-5/v2.10.143] cleanupStartingTitleTokens → contentTitleHelpers.ts


// [Phase 3-5/v2.10.143] cleanupTrailingTitleTokens → contentTitleHelpers.ts

// [Phase 3-5/v2.10.143] cleanupColonQuotePattern -> contentTitleHelpers.ts

// [Phase 3-20/v2.10.166] applyKeywordPrefixToTitle + applyKeywordPrefixToStructuredContent -> contentKeywordPrefix.ts

// [Phase 3-14/v2.10.160] buildTitlePrefixCandidates + stripReviewTitlePrefixFromHeading + stripSelectedTitlePrefixFromHeadings -> contentTitlePrefixHelpers.ts

// [Phase 3-10/v2.10.148] isReviewArticleType -> contentReviewHelpers.ts

// [Phase 3-3/v2.10.141] normalizeTitleWhitespace, normalizeBodyWhitespacePreserveNewlines
//   contentTextHelpers.ts로 추출 (god file 분해).

// [Phase 3-19/v2.10.165] limitRegexOccurrences -> contentBodyTransforms.ts

// [Phase 3-11/v2.10.149] getReviewProductName -> contentReviewHelpers.ts

// [Phase 3-12/v2.10.150] detectProductCategory + ProductCategory + ProductCategoryResult -> contentProductCategory.ts

// [Phase 3-11/v2.10.149] extractLikelyProductNameFromTitle + normalizeReviewProductName -> contentReviewHelpers.ts

// [Phase 3-20/v2.10.166] sanitizeReviewTitle -> contentKeywordPrefix.ts

// [Phase 3-10/v2.10.148] sanitizeReviewHeadingTitle -> contentReviewHelpers.ts

// [Phase 3-6/v2.10.144] 4개 title quality validator -> contentTitleValidators.ts

// [Phase 3-17/v2.10.163] validateTitleContainsKeyword + detectPromptLeakageInTitle + validateTitleNotTooSimilarToKeyword + assessHallucinationRisk -> contentTitleSafetyChecks.ts

// [Phase 3-18/v2.10.164] getPrimaryKeywordFromSource + preprocessLongKeyword -> contentKeywordHelpers.ts

// [Phase 3-15/v2.10.161] buildHomefeedDebateHookSummaryBlock + insertSummaryBlockAfterIntroBeforeFirstHeading + applyHomefeedNarrativeHookBlock + applySeoQualityHookBlock -> contentBodyHooks.ts

// [Phase 3-7/v2.10.145] interface TitleFormula + 4 FORMULAS + CATEGORY_FORMULA_PRIORITY -> contentTitleFormulas.ts
// [Phase 3-13/v2.10.159] selectTitleFormula -> contentTitleSelector.ts

// [Phase 3-8/v2.10.146] ISSUE_ACTION_MAP + buildTitleRetryFeedback -> contentTitleQuality.ts

export async function generateTitleOnlyPatch(
  source: ContentSource,
  mode: PromptMode,
  categoryHint?: string,
  provider?: string,
  agentProductPolicyContext?: AgentProductPolicyContext,
): Promise<{
  selectedTitle?: string;
  titleCandidates?: TitleCandidate[];
  titleAlternatives?: string[];
}> {
  const primaryKeyword = getPrimaryKeywordFromSource(source);
  // [2026-08-20] homefeed gets a larger snippet: the click-reason inference step below
  // needs enough of the crawled body to find the actual curiosity point, not just the intro.
  const articleSnippet = source.rawText
    ? source.rawText.substring(0, mode === 'homefeed' ? 2500 : 1000)
    : '';
  // ✅ [2026-03-13] affiliate 모드: 상품명 축약 전처리 (키워드 나열 방지)
  let originalTitle = source.title || '';
  if (mode === 'affiliate' && originalTitle.length > 25) {
    const processed = preprocessLongKeyword(originalTitle);
    console.log(`[TitleGen] ✅ 상품명 축약: "${originalTitle.substring(0, 50)}" → "${processed.coreKeyword}"`);
    originalTitle = processed.coreKeyword;
  }

  // ✅ [2026-02-02] 카테고리별 제목 프롬프트 로드 (카테고리 → 기본 폴백)
  let titlePrompt = '';
  try {
    // 카테고리 매핑 (한글 → 영문 파일명)
    const categoryToFile: Record<string, string> = {
      '연예': 'entertainment', '스포츠': 'sports', '건강': 'health',
      'IT': 'it', '패션': 'fashion', '음식': 'food', '여행': 'travel',
      '라이프': 'life', '리빙': 'living', '육아': 'parenting',
      '반려동물': 'pet', '사회': 'society', '생활': 'tips',
      'entertainment': 'entertainment', 'sports': 'sports', 'health': 'health',
      'it_review': 'it', 'it': 'it', 'fashion': 'fashion', 'food': 'food',
      'travel': 'travel', 'lifestyle': 'life', 'life': 'life', 'living': 'living',
      'parenting': 'parenting', 'pet': 'pet', 'society': 'society', 'tips': 'tips',
      // [2026-08-06] 본문 라우팅('쇼핑'→life)과 정합 — 상품 리뷰 제목이 리빙(인테리어)
      // 규격을 받던 어긋남 종결 (배치 4a 이관 판단).
      'shopping_review': 'life', 'finance': 'society'
    };

    // 1. 카테고리별 프롬프트 시도 (mode/category.prompt)
    const categoryFile = categoryToFile[categoryHint || ''] || '';
    let promptLoaded = false;

    if (categoryFile) {
      const categoryPromptPath = path.join(app.getAppPath(), 'dist', 'prompts', 'title', mode, `${categoryFile}.prompt`);
      if (fsSync.existsSync(categoryPromptPath)) {
        titlePrompt = fsSync.readFileSync(categoryPromptPath, 'utf-8');
        console.log(`[TitleGen] ✅ 카테고리별 제목 프롬프트 로드: ${mode}/${categoryFile}.prompt`);
        promptLoaded = true;
      }
    }

    // 2. 카테고리별 없으면 기본 프롬프트 (mode/base.prompt)
    if (!promptLoaded) {
      const basePromptPath = path.join(app.getAppPath(), 'dist', 'prompts', 'title', mode, 'base.prompt');
      if (fsSync.existsSync(basePromptPath)) {
        titlePrompt = fsSync.readFileSync(basePromptPath, 'utf-8');
        console.log(`[TitleGen] ✅ 기본 제목 프롬프트 로드: ${mode}/base.prompt`);
        promptLoaded = true;
      }
    }

    // 3. 모드 폴더 없으면 레거시 방식 (title/mode.prompt)
    if (!promptLoaded) {
      let legacyFile = 'seo.prompt';
      if (mode === 'homefeed') legacyFile = 'homefeed.prompt';
      else if (mode === 'affiliate') legacyFile = 'affiliate.prompt';

      const legacyPath = path.join(app.getAppPath(), 'dist', 'prompts', 'title', legacyFile);
      if (fsSync.existsSync(legacyPath)) {
        titlePrompt = fsSync.readFileSync(legacyPath, 'utf-8');
        console.log(`[TitleGen] ✅ 레거시 제목 프롬프트 로드: ${legacyFile}`);
      }
    }

    // [2026-08-06] Shared title contract. Only ONE category/base/legacy file is loaded
    //   above (no inheritance), so rules common to every mode had nowhere to live.
    //   The conflicting instructions themselves were removed at the source files
    //   (template-tail triggers, template-tail 100-point examples, forced keyword
    //   position); this block only adds what those files do not cover. It must never
    //   contradict them — titleFinalContract.test.ts locks both sides.
    if (titlePrompt) {
      const contractPath = path.join(app.getAppPath(), 'dist', 'prompts', 'title', 'shared', 'title-final-contract.prompt');
      if (fsSync.existsSync(contractPath)) {
        titlePrompt = `${titlePrompt}\n\n${fsSync.readFileSync(contractPath, 'utf-8')}`;
        console.log('[TitleGen] 🔒 공통 제목 계약 적용');
      } else {
        console.warn('[TitleGen] ⚠️ 공통 제목 계약 파일 없음 — 카테고리 프롬프트만 적용');
      }
    }
  } catch (e) {
    console.log('[TitleGen] ⚠️ 제목 전용 프롬프트 로드 실패, 기본 규칙 사용');
  }

  // ✅ [v1.4.47] 프롬프트 내부 하드코딩된 기간 예시 일괄 마스킹
  // 원인: 프롬프트 파일 16개에 "3개월", "한 달", "2주" 등이 예시 제목에 박혀있어
  //       AI가 그대로 복사 → 매 글마다 기간 표현 반복
  // 해결: 프롬프트를 런타임에 마스킹 + 강제 금지 지시 주입
  if (titlePrompt) {
    const beforeLen = titlePrompt.length;
    titlePrompt = titlePrompt
      // 숫자+기간 단위를 일반화: "3개월" → "장기간", "2주" → "꾸준히", "한 달" → "한동안"
      .replace(/\d+\s*개월\s*(?:차|째|만에|이용|사용|동안|후|전)?/g, '장기간')
      .replace(/\d+\s*주\s*(?:차|째|만에|이용|사용|동안|후|전)?/g, '꾸준히')
      .replace(/\d+\s*년\s*(?:차|째|만에|이용|사용|동안|후|전)?/g, '오랜 기간')
      .replace(/한\s*달(?:\s*(?:써본|써보니|쓴|복용|사용|후|전))?/g, '한동안 써본')
      .replace(/반년(?:\s*(?:써본|써보니|쓴|복용|사용|후|전))?/g, '오래 써본');
    console.log(`[TitleGen] 🔧 프롬프트 기간 예시 마스킹: ${beforeLen}자 → ${titlePrompt.length}자`);

    // 강제 금지 지시 주입
    // [2026-12-01] Homefeed: a period number that the material itself states is allowed (lecture: "확인된 공백 기간을 숫자로");
    //   one that it does not state stays banned. Other modes keep the blanket ban.
    titlePrompt += '\n\n🚫🚫🚫 [v1.4.47 강제 규칙 — 위반 시 0점]\n' +
      buildTitlePeriodRule(mode, source.rawText) +
      '2. 실제 경험 근거가 없는 체험·기간·가족 반응을 만들지 않기\n' +
      '3. 구체성이 필요하면 금액/비율/개수/조건/방법/대상/비교 등을 사용\n' +
      '4. 위 규칙 위반 시 제목 후보는 0점 처리됩니다.\n';

    if (mode === 'affiliate') {
      titlePrompt += `\n\n${buildAffiliateTitleEvidenceDirective(source)}`;
    }

    // ✅ [v1.4.82] 현재 년도를 컨텍스트로 주입 — "오랜 기간" 마스킹으로 AI가 년도를 모르는 문제 해결
    // 정부지원금/법규/시즌성 글에서 "2026년 정부 지원금" 같은 년도 표기 필요 시 AI가 실제 년도 사용
    const __currentYear = new Date().getFullYear();
    titlePrompt += `\n\n📅 [현재 년도 컨텍스트] 지금은 ${__currentYear}년입니다.\n` +
      `시즌성/연도 기반 콘텐츠(정부지원금/법규/트렌드/연도별 정보)에서 년도를 표기할 때는\n` +
      `반드시 "${__currentYear}년" 형태로 정확히 쓰세요. "올해", "최신", "현재" 같은 추상 표현보다\n` +
      `구체적인 년도 숫자가 SEO/신뢰도 관점에서 유리합니다. (단, 체험 기간은 여전히 금지)\n` +
      /*
       * [2026-09-01 실측] 이 지시가 자료의 과거 날짜까지 갱신하게 만들었다.
       *   자료: "2025 구스&울 페어 10월 17일~11월 9일" (지난해 보도자료)
       *   본문: "2026년 10월 17일부터 11월 9일까지 진행되는 2025 구스&울 페어"
       * 행사 이름은 2025인데 기간만 2026으로 바뀌었다. 게다가 오늘(9월 1일) 이후인
       * "10월 9일까지 매출이 25% 증가했습니다" 처럼 오지 않은 날을 과거형으로 단정했다.
       * 독자가 그 날짜에 맞춰 백화점에 가면 행사가 없다.
       */
      `⛔ 단, 자료에 적힌 날짜·연도·기간은 그대로 옮기세요. 올해로 바꾸지 마세요.\n` +
      `   자료가 지난해 것이면 지난해 일로 씁니다("2025년 10월에 열린 행사입니다").\n` +
      `⛔ 오늘 이후의 날짜를 이미 일어난 일처럼 쓰지 마세요.\n` +
      `   아직 오지 않은 기간의 실적·결과·반응을 과거형으로 단정하면 그 자체가 거짓입니다.\n`;
  }

  // ✅ [v1.4.47] 기본 규칙 (프롬프트 로드 실패 시 폴백) — 하드코딩된 기간 예시 제거
  const defaultTitleRules = mode === 'homefeed'
    ? `[제목 방향] 메인 주제 + 독자의 구체 상황·차이·판단 기준 중 내용에 맞는 한 가지. 근거 없는 감정과 반응 금지.`
    : mode === 'affiliate'
      ? `[제목 방향] {상품명(브랜드+모델명)} + 입력에서 확인된 구매 판단 기준. 단어 나열과 근거 없는 체험 표현 금지.`
      : `[제목 방향] 메인 주제 + 독자의 질문에 답하는 조건·방법·대상 중 입력 근거에 맞는 한 가지. 클릭 트리거와 숫자 개수 강제 금지.`;

  // [2026-08-20] homefeed schema forces a click-reason inference BEFORE any title:
  // the model must first extract from the crawled snippet why a passerby would click,
  // then derive every candidate from that reason. Summary-of-keywords titles were the
  // top user complaint ("~정리/~가이드" — no click reason, instant AI tell).
  // [2026-08-20 확장] 이 패치 경로가 본선 계약 제목을 옛 스타일로 덮어쓰는 구멍이었다
  // (사장님: "발행해보니 예전 그대로 절대 나오면 안 돼") — 추론 선행을 전 패치 모드로.
  const schema = `Output ONLY valid JSON. NO markdown.\n\n{"clickAnalysis": {"mostSurprisingFact": "string", "readerQuestion": "string", "clickReason": "string"}, "selectedTitle": "string", "titleCandidates": [{"text": "string", "score": 95, "whyClick": "string"}, {"text": "string", "score": 90, "whyClick": "string"}, {"text": "string", "score": 85, "whyClick": "string"}]}`;

  const subKeywords = Array.isArray((source.metadata as any)?.keywords)
    ? (source.metadata as any).keywords.slice(1).filter((k: any) => String(k).length >= 2 && !/^\d+$/.test(String(k))).slice(0, 5).join(', ')
    : '';

  const prompt = `
${titlePrompt || defaultTitleRules}

${schema}

[TASK]
아래 조건으로 제목 3개만 생성. 본문/소제목/해시태그 절대 생성 금지.

- mode: ${mode}
- originalTitle: ${originalTitle || '(없음)'}
- primaryKeyword: ${primaryKeyword || '(없음)'}
- subKeywords: ${subKeywords || '(없음)'}
${mode === 'homefeed' ? `
🧲 [0단계 — 클릭 사유 추론. 제목보다 먼저, 반드시 수행]
아래 [ARTICLE SNIPPET]을 읽고 clickAnalysis 를 먼저 채우세요:
- mostSurprisingFact: 원문에서 가장 의외이거나 감정을 건드리는 구체 사실 1개.
  ⛔ 원문에 없는 사실 날조 금지. 원문이 비어 있으면 키워드로 독자 상황을 추론.
- readerQuestion: 이 소재를 스치듯 본 사람이 답을 알고 싶어질 질문 1개.
- clickReason: 사람들이 이 글을 클릭할 단 하나의 이유 (한 줄).
→ 모든 제목 후보는 clickReason 에서 출발해야 합니다.
→ 원문 내용과 무관하게 키워드를 요약·나열한 제목 = 0점.

⛔⛔⛔ [홈피드 절대 규칙 — 위반 시 0점]
1. 같은 단어를 제목에 2번 이상 쓰지 마세요. (예: "침대 배치 공식 침대 배치" → 0점)
2. 키워드를 나열하지 마세요. 자연스러운 한 문장으로 쓰세요.
3. 25~40자를 권장하되, 사실과 고유명사를 훼손해 길이를 맞추지 마세요.
4. 서브키워드는 문장 이해에 실제로 필요할 때만 사용하고 나열하지 마세요.
5. 요약 명사 종결 금지 — "~정리/~총정리/~가이드/~현황/~포인트/~모음/~대응/~의미/~근황"으로
   끝나는 제목은 보도자료 문형이라 즉시 0점. 궁금증이 남는 서술이나 의문으로 끝내세요.
   ❌ "택배사별 재개일 정리" / "매장 확인과 재고 현황" / "개인정보 유출 항목과 대응"
   ✅ "우리 동네 택배만 안 멈추는 이유가 있었다" / "환불 대신 이걸 챙긴 사람이 이득 봤다"
6. [클릭 사유 자가검증 — whyClick] 후보마다 whyClick 에 "이 제목을 본 사람이 클릭하는
   이유"를 한 문장으로 쓰세요. 이 문장이 자연스럽게 써지지 않는 후보는 버리고 다시 만드세요.
   → 훅은 반드시 말이 되어야 합니다. 제목만 읽고 0.5초 안에 무슨 이야기인지, 왜 눌러야
     하는지 파악되지 않으면 0점. 억지 어미·의미 불명 생략·문법이 깨진 훅 = 0점.
   → whyClick 이 "궁금해서" 같은 빈말이면 실패. "반값인데 빈손으로 나왔다는 모순을
     해소하고 싶어서"처럼 제목 속 구체 긴장을 짚어야 합니다.
` : ''}
${mode === 'affiliate' ? `
🧲 [0단계 — 구매 판단 축 추론. 제목보다 먼저, 반드시 수행]
clickAnalysis 를 먼저 채우세요:
- mostSurprisingFact: 이 제품에서 **구매 판단이 갈리는 축** 1개 (관리 부담·소음 기준·궁합·
  유지 비용·윗급 대비 차이 등). ⛔ 당연한 기능 결과("로봇청소기를 돌리면 깨끗해진다")는
  축이 아닙니다 — 독자가 이미 알아서 클릭 이유가 못 됩니다. 그런 축이 나오면 다시 추론.
- readerQuestion: 이 제품 구매를 고민 중인 사람이 답을 알고 싶은 질문 1개.
- clickReason: 그 사람이 이 글을 클릭할 단 하나의 이유 (한 줄).
→ 모든 제목 후보는 clickReason 에서 출발하고, 후보마다 whyClick 에 클릭 이유를 씁니다.
  whyClick 이 자연스럽게 안 써지면 그 후보는 버리고 다시 만드세요.

⛔⛔⛔ [쇼핑커넥트 절대 규칙 — 위반 시 0점]
1. 상품명의 모든 키워드를 넣지 마세요. "브랜드명 + 모델명"만 사용하세요.
   ❌ "린백 컴퓨터 학생 책상 의자 린백 후기" (키워드 나열 = 0점)
   ✅ "린백 LB221HA, 허리가 예민하면 볼 부분" (구체 판단 기준 = 100점)
2. 키워드를 나열하지 마세요. 자연스러운 한 문장으로 쓰세요.
3. 같은 단어를 제목에 2번 이상 쓰지 마세요. (예: "린백...린백" → 0점)
4. originalTitle을 그대로 쓰거나 단어를 재배열하면 0점입니다.
5. 반드시 25~45자 이내.
${buildAffiliateTitleEvidenceDirective(source)}
` : ''}
${(mode === 'seo' || mode === 'mate') ? `
🧲 [0단계 — 검색 클릭 사유 추론. 제목보다 먼저, 반드시 수행]
clickAnalysis 를 먼저 채우세요:
- mostSurprisingFact: [ARTICLE SNIPPET]에서 검색자의 질문에 답이 되는 가장 구체적인
  사실 1개 (수치·조건·기준·연도). ⛔ 원문에 없는 사실 날조 금지.
- readerQuestion: 이 키워드를 검색한 사람이 실제로 들고 온 질문 1개.
- clickReason: 검색 결과 목록에서 경쟁 글 대신 이 글을 고를 단 하나의 이유 (한 줄) —
  답을 숨기는 낚시가 아니라 "가장 직접적인 답"의 약속으로.
→ 모든 제목 후보는 clickReason 에서 출발하고, 후보마다 whyClick 에 고르는 이유를 씁니다.
  "정보가 많아서" 같은 빈말이면 그 후보는 버리고 다시 만드세요.
` : ''}
${(mode === 'homefeed' || mode === 'seo' || mode === 'mate') && subKeywords ? `
💡 [보조 키워드]
서브키워드는 제목의 의미가 더 분명해질 때만 1개 이하로 사용할 수 있습니다. 위치와 개수를 강제하지 말고 나열하지 마세요.
` : ''}
${source.customPrompt ? `
━━━━━━━━━━━━━━━━━━━━━━━━━━━
💡 [사용자 추가 지시사항 - 최우선 반영]
━━━━━━━━━━━━━━━━━━━━━━━━━━━
${source.customPrompt.trim()}

⚠️ 위 사용자 지시사항을 제목 생성에 반드시 반영하세요.
━━━━━━━━━━━━━━━━━━━━━━━━━━━
` : ''}
[ARTICLE SNIPPET]
${articleSnippet}

JSON:
`.trim();

  // ✅ [2026-02-09 v2] 이전 생성 제목 히스토리 (연속발행 시 중복 방지)
  let previousTitlesPrompt = '';
  if (source.previousTitles && source.previousTitles.length > 0) {
    previousTitlesPrompt = `\n\n⛔ [이전 생성 제목 — 절대 유사하게 만들지 마세요]\n`;
    source.previousTitles.slice(-10).forEach((t: string, i: number) => {
      previousTitlesPrompt += `${i + 1}. "${t}"\n`;
    });
    previousTitlesPrompt += `→ 위 제목들과 구조/표현이 겹치면 0점입니다.\n`;
  }

  // ✅ [v1.4.46] 최근 사용한 기간 표현 동적 금지 — 연속 발행 시 "2주 3주 6개월 3개월" 반복 차단
  try {
    const { getRecentPeriods } = await import('./titleSelector.js');
    const recentPeriods = getRecentPeriods();
    if (recentPeriods.length > 0) {
      previousTitlesPrompt += `\n\n🚫 [최근 사용한 기간 표현 — 이번 제목에서 절대 사용 금지]\n`;
      previousTitlesPrompt += recentPeriods.map(p => `- "${p}"`).join('\n') + '\n';
      previousTitlesPrompt += `→ 위 기간 표현을 반복하면 0점입니다.\n`;
      previousTitlesPrompt += `→ 이번 제목은 기간(N주/N개월/N년) 표현 대신 다른 구체성을 사용하세요:\n`;
      previousTitlesPrompt += `   금액(월 3만원), 비율(4.57%), 개수(딱 하나), 조건(자격 기준),\n`;
      previousTitlesPrompt += `   방법명(이 설정), 대상(알바생), 비교(vs), 장소, 인물, 상황 등\n`;
    }
  } catch (e) {
    console.warn('[TitleGen] getRecentPeriods 로드 실패:', e);
  }

  // ✅ [v2.10.56] 비용 폭증 회귀 차단 — 제목 재생성 3회 → 1회로 단축
  //   사용자 보고: '한편당 50회 호출' — 제목만 4번(0+1+2+3) 호출되던 것을 2번(0+1)으로
  //   기존: MAX_RETRIES=3 → 4번 호출 (attempt 0,1,2,3)
  //   변경: MAX_RETRIES=1 → 2번 호출 (attempt 0,1) — 1차 실패 시 1회 재시도
  // ✅ [v2.10.59] 비용 절감 모드 기본 ON — 사용자 명시 OFF가 아니면 단 1회 호출
  //   사용자 요청: '자동으로 ON 시키라'
  //   기본 1회 호출 (MAX_RETRIES=0). costSaverMode === false 시에만 1회 재시도(MAX_RETRIES=1)
  let MAX_RETRIES = 0;
  try {
    const config = await loadConfig();
    // A browser timeout can follow an accepted, token-consuming Muse request.
    if ((config as any).costSaverMode === false && !isMuseTextProvider(provider)) MAX_RETRIES = 1;
  } catch { /* 기본값 유지 (절감 모드) */ }
  let bestResult: { selectedTitle?: string; titleCandidates?: TitleCandidate[]; titleAlternatives?: string[] } = {};
  let bestScore = 0;
  let prevTitle = '';
  let prevScore = 0;
  let prevIssues: string[] = [];
  const usedFormulaIds: string[] = [];
  const titleEvidenceContract = buildTitleEvidenceFinalContract(source, mode);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      // ✅ [v2] 매 시도마다 다른 공식 패턴 선택
      // ✅ [v1.4.57] articleType 전달 — shopping_expert_review 전용 풀 분기에 필수
      const formula = selectTitleFormula(
        mode,
        attempt,
        usedFormulaIds,
        categoryHint,
        source.articleType,
        hasGroundingSource(source),
        hasExplicitFirstPartyEvidence(source),
      );
      usedFormulaIds.push(formula.id);
      const formulaInstruction = `\n\n🎯 [이번 제목 방향 참고: ${formula.name}]\n${formula.instruction}\n예시: "${formula.example}"\n⚠️ 예시는 입력 근거와 맞을 때만 참고하고 사실·자연스러움과 충돌하면 사용하지 마세요.`;

      // ✅ [v2] 재시도 시 이전 실패 피드백
      const retryFeedback = buildTitleRetryFeedback(attempt, prevTitle, prevScore, prevIssues);

      // ✅ [v2.10.56] silent 폴백 회귀 — 사용자 선택 provider 100% 존중 (자동 폴백 금지 원칙)
      // ✅ [v2.10.60] 사용자가 환경설정에서 'subWorkProvider' 명시 선택한 경우 그 모델 사용
      //   기본 'same': 본문과 동일 (현재 동작 유지, silent 폴백 0)
      //   'gpt-mini'/'gemini-flash'/'haiku': 사용자 명시 선택 → 부수 작업만 분리
      const titleTemp = 0.7 + (attempt * 0.05);
      const titlePromptFull = `${prompt}${formulaInstruction}${previousTitlesPrompt}${retryFeedback}\n\n${titleEvidenceContract}`;
      let raw: string;
      // 부수 작업 모델 결정 (사용자 명시 선택 — silent 폴백 0)
      let subProvider: 'same' | 'gpt-mini' | 'gemini-flash' | 'haiku' = 'same';
      try {
        const _cfg = await loadConfig();
        subProvider = ((_cfg as any).subWorkProvider as any) || 'same';
      } catch { /* 기본 same */ }

      if (provider === 'muse-code') {
        raw = await callMuseText(provider, titlePromptFull, { stage: 'title' });
      } else if (subProvider === 'gpt-mini') {
        // 사용자 명시: 부수 작업은 최신 가성비 GPT 모델 사용
        raw = await callOpenAI(titlePromptFull, titleTemp, 650, undefined, {
          modelOverride: OPENAI_TEXT_MODELS.LUNA,
        });
      } else if (subProvider === 'gemini-flash') {
        // 사용자 명시: 부수만 Gemini Flash (가장 저렴)
        raw = await callGemini(titlePromptFull, titleTemp, 650, {
          useGrounding: false,
          modelOverride: GEMINI_TEXT_MODELS.FLASH,
        });
      } else if (subProvider === 'haiku') {
        // 사용자 명시: 부수만 Claude Haiku
        raw = await callClaude(titlePromptFull, titleTemp, 650, undefined, {
          modelOverride: CLAUDE_MODELS.HAIKU,
        });
      } else {
        // 기본 'same': 본문과 동일 모델
        if (provider === 'muse-web') {
          raw = await callMuseText(provider, titlePromptFull);
        } else if (provider === 'agent-codex' || provider === 'agent-claude' || provider === 'agent-gemini') {
          raw = await callAgent(provider, titlePromptFull, { mode, agentProductPolicyContext, tier: 'light' });
        } else if (provider === 'perplexity') {
          raw = await callPerplexity(titlePromptFull, titleTemp, 650);
        } else if (provider === 'openai') {
          raw = await callOpenAI(titlePromptFull, titleTemp, 650);
        } else if (provider === 'claude') {
          raw = await callClaude(titlePromptFull, titleTemp, 650);
        } else {
          raw = await callGemini(titlePromptFull, titleTemp, 650, { useGrounding: false });
        }
      }
      console.log(`[TitleGen] 시도 ${attempt + 1}/${MAX_RETRIES + 1} — 공식: ${formula.name}`);

      const parsed = safeParseJson<any>(raw);

      // ✅ [2026-04-11 FIX] 개행 제거 — 제목에 \n이 포함되면 뒷부분 잘림 + 본문 혼입
      let selectedTitle = typeof parsed?.selectedTitle === 'string'
        ? String(parsed.selectedTitle).replace(/[\r\n]+/g, ' ').trim()
        : undefined;
      let titleCandidates = Array.isArray(parsed?.titleCandidates)
        ? parsed.titleCandidates.map((c: any) => ({
          text: String(c?.text || '').replace(/[\r\n]+/g, ' ').trim(),
          score: Number(c?.score) || 0,
          reasoning: String(c?.reasoning || '').trim(),
        })).filter((c: any) => c.text)
        : undefined;

      if (!selectedTitle) continue;

      // ✅ [2026-02-09 FIX] 품질 평가 전에 제목 정제 실행!
      // 기존: AI 원본 → 품질 평가 → (나중) 정제 → 중복/빈괄호가 검증을 우회
      // 수정: AI 원본 → 정제 → 품질 평가 → 정제된 제목으로 반환
      // [2026-12-01] Homefeed: quotes that exist in the collected material are the lecture's 인용 device — keep them.
      const titleQuoteKeep = resolveTitleQuoteKeep(mode, source?.rawText);
      selectedTitle = removeDuplicatePhrasesFromTitle(
        cleanupColonQuotePattern(cleanupTrailingTitleTokens(cleanupStartingTitleTokens(sanitizeTitleSpecialChars(selectedTitle))), titleQuoteKeep)
      ).trim();

      if (titleCandidates) {
        titleCandidates = titleCandidates.map((c: { text: string; score: number; reasoning: string }) => ({
          ...c,
          text: removeDuplicatePhrasesFromTitle(
            cleanupColonQuotePattern(cleanupTrailingTitleTokens(cleanupStartingTitleTokens(sanitizeTitleSpecialChars(c.text))), titleQuoteKeep)
          ).trim(),
        })).filter((c: { text: string }) => c.text);
      }

      if (!selectedTitle) continue;

      // ✅ [v2] 품질 검증 (정제된 제목으로) — 이제 이슈 목록도 반환
      // ✅ [v1.4.57] articleType 전달 — shopping_expert_review 후기형 표현 감점
      const quality = evaluateTitleQuality(selectedTitle, primaryKeyword || '', mode, categoryHint, source.articleType);
      let qualityScore = quality.score;
      const qualityIssues = [...quality.issues];

      // ✅ [2026-03-06] 홈피드 서브키워드 토픽 매칭 가점/감점
      if (mode === 'homefeed') {
        const subKwArr = Array.isArray((source.metadata as any)?.keywords)
          ? (source.metadata as any).keywords.slice(1).filter((k: any) => String(k).length >= 2 && !/^\d+$/.test(String(k)))
          : [];
        if (subKwArr.length > 0) {
          const subKwIncluded = subKwArr.filter((k: string) => selectedTitle.includes(String(k))).length;
          if (subKwIncluded >= 1) {
            qualityScore = Math.min(100, qualityScore + 10);
            console.log(`[TitleQuality] +10점: 홈피드 서브키워드 포함 (토픽 매칭 강화, ${subKwIncluded}개)`);
          } else {
            qualityScore = Math.max(0, qualityScore - 15);
            qualityIssues.push('홈피드: 서브키워드 미포함 (토픽 매칭 실패 위험)');
            console.log(`[TitleQuality] -15점: 홈피드 서브키워드 미포함 (토픽 매칭 실패 위험)`);
          }
        }
      }

      console.log(`[TitleGen] 시도 ${attempt + 1}: "${selectedTitle}" → ${qualityScore}점 (공식: ${formula.name})`);
      if (qualityIssues.length > 0) {
        console.log(`[TitleGen]   감점: ${qualityIssues.join(', ')}`);
      }

      // ✅ [v2] 합격 기준 75점
      if (qualityScore >= 75) {
        console.log(`[TitleGen] ✅ 품질 검증 통과 (${qualityScore}점, 공식: ${formula.name})`);
        // ✅ [v1.4.48 Stage A.2] 정적 import 사용
        recordSelectedTitle(selectedTitle);
        return {
          selectedTitle,
          titleCandidates,
          titleAlternatives: titleCandidates?.map((c: any) => c.text).filter(Boolean) || undefined
        };
      }

      // ✅ titleCandidates 중 더 높은 점수의 제목이 있으면 그걸 선택
      if (titleCandidates && titleCandidates.length > 0) {
        for (const candidate of titleCandidates) {
          const candQuality = evaluateTitleQuality(candidate.text, primaryKeyword || '', mode, categoryHint, source.articleType);
          if (candQuality.score > qualityScore && candQuality.score >= 75) {
            console.log(`[TitleGen] ✅ 후보 제목이 더 우수: "${candidate.text}" (${candQuality.score}점 > ${qualityScore}점)`);
            // ✅ [v1.4.48 Stage A.2] 정적 import 사용
            recordSelectedTitle(candidate.text);
            return {
              selectedTitle: candidate.text,
              titleCandidates,
              titleAlternatives: titleCandidates.map((c: { text: string }) => c.text).filter(Boolean)
            };
          }
          if (candQuality.score > bestScore) {
            bestScore = candQuality.score;
            bestResult = {
              selectedTitle: candidate.text,
              titleCandidates,
              titleAlternatives: titleCandidates.map((c: { text: string }) => c.text).filter(Boolean)
            };
          }
        }
      }

      // 최고 점수 갱신
      if (qualityScore > bestScore) {
        bestScore = qualityScore;
        bestResult = {
          selectedTitle,
          titleCandidates,
          titleAlternatives: titleCandidates?.map((c: any) => c.text).filter(Boolean) || undefined
        };
      }

      if (attempt < MAX_RETRIES) {
        // ✅ [v2] 다음 시도를 위해 현재 실패 정보 저장
        prevTitle = selectedTitle;
        prevScore = qualityScore;
        prevIssues = qualityIssues;
        console.log(`[TitleGen] ⚠️ 품질 미달 (${qualityScore}점 < 75점), 재생성 시도 ${attempt + 2}/${MAX_RETRIES + 1} — 다음 공식으로 교체`);
      }
    } catch (e) {
      console.error(`[TitleGen] 시도 ${attempt + 1} 실패:`, e);
    }
  }

  // 최선의 결과 반환
  console.log(`[TitleGen] 최종 결과: "${bestResult.selectedTitle}" (${bestScore}점)`);
  // ✅ [v1.4.48 Stage A.2] 정적 import 사용 — 모듈 인스턴스 단일 보장
  if (bestResult.selectedTitle) {
    recordSelectedTitle(bestResult.selectedTitle);
  }
  return bestResult;
}

/**
 * ✅ [2026-01-30] 제목 품질 평가 (감점 방식)
 * 100점에서 시작해서 문제 발견 시 감점
 */
// [Phase 3-8/v2.10.146] CATEGORY_BONUSES -> contentTitleQuality.ts

// [Phase 3-9/v2.10.147] evaluateTitleQuality -> contentTitleEvaluator.ts

/**
 * Category hint exactly as the main prompt builder resolves it: an unselected homefeed post is upgraded
 * from its material. Side paths (intro rewrite, quality gate) must use this so the register stays the same.
 */
function resolvePromptCategoryHint(source: ContentSource, mode: string | undefined): string | undefined {
  const raw = source.categoryHint as string | undefined;
  return resolveHomefeedIssueHint(
    mode,
    raw,
    resolveCategory(raw) === 'general',
    `${source.title || ''}\n${source.rawText?.trim() || ''}`,
  ).hint;
}

function isPlainRegisterPost(source: ContentSource, mode: string | undefined): boolean {
  if (source.sentenceEnding) return source.sentenceEnding === 'da';
  return resolveHomefeedPlainRegister(mode, resolvePromptCategoryHint(source, mode)) !== null;
}

/** Homefeed only: which register the hook line above the previous-post cards uses (lecture 1탄 97~98). */
function resolvePreviousPostHookRegister(source: ContentSource): PreviousPostHookRegister | undefined {
  if (source.contentMode !== 'homefeed') return undefined;
  return isPlainRegisterPost(source, 'homefeed') ? 'plain' : 'polite';
}

/** The evaluator's own retry directive, with polite-ending advice swapped out for plain-register posts. */
function plainRegisterRetryDirective(source: ContentSource, mode: string | undefined, directive: string | null | undefined): string {
  const text = directive || '';
  return text && isPlainRegisterPost(source, mode) ? toPlainRegisterDirective(text) : text;
}

async function generateHomefeedIntroOnlyPatch(
  source: ContentSource,
  current: StructuredContent,
  provider?: string,
  agentProductPolicyContext?: AgentProductPolicyContext,
  issues: readonly string[] = [],
  readerSituation: string = '',
): Promise<{ introduction?: string } | null> {
  const categoryHint = resolvePromptCategoryHint(source, 'homefeed');
  const systemPrompt = buildFullPrompt('homefeed', categoryHint, false, undefined, undefined, (source as any).hookHint, buildRecentWinnersBlock(source), undefined, undefined, (source as any).structureGuideBlock);
  const selectedTitle = String(current?.selectedTitle || '').trim();

  const schema = `Output ONLY valid JSON. NO markdown.\n\n{\n  "introduction": "string"\n}`;

  const prompt = `
${systemPrompt}

${schema}

[TASK]
홈판 모드 도입부만 다시 작성하세요. 아래 "고칠 점"만 고치고, 문제없는 문장은 그대로 둡니다.
- 2~3문장. 배경 설명/요약/정리 금지. 제목이 숨긴 것 하나를 도입 끝에서 풀고, 다음 궁금증 하나를 남긴다.
- 현재 도입부와 제목에 있는 이름·숫자·날짜·인용은 그대로 쓴다. 거기에 없는 사실·숫자·인용은 더하지 않는다.
- ${HOMEFEED_OPENING_SCENE_RULE} "피드에서 ○○를 보면", "○○ 소식을 보고 궁금하셨죠"처럼 글을 만난 경로나 정해진 공감 문구로도 열지 않는다.
- "최근 ○○가 화제입니다" 같은 뉴스 리드, "알아볼게요/적어 볼게요/살펴보겠습니다"처럼 "~해 볼게요·~해 보겠습니다"로 끝나는 진행 안내를 쓰지 않는다.
- 말투(어미)는 현재 도입부와 같게 쓴다. 존댓말이면 존댓말, 평서체면 평서체 — 본문과 말투가 갈리면 안 된다.
- ⚠️ 서브키워드 1개 이상 도입부에 자연스럽게 포함
${issues.length > 0 ? `- 고칠 점(게이트 지적):\n${issues.map((issue) => `  · ${issue}`).join('\n')}` : ''}
${readerSituation ? `- 참고할 도입 첫 장면(설계도 — 문구를 그대로 옮기지 않는다): ${readerSituation}` : ''}

제목: ${selectedTitle || '(없음)'}
${(() => {
      const kwArr = Array.isArray((source?.metadata as any)?.keywords)
        ? (source.metadata as any).keywords.slice(1).filter((k: any) => String(k).length >= 2 && !/^\d+$/.test(String(k))).slice(0, 3)
        : [];
      return kwArr.length > 0 ? `서브키워드: ${kwArr.join(', ')}\n→ 위 서브키워드 중 1개 이상 도입부에 포함하세요.` : '';
    })()}

현재 도입부(문제 있음):
${String(current?.introduction || '').trim()}

JSON:
`.trim();

  try {
    // ✅ [v2.10.56] silent 폴백 회귀 — 사용자 선택 provider 그대로 (자동 폴백 금지 원칙)
    let raw: string;
    if (isMuseTextProvider(provider)) {
      raw = await callMuseText(provider, prompt);
    } else if (provider === 'agent-codex' || provider === 'agent-claude' || provider === 'agent-gemini') {
      raw = await callAgent(provider, prompt, { mode: 'homefeed', agentProductPolicyContext });
    } else if (provider === 'perplexity') {
      raw = await callPerplexity(prompt, 0.9, 450);
    } else if (provider === 'openai') {
      raw = await callOpenAI(prompt, 0.9, 450);
    } else if (provider === 'claude') {
      raw = await callClaude(prompt, 0.9, 450);
    } else {
      raw = await callGemini(prompt, 0.9, 450, { useGrounding: false });
    }
    const parsed = safeParseJson<any>(raw);
    const introduction = typeof parsed?.introduction === 'string' ? String(parsed.introduction).trim() : '';
    if (!introduction) return null;
    return { introduction };
  } catch {
    return null;
  }
}

// [Phase 3-21/v2.10.167] mergeSeoWithHomefeedOverlay -> contentMergeOverlay.ts

/**
 * [2026-09-03 라이브 224399815476] 문장형 소제목("출발 전엔 개화와 혼잡을 따로 봐야 해요")은 경고만 하고 발행됐다.
 * 검색형 모드(쇼핑 제외)에서는 저비용 모델로 명사구/질문형으로 한 번 고쳐 쓴다. 키가 없거나 실패하면 원본 유지.
 */
async function repairHeadingsBeforeFinalize(content: StructuredContent, source: ContentSource, writtenByHand: unknown = null): Promise<void> {
  // [2026-12-27] The one-page instruction asks for headings a person would write ("전입신고가 늦었다면 그 전에 낸 월세는 빠져요") and the
  //   desk has read them. This pass exists for the long instruction and turned exactly those into noun phrases.
  // [2027-01-02] Shopping is the exception: the owner wants the name at the end, not a spoken sentence. The user's own instruction still wins.
  if (writtenByHand && (source.contentMode !== 'affiliate' || String(source.customPrompt || '').trim())) return;
  try {
    // [2026-09-03 사장님] 보정도 사용자가 고른 엔진으로 — OpenAI 키를 박아 쓰지 않는다. 고른 엔진의 키/구독이
    //   없으면 건너뛴다(다른 벤더로 조용히 넘어가지 않는다).
    const route = await resolveSideTaskRoute(source, 'heading-repair');
    if (!route) {
      console.log(`[HeadingRepair] 선택 엔진(${String(source.generator || '미지정')})의 키/구독이 없어 소제목 보정 건너뜀`);
      return;
    }
    const { repairSentenceStyleHeadings } = await import('./content/headingStyleRepair.js');
    // [2026-09-03] 발행은 headings[] 가 아니라 bodyPlain 을 타이핑한다 — 고친 소제목을 본문에도 반영해야 독자에게 닿는다.
    const titlesBeforeRepair = snapshotHeadingTitles(content as any);
    const repaired = await repairSentenceStyleHeadings(content, {
      mode: source.contentMode,
      keyword: getPrimaryKeywordFromSource(source),
    }, {
      complete: route.callModel,
      log: (message) => console.log(`${message} · 엔진 ${route.engine}`),
    });
    // The finalize call sites are pinned verbatim by the V3 wiring contracts
    // (contentQualityV3EarlyReturnWiring / GenerationIntegration), so the repaired
    // headings are written onto the same object instead of re-binding the caller's const.
    if (repaired !== content) {
      const __ppHeadingRepair = contentTextOf(content);
      content.headings = repaired.headings;
      syncHeadingsWithBodyPlain(content as any, titlesBeforeRepair);
      recordPostProcessStep('repairSentenceStyleHeadings', __ppHeadingRepair, contentTextOf(content), { modelUsed: route.engine });
    }
  } catch (error) {
    console.warn('[HeadingRepair] 보정 단계 예외 — 원본 유지:', (error as Error)?.message || error);
  }
}

export function finalizeStructuredContent(
  content: StructuredContent,
  source: ContentSource,
  promptVariant: ContentPromptVariant = 'legacy',
): StructuredContent {
  if (promptVariant === 'v3') {
    const finalization = finalizeContentQualityV3Draft(content, {
      titleContract: resolveContentQualityV3TitleContract(source),
    });
    if (!finalization.ok) {
      throw new Error(`[content-quality-v3] ${finalization.issueCode}`);
    }
    return finalization.content;
  }

  const allowLegacyOrdinalHeadingMarkerFix =
    shouldRunLegacySemanticPostDraftMutation(promptVariant, 'apply-ordinal-heading-marker-fix');
  const __ppFinalizeHead = contentTextOf(content);
  let finalContent = removeEmojisFromContent(content);
  finalContent = removeInternalStructureMarkersFromContent(finalContent);
  // [2026-08-28] 표 마지막 행에 다음 문단이 붙어 나오는 실측 결함을 떼어 놓는다.
  //   표는 리치 복붙으로 그대로 올라가므로 경계가 깨지면 발행물이 깨진다.
  finalContent = normalizeContentTableBlocks(finalContent);
  recordPostProcessStep('removeEmojis+structureMarkers+tableBlocks', __ppFinalizeHead, contentTextOf(finalContent));
  // [2026-09-03] "정리하면 …" AI wrap-up opener — the checker flags it, the model still writes it. Dropped here.
  {
    const __ppStrip = contentTextOf(finalContent);
    finalContent = stripAiConclusionOpenersFromContent(finalContent);
    // [2026-09-03 사장님 지적 ④] "검색 결과에는 …" 자료 목록 서술 — 프롬프트 금지만으로는 안 지켜져 여기서 뗀다.
    finalContent = stripMaterialNarrationFromContent(finalContent);
    recordPostProcessStep('stripAiConclusionOpeners+MaterialNarration', __ppStrip, contentTextOf(finalContent));
  }

  // ✅ [Phase 7] Source Fidelity 측정 — URL 입력 시 LLM 압축·정보 누락 감지
  // 사용자 진단: "url 넣어서 발행하면 내용들이 많이 압축되고 중요한 내용도 빠짐"
  // 동작: 측정·경고만, 자동 재시도는 데이터 검증 후 별도 단계.
  let _resultBodyForGates = '';
  try {
    const { checkSourceFidelity, extractResultBody } = require('./content/sourceFidelityCheck');
    _resultBodyForGates = extractResultBody(finalContent as any);
    // ✅ [v2.10.173] URL 모드는 *원본 100% 보존* — strict 임계 적용
    //   사용자 요청: "원본 내용이 100% 다 들어있어야 되는 거 아닌가요?"
    //   기본(키워드): compression 0.5 / retention 0.7
    //   URL 모드: compression 0.85 / retention 0.92 (사실상 100% 보존 요구)
    const _isUrlMode = !!source.url || source.sourceType === 'naver_news' || source.sourceType === 'daum_news';
    const fidelityInput = {
      rawText: withoutSupplement(source.rawText),
      resultBody: _resultBodyForGates,
      ...(_isUrlMode ? { minCompressionRatio: 0.85, minRetentionScore: 0.92 } : {}),
    };
    const fidelity = checkSourceFidelity(fidelityInput);
    const chosenOnPurpose = Boolean(withActiveRun((run) => (run.meta.extra as { compactPrompt?: unknown } | undefined)?.compactPrompt));
    if (chosenOnPurpose) {
      console.log(`[Fidelity] 자료에서 골라 쓴 글이라 압축률은 재지 않습니다 (보존 ${fidelity.retainedFacts}/${fidelity.totalFacts})`);
    } else if (!fidelity.passed) {
      const note = `⚠️ Source Fidelity 미달: ${fidelity.reason}`;
      console.warn(`[Fidelity] ${note} | 누락 샘플: ${fidelity.missingFacts.slice(0, 5).join(' / ')}`);
      finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
      if (Array.isArray((finalContent.quality as any).warnings)) {
        (finalContent.quality as any).warnings.push(note);
        if (fidelity.missingFacts.length > 0) {
          (finalContent.quality as any).warnings.push(
            `누락된 핵심 정보 (상위 ${Math.min(5, fidelity.missingFacts.length)}건): ${fidelity.missingFacts.slice(0, 5).join(', ')}`,
          );
        }
      }
    } else if (fidelity.totalFacts > 0) {
      console.log(`[Fidelity] ✅ 보존율 ${(fidelity.retentionScore * 100).toFixed(0)}% (${fidelity.retainedFacts}/${fidelity.totalFacts}), 압축률 ${(fidelity.compressionRatio * 100).toFixed(0)}%`);
    }
  } catch (fidelityErr) {
    console.warn('[Fidelity] 검사 모듈 로드 실패 (측정 스킵):', (fidelityErr as Error)?.message);
  }

  // [v2.10.169] 환각 표지 탐지 — 원본 vs 결과 sentiment mismatch + 부정 키워드 환각
  //   사용자 보고 사례: 정준하 "이중생활" → 원본 *기부/선행* 긍정 → 결과 *폭로/논란* 부정
  //   소제목은 원본 충실, 본문에서 의미 왜곡 환각
  try {
    if ((source.rawText ?? '').length >= 200 && _resultBodyForGates) {
      const { checkHallucination, inferHallucinationCategory } = require('./content/hallucinationCheck');
      // ✅ [v2.10.176] 카테고리별 사전 분기 — false-positive 차단
      const _hallCategory = inferHallucinationCategory({
        contentMode: source.contentMode,
        toneStyle: source.toneStyle,
        categoryHint: source.categoryHint,
      });
      const hallucination = checkHallucination(source.rawText ?? '', _resultBodyForGates, _hallCategory);
      if (hallucination.warnings.length > 0) {
        console.warn(`[Hallucination] ⚠️ 환각 의심 신호 ${hallucination.warnings.length}개:`);
        for (const w of hallucination.warnings) console.warn(`  - ${w}`);
        finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
        if (Array.isArray((finalContent.quality as any).warnings)) {
          for (const w of hallucination.warnings) {
            (finalContent.quality as any).warnings.push(`🚨 환각 의심: ${w}`);
          }
        }
      }
      if (hallucination.isLikelyHallucinated) {
        console.error(`[Hallucination] 🚨 강한 환각 신호 감지 — 원본 P${hallucination.positiveOriginal}/N${hallucination.negativeOriginal} → 결과 P${hallucination.positiveResult}/N${hallucination.negativeResult}, 의심 부정 키워드: ${hallucination.suspiciousNegativeKeywords.join(', ')}`);
        finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
        if (Array.isArray((finalContent.quality as any).warnings)) {
          (finalContent.quality as any).warnings.push(
            `🚨 [CRITICAL] 환각 가능성 높음 — 원본은 ${hallucination.positiveOriginal >= hallucination.negativeOriginal ? '긍정' : '부정'}인데 결과는 ${hallucination.positiveResult >= hallucination.negativeResult ? '긍정' : '부정'}. 발행 전 본문 검토 필수.`,
          );
        }
      }
    }
  } catch (hallErr) {
    console.warn('[Hallucination] 검사 모듈 로드 실패 (측정 스킵):', (hallErr as Error)?.message);
  }

  // ✅ [2026-08-12] 날조 검사 — 글에만 있고 자료에는 없는 금액·날짜·비율·인원·기관명.
  //   환각 검사는 감정 뒤집힘만, 충실도 검사는 누락만 본다. 없던 수치를 지어내는 것은
  //   둘 다 통과해 왔다. 동작: 측정·경고만 — 발행을 막지도, 재작성을 걸지도 않는다.
  //   오탐률을 실측한 뒤에 후속 단계를 정한다.
  try {
    const { checkFabrication } = require('./content/fabricationCheck');
    const _fabSource = String((source as any).factCheckRawSource || source.rawText || '');
    const _fab = checkFabrication(_fabSource, _resultBodyForGates);
    if (_fab.checked && _fab.findings.length > 0) {
      console.warn(`[Fabrication] ⚠️ 자료에 없는 주장 ${_fab.findings.length}건 / 검증 대상 ${_fab.totalClaims}건:`);
      for (const w of _fab.warnings) console.warn(`  - ${w}`);
      finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
      if (Array.isArray((finalContent.quality as any).warnings)) {
        for (const w of _fab.warnings) {
          (finalContent.quality as any).warnings.push(`🚨 지어냄 의심: ${w}`);
        }
      }
    }
  } catch (fabErr) {
    console.warn('[Fabrication] 검사 모듈 로드 실패 (측정 스킵):', (fabErr as Error)?.message);
  }

  // ✅ [SPEC-DEFAMATION-2026 P0] 실존인물 미확인 단정 탐지 → legalRisk='danger' + 발행전 경고.
  //   완화(hedge) 안 함 — 판례상 면책 효과 없음(legal-research.md). 위험 문장을 표면화해
  //   사용자가 발행 전 삭제/확인하도록 유도(라이브 발행 신뢰 원칙: 하드차단은 P1 발행게이트).
  try {
    // [검토 M2] 탐지(발행 전 경고)는 컨텍스트 무관하게 돌린다 — 가십 글이 흔히 seo/일반 모드로
    //   작성되어 celebrity 게이트를 우회하는 구멍을 막는다. 오탐은 M1 필터(해명/정책/확정)가 억제.
    if (isCelebrityFactGuardEnabled()) {
      const celebRisk = detectCelebrityAssertionRisk(finalContent);
      if (celebRisk.risky) {
        console.error(`[CelebrityGuard] 🚨 실존인물 미확인 단정 감지 ${celebRisk.samples.length}건: ${celebRisk.samples.join(' / ')}`);
        finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
        (finalContent.quality as any).legalRisk = 'danger';
        if (Array.isArray((finalContent.quality as any).warnings)) {
          (finalContent.quality as any).warnings.push(
            `🚨 [법적위험] 실존인물 미확인 단정 감지 — 허위조작정보법(7·7) 위반 소지. 발행 전 해당 문장 삭제/확인 필수: ${celebRisk.samples.slice(0, 3).join(' / ')}`,
          );
        }
      }
    }
  } catch (celebErr) {
    console.warn('[CelebrityGuard] 스캔 실패 (스킵):', (celebErr as Error)?.message);
  }

  // ✅ [Phase B] LDF L5 — qualityGate 통합 (이전엔 dead code, 호출 0건)
  // 발행 전 품질 위험 신호 측정. 차단은 다음 단계에서 발행 흐름과 연결.
  try {
    const { prePublishGate } = require('./content/qualityGate');
    const inferredCategory = (() => {
      const hint = (source.categoryHint as string | undefined) ?? '';
      const valid = ['food','parenting','beauty','health','travel','tech','lifestyle','entertainment','finance','general'];
      return valid.includes(hint) ? hint : 'general';
    })();
    const gateResult = prePublishGate({
      title: (finalContent as any).selectedTitle ?? (finalContent as any).title ?? '',
      content: _resultBodyForGates || (finalContent as any).bodyPlain || '',
      category: inferredCategory as any,
      strictness: 'moderate',
      mode: source.contentMode || 'seo',
    });
    finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
    (finalContent.quality as any).prePublishGate = {
      allowed: gateResult.allowed,
      score: gateResult.score,
      blockers: gateResult.blockers,
      warnings: gateResult.warnings,
      estimatedRiskImpact: gateResult.estimatedRiskImpact,
    };
    if (!gateResult.allowed) {
      console.warn(`[QualityGate] ⛔ 차단 사유: ${gateResult.blockers.join(' / ')} (점수 ${gateResult.score}, 위험도 ${gateResult.estimatedRiskImpact})`);
      if (Array.isArray((finalContent.quality as any).warnings)) {
        (finalContent.quality as any).warnings.push(`⛔ 품질 게이트 차단: ${gateResult.blockers.join(' / ')}`);
      }
    } else if (gateResult.warnings.length > 0) {
      console.log(`[QualityGate] ⚠️ ${gateResult.warnings.length}건 경고 (점수 ${gateResult.score})`);
      if (Array.isArray((finalContent.quality as any).warnings)) {
        for (const w of gateResult.warnings.slice(0, 5)) {
          (finalContent.quality as any).warnings.push(`⚠️ [Gate] ${w}`);
        }
      }
    } else {
      console.log(`[QualityGate] ✅ 통과 (점수 ${gateResult.score}, 위험도 ${gateResult.estimatedRiskImpact})`);
    }
  } catch (gateErr) {
    console.warn('[QualityGate] 모듈 로드 실패 (측정 스킵):', (gateErr as Error)?.message);
  }

  // ✅ [Phase B] LDF L0/L1 — revenueEngine 카테고리 수익성 메타 추가 (이전엔 dead code)
  // 글이 어떤 카테고리이고, 그 카테고리 평균 CPC·수수료·월 천장이 무엇인지 메타에 기록.
  // 사용자가 "이 글은 수익이 될 가능성이 있나"를 보게 함.
  try {
    const { CATEGORY_ECONOMICS } = require('./content/revenueEngine');
    const inferredCategory = (() => {
      const hint = (source.categoryHint as string | undefined) ?? '';
      const valid = ['food','parenting','beauty','health','travel','tech','lifestyle','entertainment','finance','general'];
      return valid.includes(hint) ? hint : 'general';
    })();
    const econ = (CATEGORY_ECONOMICS as any)[inferredCategory];
    if (econ) {
      finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
      (finalContent.quality as any).revenueMeta = {
        category: inferredCategory,
        type: econ.type,
        avgCPC: econ.avgCPC,
        avgCommission: econ.avgCommission,
        monthlyCeiling: econ.monthlyCeiling,
      };
      console.log(`[RevenueEngine] 📊 ${inferredCategory} (${econ.type}) | CPC ${econ.avgCPC}원, 수수료 ${econ.avgCommission}원, 천장 ${(econ.monthlyCeiling/10000).toFixed(0)}만원/월`);
    }
  } catch (revErr) {
    console.warn('[RevenueEngine] 모듈 로드 실패:', (revErr as Error)?.message);
  }

  // ✅ [SPEC-CONVERSION-001 L2-1.8 + L2-1.10] Feature flag CHAINED_GEN_V1 게이트 + 메트릭 기록
  // 본 단계는 *메트릭 수집만* — 실제 stage 3~5 LLM 호출 통합은 후속.
  // 호출자가 flag ON 켜면 stage 1·2 결정론 결과가 quality.chainedMeta에 기록되고,
  // chainedGenMetrics에도 누적되어 operationsDashboard.getChainedGenSnapshot으로 노출.
  try {
    const { runChainedGenerationSync, summarizeMetrics } = require('./content/chainedGeneration');
    const { recordChainedGenRun } = require('./monitor/chainedGenMetrics');
    const chained = runChainedGenerationSync({
      title: (finalContent as any).selectedTitle ?? (finalContent as any).title ?? '',
      rawText: source.rawText ?? '',
      productHint: (source as any).productHint ?? '',
      existingHint: source.categoryHint as string | undefined,
    });
    recordChainedGenRun(chained);
    if (chained.enabled) {
      const summary = summarizeMetrics(chained);
      finalContent.quality = finalContent.quality ?? ({ warnings: [], score: 0 } as any);
      (finalContent.quality as any).chainedMeta = {
        category: chained.category,
        personaName: chained.persona.name,
        personaTone: chained.persona.tone,
        totalElapsedMs: summary.totalElapsedMs,
        successfulStages: summary.successfulStages,
        totalStages: summary.totalStages,
      };
      console.log(`[ChainedGen V1] ${chained.category} / ${chained.persona.name} / ${chained.persona.tone} | stages ${summary.successfulStages}/${summary.totalStages}`);
    }
  } catch (chainErr) {
    console.warn('[ChainedGen V1] 모듈 로드 실패 (메트릭만 스킵):', (chainErr as Error)?.message);
  }

  // ✅ [SPEC-CONVERSION-001] CHAINED_DRAFT_V1 진입 포인트 — 옵트인.
  //    flag OFF면 즉시 noop. ON이고 호출자가 LLM provider 주입 가능 시점에만 활성.
  //    현재 finalize 단계에선 LLM provider 주입 X → 본 진입은 *상위 호출자* 책임.
  //    (e.g., generateAffiliateContent에서 직접 maybeRunChainedDraft 호출)
  //
  //    본 위치는 *진입 가능성 알림* 로그만 출력. 실제 호출 hookup은 후속 작업.
  if (process.env.CHAINED_DRAFT_V1 === '1' || process.env.CHAINED_DRAFT_V1 === 'true' || process.env.CHAINED_DRAFT_V1 === 'on') {
    console.log('[ChainedDraft V1] flag ON — 상위 호출자에서 maybeRunChainedDraft 사용 권장');
  }

  // ✅ [2026-03-14] 연속 줄바꿈 정리 (AI가 생성한 \n\n\n → \n\n, 본문 내 이중 빈 줄 방지)
  finalContent = removeInternalStructureMarkersFromContent(finalContent);
  finalContent = normalizeContentLineBreaks(finalContent);
  if (source.contentMode === 'homefeed' && !source.url && resolveCategory(resolvePromptCategoryHint(source, 'homefeed')) === 'entertainment') {
    const beforeDialogue = contentTextOf(finalContent);
    finalContent = clarifySceneDialogue(finalContent, source.customPrompt);
    recordPostProcessStep('clarifySceneDialogue', beforeDialogue, contentTextOf(finalContent));
  }

  // [v2.10.393] 사후 문단 분할 재활성화 — 한국어 종결어미만 split하는 안전 정규식 적용.
  //   사용자 보고 (v2.10.392): AI prompt 의미응집 블록 적용했어도 한 뭉텅이로 출력됨.
  //   AI prompt(v2.10.389-392)만으론 모바일 친화 단락 불완전 → 사후 안전망 필요.
  //   v2.10.391 OFF 이유(영문 약어/소수점/이니셜 잘림)는 contentBodyTransforms.ts의
  //   정규식 한국어 limit (?<=[가-힣][.!?])로 해소.
  if (source.contentMode === 'homefeed' && !source.url && !source.personalExperience) {
    const before = contentTextOf(finalContent);
    finalContent = editHomefeedProse(finalContent, source.customPrompt);
    recordPostProcessStep('editHomefeedProse', before, contentTextOf(finalContent));
  }
  finalContent = ensureContentParagraphBreaks(finalContent, { maxSentences: homefeedParagraphSentences(source.contentMode) });

  // [v2.11.205] 모바일 꼬리 줄바꿈 보정(v2.11.204)은 여기서 하지 않는다.
  //   본문 원문을 문장 중간에서 끊으면 그 조각이 bodyPlain에 저장되고, 반자동 발행의
  //   소제목 추출기가 "짧고 마침표 없는 줄"을 소제목으로 잡아 본문 일부에 인용구가
  //   씌워졌다(사용자 실측). 보정은 붙여넣기 직전 표현 계층으로 옮겼다
  //   — src/automation/richTextPaste.ts buildReadableParagraphs().

  // ✅ 소제목 길이 제한 (60자 이내로 완화 - 너무 짧으면 정보 전달력 하락)
  if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'truncate-heading-titles')) {
    finalContent = truncateHeadingTitles(finalContent, 60, { allowSentenceStyle: source.contentMode === 'homefeed' });
  }

  const manualTitleOverride = normalizeManualTitleOverride((source as any).manualTitleOverride);
  if (manualTitleOverride) {
    console.log(`[finalizeStructuredContent] 📌 사용자 지정 제목 고정: "${manualTitleOverride}"`);
    finalContent = applyManualTitleOverride(finalContent, manualTitleOverride) as StructuredContent;

    try {
      if (finalContent.bodyPlain) {
        finalContent.bodyPlain = removeOrdinalHeadingLabelsFromBody(finalContent.bodyPlain);
      }
      if (finalContent.bodyHtml) {
        finalContent.bodyHtml = removeOrdinalHeadingLabelsFromBody(finalContent.bodyHtml);
      }
      if (Array.isArray(finalContent.headings)) {
        finalContent.headings = finalContent.headings.map((h: any) => ({
          ...h,
          body: h.body ? removeOrdinalHeadingLabelsFromBody(String(h.body)) : h.body
        }));
      }
      sanitizeStructuredContentClaims(finalContent);
    } catch { /* ignore */ }

    applyHomefeedNarrativeHookBlock(finalContent, source);
    if (allowLegacyOrdinalHeadingMarkerFix) {
      try { applyOrdinalHeadingMarkerFix(finalContent); } catch { /* ignore */ }
    }
    finalContent = removeInternalStructureMarkersFromContent(finalContent);

    runPostGenValidator(finalContent, source);
    return finalContent;
  }

  // ✅ [2026-02-24] 키워드를 제목으로 그대로 사용하는 모드
  // 사용자가 명시적으로 선택한 경우, 모든 제목 조작/평가를 건너뛰고 키워드 원문 그대로 사용
  const keywordAsTitleValue = resolveKeywordAsTitleValue(source);
  if (keywordAsTitleValue) {
    const kwTitle = keywordAsTitleValue;
    console.log(`[finalizeStructuredContent] 📌 키워드를 제목으로 그대로 사용: "${kwTitle}"`);
    finalContent = applyKeywordAsTitleLock(finalContent as any, kwTitle) as StructuredContent;

    // 본문 클리닝은 유지 (제목만 건너뜀)
    try {
      if (finalContent.bodyPlain) {
        finalContent.bodyPlain = removeOrdinalHeadingLabelsFromBody(finalContent.bodyPlain);
      }
      if (finalContent.bodyHtml) {
        finalContent.bodyHtml = removeOrdinalHeadingLabelsFromBody(finalContent.bodyHtml);
      }
      if (Array.isArray(finalContent.headings)) {
        finalContent.headings = finalContent.headings.map((h: any) => ({
          ...h,
          body: h.body ? removeOrdinalHeadingLabelsFromBody(String(h.body)) : h.body
        }));
      }
      sanitizeStructuredContentClaims(finalContent);
    } catch { /* ignore */ }

    applyHomefeedNarrativeHookBlock(finalContent, source);
    if (allowLegacyOrdinalHeadingMarkerFix) {
      try { applyOrdinalHeadingMarkerFix(finalContent); } catch { /* ignore */ }
    }
    finalContent = removeInternalStructureMarkersFromContent(finalContent);

    runPostGenValidator(finalContent, source);
    return finalContent;
  }

  // [2026-12-01] Homefeed: quotes that exist in the collected material are the lecture's 인용 device — keep them.
  const titleQuoteKeep = resolveTitleQuoteKeep(source.contentMode, source.rawText);
  try {
    if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'cleanup-title-tokens')) {
      if (finalContent.selectedTitle) {
        finalContent.selectedTitle = collapseDuplicateLeadingYearTitle(cleanupColonQuotePattern(cleanupTrailingTitleTokens(cleanupStartingTitleTokens(sanitizeTitleSpecialChars(finalContent.selectedTitle))), titleQuoteKeep));
      }
      if ((finalContent as any).title) {
        (finalContent as any).title = collapseDuplicateLeadingYearTitle(cleanupColonQuotePattern(cleanupTrailingTitleTokens(cleanupStartingTitleTokens(sanitizeTitleSpecialChars((finalContent as any).title))), titleQuoteKeep));
      }
      if (Array.isArray(finalContent.titleAlternatives)) {
        finalContent.titleAlternatives = finalContent.titleAlternatives
          .map((t) => collapseDuplicateLeadingYearTitle(cleanupColonQuotePattern(cleanupTrailingTitleTokens(cleanupStartingTitleTokens(sanitizeTitleSpecialChars(t))), titleQuoteKeep)))
          .filter(Boolean);
      }
      if (Array.isArray(finalContent.titleCandidates)) {
        finalContent.titleCandidates = finalContent.titleCandidates.map((c: any) => ({
          ...c,
          text: collapseDuplicateLeadingYearTitle(cleanupColonQuotePattern(cleanupTrailingTitleTokens(cleanupStartingTitleTokens(sanitizeTitleSpecialChars(c?.text))), titleQuoteKeep)),
        }));
      }
    }

    // 본문 전체 클리닝 (?: 등 제거)
    if (finalContent.bodyPlain) {
      finalContent.bodyPlain = removeOrdinalHeadingLabelsFromBody(finalContent.bodyPlain);
    }
    if (finalContent.bodyHtml) {
      finalContent.bodyHtml = removeOrdinalHeadingLabelsFromBody(finalContent.bodyHtml);
    }

    // ✅ [신규] 소제목 본문에도 HTML 태그 제거 적용 (<u>, <b>, <i> 등)
    if (Array.isArray(finalContent.headings)) {
      finalContent.headings = finalContent.headings.map((h: any) => ({
        ...h,
        body: h.body ? removeOrdinalHeadingLabelsFromBody(String(h.body)) : h.body
      }));
    }
    sanitizeStructuredContentClaims(finalContent);
  } catch (e) {
    console.warn('[contentGenerator] catch ignored:', e);
  }

  // ✅ 제품/쇼핑/IT 리뷰: 상품명 prefix 우선 적용 (제목이 상품명으로 반드시 시작)
  if (
    isReviewArticleType(source?.articleType)
    /*
     * [2026-09-03 라이브 — 헬스헬퍼 맥스컷] 이 단계가 모델 제목 앞에 스토어 상품명(꼬리표 포함, 32자)을 통째로 붙이고
     * 45자로 잘라 후보 3개를 전부 "…[슈퍼적립+사은품 증정] 헬스헬퍼 맥스컷" 로 만들었다 — 모델이 쓴 제목은 13자만 남았다.
     * 쇼핑은 상품명이 아니라 검색어가 앞에 와야 한다(노출 우선). 검색어 앞 배치는 아래 ensureFront3 단계가 맡는다.
     */
    && source.contentMode !== 'affiliate'
    && shouldRunLegacySemanticPostDraftMutation(promptVariant, 'apply-keyword-prefix-to-structured-content')
  ) {
    const productName = getReviewProductName(source);
    if (productName) {
      // [2026-08-05] 쇼핑 제목만 45자로 좁힌다.
      // 상품명이 앞을 차지하는 구조라 기본 70자에서는 뒤에 붙는 클릭 이유가
      // 잘려나갔다(라이브 실측: 판단 문구 17자 중 6자만 생존).
      // SEO·연속발행 제목은 같은 함수를 공유하므로 전역 상한은 건드리지 않는다.
      applyKeywordPrefixToStructuredContent(finalContent, productName, { maxLength: 45 });
    }
  }
  let skipKeywordPrefix = false;
  const primaryKeyword = (source.metadata as any)?.keywords?.[0]
    ? String((source.metadata as any).keywords[0]).trim()
    : '';
  if (
    primaryKeyword
    && shouldRunLegacySemanticPostDraftMutation(promptVariant, 'apply-keyword-prefix-to-structured-content')
  ) {
    try {
      const pn = isReviewArticleType(source?.articleType) ? String(getReviewProductName(source) || '').trim() : '';
      const n = (s: string) => String(s || '').replace(/[\s\-–—:|·•.,!?()\[\]{}"']/g, '').toLowerCase();
      const pnN = n(pn);
      const pkN = n(primaryKeyword);
      if (pnN && pkN && (pnN.includes(pkN) || pkN.includes(pnN))) {
        // [2026-08-29] 이 조기반환이 후처리 검사를 통째로 넘기고 있었다.
        //   실측("4차 민생지원금"): 재료의 '상품권' 때문에 shopping_review 로
        //   오분류되면서 제품명이 키워드와 같아져 여기로 빠졌고,
        //   TitleAnswer·FactVerify 가 한 번도 돌지 않았다(상대날짜 4건·월없는날짜 5건을
        //   가진 글이었다). 분류 오류는 따로 고쳤지만, 어떤 경로로 들어오든
        //   **검사는 반드시 거친다**. 검사는 경고 전용이라 발행을 막지 않는다.
        // [2026-09-03] 예전엔 여기서 통째로 반환해 최종 제목 게이트까지 건너뛰었다(상품명≈키워드인 쇼핑 글 전부).
        //   이제 반환하지 않는다. 상품명 단계가 이미 접두를 했을 때(비쇼핑)만 키워드 접두를 생략하고, 게이트·꼬리 검사는 늘 돈다.
        skipKeywordPrefix = source.contentMode !== 'affiliate';
        console.log(`[finalize] 상품명≈키워드 — ${skipKeywordPrefix ? '키워드 접두 생략(상품명 단계가 했다)' : '쇼핑: 검색어 앞 배치 단계 진행'}`);
      }
    } catch (e) {
      console.warn('[contentGenerator] catch ignored:', e);
    }
    // 제목에 주제가 완전히 빠진 경우만 보완한다. 이미 들어간 키워드를 첫 3글자로
    // 옮기거나 서론·결론에 다시 삽입하면 자연스러운 문장과 검색 의도가 훼손된다.
    //
    // [2026-08-27] 상한을 모드 계약에서 가져온다. 예전에는 이 정책이 자체 상한 70자를
    //   들고 있어, 스키마와 후보 선별기에 넣은 길이 계약(홈판 28~42)이 마지막 단계에서
    //   깨졌다 — 장동윤 글의 제목 후보가 전부 52~54자로 나온 이유다.
    /*
     * [2026-09-11] 쇼핑 제목이 잘리거나 이상하게 나온다는 보고의 뿌리. 이 단계는 "검색어를
     * 앞에 세운다"는 뜻으로 만들었는데, 제휴의 메인 키워드는 스토어 상품명 그대로 들어온다
     * ("헬스헬퍼 맥스컷 프로 크롬 [슈퍼적립+사은품 증정]"). 그래서 상황을 앞에 세우라는
     * 프롬프트 계약을 모델이 지킬수록, 그 앞에 상품명이 판촉 딱지째 다시 붙었다.
     *
     * 실측(정답표 제휴 11편): 키워드에 상황어가 있으면 노출 3/3, 없으면 0/6. 상품명으로
     * 검색하면 상위가 스마트스토어·공식몰이라 블로그가 낄 자리가 없다. 앞에 놓을 이유가 없다.
     * 앞3자 검사는 경고 전용이라(contentValidationPipeline) 건너뛰어도 막히지 않는다.
     */
    if (!skipKeywordPrefix && source.contentMode === 'affiliate' && isStoreProductShapedKeyword(primaryKeyword)) {
      skipKeywordPrefix = true;
      console.log(`[finalize] 쇼핑: 메인 키워드가 스토어 상품명 꼴이라 제목 접두를 걸지 않는다 — "${primaryKeyword.slice(0, 40)}"`);
    }
    if (!skipKeywordPrefix && source.contentMode === 'business' && saysJob(String(finalContent.selectedTitle || ''), primaryKeyword, source)) {
      skipKeywordPrefix = true;
      console.log('[finalize] 업체 글: 제목에 하는 일이 이미 있어 검색어를 앞에 덧붙이지 않는다');
    }
    if (!skipKeywordPrefix) {
      applyKeywordPrefixToStructuredContent(finalContent, primaryKeyword, {
        homefeed: source.contentMode === 'homefeed',
        // [2026-09-02 사장님 승인] SPEC-KEYWORD-ENDGAME Phase 1 의 앞 3자 강제(ensureFront3)가 코드·단위 테스트만 있고
        //   부르는 곳이 없어 죽어 있었다. 검색으로 들어오는 모드(seo·mate·affiliate·business)에만 건다 —
        //   홈판은 피드에서 싸우므로 손대지 않는다. 이미 선두면 무변경, 아니면 재배치.
        ensureFront3: isSearchDrivenTitleMode(source.contentMode),
        maxWidth: resolveTitleLengthRange(source.contentMode as never).max,
      });
    }
  }
  /*
   * [2026-08-29] 아래 변환들은 막판 후처리다. 예외가 나면 이 함수가 통째로 터져
   * **runPostGenValidator 까지 날아간다** — 제목 응답·사실검증 검사가 통째로 사라진다.
   *
   * 실측(2026-08-29, "4차 민생지원금"): applyKeywordPrefix 로그는 찍혔는데
   * TitleAnswer·FactVerify·TitleDiag 가 하나도 안 찍혔고 __ 키도 없었다.
   * 같은 입력을 저장본으로 재생하면 세 검사 모두 checked=true 가 나온다
   * (FactVerify 는 상대날짜 4건·월없는날짜 5건을 잡았을 글이었다).
   * 즉 입력 문제가 아니라 도달을 못 한 것이다.
   *
   * 변환 실패로 검사를 잃지 않게 각각 감싼다. 어느 단계가 죽었는지 로그에 남긴다.
   */
  const runTailTransform = (label: string, fn: () => void): void => {
    try {
      fn();
    } catch (e) {
      console.warn(`[finalize] ⚠️ ${label} 실패 — 건너뛰고 계속합니다:`, e instanceof Error ? e.message : e);
    }
  };

  runTailTransform('applyHomefeedNarrativeHookBlock', () => applyHomefeedNarrativeHookBlock(finalContent, source));
  runTailTransform('applySeoQualityHookBlock', () => applySeoQualityHookBlock(finalContent, source));
  if (allowLegacyOrdinalHeadingMarkerFix) {
    runTailTransform('applyOrdinalHeadingMarkerFix', () => applyOrdinalHeadingMarkerFix(finalContent));
  }
  {
    const __ppClaims = contentTextOf(finalContent);
    runTailTransform('sanitizeStructuredContentClaims', () => sanitizeStructuredContentClaims(finalContent));
    recordPostProcessStep('sanitizeStructuredContentClaims', __ppClaims, contentTextOf(finalContent));
  }
  runTailTransform('removeInternalStructureMarkers', () => {
    finalContent = removeInternalStructureMarkersFromContent(finalContent);
  });

  // ✅ [2026-01-19 수정] affiliate 모드 수익 배분 고지는 최상단에 삽입됨
  // 마무리글에 중복 삽입하지 않음 (사용자 요청)
  // if (source.contentMode === 'affiliate') { ... } 제거됨

  // ✅ [2026-02-24] 최종 품질 게이트: 키워드 접두사 + 클램핑 후 제목 재검증
  // 이전 아키텍처에서는 접두사 적용 전에만 검증 → 최종 제목 무검증 통과
  if (finalContent.selectedTitle) {
    try {
      // ✅ [v1.4.57] finalMode에 custom/business 유지 (이전: seo로 강제 폴백 → 검증 부정확)
      const finalMode = (source.contentMode || 'seo') as PromptMode;
      const finalCategoryHint = (source as any).categoryHint as string | undefined;
      const finalPK = primaryKeyword || (source.metadata as any)?.keywords?.[0] || '';
      // [2026-09-03 4차 생성 실측] 옵션 조합("그레이 본체+다리")은 채점 전에 뗀다 — 감점만으로는 다른 후보가 더 깎이면 그대로 통과했다.
      if (finalMode === 'affiliate') finalContent.selectedTitle = stripOptionCombo(String(finalContent.selectedTitle || ''));
      // [2026-09-07 사장님 "제목은 왜 약속을 안 지키니"] 본문을 다 쓴 뒤의 후보 교체는 본문이 갚는 제목만 —
      //   실측: 본문은 보일러 설정 골격인데 게이트가 후킹 90점 후보 "공공임대 14개 기계실" 로 교체 → 응답 20%.
      //   쇼핑에만 있던 "본문 모르는 점수 교체 차단" 을 전 모드로. 약속을 뽑을 수 없는 짧은 제목은 막지 않는다.
      const bodyForTitleSwap = [
        ...(Array.isArray(finalContent.headings) ? finalContent.headings : []).map((h: any) => `${h?.title || ''}\n${h?.content || ''}`),
        finalContent.conclusion,
      ].filter(Boolean).join('\n');
      const bodyKeepsPromise = (text: string): boolean => {
        const ta = checkTitleAnswer({ title: text, primaryKeyword: String(finalPK), introduction: String(finalContent.introduction || ''), body: bodyForTitleSwap, mode: String(source.contentMode || '') });
        if (!ta.checked) return true;
        if (ta.answerRate >= (ta.retryFloor ?? TITLE_ANSWER_RETRY_FLOOR)) return true;
        console.log(`[FinalQualityGate] 후보 제외 — 본문이 약속을 안 갚음(응답 ${Math.round(ta.answerRate * 100)}%, 미상환: ${ta.promised.filter((w) => !bodyForTitleSwap.includes(w)).join(', ')}): "${text}"`);
        return false;
      };
      // [2026-11-04 Release D] Harmony session (packet present): the swap below may only land on a verified packet candidate.
      const harmonySwap = createHarmonySwapGuard(readAgentHarmony(content) ?? recallAgentHarmony(withActiveRun((run) => run) ?? null));
      const finalCheck = evaluateTitleQuality(finalContent.selectedTitle, String(finalPK), finalMode, finalCategoryHint, source.articleType);
      if (finalCheck.score < 50) {
        console.warn(`[FinalQualityGate] ⚠️ 최종 제목 품질 미달 (${finalCheck.score}점): "${finalContent.selectedTitle}"`);
        console.warn(`[FinalQualityGate]   issues: ${finalCheck.issues.join(', ')}`);
        /*
         * [2026-09-02 사장님: "글을 잘 적는 것도 중요한데 문제는 팔려야 되잖아"]
         * 19:05 닥터웰 실측: 모델이 후보 3개를 냈고 2번("…종아리 압박 위치 후기", 구매 축 있음)이 멀쩡했는데,
         * 게이트는 selectedTitle(1번, 상품명 두 번 붙인 58자)만 보고 고쳐 써서 "그레이 본체+다리, 설명서 소음 후기"
         * 를 내보냈다. 고쳐 쓰기 전에 후보를 같은 잣대로 채점해 최고점을 고른다 — 후보가 전부 미달일 때만 고쳐 쓴다.
         */
        /*
         * [2026-09-02 사장님 승인 ③] 상위 글 제목 대조 — 생성 단계에서 미리 받은 source.serpTitles 로.
         * 상위 글 다수가 검색어를 그대로/앞쪽에 두는데 후보가 그렇지 않으면 -8. 가산은 없다(결함을 가린다).
         */
        const serpTitles: string[] = Array.isArray((source as any).serpTitles) ? (source as any).serpTitles : [];
        const serpLagPenalty = (text: string): number => {
          if (finalMode !== 'affiliate' || serpTitles.length < 3) return 0;
          const bench = compareTitleWithSerp(text, String(finalPK), serpTitles);
          return bench.verdict === 'lagging' ? -8 : 0;
        };
        if (serpTitles.length >= 3) {
          const ours = compareTitleWithSerp(finalContent.selectedTitle, String(finalPK), serpTitles);
          console.log(`[TitleDiag] 상위 글 제목 대조(${ours.sampleSize}개): 검색어 그대로 ${Math.round(ours.intactShare * 100)}% · 앞쪽 ${Math.round(ours.frontShare * 100)}% · 내 제목 ${ours.verdict}${ours.lines[0] ? ' — ' + ours.lines[0] : ''}`);
        }
        /*
         * [2026-09-06 사장님: "특히 쇼핑모드로 제목을 생성해줄때가 문제야"] 닥터웰 2차 실측.
         * 모델 선택 "…DR-5180, 운동 후 다리 부종 관리로 써보니"(= 소제목 1·도입·판단·결론의 축)가 키워드 중복으로
         * 0점이 되자 이 게이트가 후보 "착용 방식과 압박감은"(55점)으로 갈아탔고, TitlePayoff 가 40% 로 떨어졌다.
         * 쇼핑 후보는 같은 상품에 구매 질문만 다른 제목이라 본문을 다 쓴 뒤의 교체는 약속을 끊는다.
         * 같은 제목을 아래 고쳐 쓰기 사슬에 넣으면 0 → 70점, 질문은 그대로다. 그래서 쇼핑은 순서를 바꾼다:
         * 제자리 수리 → (그래도 50 미만이면) 후보 최고점 → (전부 미달이면) 고쳐 쓰기.
         */
        let promiseKept = false;
        if (finalMode === 'affiliate' && shouldRunLegacySemanticPostDraftMutation(promptVariant, 'repair-title-after-quality-gate')) {
          const rescued = removeDuplicatePhrasesFromTitle(
            cleanupColonQuotePattern(cleanupTrailingTitleTokens(
              cleanupStartingTitleTokens(stripOptionCombo(stripStoreTagBrackets(sanitizeTitleSpecialChars(finalContent.selectedTitle))))
            ))
          ).trim();
          const rescuedCheck = rescued ? evaluateTitleQuality(rescued, String(finalPK), finalMode, finalCategoryHint, source.articleType) : null;
          if (rescuedCheck && rescuedCheck.score >= 50) {
            console.log(`[FinalQualityGate] 제자리 수리로 통과 (${finalCheck.score}점 → ${rescuedCheck.score}점): "${rescued}" — 약속 보존, 후보 교체 안 함`);
            finalContent.selectedTitle = rescued;
            promiseKept = true;
          }
        }
        const candidateTexts = (Array.isArray(finalContent.titleCandidates) ? finalContent.titleCandidates : [])
          .map((c: any) => (typeof c?.text === 'string' ? stripOptionCombo(c.text.trim()) : ''))
          .filter((t: string) => t.length > 0 && t !== finalContent.selectedTitle)
          .filter(bodyKeepsPromise);
        const scoredCandidates = promiseKept ? [] : candidateTexts.filter(harmonySwap.allows)
          .map((text: string) => ({ text, score: evaluateTitleQuality(text, String(finalPK), finalMode, finalCategoryHint, source.articleType).score + serpLagPenalty(text) }))
          .sort((a: { score: number }, b: { score: number }) => b.score - a.score);
        const bestCandidate = scoredCandidates[0];
        if (promiseKept) {
          // Rescued in place above; the candidate swap and the rewrite below are skipped on purpose.
        } else if (bestCandidate && bestCandidate.score >= 50 && bestCandidate.score > finalCheck.score) {
          console.log(`[FinalQualityGate] 후보 중 최고점 선택: "${bestCandidate.text}" (${bestCandidate.score}점) — 고쳐 쓰기 대신`);
          finalContent.selectedTitle = bestCandidate.text;
        } else if (harmonySwap.live) {
          console.log(`[FinalQualityGate] 조화 세션 제목 유지 (${finalCheck.score}점) — 검증된 대체 후보 없음, 고쳐 쓰기 안 함: "${finalContent.selectedTitle}"`);
        } else
        if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'repair-title-after-quality-gate')) {
          // 접두사로 인한 훼손 → cleanup만 재적용하여 복구 시도
          finalContent.selectedTitle = removeDuplicatePhrasesFromTitle(
            cleanupColonQuotePattern(cleanupTrailingTitleTokens(
              cleanupStartingTitleTokens(stripOptionCombo(stripStoreTagBrackets(sanitizeTitleSpecialChars(finalContent.selectedTitle))))
            ))
          ).trim();
          const rescueCheck = evaluateTitleQuality(finalContent.selectedTitle, String(finalPK), finalMode, finalCategoryHint, source.articleType);
          console.log(`[FinalQualityGate] 복구 후: "${finalContent.selectedTitle}" (${rescueCheck.score}점)`);
        }
      }
    } catch (e) {
      console.error('[FinalQualityGate] 검증 실패:', e);
    }
  }

  // [2026-08-29] 검사를 finally 로 옮긴다.
  //   실측: "4차 민생지원금" 글은 applyKeywordPrefix 까지 로그가 남는데
  //   runPostGenValidator 에 넣은 무조건 로그가 한 번도 안 찍혔다(3회 재현).
  //   그 글은 상대날짜 4건·월 없는 날짜 5건을 가진 글이었고, 저장본으로 재생하면
  //   세 검사 모두 checked=true 가 나온다 — 입력 문제가 아니라 도달을 못 한 것이다.
  //   원인은 아직 모른다. 다만 그 사이에서 무슨 일이 생기든 **검사는 도달해야 한다**.
  //   검사는 경고 전용이라 여기서 예외가 나도 발행을 막지 않는다.
  try {
    runPostGenValidator(finalContent, source);
  } catch (validatorError) {
    console.warn('[finalize] ⚠️ 후처리 검사 실패 — 글은 그대로 사용합니다:',
      validatorError instanceof Error ? validatorError.message : validatorError);
  }
  return finalContent;
}

// [Phase 3-16/v2.10.162] applyOrdinalHeadingMarkerFix + removeEmojisFromContent + normalizeContentLineBreaks + ensureContentParagraphBreaks -> contentBodyTransforms.ts

// ✅ [2026-01-21] 소제목 길이 제한 (30자 이내로 완화 - 제품명 포함 가능)
// [Phase 3-19/v2.10.165] truncateHeadingTitles -> contentBodyTransforms.ts

// ✅ [2026-02-11] templateCache 제거 — 인라인 템플릿 전용 캐시였음

// ✅ 카테고리별 프리셋
export interface ContentPreset {
  name: string;
  categoryHint: SourceCategoryHint;
  articleType: ArticleType;
  targetAge: '20s' | '30s' | '40s' | '50s' | 'all';
  minChars: number;
  provider: ContentGeneratorProvider;
  description: string;
}

/**
 * 프리셋을 소스에 적용
 * @param presetKey 프리셋 키
 * @param source 기본 소스 (선택사항)
 * @returns 프리셋이 적용된 소스
 */
export function applyPreset(presetKey: string, source?: Partial<ContentSource>): ContentSource {
  const preset = CONTENT_PRESETS[presetKey];
  if (!preset) {
    throw new Error(`프리셋을 찾을 수 없습니다: ${presetKey}`);
  }

  return {
    sourceType: 'custom_text',
    categoryHint: preset.categoryHint,
    articleType: preset.articleType,
    targetAge: preset.targetAge,
    rawText: source?.rawText || '',
    productInfo: source?.productInfo,
    personalExperience: source?.personalExperience,
  };
}

// ✅ 모든 카테고리 기본 글자수: 2800자 (양보다 질, 알찬 내용)
export const CONTENT_PRESETS: Record<string, ContentPreset> = {
  // 쇼핑/리뷰 프리셋
  shopping_review: {
    name: '쇼핑 사용후기',
    categoryHint: '쇼핑',
    articleType: 'shopping_review',
    targetAge: 'all',
    minChars: 2500,
    provider: 'gemini',
    description: '제품 사용후기 및 쇼핑 후기 (모든 연령대)',
  },
  shopping_expert_review: {
    name: '전문 리뷰',
    categoryHint: '쇼핑',
    articleType: 'shopping_expert_review',
    targetAge: 'all',
    minChars: 2800,
    provider: 'gemini',
    description: '전문가 관점의 제품 분석 리뷰 (모든 연령대)',
  },
  it_review: {
    name: 'IT 제품 리뷰',
    categoryHint: 'IT',
    articleType: 'it_review',
    targetAge: 'all',
    minChars: 2800, // ✅ IT 리뷰: 2800~3300자
    provider: 'gemini',
    description: 'IT 제품 상세 리뷰 (모든 연령대)',
  },
  // 연예/스포츠 프리셋
  entertainment: {
    name: '연예 뉴스',
    categoryHint: '연예',
    articleType: 'entertainment',
    targetAge: 'all',
    minChars: 2800, // ✅ 연예 뉴스: 2800~3300자
    provider: 'gemini',
    description: '연예인 소식 및 이슈 (모든 연령대)',
  },
  sports: {
    name: '스포츠 뉴스',
    categoryHint: '스포츠',
    articleType: 'sports',
    targetAge: 'all',
    minChars: 2800, // ✅ 스포츠 뉴스: 2800~3300자
    provider: 'gemini',
    description: '스포츠 경기 및 선수 소식 (모든 연령대)',
  },
  // 라이프스타일 프리셋
  food_review: {
    name: '맛집 리뷰',
    categoryHint: '맛집',
    articleType: 'general',
    targetAge: 'all',
    minChars: 2800, // ✅ 맛집 후기: 2800~3300자
    provider: 'gemini',
    description: '맛집 방문 후기 및 추천 (모든 연령대)',
  },
  travel: {
    name: '여행 후기',
    categoryHint: '여행',
    articleType: 'general',
    targetAge: 'all',
    minChars: 3000, // ✅ 여행 후기: 3000~3500자 (상세하게)
    provider: 'gemini',
    description: '여행지 소개 및 후기 (모든 연령대)',
  },
  // 육아/교육 프리셋
  parenting: {
    name: '육아 정보',
    categoryHint: '육아',
    articleType: 'general',
    targetAge: 'all',
    minChars: 2800, // ✅ 육아 정보: 2800~3300자
    provider: 'gemini',
    description: '육아 팁 및 정보 공유 (모든 연령대)',
  },
  // 재테크 프리셋
  finance: {
    name: '재테크 정보',
    categoryHint: '재테크',
    articleType: 'finance',
    targetAge: 'all',
    minChars: 2800, // ✅ 재테크: 2800~3300자
    provider: 'gemini',
    description: '재테크 및 투자 정보 (모든 연령대)',
  },
};

export type SourceCategoryHint =
  // 기존 카테고리
  | '연예' | '스포츠' | '건강' | '경제' | 'IT' | '쇼핑'
  // 라이프스타일
  | '여행' | '음식' | '맛집' | '레시피' | '요리'
  | '패션' | '뷰티' | '메이크업' | '스킨케어' | '헤어'
  | '리빙' | '인테리어' | 'DIY' | '홈데코' | '정리수납'
  // 육아/교육
  | '육아' | '교육' | '임신' | '출산' | '유아' | '초등' | '중등' | '고등'
  | '학습' | '영어' | '독서' | '놀이' | '장난감'
  // 재테크/부동산
  | '재테크' | '투자' | '주식' | '부동산' | '세금' | '절세' | '금융'
  | '적금' | '예금' | '펀드' | '코인' | '암호화폐'
  // 취미/문화
  | '영화' | '드라마' | '책' | '음악' | '게임' | '애니메이션'
  | '사진' | '카메라' | '취미' | '공예' | '그림'
  // 반려동물
  | '반려동물' | '강아지' | '고양이' | '펫푸드' | '펫용품'
  // 자동차
  | '자동차' | '카리뷰' | '중고차' | '카테크' | '자동차용품'
  // 직장/커리어
  | '직장' | '취업' | '이직' | '커리어' | '자기계발' | '부업'
  // 기타 (자유 입력용)
  | '기타'
  // 문자열도 허용 (사용자 커스텀)
  | string;
export type ContentGeneratorProvider = 'gemini' | 'openai' | 'claude' | 'perplexity' | 'agent-codex' | 'agent-claude' | 'agent-gemini' | 'muse-web' | 'muse-code';

export type ArticleType =
  // 뉴스/정보
  | 'news'
  | 'sports'
  | 'health'
  | 'finance'
  | 'general'
  // 리뷰
  | 'it_review'
  | 'shopping_review'
  | 'shopping_expert_review'
  | 'shopping_spec_analysis'
  | 'product_review'
  | 'place_review'
  | 'restaurant_review'
  // 라이프스타일
  | 'travel'
  | 'food'
  | 'recipe'
  | 'fashion'
  | 'beauty'
  | 'interior'
  // 육아/교육
  | 'parenting'
  | 'education'
  | 'learning'
  // 취미/문화
  | 'hobby'
  | 'culture'
  | 'entertainment'
  // 기타
  | 'tips'
  | 'howto'
  | 'guide'
  | 'traffic-hunter';

export interface ProductInfo {
  name: string;
  brand?: string;
  price: number;
  category: string;
  purchaseLink?: string;
  specs?: Record<string, unknown>;
}

export type TargetTrafficStrategy = 'viral' | 'steady';

export interface ContentSource {
  sourceType: 'naver_news' | 'daum_news' | 'custom_text';
  url?: string;
  title?: string;
  rawText: string;
  /**
   * [2026-09-11] 설계도(Blueprint) 전용 재료 — 자르기 전 원본.
   * rawText 는 본문 프롬프트에 실려 10,000자로 잘리지만, 설계도는 30,000자를 받는다.
   * 없으면 rawText 로 되돌아간다(materialBudget.resolveBlueprintMaterial).
   */
  blueprintMaterial?: string;
  crawledTime?: string;
  categoryHint?: SourceCategoryHint | string;
  metadata?: Record<string, unknown>;
  generator?: ContentGeneratorProvider;
  articleType?: ArticleType;
  productInfo?: ProductInfo;
  homefeedSeo?: boolean;
  personalExperience?: string;
  // [2026-09-01] AI 경험 생성 — personalExperience 가 비었을 때의 대안이다.
  //   메모가 있으면 그 범위 안에서만 1인칭을 쓰고, 비어 있고 이 값이 true 면
  //   3요소 계약(제약 · 유보 · 비교)을 갖춘 체험 문장을 모델이 만든다.
  //   리빙 글에는 필요하고 정보 글에는 아니라서, 전역 설정이 아니라 요청마다 받는다.
  aiExperienceGeneration?: boolean;
  groundedExperience?: boolean;
  /**
   * [2026-09-15 사장님 요청] 글 맨 앞 「구분 / 내용」 요약표를 넣을지. 기본은 넣는다(undefined = true).
   *   끄면 ① JSON 스키마에서 summaryTable 필드를 빼고 ② 표를 조립하지 않는다.
   *   스키마에서 빼는 것이 핵심이다 — 표는 프롬프트 문장이 아니라 스키마 필드로 강제되기 때문이다(summaryTable.ts 머리말).
   */
  includeSummaryTable?: boolean;
  targetTraffic?: TargetTrafficStrategy;
  targetAge?: '20s' | '30s' | '40s' | '50s' | 'all';
  toneStyle?: 'friendly' | 'professional' | 'casual' | 'formal' | 'humorous' | 'community_fan' | 'mom_cafe' | 'storyteller' | 'expert_review' | 'calm_info'
    | 'sincere_exposure' | 'data_verified' | 'text_hip' | 'mentor' | 'self_interview'; // ✅ [작업 14] 12개 활성 + 3개 deprecated(casual/formal/humorous, UI 미노출)
  /** How sentences end, when the person picked it (content/sentenceEnding.ts). Empty = the field decides. */
  sentenceEnding?: SentenceEnding;
  contentMode?: 'seo' | 'homefeed' | 'traffic-hunter' | 'affiliate' | 'custom' | 'business' | 'mate' | 'image-narrative'; // ✅ [v1.4.20] business 추가, [Phase 2] image-narrative 추가
  // ✅ [SPEC-IMAGE-NARRATIVE-2026 Phase 2] 이미지 내러티브 모드 옵션
  imageNarrative?: {
    images: Array<{ buffer: Buffer; mimeType: string }>;
    mode?: 'travel' | 'food' | 'lodging' | 'daily' | 'review' | 'cafe' | 'auto';
    provider?: 'gemini' | 'openai' | 'claude';
    context?: ImageNarrativeContext;
  };
  isFullAuto?: boolean; // ✅ 완전자동 발행 모드 (자동화 보조 프롬프트 적용)
  isReviewType?: boolean; // ✅ 리뷰형 글 (구매전환 유도)
  customPrompt?: string; // ✅ 사용자 정의 프롬프트 (추가 지시사항)
  // ✅ [v1.4.20] 업체 홍보 모드 전용 - 업체 정보 (가짜 번호 생성 방지)
  /** [2026-12-27] What the result page and the gap study said before writing (content/searchStudy). */
  searchStudy?: SearchStudy | null;
  /** [2026-12-30] What people going through this really wrote (content/livedStories). */
  livedStories?: readonly LivedStory[] | null;
  /** [2027-01-01] Shopping: what people type into the search box for this product (content/shoppingTitle). */
  searchedWords?: TitleWords | null;
  /** [2027-01-02] The clothes of a fashion post: product, price, seller (content/outfitShopping). */
  outfit?: OutfitFinds | null;
  businessInfo?: {
    name?: string;       // 업체명
    phone?: string;      // 전화번호
    kakao?: string;      // 카카오톡 ID/링크
    address?: string;    // 주소 (사무소/매장 위치)
    hours?: string;      // 영업시간
    region?: string;     // 서비스 지역 (지역구 시): "부산, 울산, 경남" / 전국구 시: 빈 값
    serviceArea?: 'nationwide' | 'regional';  // ✅ [v1.4.22] 서비스 범위
    extra?: string;      // 추가 정보 (자격증/경력/특징 등)
    // [2026-06-12] 홍보 대상 — 업체 자체 vs 취급 상품 판매
    promoTarget?: 'business' | 'product';
    researchUrl?: string; // 심층 리서치 URL (홈페이지/상품 페이지)
    promoAngle?: string;          // 이번 글 강조 각도 라벨 (로테이션)
    promoAngleDirective?: string; // 각도별 작성 지시
    industry?: string;   // [2026-11-05] 업종 (예: 고깃집, 치과)
    faq?: string;        // [2026-11-05] 손님이 자주 묻는 것 · 실제 진행 방식 (여러 줄)
    // [2026-12-31] What a customer weighs before calling
    price?: string;
    noCall?: string;
    checkFirst?: string;
    aftercare?: string;
    blogOwner?: 'owner' | 'agency'; // [2026-11-05] 업체 본인 블로그 / 대행 블로그
  };
  images?: string[]; // ✅ 크롤링된 이미지 URL 목록 (Shopping Connect)
  collectedImages?: string[]; // ✅ [2026-02-01 FIX] 수집된 이미지 (중복 크롤링 방지용)
  // ✅ [2026-01-30] 쇼핑커넥트 풀스펙 크롤링 정보
  productSpec?: string;       // 제품 스펙 (크기, 무게, 소재 등)
  productPrice?: string;      // 제품 가격
  productReviews?: string[];  // 구매 판단용 실제 리뷰 텍스트 배열 (최대 8개)
  productReviewImages?: string[]; // 포토리뷰 이미지 URL
  previousTitles?: string[]; // ✅ [2026-02-09 v2] 이전 생성 제목 (연속발행 중복 방지)
  /** Fail-closed originality policy context injected before the model call. */
  contentPolicyPrompt?: string;
  manualTitleOverride?: string; // User-entered title that must not be rewritten by AI/SEO title logic
  /** [2026-11-04 Release C1] Observe-mode agent harmony session (agent-claude/agent-codex, every text mode except photo). Set by the person-run [글 생성] handler; default OFF. */
  agentHarmony?: boolean;
  useKeywordAsTitle?: boolean; // ✅ [2026-02-24] 키워드를 제목으로 그대로 사용 (제목 생성/평가 건너뛰기)
  keywordForTitle?: string; // ✅ [2026-02-24] useKeywordAsTitle=true 일 때 사용할 키워드 원문
  aiTabFriendly?: boolean; // [v2.10.235 Phase 3-A] AI 탭 친화 모드 — 6,000~8,000자 + bullet/리스트 강제
}
export interface TitleCandidate {
  text: string;
  score: number;
  reasoning: string;
}

export interface HeadingPlan {
  title: string;
  content?: string;  // ✅ Gemini가 생성하는 본문 내용
  summary: string;
  keywords: string[];
  imagePrompt: string;
  /** The scene the writer marked for this heading (content/photoNotes.ts); read by the real-photo search only. */
  photoHint?: string;
}

export type RiskLevel = 'low' | 'medium' | 'high';
export type LegalRiskLevel = 'safe' | 'caution' | 'danger';

export interface GeneratedContentMetadata {
  category: SourceCategoryHint | string;
  targetAge: '20s' | '30s' | '40s' | '50s' | 'all';
  urgency: 'breaking' | 'depth' | 'evergreen';
  estimatedReadTime: string;
  wordCount: number;
  aiDetectionRisk: RiskLevel;
  legalRisk: LegalRiskLevel;
  seoScore: number;
  keywordStrategy: string;
  publishTimeRecommend: string;
  originalTitle?: string;
  tone?: 'friendly' | 'expert' | 'relatable';
  estimatedEngagement?: {
    views: number;
    comments: number;
    shares: number;
  };
}

export interface QualitySignals {
  aiDetectionRisk: RiskLevel;
  legalRisk: LegalRiskLevel;
  seoScore: number;
  originalityScore: number;
  readabilityScore: number;
  warnings: string[];
  viralPotential?: number;
  engagementScore?: number;
}

export interface ImagePlan {
  heading: string;
  prompt: string;
  placement: string;
  alt: string;
  caption: string;
}

export interface CommentTrigger {
  position: number;
  type: 'opinion' | 'experience' | 'vote';
  text: string;
}

export interface ShareTrigger {
  position: number;
  quote: string;
  prompt: string;
}

export interface BookmarkValue {
  reason: string;
  seriesPromise: string;
}

export interface ViralHooks {
  commentTriggers: CommentTrigger[];
  shareTrigger: ShareTrigger;
  bookmarkValue: BookmarkValue;
}

export interface TrafficStrategy {
  peakTrafficTime: string;
  publishRecommendTime: string;
  shareableQuote: string;
  controversyLevel: 'none' | 'low' | 'medium';
  retentionHook: string;
}

export interface PostPublishActions {
  selfComments: string[];
  shareMessage: string;
  notificationMessage: string;
}

export interface StructuredContent {
  status: 'success' | 'warning' | 'error';
  generationTime: string;
  /** [2026-09-22 audit P0-6] runId of the on-disk generation snapshot (userData/generation-runs/<runId>). */
  _generationRunId?: string;
  /** [2026-09-22 audit item 28] pipeline-integrity verdict consumed by the publish boundary. */
  _generationIntegrity?: {
    publishDecision: 'AUTO_PUBLISH_OK' | 'MANUAL_REVIEW';
    flags: Record<string, string>;
    criticalFailures: string[];
    warnings: string[];
    reasons: string[];
    sourceCount: number;
    sourceBased: boolean;
    actualModelsUsed: Array<{ stage: string; provider: string; model: string }>;
    selectedProvider: string;
    selectedModel: string;
  };
  /** [2026-12-01] Homefeed only: register of the hook line above the previous-post cards ('plain' = 평서체 topics). */
  previousPostHookRegister?: PreviousPostHookRegister;
  /** [2026-09-22 Critique Loop] Present only when the loop ran (flag ON). */
  _qualityLoop?: Omit<QualityLoopSummary, 'issues'> & { issueCount: number };
  /**
   * [2026-09-23] 품질 개선 재생성이 실패해 **직전 성공본**을 되돌려줬을 때만 존재한다.
   * 이 값이 있어도 quality/publishDecision 은 재생성 직전 값 그대로다(성공 승격 아님).
   */
  _regenerationFallback?: RegenerationFallbackMetadata;
  selectedTitle: string;
  titleAlternatives: string[];
  titleCandidates: TitleCandidate[];
  bodyHtml: string;
  bodyPlain: string;
  content?: string;
  headings: HeadingPlan[];
  hashtags: string[];
  images: ImagePlan[];
  metadata: GeneratedContentMetadata;
  quality: QualitySignals;
  introduction?: string; // ✅ 도입부 (홈판 모드: 3줄 권장)
  conclusion?: string;   // ✅ 마무리 (홈판 모드: 여운형 2줄)
  viralHooks?: ViralHooks;
  trafficStrategy?: TrafficStrategy;
  postPublishActions?: PostPublishActions;
  cta?: {
    text: string;
    link?: string;
  };
  collectedImages?: string[]; // ✅ 소스에서 수집된 이미지 확인용
}
export interface GenerateOptions {
  provider?: ContentGeneratorProvider;
  minChars?: number;
  contentMode?: 'seo' | 'homefeed' | 'mate'; // ✅ SEO/홈판/네이버 메이트 노출 최적화 모드
  signal?: AbortSignal; // ✅ [2026-04-03] 중지 시 즉시 AI API 호출 abort
  /** When the screen began to wait (collecting included); the passes after the article must fit into what is left. */
  startedAt?: number;
  /**
   * Public generation defaults to one external submission. `legacy-retry` is
   * reserved for a future trusted compatibility runner and is not accepted
   * from renderer IPC payloads.
   */
  submissionMode?: GenerationSubmissionMode;
  /** @deprecated Ignored by the public production boundary. */
  contentPipelineMode?: unknown;
  /** @deprecated Ignored by the public production boundary. */
  v3Allowlist?: readonly string[];
  /** Opaque main-process policy context; plain renderer objects fail closed. */
  agentProductPolicyContext?: AgentProductPolicyContext;
}

const allowPaidEmptyResponseRetry = allowsPaidEmptyResponseRetry(process.env);

export function detectBannedHeadingPatterns(headings: Array<{ title: string }>): string[] {
  return detectBannedHeadingPatternsImpl(headings);
}

export function validateShoppingConnectContent(
  content: StructuredContent,
  minimumBodyChars?: number,
): { score: number; feedback: string[] } {
  return validateShoppingConnectContentImpl(content, { minimumBodyChars });
}

// ✅ [2026-02-11] getCurrentSeason() 제거 — 인라인 템플릿 전용이었음

type OpenAiDiagnosticLevel = 'info' | 'warn' | 'error';

function emitOpenAiDiagnosticLog(message: string, level: OpenAiDiagnosticLevel = 'info'): void {
  const line = `[OpenAIDiag] ${message}`;
  const logger = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  logger(line);

  try {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('automation:log', line);
      }
    }
  } catch {
    // Renderer log forwarding is best-effort only.
  }
}

function isOpenAiDiagnosticsEnabled(): boolean {
  const env = process.env.OPENAI_DIAGNOSTICS;
  if (env === '0' || env?.toLowerCase() === 'false') return false;
  if (env === '1' || env?.toLowerCase() === 'true') return true;
  return process.platform === 'darwin' || process.platform === 'win32';
}

async function callOpenAIChatCompletionsRest(
  apiKey: string,
  params: Record<string, unknown>,
  timeoutMs: number,
  externalSignal?: AbortSignal,
  diagnosticsEnabled = false,
): Promise<any> {
  const timeoutLabel = `OpenAI API 호출 시간 초과 (${timeoutMs / 1000}초)`;
  const requestAbort = createProviderTimeoutSignal(timeoutMs, timeoutLabel, externalSignal);
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const modelName = String(params.model || '(unknown)');
  const requestStart = Date.now();

  try {
    if (typeof fetch !== 'function') {
      throw new Error('현재 실행 환경에서 fetch API를 사용할 수 없습니다.');
    }

    if (diagnosticsEnabled) {
      const messages = Array.isArray((params as any).messages) ? (params as any).messages : [];
      const userChars = messages
        .filter((msg: any) => msg?.role === 'user')
        .map((msg: any) => String(msg?.content || '').length)
        .reduce((a: number, b: number) => a + b, 0);
      const systemChars = messages
        .filter((msg: any) => msg?.role === 'system')
        .map((msg: any) => String(msg?.content || '').length)
        .reduce((a: number, b: number) => a + b, 0);
      emitOpenAiDiagnosticLog(
        `CHAT_REQUEST_START model=${modelName} maxTokens=${String((params as any).max_completion_tokens || '')} ` +
        `timeoutMs=${timeoutMs} systemChars=${systemChars} userChars=${userChars} baseUrl=${sanitizeOpenAiUrlForLog(baseUrl)}`,
      );
    }

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
      signal: requestAbort.signal,
    });
    const responseText = await response.text();
    let payload: any = null;
    try {
      payload = responseText ? JSON.parse(responseText) : null;
    } catch {
      payload = { raw: responseText };
    }

    if (!response.ok) {
      const apiError: any = new Error(
        payload?.error?.message ||
        payload?.raw ||
        `OpenAI API HTTP ${response.status}`,
      );
      apiError.status = response.status;
      apiError.code = payload?.error?.code;
      apiError.type = payload?.error?.type;
      apiError.param = payload?.error?.param;
      apiError.headers = response.headers;
      apiError.response = { status: response.status, headers: response.headers };
      apiError.error = payload?.error;
      throw apiError;
    }

    if (diagnosticsEnabled) {
      const requestId = readHeaderValue(response.headers, 'x-request-id') || readHeaderValue(response.headers, 'openai-request-id') || '(none)';
      const promptTokens = payload?.usage?.prompt_tokens ?? '(n/a)';
      const completionTokens = payload?.usage?.completion_tokens ?? '(n/a)';
      // [2026-09-04 비용] 캐시 적중 토큰 — 규칙부가 글마다 같아야 입력 단가가 1/10 로 떨어진다. 잡히는지 여기서 본다.
      const cachedTokens = payload?.usage?.prompt_tokens_details?.cached_tokens ?? '(n/a)';
      const reasoningTokens = payload?.usage?.completion_tokens_details?.reasoning_tokens ?? '(n/a)';
      const textLength = String(payload?.choices?.[0]?.message?.content || '').length;
      emitOpenAiDiagnosticLog(
        `CHAT_RESPONSE_OK status=${response.status} model=${modelName} elapsedMs=${Date.now() - requestStart} ` +
        `requestId=${requestId} promptTokens=${promptTokens} cachedTokens=${cachedTokens} completionTokens=${completionTokens} reasoningTokens=${reasoningTokens} textLength=${textLength}`,
      );
    }

    return payload;
  } catch (error) {
    if (diagnosticsEnabled) {
      emitOpenAiDiagnosticLog(
        `CHAT_REQUEST_ERROR kind=${classifyOpenAiDiagnosticError(error)} model=${modelName} ` +
        `elapsedMs=${Date.now() - requestStart} message="${sanitizeOpenAiProviderMessage(error).slice(0, 220)}"`,
        'error',
      );
    }
    throw requestAbort.normalizeError(error);
  } finally {
    requestAbort.dispose();
  }
}

async function callOpenAIResponsesRest(
  apiKey: string,
  params: Record<string, unknown>,
  timeoutMs: number,
  externalSignal?: AbortSignal,
  diagnosticsEnabled = false,
): Promise<any> {
  const timeoutLabel = `OpenAI Responses API 호출 시간 초과 (${timeoutMs / 1000}초)`;
  const requestAbort = createProviderTimeoutSignal(timeoutMs, timeoutLabel, externalSignal);
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const modelName = String(params.model || '(unknown)');
  const requestStart = Date.now();

  try {
    if (typeof fetch !== 'function') {
      throw new Error('현재 실행 환경에서 fetch API를 사용할 수 없습니다.');
    }
    const response = await fetch(`${baseUrl}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
      signal: requestAbort.signal,
    });
    const responseText = await response.text();
    let payload: any = null;
    try {
      payload = responseText ? JSON.parse(responseText) : null;
    } catch {
      payload = { raw: responseText };
    }

    if (!response.ok) {
      const apiError: any = new Error(
        payload?.error?.message || payload?.raw || `OpenAI Responses API HTTP ${response.status}`,
      );
      apiError.status = response.status;
      apiError.code = payload?.error?.code;
      apiError.type = payload?.error?.type;
      apiError.param = payload?.error?.param;
      apiError.headers = response.headers;
      apiError.response = { status: response.status, headers: response.headers };
      apiError.error = payload?.error;
      throw apiError;
    }

    if (diagnosticsEnabled) {
      const usage = readOpenAiResponseUsage(payload);
      emitOpenAiDiagnosticLog(
        `RESPONSES_OK status=${response.status} model=${modelName} elapsedMs=${Date.now() - requestStart} ` +
        `inputTokens=${usage.inputTokens} outputTokens=${usage.outputTokens} textLength=${extractOpenAiResponseText(payload).length}`,
      );
    }
    return payload;
  } catch (error) {
    if (diagnosticsEnabled) {
      emitOpenAiDiagnosticLog(
        `RESPONSES_ERROR kind=${classifyOpenAiDiagnosticError(error)} model=${modelName} ` +
        `elapsedMs=${Date.now() - requestStart} message="${sanitizeOpenAiProviderMessage(error).slice(0, 220)}"`,
        'error',
      );
    }
    throw requestAbort.normalizeError(error);
  } finally {
    requestAbort.dispose();
  }
}

async function runOpenAiDiagnosticPreflight(
  apiKey: string,
  modelName: string,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<void> {
  if (!isOpenAiDiagnosticsEnabled()) return;
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const preflightTimeoutMs = Math.min(20_000, Math.max(8_000, timeoutMs));
  const startedAt = Date.now();
  const requestAbort = createProviderTimeoutSignal(
    preflightTimeoutMs,
    `OpenAI 사전 진단 시간 초과 (${preflightTimeoutMs / 1000}초)`,
    externalSignal,
  );

  emitOpenAiDiagnosticLog(
    `PREFLIGHT_START baseUrl=${sanitizeOpenAiUrlForLog(baseUrl)} model=${modelName} platform=${process.platform}/${process.arch} ` +
    `node=${process.versions.node || 'n/a'} electron=${process.versions.electron || 'n/a'} ` +
    `fetch=${typeof fetch} keyLength=${apiKey.length}`,
  );

  try {
    if (typeof fetch !== 'function') {
      throw new Error('현재 실행 환경에서 fetch API를 사용할 수 없습니다.');
    }

    const response = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: requestAbort.signal,
    });
    const responseText = await response.text();
    let payload: any = null;
    try {
      payload = responseText ? JSON.parse(responseText) : null;
    } catch {
      payload = { raw: responseText };
    }

    const requestId = readHeaderValue(response.headers, 'x-request-id') || readHeaderValue(response.headers, 'openai-request-id') || '(none)';
    if (!response.ok) {
      const apiError: any = new Error(payload?.error?.message || payload?.raw || `OpenAI /models HTTP ${response.status}`);
      apiError.status = response.status;
      apiError.code = payload?.error?.code;
      apiError.type = payload?.error?.type;
      apiError.headers = response.headers;
      apiError.response = { status: response.status, headers: response.headers };
      apiError.error = payload?.error;
      apiError.__openAiPreflightLogged = true;
      emitOpenAiDiagnosticLog(
        `PREFLIGHT_FAIL status=${response.status} kind=${classifyOpenAiDiagnosticError(apiError)} ` +
        `elapsedMs=${Date.now() - startedAt} requestId=${requestId} message="${sanitizeOpenAiProviderMessage(apiError).slice(0, 220)}"`,
        'error',
      );
      throw apiError;
    }

    const modelIds = Array.isArray(payload?.data) ? payload.data.map((model: any) => String(model?.id || '')).filter(Boolean) : [];
    const modelListed = modelIds.includes(modelName);
    emitOpenAiDiagnosticLog(
      `PREFLIGHT_OK status=${response.status} elapsedMs=${Date.now() - startedAt} requestId=${requestId} ` +
      `modelCount=${modelIds.length} selectedModelListed=${modelListed}`,
      modelListed ? 'info' : 'warn',
    );
  } catch (error) {
    const normalized = requestAbort.normalizeError(error);
    if (!(error as any)?.__openAiPreflightLogged) {
      emitOpenAiDiagnosticLog(
        `PREFLIGHT_ERROR kind=${classifyOpenAiDiagnosticError(normalized)} elapsedMs=${Date.now() - startedAt} ` +
        `message="${sanitizeOpenAiProviderMessage(normalized).slice(0, 220)}"`,
        'error',
      );
    }
    throw normalized;
  } finally {
    requestAbort.dispose();
  }
}

/** [2026-11-05] Industry for a business post: the 업종 field wins, then name/features/title/keyword. */
function resolveSourceBusinessIndustry(source: ContentSource) {
  const info = source.businessInfo;
  return resolveBusinessIndustry(info?.industry, info?.name, info?.extra, source.title, getPrimaryKeywordFromSource(source as any));
}

// ✅ 2축 분리 구조 프롬프트 생성 함수 (노출 목적 × 카테고리)
// ✅ [v1.4.23] export for testing (vitest)
export function buildModeBasedPrompt(
  source: ContentSource,
  mode: PromptMode,
  metrics?: { searchVolume?: number; documentCount?: number },
  minChars?: number
): string {
  source = prepareExperienceVoice(source);
  const rawText = source.rawText?.trim() || '';
  const title = source.title || '';
  const rawCategoryHint = source.categoryHint as string | undefined;
  // [2026-09-17] 홈판에서 글 유형을 안 고르면 categoryHint 가 비어 resolveCategory 가
  // 'general' 을 돌려주고, 연예·시사 글이어도 issue-story 골격(제목 3공식·소제목 4~6, 당시 0~3)이
  // 통째로 빠진다. 경고조차 없어 결과만 보고는 원인을 알 수 없었다.
  // 미선택일 때만 자료에서 신호를 읽어 보정한다. 선택된 카테고리는 건드리지 않는다.
  const issueHint = resolveHomefeedIssueHint(
    mode,
    rawCategoryHint,
    resolveCategory(rawCategoryHint) === 'general',
    `${title}\n${rawText}`,
  );
  if (issueHint.upgraded) {
    console.log(`[PromptBuilder] 홈판 이슈 카테고리 보정: ${issueHint.reason}`);
  }
  const categoryHint = issueHint.hint;
  const isFullAuto = source.isFullAuto || false;
  const isReviewType = source.isReviewType || false;

  // ✅ 글톤: 사용자 설정 우선, 없으면 카테고리에 맞게 자동 선택
  // ⚠️ 홈판 모드에서는 friendly/casual만 허용 (professional/formal 금지 - 기자체/설명체 방지)
  const userSelectedTone = source.toneStyle;
  // ✅ [v1.7.0] 노출 모드 × 카테고리 2차원 매트릭스로 자동 톤 결정
  //   mode 전달로 SEO/홈판/affiliate 각각 최적 톤 매핑됨
  let toneStyle = userSelectedTone || getAutoToneByCategory(categoryHint, mode);
  // ⚠️ [v1.7.0] 홈판 가드: 사용자가 professional/formal/expert_review/calm_info를 고르면
  //   친근형으로 완화 (홈판 피드에서 격식체는 이질감)
  if (mode === 'homefeed' && userSelectedTone && (toneStyle === 'professional' || toneStyle === 'formal' || toneStyle === 'expert_review' || toneStyle === 'calm_info')) {
    console.log(`[PromptBuilder] ⚠️ 홈판 모드에서 격식 톤 ${toneStyle} → friendly 완화 (독자 피드 이질감 방지)`);
    toneStyle = 'friendly';
  }
  if (userSelectedTone) {
    console.log(`[PromptBuilder] ✅ 사용자 선택 글톤 적용: ${toneStyle} (mode: ${mode})`);
  } else {
    console.log(`[PromptBuilder] 🎯 자동 톤 매칭: mode=${mode} × 카테고리=${categoryHint || 'general'} → 글톤=${toneStyle}`);
  }

  // ✅ 2축 분리 + 완전자동 모드: [노출 목적 base] + [카테고리 보정] + [자동화 보조] + [글톤]
  // 이제 buildFullPrompt 내부에서 toneStyle을 처리합니다.
  const contentMode = (source.contentMode as PromptMode) || 'seo';
  const requestedShoppingArticleType = source.articleType || 'shopping_review';
  if (contentMode === 'affiliate' && requestedShoppingArticleType === 'shopping_review' && toneStyle === 'expert_review') {
    toneStyle = 'friendly';
    console.log('[PromptBuilder] 쇼핑 후기의 보고서형 expert_review 톤을 자연스러운 friendly 톤으로 완화');
  }

  // ✅ [2026-03-16 v2] custom 모드: 사용자 프롬프트 최우선 + 품질 가드레일 동시 적용
  // [2026-05-27] 모든 모드(SEO/홈판/쇼핑/업체/custom)에서 개인 프롬프트 입력 시 동일 분기 — 사용자 프롬프트 100% 반영,
  //   기존 모드별 base 프롬프트 완전 대체. productInfo/businessInfo는 user 메시지에 자동 전달되어 보존.
  // [v2.10.394] 사용자 명시 요청: SEO/홈판/쇼핑/업체 모드에서는 base prompt + customPrompt 추가 방식.
  //   사용자정의 모드(custom)만 완전 대체 유지 (각 모드 baseline 보존하면서 사용자 지시 추가).
  //   buildFullPrompt 내부에 customPrompt 첨부 흐름(line 689)이 이미 있음.
  let systemPromptResult: string;
  const isUserPromptMode = !!(source.customPrompt && source.customPrompt.trim());
  const isCustomModeOverride = isUserPromptMode && contentMode === 'custom';
  if (isCustomModeOverride) {
    // 사용자정의 모드: 사용자 프롬프트를 최우선 지시사항으로, SEO/홈판급 품질 규칙을 가드레일로 적용
    systemPromptResult = buildCustomModeOverridePrompt({
      customPrompt: source.customPrompt!,
      toneStyle,
    });
    const modeLabels: Record<string, string> = { custom: '사용자정의', affiliate: '쇼핑커넥트', seo: 'SEO', homefeed: '홈판', business: '업체홍보', mate: '네이버 메이트' };
    const modeLabel = modeLabels[contentMode] || contentMode;
    console.log(`[PromptBuilder] ✅ ${modeLabel} 모드 + 개인 프롬프트: 사용자 프롬프트 100% 반영 + 품질 가드레일 (${source.customPrompt!.length}자)`);
  } else if (contentMode === 'affiliate') {
    // 🛒 [쇼핑커넥트 2026] .prompt 파일 모듈화 + articleType 분기
    // shopping_review → affiliate/shopping_review.prompt (사용후기)
    // shopping_expert_review → affiliate/shopping_expert_review.prompt (전문 리뷰)
    const productPriceForPrompt = formatPrice(source.productPrice)
      ?? formatPrice(source.productInfo?.price)
      ?? undefined;
    const productInfoForPrompt = {
      name: source.productInfo?.name || source.title,
      spec: source.productSpec,
      price: productPriceForPrompt,
      reviews: source.productReviews,
      aiExperienceGeneration: source.aiExperienceGeneration === true,
    };

    // P0 review guard (SPEC-REVIEW-001): detect missing review data before
    // assembling the prompt so downstream blocks can branch on it.
    const reviewAvailable = isReviewAvailable(source.productReviews);
    const affiliateEvidence = classifyAffiliateEvidence(source);
    const reviewGuardOn = isReviewGuardEnabled();

    systemPromptResult = buildFullPrompt('affiliate', source.categoryHint, source.isFullAuto, toneStyle, productInfoForPrompt, (source as any).hookHint, buildRecentWinnersBlock(source), undefined, undefined, (source as any).structureGuideBlock);

    // ✅ .prompt 파일에서 쇼핑 프롬프트 로드 (articleType 기반 분기)
    // SPEC-REVIEW-001 option C: "사용후기" mode is logically inconsistent with
    // reviewCount === 0 — you cannot write a testimonial with no testimony.
    // We tried auto-promoting to shopping_expert_review (option A) but the
    // expert mode forces "전문성 시그널" and "카테고리 일반론 비교" which in
    // the no-review state manufactured unsubstantiated generalisations and
    // comparative numbers. Option C: dedicated shopping_spec_analysis mode —
    // a neutral curator voice bound strictly to the supplied spec/price.
    const requestedArticleType = requestedShoppingArticleType;
    let shoppingArticleType = requestedArticleType;
    if (affiliateEvidence.mode === 'spec_only' && reviewGuardOn && requestedArticleType === 'shopping_review') {
      shoppingArticleType = 'shopping_spec_analysis';
      console.log('[PromptBuilder] 🔄 articleType auto-promoted: shopping_review → shopping_spec_analysis (작성자 경험/구매자 리뷰 없음)');
    }
    const shoppingPrompt = loadShoppingPrompt(shoppingArticleType, toneStyle);

    if (shoppingPrompt) {
      // .prompt 파일 로드 성공 → 모듈화된 프롬프트 사용
      systemPromptResult += `\n\n${shoppingPrompt}`;
      systemPromptResult = appendShoppingOfficialSafetyGuard(systemPromptResult);
      console.log(`[PromptBuilder] ✅ 쇼핑커넥트 모듈 프롬프트 적용: ${shoppingArticleType}`);
    } else {
      // ✅ [v1.4.12] 인라인 폴백 dead code 제거 — .prompt 파일 정상 로드 시 절대 진입 불가
      // dist/prompts/affiliate/{shopping_review,shopping_expert_review}.prompt 보장됨
      console.error(`[PromptBuilder] ❌ 쇼핑 .prompt 파일 로드 실패 — affiliate prompt 누락. shoppingArticleType=${shoppingArticleType}`);
    } // end of shoppingPrompt if/else

    // P0 review guard: append the no-experience block AFTER the shopping prompt
    // so recency effect keeps the model constrained even when earlier archetype
    // instructions demand experiential writing.
    if (affiliateEvidence.mode === 'spec_only' && reviewGuardOn) {
      systemPromptResult += `\n\n${buildReviewGuardBlock({
        reviewCount: 0,
        hasSpec: Boolean(source.productSpec),
        hasPrice: Boolean(productPriceForPrompt),
        aiExperienceOptIn: source.aiExperienceGeneration === true,
      })}`;
      console.log('[PromptBuilder] 🔒 P0 review guard applied: reviews=0 (SPEC-REVIEW-001)');
    } else if (affiliateEvidence.mode === 'first_party') {
      console.log('[PromptBuilder] 사용자 실사용 메모 확인 — P0 리뷰 부재 가드 미적용');
    } else if (reviewAvailable) {
      console.log(`[PromptBuilder] 구매자 리뷰 확인: ${Array.isArray(source.productReviews) ? source.productReviews.length : 0}건 — REVIEW_SYNTHESIS 적용`);
    } else if (!reviewGuardOn) {
      console.warn('[PromptBuilder] ⚠️ REVIEW_GUARD_V1=false — guard 비활성 상태로 발행');
    }
  } else {
    systemPromptResult = buildFullPrompt(
      contentMode,
      categoryHint,
      source.isFullAuto,
      toneStyle,
      undefined,
      (source as any).hookHint,
      buildRecentWinnersBlock(source),
      undefined, // bloggerIdentity: 호출자에서 주입 가능 (v1.8.0 LDF)
      (source as any).primaryKeyword || (source as any).keywords?.[0], // v1.8.1 LDF Phase 2: CTR 훅 매개
      (source as any).structureGuideBlock, // [2026-08-19] 노출 글 구조 수치 (선택)
      getPrimaryKeywordFromSource(source as any), // [2026-11-06] 경제 정보 글 판정용 — 실제 소스의 키워드는 metadata.keywords[0]
    );
  }

  // ✅ [v2.10.63] GEO/AEO 오버레이 — 기본 ON (사용자가 명시 OFF 시에만 비활성)
  //   v2.10.62 기본 OFF → v2.10.63 기본 ON 전환 (사용자 요청: "수익나는법")
  //   네이버 SEO 룰 충돌 0 (오버레이 자체가 base.prompt 룰을 어기지 않는 범위에서만 작동)
  //   비용: 1편당 ~2~3K 토큰 추가 → ~₩100~200/편 (캐싱 시 절감)
  try {
    const geoCfg = getConfigSync();
    const geoOn = (geoCfg as any)?.geoOptimization !== false; // 기본 ON: undefined도 true 취급
    const geoEligibleMode = contentMode === 'seo' || contentMode === 'affiliate' || contentMode === 'mate';
    if (geoOn && geoEligibleMode) {
      const overlay = getGeoOverlayPrompt();
      if (overlay) {
        systemPromptResult += `\n\n${overlay}`;
        console.log(`[PromptBuilder] 🌐 GEO/AEO 오버레이 적용 (mode=${contentMode}, 기본 ON)`);
      } else {
        console.warn('[PromptBuilder] geo-overlay.prompt 로드 실패 — 미적용');
      }
    }
  } catch (e) {
    console.warn('[PromptBuilder] GEO 오버레이 처리 중 예외 — 미적용:', e);
  }

  // Never imply personal use, attendance or a quotation from an AI-generated observation.
  const experienceEligible = (contentMode:string) => {
    const experienceEligibleMode = contentMode === 'seo' || contentMode === 'affiliate' || contentMode === 'mate' || contentMode === 'custom' || contentMode === 'homefeed' || contentMode === 'issue';
    return experienceEligibleMode;
  };
  const experienceVoice = experienceEligible(contentMode)
    ? buildExperienceVoice(source,contentMode,resolvePreviousPostHookRegister(source),[categoryHint,getPrimaryKeywordFromSource(source)].join(' ')) : '';
  if (experienceVoice) console.log('[PromptBuilder] 작성자 메모 또는 자료 기반 관찰과 말투 지침 적용');
  if (source.aiExperienceGeneration === true && !source.personalExperience && ['seo','mate','custom'].includes(contentMode)) {
    const overlay = loadPromptFile('shared/experience-contract.prompt');
    if (overlay) systemPromptResult += '\n\n' + overlay;
  }

  // ✅ [v2.10.74 Phase 2] LLM 충실도 강제 — 네이버 fact-check RAG 자료 있을 때만 적용
  //   목적: LLM이 [Article Content]에 없는 사실을 생성 못하도록 강제 (모르는 것은 안 쓴다)
  //   조건: source.hasFactCheckSource === true (main.ts에서 RAG 주입 + 검증 통과 시 set)
  if ((source as any).hasFactCheckSource === true) {
    systemPromptResult = applyFactCheckHardConstraint(systemPromptResult, true);
    console.log('[PromptBuilder] 🚨 HARD_CONSTRAINT (Phase 2) 적용 — 자료 기반 작성 강제');
  }

  // ✅ [SPEC-REVIEW-001 확장] 범용 근거부재 가드 — 전 카테고리 공통.
  //   근거 자료(팩트체크/rawText) 없이 키워드만으로 쓰는 비쇼핑 글에서 체험 위장·
  //   사실 날조·가짜 회상체·빈 마무리 상투구를 차단. 쇼핑(affiliate)은 reviewGuard 담당,
  //   근거 있는 글은 위 HARD_CONSTRAINT 담당 → 둘 다 해당 안 되는 빈 경로만 커버.
  if (contentMode !== 'affiliate' && isGeneralContentGuardEnabled() && !hasGroundingSource(source)) {
    systemPromptResult += `\n\n${buildGeneralContentGuardBlock()}`;
    console.log(`[PromptBuilder] 🔒 범용 근거부재 가드 적용 — ungrounded, mode=${contentMode}`);
  }

  // ✅ [2026-08-29] 상위노출 원본을 URL 로 넣은 경우 — 노출 요인 분석을 얹는다.
  //   모드 프롬프트를 대체하지 않고 덧붙인다 — "원하는 모드로 상위호환".
  if (hasParaphraseUpgradeBrief((source as any).paraphraseUpgradeBrief)) {
    systemPromptResult = appendParaphraseUpgradeBlock(systemPromptResult, (source as any).paraphraseUpgradeBrief);
    console.log(`[PromptBuilder] ⬆️ 상위호환 브리프 적용 — mode=${contentMode}`);
  }

  // ✅ [2026-08-28] 전 주제 공통 팩트 규율 — 자료를 잘못 조립하는 다섯 경로 차단.
  //   기존 HARD_CONSTRAINT/generalGuard가 "자료에 없는 사실"을 막는다면, 이 블록은
  //   자료에 있는 재료를 섞어 만드는 오류(지역 혼합·한정어 승격·용어 치환·상대 날짜·
  //   추정 창작)를 막는다. 둘은 검출 지점이 달라 중복이 아니다.
  try {
    const disciplineOn = isFactDisciplineGuardEnabled(getConfigSync() as Record<string, unknown>);
    if (disciplineOn) {
      systemPromptResult = appendFactDisciplineGuard(systemPromptResult, true);
      console.log(`[PromptBuilder] 📐 팩트 규율 블록 적용 — mode=${contentMode}`);
    }
  } catch (e) {
    console.warn('[PromptBuilder] 팩트 규율 블록 처리 중 예외 — 미적용:', e);
  }

  // ✅ [2026-08-28] 공공정보(지원금·수당·공고) 글은 집필 전 사실표를 채우게 한다.
  //   제목/키워드에 신호가 있고 대조할 자료(rawText ≥ 300자)가 있을 때만 주입.
  try {
    if (shouldRequireFactTable(source as any)) {
      systemPromptResult = appendPublicInfoFactTable(systemPromptResult, source as any);
      console.log(`[PromptBuilder] 🧾 공공정보 사실표 요구 적용 — mode=${contentMode}`);
    }
  } catch (e) {
    console.warn('[PromptBuilder] 공공정보 사실표 처리 중 예외 — 미적용:', e);
  }

  // ✅ [SPEC-DEFAMATION-2026 P0] 실존인물(연예/스포츠/homefeed) 미확인 단정 억제 — 허위조작정보법(7·7) 대응.
  //   generalGuard와 달리 hasGroundingSource로 게이트하지 않는다: 크롤 가십(rawText≥50)이 '근거'로
  //   오인정되어도 검증된 사실이 아니므로, celebrity 컨텍스트면 grounding 유무와 무관하게 억제한다.
  // 프롬프트 억제는 celebrity 컨텍스트에서만(토큰 비용). homefeed는 스켈레톤 point 6가 이미
  // 동일 취지를 담으므로 블록 중복주입 스킵(검토 P0.5 — 토큰 절감).
  if (isCelebrityFactGuardEnabled() && isCelebrityContext(source) && contentMode !== 'homefeed') {
    systemPromptResult += `\n\n${buildCelebrityFactGuardBlock()}`;
    console.log(`[PromptBuilder] ⚖️ 실존인물 안전 가드 적용 — mode=${contentMode}`);
  }

  // ✅ [Traffic Hunter 통합] 모드별 온도(Temperature) 설정
  // ✅ [v1.4.35] SEO 0.2 → 0.5 (로봇 회귀 방지, "사람보다 사람처럼" 우선)
  //              0.2는 거의 deterministic이라 학습 데이터의 평균 어조로 회귀.
  //              0.5는 키워드 정확도를 유지하면서 어휘/표현 다양성 확보.
  let systemPrompt = systemPromptResult;

  // ✅ [2026-08-06] 업체 모드 업종 오버레이 — 업종 파일 4개는 카테고리 매핑 불일치로
  //   한 번도 로드된 적 없는 데드 배선이었다. 업체 정보 필드·키워드에서 업종을 감지해
  //   해당 보정 프롬프트를 얹는다(감지 실패 시 base 만 — 오적용이 미적용보다 나쁘다).
  if (contentMode === 'business') {
    try {
      const industry = resolveSourceBusinessIndustry(source);
      if (industry) {
        const industryOverlay = loadPromptFile(`business/${industry}.prompt`);
        if (industryOverlay) {
          systemPrompt = `${systemPrompt}\n\n${industryOverlay}`;
          console.log(`[PromptBuilder] 🏢 업종 보정 프롬프트 적용: business/${industry}.prompt`);
        }
      } else {
        console.log('[PromptBuilder] 🏢 업종 감지 없음 — business base 만 적용');
      }
    } catch (industryErr) {
      console.warn('[PromptBuilder] 업종 감지 실패 (base 만 적용):', (industryErr as Error).message);
    }
  }

  // [SPEC-PROMPT-2026-REFRESH Phase 3-B / v2.10.236] Claude Sonnet abstention 강화 prompt
  //   조건: source.claudeAbstentionStrong === true (config.claudeAbstentionMode === true + provider claude).
  //   동작: systemPrompt 끝에 강한 abstention 지시 추가 — Sonnet의 96.7% abstention 성능 극대화.
  //   Gemini Flash 사용자에게는 base.prompt F6 룰만 적용되고 이 강화 inject는 생략 (Sonnet 전용).
  if ((source as any).claudeAbstentionStrong === true) {
    systemPrompt = appendClaudeStrongAbstentionBlock(systemPrompt, true);
    console.log('[PromptBuilder] 🛡️ Claude Sonnet STRONG abstention 강화 prompt 추가');
  }

  // [SPEC-PROMPT-2026-REFRESH Phase 3-A / v2.10.235] AI 탭 친화 모드 prompt 추가
  //   조건: source.aiTabFriendly === true (configManager.aiTabFriendlyMode === true → contentGenerator에서 source에 플래그 세팅).
  //   동작: src/prompts/seo/ai-tab-friendly.prompt 로드해서 systemPrompt 끝에 append.
  //   효과: 6,000~8,000자 + bullet/리스트 + 정의문 + 정보 탐색형 키워드 룰 LLM에 강제.
  //   실패 시 graceful skip (기본 SEO 룰만 적용).
  /**
   * [2026-09-15 사장님 요청] 요약표를 껐으면, 앞에서 붙은 [BRIEF-HEAD] 의 "요약 표" 지시를 취소한다.
   * 스키마에서 summaryTable 을 빼는 것만으로는 모델이 **도입부에 표를 직접 그릴** 수 있다 —
   * 프롬프트가 여전히 "도입부 바로 뒤 = 사실 요약 표" 라고 말하고 있기 때문이다. 둘 다 꺼야 실제로 안 나온다.
   *
   * [2026-09-16] 표가 도입부 뒤로 옮겨졌으므로 취소문이 가리키는 **규칙 이름도 같이 옮긴다.**
   * 없어진 이름("글 맨 앞 사실 요약 표")을 취소하라고 하면 모델이 짚을 대상을 못 찾는다.
   */
  if (source.includeSummaryTable === false) {
    systemPrompt = `${systemPrompt}

[표 설정 — 위 규칙보다 우선]
· 이 글에는 **요약표를 넣지 않는다.** 앞의 [BRIEF-HEAD] 중 "도입부 바로 뒤 = 사실 요약 표" 규칙은 적용하지 않는다.
· 도입부에 마크다운 표(| … | … |)를 직접 그리지 않는다. 기준일 같은 값은 필요하면 문장으로 적는다.
· 본문 중간의 비교표·일정표는 지금까지와 같다 — 비교할 것이 실제로 있을 때만 쓴다.`;
  }

  if (shouldApplyAiTabFriendlyPrompt(source, contentMode)) {
    try {
      const aiTabPrompt = loadAiTabFriendlyPrompt({
        appPath: app.getAppPath(),
        currentDir: __dirname,
        existsSync: fsSync.existsSync,
        readFileSync: fsSync.readFileSync,
      });
      systemPrompt = appendAiTabFriendlyPrompt(systemPrompt, aiTabPrompt);
      if (aiTabPrompt.source === 'dist') {
        console.log('[PromptBuilder] 🎯 AI 탭 친화 프롬프트 추가 (ai-tab-friendly.prompt)');
      } else if (aiTabPrompt.source === 'dev') {
        console.log('[PromptBuilder] 🎯 AI 탭 친화 프롬프트 추가 (dev src 폴백)');
      } else {
        console.warn('[PromptBuilder] ⚠️ ai-tab-friendly.prompt 파일 없음 — 기본 SEO 룰만 적용');
      }
    } catch (e: any) {
      console.warn('[PromptBuilder] AI 탭 친화 프롬프트 로드 실패 — graceful skip:', e?.message || e);
    }
  }

  // ✅ [v1.4.14] 글자수 지침은 user 파트로 이동 (캐시 적중률 향상)
  // 이전: system에 ${minChars} 직접 삽입 → 매 글 캐시 미스
  // 이후: [원본 텍스트] 마커 이후로 이동 → system 정적 유지

  const primaryKeyword = getPrimaryKeywordFromSource(source);
  const subKeywordList: string[] = Array.isArray((source.metadata as any)?.keywords)
    ? (source.metadata as any).keywords
      .slice(1)
      .filter((k: any) => String(k).length >= 2 && !/^\d+$/.test(String(k)))
      .slice(0, 5)
      .map((k: any) => String(k))
    : [];
  /*
   * [2026-09-22 audit P0 item 22] Keyword provenance. `metadata.keywords[1..]` used to be one array where
   * real related-search scrapes and LLM-invented keywords were indistinguishable — the prompt printed
   * both as "🔖 서브 키워드" (실제 연관검색어 라벨). LLM-derived lists (keywordOrigin='upgrade-analysis',
   * URL-mode picker) are now labelled as such so the writer does not treat them as search data.
   */
  const keywordOrigin = String((source.metadata as any)?.keywordOrigin || '');
  const keywordsAreLlmExpanded = keywordOrigin === 'upgrade-analysis' || keywordOrigin === 'url-mode-llm';
  const subKeywords = subKeywordList.length > 0
    ? (keywordsAreLlmExpanded ? `${subKeywordList.join(', ')} (LLM 확장 보조어 — 실제 연관검색어 아님)` : subKeywordList.join(', '))
    : '';

  console.log(`[PromptBuilder] 글톤 및 프롬프트 생성 완료: ${toneStyle}, 메인키워드=${primaryKeyword}${keywordsAreLlmExpanded ? ' (서브키워드=LLM 확장)' : ''}`);

  // ✅ 리뷰형일 때 구매 전 제품 분석 프롬프트 추가
  if (isReviewType && contentMode !== 'affiliate') {
    systemPrompt = appendReviewAnalysisPrompt(systemPrompt, true);
    console.log(`[PromptBuilder] 리뷰형 구매 전 분석 프롬프트 추가됨`);
  }

  console.log(`[PromptBuilder] 2축 분리 프롬프트 생성: mode=${mode}, category=${categoryHint || 'general'}, isFullAuto=${isFullAuto}, isReviewType=${isReviewType}`);

  const jsonOutputFormat = buildContentJsonOutputFormat({
    contentMode,
    mode,
    source: issueHint.upgraded ? { ...source, categoryHint } : source,
    title,
    rawText,
    primaryKeyword,
    subKeywords,
    metrics,
    minChars,
    // Same variable the system prompt is built with (contentMode), so both halves agree.
    plainRegister: source.sentenceEnding === 'da' || resolveHomefeedPlainRegister(contentMode, categoryHint) !== null,
  });

  let finalContract = '';
  if (contentMode === 'affiliate') {
    // [2026-07-29] 전문가 분석형(shopping_expert_review)은 후기 구조 계약을 붙이지
    // 않는다 — 후기 계약이 최후미에 오면 전문가형도 "후기 정리글"로 수렴해 유형
    // 분기가 무력화되던 문제(사용자 실측). 후기는 근거로만 쓰고, 글의 골격은
    // 스펙→생활 의미→구매 이유(expert 프롬프트)가 가진다.
    const isExpertAnalysis = String((source as any).articleType || '') === 'shopping_expert_review';
    finalContract = [
      buildAffiliateAuthenticityContract(source),
      buildAffiliatePurchaseIntentContract(source),
      // [2026-07-30] 구매 전환 10단 골격(EEAT) — 후기형/전문가형 공통.
      buildAffiliateConversionStructureContract(source as any),
      // [2026-07-30] 근거 메타 노출 금지 — 일반 모드 FINAL CONTRACT에만 있고
      // 쇼핑 분기에 빠져 있던 공백(특히 리뷰 0건 SPEC_ONLY·전문가형) 봉인.
      `[근거 메타 노출 금지]\n${buildEvidenceMetaLeakRule()}`,
      isExpertAnalysis ? '' : buildAffiliateReviewIntentContract(source),
      buildSearchedWordsBlock(source.searchedWords),
    ].filter(Boolean).join('\n\n');
    console.log(`[PromptBuilder] 쇼핑 진정성 계약 적용: ${classifyAffiliateEvidence(source).mode}${isExpertAnalysis ? ' (expert — 후기 구조 계약 제외)' : ''}`);
  }

  // [2026-08-04] 이슈픽 판정을 계약 조립보다 앞으로 — FINAL CONTRACT(A1)와
  // 제목 계약(situationTitle) 양쪽이 같은 판정을 공유한다.
  const usesIssueStoryTitle = contentMode === 'homefeed'
    && HOMEFEED_ISSUE_STORY_CATEGORIES.has(resolveCategory(categoryHint));

  if (contentMode === 'seo' || contentMode === 'homefeed' || contentMode === 'mate' || contentMode === 'business' || contentMode === 'custom') {
    // [2026-11-05] Own blog of a shop/contractor may speak as the operator (inside the memo); agency blogs may not.
    const bizIndustry = contentMode === 'business' ? resolveSourceBusinessIndustry(source) : null;
    const operatorVoice = contentMode === 'business'
      && (source as any).businessInfo?.blogOwner !== 'agency'
      && (bizIndustry === 'local' || bizIndustry === 'construction');
    finalContract = buildEvidenceAndIntentFinalContract(source, contentMode, { usesIssueStorySkeleton: usesIssueStoryTitle, operatorVoice });
    console.log(`[PromptBuilder] 근거·의도 최종 계약 적용: ${contentMode}, firstParty=${hasExplicitFirstPartyEvidence(source)}${usesIssueStoryTitle ? ', issueStory=true' : ''}`);
  }

  // [2026-07-31] 상황별 깊이 계약 — 전 모드 공통. AI 요약이 대체할 수 있는
  // 단순 정보 나열을 막고, 검색자의 구체 상황을 해결하는 글로 유도한다.
  // 근거 상태(직접 경험 메모 / 자료 있음 / 부족)에 따라 요구 디테일이 갈린다.
  const situationDepth = [
    usesIssueStoryTitle ? STORY_DEPTH : buildSituationDepthContract(source as any),
    contentMode === 'homefeed' ? currentStoryBrief(categoryHint, primaryKeyword) : '',
  ].filter(Boolean).join('\n');

  // [2026-07-31] 제목도 같은 기준으로 통일 — 공식 나열형을 버리고 상황·경험을 요구한다.
  // 모드별 제약(SEO 키워드 앞 배치 / 홈판 자유 문장 / 쇼핑 구매 갈림길)은 계약 안에서 갈린다.
  // 단, 홈판 이슈픽(연예·스포츠·경제 뉴스)은 제3자 사건이라 "내 상황·내 경험"이 성립하지
  // 않는다. 그쪽은 issue-story.prompt의 인용 훅 골격(실측 승자 패턴)이 제목을 가지므로
  // 계약을 얹지 않는다 — 두 계약이 붙으면 서로 무력화된다.
  // [2026-08-26 사장님 지시] 모드마다 제목이 이겨야 하는 판이 다르다.
  //   SEO·메이트 = 검색어 맞물림 / 홈판 = 후킹+상황 / 쇼핑 = 구매 축 조합 /
  //   업체 = 지역+업종 검색.
  //   예전엔 메이트·업체·custom 이 전부 'other'로 떨어져 "상황 하나를 담아라"는
  //   일반 문구만 받았다. 메이트는 검색 모드라 promptLoader 도 카테고리를 seo 로
  //   매핑하고 있어(promptLoader:201) 제목 계약만 어긋나 있었다.
  const situationTitleMode: SituationTitleMode =
    contentMode === 'seo' || contentMode === 'mate' ? 'seo'
      : contentMode === 'homefeed' ? 'homefeed'
        : contentMode === 'affiliate' ? 'affiliate'
          : contentMode === 'business' ? 'business'
            : 'other';
  const situationTitle = usesIssueStoryTitle
    ? ''
    : buildSituationTitleContract(situationTitleMode, source as any);

  // [2026-10-22] 구간형 요청사항 점검표 — 요청 원문은 수천 자 원본 앞에 묻히므로 끝에서 항목을 다시 보인다.
  const requestChecklist = buildRequestChecklistBlock(source.customPrompt);
  // [2026-11-03] 자유 문장 개인 프롬프트는 점검표가 비어 끝에 다시 안 보였다 — 원문을 근거 계약 바로 앞에 한 번 더.
  // [2026-11-25] A body length the user typed ("1500~2000자 이상") is stated once more, last, as a number.
  const customPromptReminder = [
    homefeedSearchBrief(contentMode, source.homefeedSeo),
    contentMode === 'homefeed' ? HOMEFEED_VOICE : '',
    buildHomefeedMemoData(source, contentMode),
    experienceVoice,
    appendRequestedLengthReminder(buildCustomPromptReminderBlock(source.customPrompt), source.customPrompt),
    usesIssueStoryTitle && resolveCategory(categoryHint) === 'entertainment' && useFullScenes(rawText, source.customPrompt)
      ? SCENE_REVIEW : '',
  ].filter(Boolean).join('\n\n');
  // The ending the person picked says nothing about facts, so it may follow the contract; it has to beat every older ending rule.
  const endingBlock = buildEndingFinalBlock(source.sentenceEnding);
  // This contract must be last so category and JSON-output rules cannot override evidence safety.
  return `${systemPrompt}\n\n${jsonOutputFormat}\n\n${situationDepth}${situationTitle ? `\n\n${situationTitle}` : ''}${requestChecklist ? `\n\n${requestChecklist}` : ''}${customPromptReminder ? `\n\n${customPromptReminder}` : ''}${finalContract ? `\n\n${finalContract}` : ''}${endingBlock ? `\n\n${endingBlock}` : ''}`.trim();
}

// ✅ [2026-02-11] 데드코드 제거 완료
// buildPrompt()의 인라인 템플릿(~2,900줄)은 AI API에 전달되지 않는 데드코드였음.
// 모든 모드에서 buildModeBasedPrompt()가 실제 시스템 프롬프트를 생성함.
// 이 함수는 하위 호환성을 위해 buildModeBasedPrompt()로 위임만 함.
function buildPrompt(
  source: ContentSource,
  minChars: number,
  metrics?: { searchVolume?: number; documentCount?: number }
): string {
  const contentMode = (source.contentMode || 'seo') as PromptMode;
  return buildModeBasedPrompt(source, contentMode, metrics, minChars);
}

// JSON 파싱 함수는 jsonParser.ts로 이동

// [Phase 7.4-r] official/latest guide claim sanitizer -> contentClaimSanitizer.ts
// [Phase 7.4-s] duplicate/similarity heuristics -> contentDuplicateHeuristics.ts
// [Phase 7.4-u] escape sequence cleanup -> contentEscapeCleanup.ts
// [Phase 7.4-v] exaggeration/prompt leak filter -> contentExaggerationFilter.ts

// [Phase 7.4-ae] structured response validation -> contentStructuredValidator.ts

/**
 * ✅ SEO 모드 전용 검증 및 보정 함수
 * - 제목 키워드 배치 검증
 * - 제목 길이 검증 (25~35자)
 * - 소제목 5개 이상 권장
 */
export function validateBusinessContent(content: StructuredContent, source: ContentSource): { hasCritical: boolean; violations: string[]; warnings: string[] } {
  if (source.contentMode !== 'business') return { hasCritical: false, violations: [], warnings: [] };

  const violations: string[] = [];
  const warnings: string[] = [];
  const bodyText = content.bodyPlain || '';
  const allText = `${content.selectedTitle || ''} ${bodyText} ${(content.headings || []).map((h: any) => `${h?.title || ''} ${h?.content || ''}`).join(' ')}`;

  console.log('[BusinessValidator] 🔍 업체 홍보 모드 검증 시작...');

  // 1. businessInfo 필드가 본문에 그대로 있는지 검증
  const info = source.businessInfo;
  if (info) {
    if (info.name) {
      const nameCount = (allText.match(new RegExp(info.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
      if (nameCount === 0) {
        violations.push(`업체명 "${info.name}"이 본문에 한 번도 없음 (필수 노출 누락)`);
      } else if (nameCount < 2) {
        warnings.push(`업체명 "${info.name}" 등장 ${nameCount}회 (권장 3~6회)`);
      } else if (nameCount > 8) {
        warnings.push(`업체명 "${info.name}" 등장 ${nameCount}회 (과다 반복 위험, 권장 3~6회)`);
      }
    }

    if (info.phone) {
      // 입력한 전화번호가 본문에 있는지
      if (!allText.includes(info.phone)) {
        violations.push(`전화번호 "${info.phone}"이 본문에 없음 — AI가 가짜 번호 생성 또는 누락`);
      }
      // 가짜 번호 패턴 감지 (입력값 외 다른 번호)
      const phonePatterns = allText.match(/(?:0\d{1,2}-?\d{3,4}-?\d{4}|01[0-9]-?\d{3,4}-?\d{4}|1[5-9]\d{2}-?\d{4})/g) || [];
      for (const found of phonePatterns) {
        const normalized = found.replace(/-/g, '');
        const inputNormalized = info.phone.replace(/-/g, '');
        if (normalized !== inputNormalized) {
          violations.push(`⛔ 가짜 전화번호 감지: "${found}" (입력값 "${info.phone}"과 다름)`);
        }
      }
    }

    if (info.kakao && !allText.includes(info.kakao)) {
      warnings.push(`카카오톡 "${info.kakao}"가 본문에 없음`);
    }

    if (info.address && !allText.includes(info.address.split(' ')[0])) {
      warnings.push(`주소 일부가 본문에 없음`);
    }

    // 전국구 vs 지역구 일치 검증
    if (info.serviceArea === 'regional' && info.region) {
      const firstRegion = info.region.split(/[,/\s]+/)[0];
      if (firstRegion && !allText.includes(firstRegion)) {
        violations.push(`지역명 "${firstRegion}"이 본문/제목에 없음 (지역구 모드 필수)`);
      }
    }
    if (info.serviceArea === 'nationwide') {
      // 다른 지역명 임의 추가 감지 (강남/송파 등 특정 지역)
      const suspiciousRegions = ['강남', '송파', '서초', '잠실', '명동', '홍대', '이태원'];
      const found = suspiciousRegions.filter(r => allText.includes(r));
      if (found.length > 0) {
        warnings.push(`전국구인데 특정 지역명 발견: ${found.join(', ')}`);
      }
    }

    const trustedBusinessText = [
      source.rawText || '',
      info.name || '',
      info.phone || '',
      info.kakao || '',
      info.address || '',
      info.hours || '',
      info.region || '',
      info.extra || '',
      info.faq || '',
      info.price || '',
      info.noCall || '',
      info.checkFirst || '',
      info.aftercare || '',
    ].join(' ');
    const businessStats = allText.match(/\d[\d,]*(?:\.\d+)?\s*(?:건|개|년|개월|평|만원|원|시간|일|회|%|퍼센트|점)/g) || [];
    const unsupportedStats = Array.from(new Set(businessStats))
      .filter(stat => !trustedBusinessText.includes(stat.trim()))
      .slice(0, 5);
    if (unsupportedStats.length > 0) {
      warnings.push(`입력 근거 없는 수치 표현 감지: ${unsupportedStats.join(', ')} — 실제 입력값이 아니면 삭제/완화 필요`);
    }
  }

  // 2. 소제목 5~7개 검증
  const headingCount = Array.isArray(content.headings) ? content.headings.length : 0;
  if (headingCount < 5) {
    violations.push(`소제목 ${headingCount}개 (필수 5~7개)`);
  } else if (headingCount > 7) {
    warnings.push(`소제목 ${headingCount}개 (권장 5~7개)`);
  }

  // 3. 마지막 소제목이 "문의/연락처" 안내인지 검증
  if (Array.isArray(content.headings) && content.headings.length > 0) {
    const lastHeading = content.headings[content.headings.length - 1];
    const lastTitle = String(lastHeading?.title || '');
    const ctaKeywords = ['문의', '견적', '상담', '연락', '예약', '안내', '신청'];
    if (!ctaKeywords.some(kw => lastTitle.includes(kw))) {
      warnings.push(`마지막 소제목이 CTA 안내 아님: "${lastTitle}" (필수: 문의/견적/상담/연락처 키워드)`);
    }
  }

  // 4. 광고법 단정 표현 감지
  const bannedTerms = [
    { term: '100% 보장', regex: /100\s*%\s*보장/g },
    { term: '100% 만족', regex: /100\s*%\s*만족/g },
    { term: '최저가', regex: /최저가/g },
    { term: '업계 1위', regex: /업계\s*1위/g },
    { term: '국내 1위', regex: /국내\s*1위/g },
    { term: '최고의', regex: /최고의/g },
  ];
  for (const { term, regex } of bannedTerms) {
    if (regex.test(allText)) {
      violations.push(`⛔ 광고법 위반 표현 감지: "${term}"`);
    }
  }

  // 결과 로깅
  if (violations.length > 0) {
    console.error(`[BusinessValidator] ❌ Critical 위반 ${violations.length}개:`, violations);
  }
  if (warnings.length > 0) {
    console.warn(`[BusinessValidator] ⚠️ 경고 ${warnings.length}개:`, warnings);
  }
  if (violations.length === 0 && warnings.length === 0) {
    console.log('[BusinessValidator] ✅ 모든 검증 통과');
  }

  // quality 객체에 저장
  if (!content.quality) {
    content.quality = {
      aiDetectionRisk: 'low',
      legalRisk: (violations.length > 0 ? 'danger' : (warnings.length > 0 ? 'caution' : 'safe')) as LegalRiskLevel,
      seoScore: 70,
      originalityScore: 70,
      readabilityScore: 70,
      warnings: [],
    };
  }
  content.quality.warnings = [
    ...(content.quality.warnings || []),
    ...violations.map(v => `BusinessValidator: ${v}`),
    ...warnings.map(w => `BusinessValidator: ${w}`),
  ];

  return { hasCritical: violations.length > 0, violations, warnings };
}

export function enforceContentQualityV3BusinessGuard(
  content: Readonly<StructuredContent>,
  source: ContentSource,
): StructuredContent {
  return enforceSharedContentQualityV3BusinessGuard(content, source);
}

/**
 * ⚡ 목표 글자수에 따라 동적 타임아웃 계산
 * - 배포 환경 안정성: 네트워크 환경이 다양하므로 충분한 시간 제공
 * - 첫 연결 지연 고려: DNS 해석, TLS 핸드쉐이크 등
 * - 사양과 무관: AI 처리는 서버에서 수행됨
 */
function getTimeoutMs(minChars: number, retryAttempt: number = 0, promptChars: number = 0): number {
  return getContentProviderTimeoutMs(minChars, retryAttempt, promptChars);
}

const GEMINI_CACHE_CREATE_TIMEOUT_MS = 10_000;

function withGeminiTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return withProviderTimeout(promise, timeoutMs, label);
}

const geminiRequestGate = new ProviderRequestGate({ sleep: sleepWithAbort });
export const GEMINI_RATE_LIMIT_MIN_WAIT_MS = 75_000;
export const GEMINI_RATE_LIMIT_MAX_SINGLE_WAIT_MS = 180_000;

function getGeminiMinIntervalMs(config: any): number {
  const envValue = readOptionalNonNegativeMsEnv('GEMINI_MIN_INTERVAL_MS');
  if (envValue !== undefined) return envValue;
  return config?.geminiPlanType === 'paid' ? 8000 : 10_000;
}

export function getGeminiRateLimitPatienceMs(config: any): number {
  const envValue = readOptionalNonNegativeMsEnv('GEMINI_RATE_LIMIT_PATIENCE_MS');
  if (envValue !== undefined) return envValue;
  return config?.geminiPlanType === 'paid' ? 12 * 60 * 1000 : 5 * 60 * 1000;
}

async function throttleGeminiRequest(modelName: string, config: any, signal?: AbortSignal): Promise<void> {
  const minIntervalMs = getGeminiMinIntervalMs(config);
  if (minIntervalMs <= 0) return;

  const key = `Gemini:${config?.geminiPlanType || 'auto'}:${modelName}`;
  await geminiRequestGate.throttle(
    key,
    minIntervalMs,
    signal,
    (waitMs) => `[GeminiThrottle] ${modelName} RPM 보호 — ${Math.round(waitMs / 1000)}초 대기`,
  );
}

function recordGeminiRateLimitBackoff(modelName: string, config: any, waitMs: number): void {
  const key = `Gemini:${config?.geminiPlanType || 'auto'}:${modelName}`;
  geminiRequestGate.recordBackoff(key, waitMs);
}

export function getGeminiRateLimitWaitMs(error: unknown, fallbackMs: number): number {
  const raw = `${normalizeErrorMessage(error)}\n${safeStringifyError(error)}`;
  const patterns = [
    /retry\s+in\s+([\d.]+)\s*(ms|s|m)?/i,
    /retryDelay["'\s:]+([\d.]+)\s*(ms|s|m)?/i,
    /"retryDelay"\s*:\s*"([\d.]+)\s*(ms|s|m)?"/i,
  ];
  const waits: number[] = [];

  for (const pattern of patterns) {
    const match = raw.match(pattern);
    if (!match) continue;
    const value = Number(match[1]);
    if (!Number.isFinite(value) || value < 0) continue;
    const unit = (match[2] || 's').toLowerCase();
    const ms = unit === 'm' ? value * 60_000 : unit === 'ms' ? value : value * 1000;
    waits.push(Math.round(ms + 1000));
  }

  const retrySeconds = raw.match(/retryDelay[\s\S]{0,120}?seconds["'\s:]+([\d.]+)/i)
    || raw.match(/RetryInfo[\s\S]{0,160}?seconds["'\s:]+([\d.]+)/i);
  if (retrySeconds) {
    const seconds = Number(retrySeconds[1]);
    if (Number.isFinite(seconds) && seconds >= 0) waits.push(Math.round(seconds * 1000 + 1000));
  }

  const headerWait = getProviderRateLimitWaitMs(error, fallbackMs, ['retry-after']);
  waits.push(headerWait);

  const waitMs = Math.max(
    GEMINI_RATE_LIMIT_MIN_WAIT_MS,
    fallbackMs,
    ...waits.filter((value) => Number.isFinite(value) && value > 0),
  );
  return Math.min(waitMs, GEMINI_RATE_LIMIT_MAX_SINGLE_WAIT_MS);
}

const providerRequestGates = new ProviderRequestGate({ sleep: sleepWithAbort });

async function throttleProviderRequest(provider: string, modelName: string, minIntervalMs: number, signal?: AbortSignal): Promise<void> {
  if (minIntervalMs <= 0) return;
  const key = `${provider}:${modelName}`;
  await providerRequestGates.throttle(
    key,
    minIntervalMs,
    signal,
    (waitMs) => `[${provider}Throttle] ${modelName} RPM 보호 — ${Math.round(waitMs / 1000)}초 대기`,
  );
}

function recordProviderRateLimitBackoff(provider: string, modelName: string, waitMs: number): void {
  const key = `${provider}:${modelName}`;
  providerRequestGates.recordBackoff(key, waitMs);
}

function getClaudeMinIntervalMs(modelName: string): number {
  const lower = modelName.toLowerCase();
  const fallback = lower.includes('opus') ? 10_000 : lower.includes('sonnet') ? 8_000 : 5_000;
  return readNonNegativeMsEnv('CLAUDE_MIN_INTERVAL_MS', fallback);
}

function getClaudeRateLimitPatienceMs(): number {
  return readNonNegativeMsEnv('CLAUDE_RATE_LIMIT_PATIENCE_MS', 5 * 60_000, 60_000);
}

function getClaudeRateLimitWaitMs(error: unknown, fallbackMs: number): number {
  return getProviderRateLimitWaitMs(error, fallbackMs, [
    'retry-after',
    'anthropic-ratelimit-requests-reset',
    'anthropic-ratelimit-tokens-reset',
    'anthropic-ratelimit-input-tokens-reset',
    'anthropic-ratelimit-output-tokens-reset',
  ]);
}

function getPerplexityMinIntervalMs(modelName: string): number {
  const lower = modelName.toLowerCase();
  const fallback = lower.includes('deep-research') ? 12_000 : 2_000;
  return readNonNegativeMsEnv('PERPLEXITY_MIN_INTERVAL_MS', fallback);
}

function getPerplexityRateLimitPatienceMs(): number {
  return readNonNegativeMsEnv('PERPLEXITY_RATE_LIMIT_PATIENCE_MS', 5 * 60_000, 60_000);
}

function getPerplexityRateLimitWaitMs(error: unknown, fallbackMs: number): number {
  return getProviderRateLimitWaitMs(error, fallbackMs, ['retry-after', 'x-ratelimit-reset-requests', 'x-ratelimit-reset-tokens']);
}

// ✅ [v1.4.6] Gemini Context Caching — 정적 시스템 프롬프트를 캐시하여 입력 토큰 비용 75% 절감
// 캐시 키: SHA-256(systemText + modelName) → 동일 system 프롬프트 + 동일 모델이면 재사용
// 캐시 TTL: 1시간 (Google 권장값)
// 최소 토큰: Flash 4096, Pro 2048 (그 이상이어야 캐시 가능)
const GEMINI_CACHE_TTL = 3600; // 1시간
const GEMINI_CACHE_MIN_TOKENS = { flash: 4096, pro: 2048 };

/**
 * ✅ [v1.4.77] API 키별 캐시 지원 자동 감지
 * - 캐시 생성/사용 실패한 키는 세션 동안 캐시 스킵
 * - 무료 티어(캐시 미지원)는 한 번 실패 후 영구 일반 호출
 * - 유료 티어(캐시 지원)는 정상 75% 절감 혜택
 * - 앱 재시작 시 리셋되어 다시 시도 (플랜 업그레이드 자동 감지)
 */
/**
 * 캐시 정리 (만료된 항목 제거)
 */
function cleanExpiredCaches(): void {
  for (const entry of pruneExpiredGeminiPromptCaches()) {
    console.log(`[GeminiCache] 만료 캐시 제거: ${entry.cacheName}`);
  }
}

async function callGemini(
  prompt: string,
  temperature: number = 0.9,
  minChars: number = 2000,
  options: {
    useGrounding?: boolean;
    signal?: AbortSignal;
    modelOverride?: string;
    schema?: Record<string, unknown>;
    useModelDefaultSampling?: boolean;
    executionPolicy?: ContentQualityV3StrictSingleCallPolicy;
    submissionMode?: GenerationSubmissionMode;
  } = {},
): Promise<string> {
  const timeoutMs = getTimeoutMs(minChars, 0, prompt.length);
  const strictSingleCall =
    options.executionPolicy === CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY;
  const singleSubmission = strictSingleCall
    || !shouldAllowAutomaticProviderRetry(options.submissionMode);
  const strictRequestEnvelope = strictSingleCall
    ? createContentQualityV3GeminiRequestEnvelope(prompt)
    : undefined;

  // ✅ 설정 로드
  let config: any = null;
  try {
    const { loadConfig, applyConfigToEnv } = await import('./configManager.js');
    config = await loadConfig();
    if (!strictSingleCall) applyConfigToEnv(config);
  } catch (e) {
    console.warn('[ContentGenerator] Config 로드 실패:', e);
  }

  // ✅ [v1.4.50] Safety Lock — 유료 플랜 사용자의 예산 초과 방지
  // 무료 플랜은 Google이 자동 차단하므로 Safety Lock 불필요 (무료는 한도만 체크)
  // 유료 플랜은 카드 자동 청구되므로 앱에서 직접 차단해야 함
  await enforceGeminiBudgetSafety(config, {
    flushUsage: async () => {
      const { flushGeminiUsage } = await import('./gemini.js');
      await flushGeminiUsage();
    },
    getUsageSnapshot: async () => {
      const { getGeminiUsageSnapshot } = await import('./gemini.js');
      return getGeminiUsageSnapshot();
    },
    warn: console.warn,
    error: console.error,
  });

  // ✅ [2026-03-16] promptSplitter 모듈로 system/user 분리
  // 기존 37줄 하드코딩 systemInstructionText 제거 → .prompt 파일의 규칙이 그대로 system으로 전달
  // ✅ [v1.4.51] geminiUserText/temperature를 mutable로 — 빈 응답 회복 시 프롬프트 증강
  const { system: geminiSystemText, user: geminiUserTextOriginal } = strictRequestEnvelope
    ? { system: strictRequestEnvelope.systemText, user: strictRequestEnvelope.userText }
    : splitPromptByMarker(prompt);
  let geminiUserText = geminiUserTextOriginal;
  let activeTemperature = temperature;
  let promptAugmentationCount = 0;
  const MAX_PROMPT_AUGMENTATIONS = strictSingleCall ? 0 : 2;
  // [2026-09-22] MAX_TOKENS on a non-empty response: one retry with a raised output budget.
  let truncationRetryUsed = false;
  let maxOutputTokensOverride: number | undefined;

  // 1. API 키 로드 — 다중 키 로테이션 지원
  const configGeminiKey = config?.geminiApiKey?.trim() || '';
  const envGeminiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (isMaskedSecretValue(configGeminiKey) && !envGeminiKey) {
    throw new Error('Gemini API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 Gemini 실제 API 키를 다시 입력해주세요.');
  }
  const primaryApiKey = (!isMaskedSecretValue(configGeminiKey) ? configGeminiKey : '') || (!isMaskedSecretValue(envGeminiKey) ? envGeminiKey : '');
  if (!primaryApiKey && (isMaskedSecretValue(configGeminiKey) || isMaskedSecretValue(envGeminiKey))) {
    throw new Error('Gemini API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 Gemini 실제 API 키를 다시 입력해주세요.');
  }
  const rawExtraKeys = Array.isArray(config?.geminiApiKeys) ? config.geminiApiKeys : [];
  const maskedExtraKeyCount = rawExtraKeys.filter((k: string) => isMaskedSecretValue(k)).length;
  if (maskedExtraKeyCount > 0) {
    console.warn(`[Gemini] 마스킹된 보조 API 키 ${maskedExtraKeyCount}개는 호출에서 제외합니다.`);
  }
  const extraKeys: string[] = rawExtraKeys
    .map((k: string) => k.trim())
    .filter((k: string) => k && !isMaskedSecretValue(k));
  const keyPlan = singleSubmission
    ? Object.freeze({
      keys: Object.freeze(primaryApiKey ? [primaryApiKey] : []),
      freeQuotaFirst: false,
    })
    : buildGeminiKeyExecutionPlan({
      primaryApiKey,
      extraApiKeys: extraKeys,
      planType: config?.geminiPlanType,
      useFreeQuotaBeforePaid: config?.geminiUseFreeQuotaBeforePaid,
    });
  const allApiKeys = keyPlan.keys;
  if (allApiKeys.length === 0) throw new Error('Gemini API 키가 설정되지 않았습니다.');
  let currentKeyIdx = 0;
  const getNextKey = (): string | null => {
    currentKeyIdx++;
    return currentKeyIdx < allApiKeys.length ? allApiKeys[currentKeyIdx] : null;
  };
  let trimmedKey = allApiKeys[0];

  if (allApiKeys.length > 1) {
    console.log(`[Gemini] 🔑 API 키 ${allApiKeys.length}개 로테이션 준비 완료${keyPlan.freeQuotaFirst ? ' (무료 키 풀 우선)' : ''}`);
  }

  // 2. 모델 설정 — 사용자가 선택한 모델만 사용 (다른 모델로 몰래 전환 금지)
  const effectiveModelOverride = strictRequestEnvelope?.model ?? options.modelOverride;
  const geminiModelConfig = effectiveModelOverride
    ? { ...config, primaryGeminiTextModel: effectiveModelOverride }
    : config;
  const { primaryModel, isPro } = buildGeminiModelChain(geminiModelConfig as any);
  const modelsToTry = [primaryModel];
  const geminiPlanLabel = config?.geminiPlanType === 'paid'
    ? '유료'
    : config?.geminiPlanType === 'free'
      ? '무료'
      : '자동';
  const isPaidPlan = config?.geminiPlanType === 'paid';
  console.log(`[Gemini] 모델: ${primaryModel} (플랜: ${geminiPlanLabel})`);

  let lastError: Error | null = null;
  // ✅ [v1.4.64] 재시도 3회로 축소 — 실패 확정까지 4분→1분 이하
  const perModelMaxRetries = singleSubmission ? 1 : 3;
  const geminiRateLimitPatienceMs = getGeminiRateLimitPatienceMs(config);
  let geminiRateLimitWaitedMs = 0;
  let providerCallCount = 0;

  for (let i = 0; i < modelsToTry.length; i++) {
    const modelName = modelsToTry[i];
    let modelRetryCount = 0;
    let geminiRateLimitRetryCount = 0;
    // 사용자가 선택한 모델만 사용 (폴백 전환 없음)

    while (modelRetryCount < perModelMaxRetries) {
      try {
        const { GoogleGenerativeAI } = await import('@google/generative-ai');
        const client = new GoogleGenerativeAI(trimmedKey);

        // ✅ [v1.4.6] Gemini Context Caching — 시스템 프롬프트 재사용으로 75% 절감
        // 캐시 가능 조건: system 프롬프트가 충분히 큼 (Flash 4096 토큰, Pro 2048 토큰)
        // 1토큰 ≈ 4자 한국어 기준 → Flash 16,384자, Pro 8,192자
        // ✅ [2026-06-06] 캐시는 기본 OFF.
        //    cacheManager.create가 본문 생성 전 Gemini API 1회를 추가로 사용하므로
        //    Tier 1/RPM 낮은 프로젝트에서는 "버튼 1회"가 "API 2회"가 되어 429가 쉽게 난다.
        //    비용 절감이 필요한 고한도 프로젝트만 ENV GEMINI_CACHE_ENABLED=1로 명시 opt-in.
        const cacheEligibility = singleSubmission
          ? { enabled: false, minCacheChars: 0, reason: 'env-disabled' as const }
          : resolveGeminiPromptCacheEligibility({
            modelName,
            systemTextLength: geminiSystemText.length,
            isKeySupported: isGeminiCacheSupportedForKey(trimmedKey),
            cacheEnabledEnv: process.env.GEMINI_CACHE_ENABLED,
            cacheDisabledEnv: process.env.GEMINI_CACHE_DISABLED,
          });
        const cacheEnabled = !singleSubmission && cacheEligibility.enabled;
        let cachedContentName: string | undefined;

        if (cacheEnabled) {
          cleanExpiredCaches();
          const cacheKey = getGeminiPromptCacheKey(geminiSystemText, modelName);
          const existingCache = getCachedGeminiPrompt(cacheKey);

          if (existingCache) {
            // 캐시 히트 — 75% 절감
            cachedContentName = existingCache.cacheName;
            console.log(`[GeminiCache] ✅ 히트: ${cachedContentName.substring(0, 30)}... (system ${geminiSystemText.length}자, 75% 절감)`);
          } else {
            // 캐시 미스 — 새로 생성
            try {
              const { GoogleAICacheManager } = await import('@google/generative-ai/server' as any);
              const cacheManager = new GoogleAICacheManager(trimmedKey);
              const newCache = await withGeminiTimeout<any>(
                cacheManager.create({
                  model: `models/${modelName}`,
                  systemInstruction: { role: 'system', parts: [{ text: geminiSystemText }] },
                  contents: [{ role: 'user', parts: [{ text: '준비 완료' }] }],
                  ttlSeconds: GEMINI_CACHE_TTL,
                }),
                GEMINI_CACHE_CREATE_TIMEOUT_MS,
                `Gemini cache create timeout (${GEMINI_CACHE_CREATE_TIMEOUT_MS / 1000}s)`,
              );
              cachedContentName = newCache.name;
              if (cachedContentName) {
                setCachedGeminiPrompt(cacheKey, {
                  cacheName: cachedContentName,
                  modelName,
                  createdAt: Date.now(),
                  ttlSeconds: GEMINI_CACHE_TTL,
                });
                console.log(`[GeminiCache] 🆕 생성: ${cachedContentName.substring(0, 30)}... (다음 호출부터 75% 절감)`);
              }
            } catch (cacheErr: any) {
              const errMsg = cacheErr?.message || '';
              console.warn(`[GeminiCache] ⚠️ 캐시 생성 실패 (정상 호출로 폴백): ${errMsg.substring(0, 100)}`);
              cachedContentName = undefined;
              // ✅ [v1.4.77] 무료 티어 / 캐시 미지원 키 자동 학습
              // 403 Forbidden, 400 Bad Request, "caching is not supported" 등 구조적 실패는 영구 기록
              const isStructural = isStructuralGeminiCacheError(errMsg);
              if (isStructural) {
                markGeminiCacheUnsupported(trimmedKey, errMsg.substring(0, 60));
              }
            }
          }
        }

        // 모델 인스턴스 생성 (캐시 사용 여부에 따라 분기)
        const model = cachedContentName
          ? client.getGenerativeModelFromCachedContent({
              model: modelName,
              name: cachedContentName,
            } as any)
          : client.getGenerativeModel({ model: modelName });

        console.log(`[Gemini] 시도 중: ${modelName} (시도 ${modelRetryCount + 1}/${perModelMaxRetries})${cachedContentName ? ' [캐시 사용 ✅]' : ''}`);
        // ✅ [v1.4.3] Search Grounding 스마트 적용 — 본문 생성만 ON, 패치는 OFF
        // ✅ [v2.10.336] 원문 모드(크롤링 원문이 프롬프트에 포함, user > 500자)는 그라운딩 OFF.
        //   Perplexity 경로(v2.10.171, line 5672~)와 동일 정책 — Gemini 경로만 누락돼 있었음.
        //   원문 모드에서 그라운딩이 켜져 있으면, 프롬프트의 크롤링 원문 + 검색으로 가져온
        //   같은 기사를 Gemini가 이중으로 받아 거의 그대로 재현 → RECITATION → 빈 응답(0건).
        //   원문 자체가 fact source이므로 그라운딩을 꺼도 환상(hallucination)이 생기지 않는다.
        // [2026-08-04] 본문 생성 경로의 그라운딩을 완전히 제거한다 (사용자 지시:
        // "자동으로 하는 구간은 전부 다 끊어줘. 글 5개만 써도 10000원 가까이 나온다").
        //
        // 이전에는 옵트인 게이트(isGroundingExplicitlyEnabled)를 통과하면 켜졌는데,
        // 그 게이트의 두 조건이 모두 "한 번 설정하면 이후 모든 글에 자동 적용"이었다:
        //   - enableSearchGrounding: UI 토글조차 없는 레거시 필드. 설정 파일에 true가
        //     남아 있으면 사용자가 끌 방법 없이 글마다 과금됐다.
        //   - factCheckEngine === 'gemini-grounding': 팩트체크용 선택인데 본문 생성까지
        //     끌고 들어와, 팩트체크 1회 의도가 생성 호출 수만큼 과금으로 번졌다.
        // 본문 1편은 재시도·자기비평·패치로 여러 번 호출되므로 글당 ₩50이 아니라 그
        // 배수로 나간다. 그라운딩이 필요하면 팩트체크 기능에서 그때 실행한다.
        const useGrounding = false;
        console.log(`[Gemini] ${describeGroundingDecision(false)}`);

        const resultCacheAllowed = !singleSubmission && minChars < 1000;
        const resultCacheKey = resultCacheAllowed ? getGeminiResultCacheKey({
          modelName,
          systemText: geminiSystemText,
          userText: geminiUserText,
          temperature: activeTemperature,
          useGrounding,
        }) : '';
        const cachedResult = resultCacheAllowed ? getCachedGeminiResult(resultCacheKey) : undefined;
        if (cachedResult) {
          console.log(`[GeminiResultCache] ✅ 동일 프롬프트 캐시 히트 (${modelName}, ${useGrounding ? 'grounded' : 'plain'}) — API 호출 생략`);
          return cachedResult;
        }

        // 캐시 사용 시 systemInstruction 중복 금지 (캐시에 이미 포함)
        const requestConfig: any = strictRequestEnvelope
          ? createContentQualityV3GeminiSdkRequest(strictRequestEnvelope)
          : {
          contents: [{ role: 'user', parts: [{ text: geminiUserText }] }],
          ...(!cachedContentName && geminiSystemText
            ? { systemInstruction: { role: 'system', parts: [{ text: geminiSystemText }] } }
            : {}),
          generationConfig: buildGeminiGenerationConfig({
            activeTemperature,
            modelName,
            isPro,
            schema: options.schema,
            useModelDefaultSampling: options.useModelDefaultSampling,
            maxOutputTokensOverride,
          }) as any,
          // ✅ [v1.4.51] 3) safetySettings BLOCK_NONE — SAFETY false positive 박멸
          // 한국어 블로그(의료/금융/법률/관계) 키워드가 기본 BLOCK_MEDIUM_AND_ABOVE에 자주 걸림
          // BLOCK_NONE으로 설정해도 Google이 강제 차단하는 최상위 콘텐츠는 여전히 막힘 → 안전
          // 4개 카테고리 모두 명시적으로 비활성화
          safetySettings: [
            { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
            { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
          ],
        };
        // ✅ [v1.4.34 FIX] URL 모드 손님 PC 호출 실패 우회
        // 기존: URL 모드(grounding OFF)는 responseMimeType: 'application/json' 활성화
        //       → 일부 손님 PC에서 SDK fetch 단계 실패 (body 형태/크기/JSON 모드 조합)
        //       → 키워드 모드(grounding ON)는 동일 손님 PC에서 정상 작동
        // 변경: URL 모드도 grounding ON으로 통일 — 키워드 모드와 동일 request 형태
        //       응답 cleaner(6571~6580)가 이미 markdown 코드블록 + { } 추출 처리하므로
        //       JSON 모드 없어도 응답 파싱 안전
        // 비용: +$0.035/글 (grounding) — 손님 사고 해결 가치가 더 큼
        if (useGrounding) {
          requestConfig.tools = [{ googleSearch: {} }];
        } else {
          // [v2.10.172] grounding OFF 경로 — 호출자가 명시적으로 options.useGrounding=false로 지정한 경우만 진입
          //   (제목 생성 등 짧은 보조 호출). 본문 생성은 callSite에서 항상 useGrounding 미설정(=ON).
          //   사용자가 environment 설정에서 enableSearchGrounding=false로 끈 경우에도 여기 진입.
          // requestConfig.tools 미설정 (기본 OFF)
        }
        // ✅ [v1.4.77] 캐시 사용 호출 실패 시 즉시 일반 호출로 투명 폴백
        //    4/18 장애 원인: getGenerativeModelFromCachedContent 경로가 일부 환경에서 실패
        //    해결: 캐시 호출 실패 감지 → 해당 API 키를 캐시 미지원으로 기록 → 일반 모델로 즉시 재시도
        //    효과: 무료/유료 구분 없이 모든 사용자가 안전하게 생성됨
        const invokeStream = async (): Promise<any> => {
          return await invokeGeminiStreamWithCacheFallback({
            modelName,
            apiKey: trimmedKey,
            systemText: geminiSystemText,
            cachedContentName,
            requestConfig,
            activeModel: model,
            getPlainModel: () => client.getGenerativeModel({ model: modelName }),
            markUnsupported: markGeminiCacheUnsupported,
            deletePromptCache: deleteCachedGeminiPrompt,
            warn: console.warn,
          });
        };
        // ✅ [2026-01-28 FIX] 첫 응답 타임아웃 60초로 증가 (유료 API 안정성)
        // [2026-09-03 실측] gemini-3.5-flash 는 생각(thinking) 이 끝나야 첫 청크가 온다 — 53~55초 걸린 두 번은 통과, 세 번째는
        //   60초를 넘겨 "연결 타임아웃" 으로 죽었다. 3.x 모델은 첫 응답을 120초까지 기다린다(전체 스트림 상한 3분은 그대로).
        const firstResponseTimeoutMs = Math.min(timeoutMs, /gemini-(?:3\.\d|4-argon)/i.test(modelName) ? 120_000 : 60_000);

        console.log(`[Gemini] 🚀 ${modelName} 호출 (Search Grounding: ${useGrounding ? 'ON +$0.035' : 'OFF (비용 절감)'})${cachedContentName ? ' [캐시 시도 ✅]' : ''}`);
        await throttleGeminiRequest(modelName, config, options.signal);
        if (
          strictSingleCall
          && providerCallCount >= CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY.maxProviderCalls
        ) {
          throw new Error('[content-quality-v3] provider_call_budget_exhausted');
        }
        providerCallCount += 1;
        const streamPromise = invokeStream();
        const streamResult = await withProviderTimeout(
          streamPromise,
          firstResponseTimeoutMs,
          `⏱️ 연결 타임아웃 (${Math.round(firstResponseTimeoutMs / 1000)}초)`,
          options.signal,
        );
        let text = '';

        // ✅ [v2.10.29] 스트림 전체 수신 타임아웃 (3분) + signal abort 시 즉시 break
        //   Google generative-ai SDK가 signal 미지원이므로 for-await 안에서 직접 체크.
        const recvPromise = (async () => {
          for await (const chunk of streamResult.stream) {
            if (options.signal?.aborted) break; // 사용자 취소 즉시 루프 종료
            text += chunk.text();
          }
        })();

        const receiveTimeoutMs = Math.min(Math.max(timeoutMs, 90_000), 180_000);
        await withProviderTimeout(
          recvPromise,
          receiveTimeoutMs,
          `⏱️ 생성 시간 초과(${Math.round(receiveTimeoutMs / 1000)}초)`,
          options.signal,
        );
        throwIfContentGenerationAborted(options.signal);

        if (text && text.trim()) {
          console.log(`✅ [Gemini] 응답 수신 완료 (모델: ${modelName}, 길이: ${text.length})`);

          // ✅ [2026-03-19] 사용량 추적 (스트리밍 완료 후 aggregated response에서 추출)
          // ✅ [v1.4.50] thinking 토큰 반영 — Gemini 2.5는 thoughtsTokenCount가 별도 집계됨
          //    이전: promptTokenCount + candidatesTokenCount (실측 대비 ~60% 과소 집계)
          //    수정: totalTokenCount - promptTokenCount (output + thinking 모두 포함)
          //    실측: thinking 토큰이 output의 20배까지 나와서 앱 추정이 실제의 40%밖에 안 됐음
          // [2026-09-22 audit P0] finishReason is inspected on NON-empty text too — a body cut at
          //   MAX_TOKENS used to be returned as success and repaired into a short/partial article.
          let nonEmptyFinishReason = '';
          let nonEmptyOutputTokens = 0;
          try {
            const aggResponse = await waitForGeminiUsageMetadata(streamResult);
            nonEmptyFinishReason = String((aggResponse as any)?.candidates?.[0]?.finishReason || '');
            const usageMeta = (aggResponse as any)?.usageMetadata;
            nonEmptyOutputTokens = Number(usageMeta?.candidatesTokenCount || 0);
            if (usageMeta) {
              const promptTokens = usageMeta.promptTokenCount || 0;
              const totalTokens = usageMeta.totalTokenCount || 0;
              // output = total - prompt (thinking/reasoning 토큰 포함)
              const effectiveOutput = totalTokens > promptTokens
                ? totalTokens - promptTokens
                : (usageMeta.candidatesTokenCount || 0);
              trackApiUsage('gemini', {
                inputTokens: promptTokens,
                outputTokens: effectiveOutput,
                model: modelName,
              });
            }
          } catch { /* usage 추출 실패는 무시 — 생성 성공이 우선 */ }

          if (isTruncatedFinishReason('gemini', nonEmptyFinishReason)) {
            withActiveRun((run) => run.updateMeta({ outputTruncated: true }));
            throw new OutputTruncatedError('gemini', modelName, nonEmptyFinishReason, text, nonEmptyOutputTokens);
          }

          // 1. 인코딩 보정
          text = fixUtf8Encoding(text);

          // 2. JSON 정리 및 추출
          let cleaned = text.trim();
          if (cleaned.startsWith('```')) {
            cleaned = cleaned.replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/\s*```$/g, '');
          }
          const start = cleaned.indexOf('{');
          const end = cleaned.lastIndexOf('}');
          if (start !== -1 && end !== -1 && end > start) {
            cleaned = cleaned.substring(start, end + 1);
          }

          if (resultCacheAllowed) setCachedGeminiResult(resultCacheKey, cleaned);
          withActiveRun((run) => {
            run.recordModel(minChars < 1000 ? 'side(gemini)' : 'body', 'gemini', modelName);
            if (minChars >= 1000) run.writeModelOutput(text, { stage: 'body', provider: 'gemini', model: modelName, finishReason: nonEmptyFinishReason || 'STOP' });
          });
          return cleaned;
        }
        // ✅ [v1.4.51] 빈 응답을 GeminiEmptyResponseError로 throw — finishReason별 대응
        let finishReason = 'UNKNOWN';
        let promptT = 0, thinkingT = 0, candT = 0;
        try {
          const aggResp = await waitForGeminiUsageMetadata(streamResult);
          finishReason = aggResp?.candidates?.[0]?.finishReason || 'UNKNOWN';
          const usage = (aggResp as any).usageMetadata || {};
          promptT = usage.promptTokenCount || 0;
          const totalT = usage.totalTokenCount || 0;
          candT = usage.candidatesTokenCount || 0;
          thinkingT = Math.max(0, totalT - promptT - candT);
        } catch { /* 진단 실패는 무시 — finishReason=UNKNOWN으로 진행 */ }

        const emptyMsg = `응답 비어있음 (finishReason=${finishReason}, in=${promptT}, think=${thinkingT}, out=${candT})`;
        console.error(`[Gemini] ❌ ${emptyMsg}`);
        throw new GeminiEmptyResponseError(emptyMsg, finishReason, promptT, thinkingT, candT);

      } catch (error) {
        // ✅ [v1.4.50] Safety Lock 에러는 재시도/폴백 금지 — 즉시 상위로 전파
        if (error instanceof BudgetExceededError) throw error;
        // [2026-09-22] Truncated output: raise the budget once (paid retry gate applies), never
        //   "repair" the half JSON into a success. Second truncation propagates as OUTPUT_TRUNCATED.
        if (error instanceof OutputTruncatedError) {
          if (!truncationRetryUsed && allowPaidEmptyResponseRetry) {
            truncationRetryUsed = true;
            const current = resolveGeminiMaxOutputTokens({ modelName, isPro, maxOutputTokensOverride });
            maxOutputTokensOverride = raisedOutputBudget(current, GEMINI_MAX_OUTPUT_TOKENS);
            console.warn(`[Gemini] ✂️ OUTPUT_TRUNCATED (${error.finishReason}, ${error.partialText.length}자) → maxOutputTokens ${current} → ${maxOutputTokensOverride} 로 1회 재호출`);
            continue;
          }
          console.error(`[Gemini] ❌ OUTPUT_TRUNCATED — 잘린 응답을 성공으로 처리하지 않습니다 (${error.message})`);
          throw error;
        }
        if (singleSubmission) throw error;

        // ✅ [v1.4.51] 빈 응답 에러 — 프롬프트 증강으로 무조건 회복
        // BLOCK_NONE + thinkingBudget 0 + 60K maxOutput으로 거의 안 뜨지만,
        // RECITATION(safetySettings 무시)이나 잔여 SAFETY는 프롬프트 증강으로 회복
        if (error instanceof GeminiEmptyResponseError) {
          lastError = error;
          if (!allowPaidEmptyResponseRetry) {
            throw new Error(
              `${buildGeminiEmptyResponseUserMessage(modelName)}\n` +
              '추가 비용을 막기 위해 빈 응답 자동 재호출은 실행하지 않았습니다.',
            );
          }

          // 프롬프트 증강 시도 (최대 2회 — 1회: 가드 추가, 2회: 더 강한 가드 + temp 상승)
          if (promptAugmentationCount < MAX_PROMPT_AUGMENTATIONS) {
            promptAugmentationCount++;
            // finishReason별 맞춤 가드
            let guard = '';
            if (error.finishReason === 'RECITATION') {
              guard = '\n\n[필수] 외부 문서/저작물을 그대로 옮기지 말고, 100% 새로운 표현과 문장으로 작성하세요. 인용·복사·발췌 금지.';
            } else if (error.finishReason === 'SAFETY') {
              guard = '\n\n[필수] 안전하고 일반적인 표현으로 작성하세요. 자극적·민감·논쟁적 단어를 피하고 중립적 어조를 유지하세요.';
            } else {
              // MAX_TOKENS / UNKNOWN — 분량 압축 + 가드
              guard = '\n\n[필수] 핵심만 간결하게 작성하세요. 불필요한 반복을 피하고, 요청된 분량 범위 내에서 마무리하세요.';
            }
            // 누적 증강(2회차는 더 강하게)
            if (promptAugmentationCount === 2) {
              guard += ' (재요청) 이전 응답이 비어있었습니다. 반드시 응답을 생성해주세요.';
            }
            geminiUserText = geminiUserTextOriginal + guard;
            activeTemperature = resolveGeminiEmptyResponseRetryTemperature(
              activeTemperature,
              options.useModelDefaultSampling === true,
            );
            const samplingLog = options.useModelDefaultSampling
              ? '모델 기본 sampling 유지'
              : `temp ${activeTemperature.toFixed(2)}`;
            console.warn(`[Gemini] 🔄 빈 응답 회복 #${promptAugmentationCount} (${error.finishReason}) → 프롬프트 증강 + ${samplingLog}`);
            continue; // 같은 modelRetryCount, 다음 attempt
          }

          // 증강 2회 모두 실패 → 키 로테이션
          const nextKey = getNextKey();
          if (nextKey) {
            console.warn(`[Gemini] 🔑 빈 응답 회복 실패 → 다음 키로 재시도`);
            trimmedKey = nextKey;
            promptAugmentationCount = 0; // 새 키엔 처음부터
            geminiUserText = geminiUserTextOriginal;
            activeTemperature = temperature;
            continue;
          }
          // ✅ [v1.4.64] 모든 회복 수단 소진 → 명확한 에러 (다른 모델로 전환 안 함)
          console.error(`[Gemini] ❌ ${modelName} 빈 응답 회복 불가`);
          throw new Error(buildGeminiEmptyResponseUserMessage(modelName));
        }

        const errMsg = (error as Error).message || String(error);
        const errMsgLower = errMsg.toLowerCase();
        lastError = error as Error;
        const isQuota = errMsgLower.includes('429') || errMsgLower.includes('quota') || errMsgLower.includes('too many requests') || errMsgLower.includes('resource exhausted');
        const isLimitZero = errMsgLower.includes('limit: 0') || errMsgLower.includes('free_tier');
        const isServerError = errMsgLower.includes('503') || errMsgLower.includes('500') || errMsgLower.includes('internal') || errMsgLower.includes('unavailable') || errMsgLower.includes('overloaded');

        const billingBlockKind = classifyGeminiBillingBlock(error);
        if (billingBlockKind !== 'none') {
          const nextKey = getNextKey();
          if (nextKey) {
            console.warn(`💳 [Gemini] 현재 키 결제 상태 사용 불가(${billingBlockKind}) → 다음 Gemini 키로 즉시 전환`);
            trimmedKey = nextKey;
            continue;
          }
          throw new Error(buildGeminiBillingBlockMessage(billingBlockKind, modelName));
        }

        // ✅ [v1.4.64] limit:0 = 이 모델의 무료 사용이 Google에 의해 차단됨
        //   다른 모델로 몰래 전환하지 않고, 사용자에게 명확히 안내
        if (isQuota && isLimitZero) {
          console.error(`❌ [Gemini] ${modelName} 무료 할당량 0 — 사용자 안내 후 중단`);
          throw new Error(
            `🚫 [${modelName}] 이 모델은 현재 무료 사용이 차단되었습니다.\n\n` +
            `📌 원인: Google이 이 모델의 무료 API 호출을 일시적으로 차단했습니다.\n\n` +
            `💡 해결 방법:\n` +
            `  1) Google AI Studio(aistudio.google.com) → 요금제에서 신용카드를 등록하고 유료(Pay-as-you-go)로 전환하세요.\n` +
            `     → 유료 전환 시 분당/일일 한도가 대폭 상향됩니다.\n` +
            `  2) 다른 무료 모델을 사용하려면 설정 → AI 엔진에서 모델을 변경하세요.\n` +
            `  3) 다른 Google AI Studio 프로젝트의 무료 키를 보조 키로 등록하면 무료 한도를 먼저 분산 사용할 수 있습니다.\n` +
            `     단, 같은 프로젝트에서 키만 여러 개 만들면 한도는 늘어나지 않습니다.\n\n` +
            `⚠️ 참고: ${formatGeminiFreeTierSummary()}`
          );
        }

        // ✅ [v1.4.49] 429 RPD 감지 — 일일 한도 소진 시 재시도 무의미
        //   GenerateRequestsPerDayPerProjectPerModel 또는 retry in N(N > 5분)이면 RPD
        const isDailyQuotaExhausted = isQuota && (
          errMsg.includes('GenerateRequestsPerDayPerProjectPerModel') ||
          errMsg.includes('PerDay') ||
          // retry in 힌트가 5분(300초) 이상이면 RPD 소진으로 판단
          (() => {
            const m = errMsg.match(/retry in ([\d.]+)s/i);
            return m ? parseFloat(m[1]) >= 300 : false;
          })()
        );
        if (isDailyQuotaExhausted) {
          console.error(`❌ [Gemini] ${modelName} 프로젝트 일일 요청 할당량 소진 → 재시도 무의미`);
          // 다른 키가 있으면 키 로테이션 시도
          const nextKey = getNextKey();
          if (nextKey) {
            console.log(`🔑 [Gemini] 일일 한도 소진 → 다음 키로 전환`);
            trimmedKey = nextKey;
            continue;
          }
          // ✅ [v1.4.64] 무료/유료 계정 구분하여 안내
          const quotaPolicy = getGeminiFreeTierLimit(modelName);
          const dailyLimit = quotaPolicy?.rpd ?? null;
          const dailyLimitLabel = dailyLimit ? `(${dailyLimit.toLocaleString()}회/일)` : '';
          const freeTierAvailable = quotaPolicy?.freeTierAvailable !== false;
          const quotaLabel = freeTierAvailable ? '오늘의 무료 할당량' : '현재 프로젝트의 일일 요청 할당량';
          throw new Error(
            `⏳ [${modelName}] ${quotaLabel}${dailyLimitLabel}을 모두 사용했습니다.\n\n` +
            `📌 현재 모드: ${geminiPlanLabel}\n\n` +
            (isPaidPlan || !freeTierAvailable
              ? `💡 유료 계정인데 한도 초과가 발생했다면:\n` +
                `  → Google AI Studio에서 분당/일일 요청 한도를 확인하세요.\n` +
                `  → 한도 상향 요청이 필요할 수 있습니다.\n`
              : config?.geminiPlanType === 'auto'
                ? `💡 해결 방법:\n` +
                  `  1) 다른 Google AI Studio 프로젝트의 보조 키를 추가하면 프로젝트별 한도를 분산할 수 있습니다.\n` +
                  `  2) 같은 프로젝트에서 키만 여러 개 만들면 한도는 늘어나지 않습니다.\n` +
                  `  3) 모든 보조 키가 소진되면 내일 자정(태평양 시간) 이후 자동 초기화됩니다.\n`
              : `💡 해결 방법:\n` +
                `  1) 내일 자정(태평양 시간) 이후 자동 초기화됩니다.\n` +
                `  2) Google AI Studio → 요금제에서 신용카드 등록 후 유료 전환하세요.\n` +
                `     → 유료 전환 시 한도가 수천 회/일로 대폭 상향됩니다.\n` +
                `  3) 다른 Google AI Studio 프로젝트의 키를 추가하면 프로젝트별 한도를 분산할 수 있습니다.\n` +
                `     단, 같은 프로젝트에서 키만 여러 개 만들면 한도는 늘어나지 않습니다.\n`
            ) +
            `\n⚠️ 참고: ${formatGeminiFreeTierSummary()}`
          );
        }

        // ✅ [v1.4.44] 429 RPM 제한 → 키 로테이션 시도 → patient wait 재시도
        if (isQuota) {
          // 다른 키가 있으면 먼저 키 교체 시도 (대기 없이 즉시)
          const nextKey = getNextKey();
          if (nextKey) {
            console.log('🔑 [Gemini] API 키 로테이션 완료 (키 내용 비공개)');
            trimmedKey = nextKey;
            continue; // 대기 없이 즉시 재시도
          }

          // RPM/TPM은 결제 부족이 아니라 시간창 제한이다. Google retry hint를 존중해
          // 같은 Gemini 모델로 patient wait 한다. 다른 엔진/모델로 전환하지 않는다.
          const fallbackWaitMs = Math.min(
            GEMINI_RATE_LIMIT_MIN_WAIT_MS + (geminiRateLimitRetryCount * 30_000),
            GEMINI_RATE_LIMIT_MAX_SINGLE_WAIT_MS,
          );
          const waitMs = getGeminiRateLimitWaitMs(error, fallbackWaitMs);
          const waitSec = Math.round(waitMs / 1000);

          if (geminiRateLimitWaitedMs + waitMs <= geminiRateLimitPatienceMs) {
            geminiRateLimitRetryCount++;
            geminiRateLimitWaitedMs += waitMs;
            recordGeminiRateLimitBackoff(modelName, config, waitMs);
            const logMsg =
              `⏳ Gemini 분당/토큰 요청 한도 대기 — ${waitSec}초 후 같은 모델로 자동 재시도합니다. ` +
              `(누적 ${formatWaitDurationKo(geminiRateLimitWaitedMs)}/${formatWaitBudgetKo(geminiRateLimitPatienceMs)}, 자동 엔진 전환 없음)`;
            console.warn(`[Gemini] ${logMsg}`);
            if (typeof window !== 'undefined' && typeof (window as any).appendLog === 'function') {
              (window as any).appendLog(logMsg);
            }
            await sleepWithAbort(waitMs, options.signal);
            // 키 인덱스 리셋 (로테이션 재시작)
            currentKeyIdx = 0; trimmedKey = allApiKeys[0];
            continue;
          }

          // patient wait 예산을 다 쓴 경우에만 구체적 안내
          throw new Error(
            `⚡ [${modelName}] 분당/토큰 요청 한도(RPM/TPM)가 ${formatWaitDurationKo(geminiRateLimitWaitedMs)} 동안 풀리지 않았습니다.\n\n` +
            `📌 원인: ${config?.geminiPlanType === 'auto' ? '자동 모드에서 현재 프로젝트의 분당/토큰 한도 초과' : isPaidPlan ? '후불 계정이어도 프로젝트·모델별 RPM/TPM 제한 초과' : '무료 플랜의 낮은 분당 요청 한도 초과'}입니다.\n\n` +
            `💡 해결 방법:\n` +
            `  1) 앱은 같은 Gemini 모델로 자동 대기했지만 아직 Google 제한이 풀리지 않았습니다.\n` +
            `  2) 연속 발행 간격을 더 늘리거나 잠시 후 다시 실행하세요.\n` +
            (isPaidPlan
              ? `  3) Google AI Studio의 Rate limits 화면에서 이 프로젝트의 ${modelName} RPM/TPM을 확인하고 상향을 요청하세요.\n`
              : config?.geminiPlanType === 'auto'
                ? `  3) 보조 키 풀에 다른 프로젝트 키를 추가하면 앱이 다음 키로 자동 전환합니다.\n`
              : `  3) 유료 전환 시 프로젝트 사용량 등급에 따라 분당/일일 한도가 상향됩니다.\n`
            )
          );
        }

        // ✅ [v1.4.64] 503/500 서버 에러 → 지수 백오프 최대 3회 (약 21초)
        if (isServerError) {
          modelRetryCount++;
          if (modelRetryCount < perModelMaxRetries) {
            const baseMs = 3000;
            const expMs = Math.min(baseMs * Math.pow(2, modelRetryCount - 1), 30000);
            const jitterMs = Math.floor(Math.random() * 1000);
            const waitMs = expMs + jitterMs;
            // [2026-06-07 사용자 요청] Gemini 서버 상태 공지 UI 안내 비표시.
            //   재시도는 그대로 진행하되 사용자 UI 로그에는 노출하지 않음 (서버 안정화로 안내 빈도 감소).
            //   디버그용 console.warn은 유지 — 로그 분석 시 추적 가능.
            const logMsg = `🔧 Gemini 응답 오류 — ${Math.round(waitMs/1000)}초 후 재시도합니다. (${modelRetryCount}/${perModelMaxRetries})`;
            console.warn(`[Gemini] ${logMsg}`);
            await sleepWithAbort(waitMs, options.signal);
            continue;
          }
          throw new Error(
            `🔧 [${modelName}] Gemini 응답을 받지 못했습니다. (503/500)\n\n` +
            `💡 해결 방법:\n` +
            `  1) 잠시 후 다시 시도하세요.\n` +
            `  2) 계속 발생하면 API 키와 사용량 한도를 확인하세요.\n` +
            `  3) 급한 작업은 설정에서 다른 AI 엔진(Claude/OpenAI)으로 변경하세요.`
          );
        }

        // ✅ [v1.4.64] 404 모델 없음 → 다른 모델로 전환하지 않고 명확히 안내
        if (errMsg.includes('404') || errMsg.includes('not found')) {
          throw new Error(
            `❌ [${modelName}] 이 모델을 찾을 수 없습니다.\n\n` +
            `📌 원인: Google이 이 모델을 중단했거나, 모델명이 변경되었습니다.\n\n` +
            `💡 해결 방법:\n` +
            `  → 설정 → AI 엔진에서 다른 모델(Flash, Flash-Lite)을 선택하세요.`
          );
        }

        // 기타 오류 → 재시도 1회 후 실패
        modelRetryCount++;
        if (modelRetryCount < 2) {
          // ✅ [2026-04-18] 100자 → 500자 확장 — HTTP 상태코드/사유 가려지는 문제 해소
          console.warn(`[Gemini] ${modelName} 오류: ${errMsg.substring(0, 500)} → 5초 후 재시도`);
          await sleepWithAbort(5000, options.signal);
          continue;
        }
        console.warn(`[Gemini] ${modelName} 오류: ${errMsg.substring(0, 500)}`);
        break;
      }
    }
  }

  const finalError = lastError || new Error('알 수 없는 오류');
  // callGemini 내에서 이미 구체적 에러 메시지로 throw한 경우 그대로 전달
  const finalMsg = finalError.message;
  if (finalMsg.includes('📌 원인') || finalMsg.includes('💡 해결')) {
    throw finalError; // already user-friendly
  }
  throw new Error(translateGeminiError(finalMsg));
}

// ✅ [2026-01-25] callOpenAI 함수 제거됨 - Perplexity로 대체
// 이전: ~185줄의 OpenAI API 호출 코드
// 현재: callPerplexity 함수가 perplexity.ts 모듈을 사용






// ✅ [2026-02-22 FIX] Perplexity API 직접 호출 (이중 프롬프트 래핑 버그 수정)
// 기존 문제: generatePerplexityContent() → buildEnhancedPrompt()가 이미 완성된 시스템 프롬프트를
// "주제"로 다시 감싸는 이중 래핑 → Perplexity가 자유형식 텍스트 반환 → JSON 파싱 실패
// 수정: callGemini/callOpenAI와 동일하게 프롬프트를 직접 API에 전달
async function callPerplexity(
  prompt: string,
  temperature: number = 0.7,
  minChars: number = 2000,
  signal?: AbortSignal,
  options: { submissionMode?: GenerationSubmissionMode } = {},
): Promise<string> {
  console.log('[Perplexity] 콘텐츠 생성 시작 (직접 API 호출)');

  // 1. API 키 로드 (config 우선, env 폴백)
  let apiKey: string | undefined;
  try {
    const { loadConfig } = await import('./configManager.js');
    const config = await loadConfig();
    // ✅ [2026-03-30 DEBUG] API 키 로드 상태 진단 로그
    console.log('[Perplexity] Config 로드 결과:', {
      hasConfig: !!config,
      configKeys: config ? Object.keys(config).filter(k => k.toLowerCase().includes('perplexity')) : [],
      perplexityApiKey: config?.perplexityApiKey ? '(설정됨)' : '(없음)',
      envKey: process.env.PERPLEXITY_API_KEY ? '(설정됨)' : '(없음)',
    });
    const configKey = config?.perplexityApiKey?.trim() || '';
    const envKey = process.env.PERPLEXITY_API_KEY?.trim() || '';
    if (isMaskedSecretValue(configKey) && !envKey) {
      throw new Error('Perplexity API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 Perplexity 실제 API 키를 다시 입력해주세요.');
    }
    apiKey = (!isMaskedSecretValue(configKey) ? configKey : '') || (!isMaskedSecretValue(envKey) ? envKey : undefined);
    if (!apiKey && (isMaskedSecretValue(configKey) || isMaskedSecretValue(envKey))) {
      throw new Error('Perplexity API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 Perplexity 실제 API 키를 다시 입력해주세요.');
    }
  } catch (e) {
    console.warn('[Perplexity] Config 로드 실패 (env 폴백 사용):', e);
    apiKey = process.env.PERPLEXITY_API_KEY;
  }

  if (!apiKey) {
    console.error('[Perplexity] ❌ API 키를 찾을 수 없습니다. config와 env 모두 비어있음.');
    throw new Error('Perplexity API 키가 설정되지 않았습니다. 환경설정(⚙️)에서 Perplexity API 키를 입력해주세요. (Perplexity 웹 구독과 API 키는 별도입니다. https://www.perplexity.ai/settings/api 에서 API 키를 발급받으세요)');
  }
  console.log(`[Perplexity] ✅ API 키 확인됨: *** (길이: ${apiKey.length})`);


  // 2. 모델 및 타임아웃 설정
  // ✅ [2026-03-20 FIX] config에서 직접 읽기 (env보다 config 우선 — 이중 안전장치)
  let modelName = 'sonar';
  try {
    const { loadConfig } = await import('./configManager.js');
    const cfg = await loadConfig();
    modelName = cfg.perplexityModel || process.env.PERPLEXITY_MODEL || 'sonar';
  } catch {
    modelName = process.env.PERPLEXITY_MODEL || 'sonar';
  }
  const timeoutMs = getTimeoutMs(minChars, 0, prompt.length);
  const allowAutomaticRetry = shouldAllowAutomaticProviderRetry(options.submissionMode);
  const maxAttempts = allowAutomaticRetry ? 99 : 1;
  const maxTransientRetries = allowAutomaticRetry ? 5 : 0;
  const rateLimitPatienceMs = getPerplexityRateLimitPatienceMs();
  let rateLimitWaitedMs = 0;
  let rateLimitRetryCount = 0;
  let transientRetryCount = 0;
  let lastError: Error | null = null;

  // ✅ [2026-03-16] promptSplitter 모듈로 system/user 분리 (인라인 50줄 코드 제거)
  // 키워드/원문 모드 자동 판별은 adjustForPerplexity()에서 처리
  const baseSplit = splitPromptByMarker(prompt);
  const { system: systemMessageRaw, user: userMessage } = adjustForPerplexity(baseSplit);

  // ✅ [v2.10.171] Perplexity Sonar 톤 보정 — 사용자 보고 "점수 낮고 너무 딱딱"
  //   원인: Sonar는 검색-회상 모델이라 AI 보고체("알아보겠습니다", "살펴보겠습니다") 빈번 사용 →
  //         analyzeNaverScore originality 페널티 + 인간적 표현 부족
  //   해결: system 프롬프트 prefix에 AI 보고체 금지 + 인간적 표현 권장 명시
  const perplexityToneGuide = `[Perplexity 작성 톤 가이드 — 절대 준수]
1. AI 보고체 절대 금지: "알아보겠습니다", "살펴보겠습니다", "시작하겠습니다", "마치겠습니다", "도움이 되셨으면" 등 *대화 진행 안내 문장* 일체 사용 금지.
2. 검색 인용 톤 금지: "~에 따르면", "출처에 의하면", "최근 보도에 따르면" 같은 *기사체 인용 표현* 사용 금지. 자연스러운 설명체로 풀어 쓰되, 기사 문장을 그대로 베껴 적지 마라.
3. 인간적 표현은 개수를 맞추지 않는다. 구체적인 맥락·판단 이유·예외로 자연스럽게 쓰고, "솔직히/막상/사실은" 같은 상투어를 반복하지 않는다.
4. 문장 길이: 평균 30~70자 한 문장. 한 호흡으로 읽히는 짧고 부드러운 흐름. 문단당 3~5문장.
5. 사실 그라운딩 (최우선): 검색 결과·원본 자료에 없는 수치·비율·통계·처리 기간·성공률·날짜는 절대 만들어내지 마라. 확인되지 않으면 "공식 안내 기준으로 확인이 필요하다"처럼 정직하게 처리하고, "보장됩니다" 같은 단정 표현은 금지. 직접 경험하지 않은 일을 경험한 것처럼 쓰지 마라.

`;
  const systemMessage = perplexityToneGuide + systemMessageRaw;

  // ✅ [v2.10.171] Sonar 전용 temperature 보정 — Gemini 0.5 동등 결과 위해 +0.25 boost
  //   이유: Sonar는 검색 인용 모드라 동일 temperature에서 Gemini 대비 stiff
  //   SEO 0.5 → 0.75, homefeed 0.7 → 0.9 (clamp [0.5, 1.0])
  const sonarTemperature = modelName.includes('sonar')
    ? Math.min(1.0, Math.max(0.5, temperature + 0.25))
    : temperature;
  if (sonarTemperature !== temperature) {
    console.log(`[Perplexity] 🔥 Sonar temperature 보정: ${temperature} → ${sonarTemperature}`);
  }

  // ✅ [v2.10.171] search_recency_filter 조건부 — 원문 모드는 검색 비활성화 (stiff 톤 차단)
  //   원문 모드(user > 500자): rawText가 fact source → 외부 검색 인용 톤 불필요
  //   키워드 모드(user <= 500자): 검색 활용 가치 있음 → recency 유지
  const isKeywordMode = userMessage.length <= 500;
  console.log(`[Perplexity] 메시지 분리: system=${systemMessage.length}자, user=${userMessage.length}자 (${isKeywordMode ? '키워드' : '원문'} 모드)`);

  for (let retry = 0; retry < maxAttempts; retry++) {
    try {
      console.log(`[Perplexity] 시도 ${retry + 1}: 모델 ${modelName}, 타임아웃 ${timeoutMs / 1000}초, 한도 대기 누적 ${Math.round(rateLimitWaitedMs / 1000)}초`);

      const OpenAI = (await import('openai')).default;
      const client = new OpenAI({
        apiKey: apiKey.trim(),
        baseURL: 'https://api.perplexity.ai',
      });

      await throttleProviderRequest('Perplexity', modelName, getPerplexityMinIntervalMs(modelName), signal);

      // ✅ [2026-02-23 FIX] system + user 메시지 분리로 Perplexity 거부 방지
      const messages: Array<{ role: 'system' | 'user'; content: string }> = [
        { role: 'system', content: systemMessage },
        { role: 'user', content: userMessage },
      ];

      // ✅ [v2.10.28] Perplexity SDK signal 전달 — 사용자 취소 시 fetch 즉시 abort
      // ✅ [v2.10.171] Sonar temperature boost + recency 조건부 + top_p 0.9 추가 (다양성)
      const createPromise = client.chat.completions.create({
        model: modelName,
        messages: messages,
        temperature: sonarTemperature,
        max_tokens: 8192,
        ...(modelName.includes('sonar') ? {
          top_p: 0.9,  // 다양한 어휘 선택 — stiff 톤 완화
          ...(isKeywordMode ? { search_recency_filter: 'month' } : {}),  // 키워드 모드만 검색 활용
        } : {}),
      } as any, signal ? { signal } as any : undefined);

      const response = await withProviderTimeout(
        createPromise,
        timeoutMs,
        `Perplexity API 호출 시간 초과 (${timeoutMs / 1000}초)`,
        signal,
      );
      const text = response.choices[0]?.message?.content?.trim() || '';

      if (!text) {
        throw new Error('Perplexity API 빈 응답');
      }
      // [2026-09-22 audit P0] finish_reason=length on a non-empty body is OUTPUT_TRUNCATED, not success.
      const pplxFinishReason = String((response as any)?.choices?.[0]?.finish_reason || '');
      if (isTruncatedFinishReason('perplexity', pplxFinishReason)) {
        withActiveRun((run) => run.updateMeta({ outputTruncated: true }));
        console.error(`[Perplexity] ❌ OUTPUT_TRUNCATED (finish_reason=${pplxFinishReason}, ${text.length}자) — 잘린 응답을 성공으로 처리하지 않습니다`);
        throw new OutputTruncatedError('perplexity', modelName, pplxFinishReason, text, Number((response as any)?.usage?.completion_tokens || 0));
      }

      // ✅ [2026-03-19] 사용량 추적
      const pplxUsage = (response as any).usage;
      trackApiUsage('perplexity', {
        inputTokens: pplxUsage?.prompt_tokens || 0,
        outputTokens: pplxUsage?.completion_tokens || 0,
        model: modelName,
      });

      console.log(`[Perplexity] ✅ 생성 완료: ${modelName} (시도 ${retry + 1}), ${text.length}자`);
      withActiveRun((run) => {
        run.recordModel(minChars < 1000 ? 'side(perplexity)' : 'body', 'perplexity', modelName);
        if (minChars >= 1000) run.writeModelOutput(text, { stage: 'body', provider: 'perplexity', model: modelName, finishReason: pplxFinishReason || 'stop' });
      });
      return text;

    } catch (error) {
      lastError = error as Error;
      if (error instanceof OutputTruncatedError) throw error; // never retried as a transient error
      const errorMessage = lastError.message?.toLowerCase() || '';
      const errorStr = safeStringifyError(error).toLowerCase();
      const status = (error as any)?.status || (error as any)?.response?.status;

      console.error(`[Perplexity] ⚠️ 시도 ${retry + 1} 실패: ${lastError.message}`);

      // API 키 오류는 즉시 중단
      if (errorMessage.includes('api key') || errorMessage.includes('unauthorized') || errorMessage.includes('401')) {
        throw new Error(translatePerplexityError(lastError));
      }

      const isHardBillingError =
        errorMessage.includes('insufficient') ||
        errorMessage.includes('credits') ||
        errorMessage.includes('credit balance') ||
        errorMessage.includes('payment') ||
        errorMessage.includes('billing') ||
        errorStr.includes('insufficient') ||
        errorStr.includes('credits');
      if (isHardBillingError && !errorMessage.includes('429')) {
        throw new Error(translatePerplexityError(lastError));
      }

      const isRateLimit =
        status === 429 ||
        errorMessage.includes('429') ||
        errorMessage.includes('rate limit') ||
        errorMessage.includes('too many requests');
      if (isRateLimit) {
        const fallbackWaitMs = Math.min(10_000 * Math.pow(1.5, rateLimitRetryCount), 90_000);
        const waitMs = getPerplexityRateLimitWaitMs(error, fallbackWaitMs);
        const nextWaitedMs = rateLimitWaitedMs + waitMs;

        if (allowAutomaticRetry && nextWaitedMs <= rateLimitPatienceMs) {
          rateLimitRetryCount++;
          rateLimitWaitedMs = nextWaitedMs;
          recordProviderRateLimitBackoff('Perplexity', modelName, waitMs);
          const logMsg =
            `⏳ [Perplexity ${modelName}] 요청 한도 대기 — ${Math.round(waitMs / 1000)}초 후 같은 모델로 자동 재시도 ` +
            `(누적 ${formatWaitDurationKo(rateLimitWaitedMs)}/${formatWaitBudgetKo(rateLimitPatienceMs)}, 자동 폴백 없음)`;
          console.warn(logMsg);
          if (typeof (globalThis as any).window !== 'undefined' && typeof (globalThis as any).window.appendLog === 'function') {
            (globalThis as any).window.appendLog(logMsg);
          }
          await sleepWithAbort(waitMs, signal);
          continue;
        }

        throw new Error(
          `Perplexity API 요청 한도(RPM)를 초과했습니다. 앱이 같은 모델로 ${formatWaitDurationKo(rateLimitWaitedMs)} 대기했지만 아직 제한이 풀리지 않았습니다.\n` +
          `원본 오류: ${lastError.message}`
        );
      }

      const isBillableEmptyResponse =
        errorMessage.includes('빈 응답') || errorMessage.includes('empty');
      if (isBillableEmptyResponse && !allowPaidEmptyResponseRetry) {
        throw new Error(
          `Perplexity가 빈 응답을 반환했습니다. 추가 비용을 막기 위해 자동 재호출하지 않았습니다. 원본 오류: ${lastError.message}`,
        );
      }

      const isRetryable =
        errorMessage.includes('500') || errorMessage.includes('502') || errorMessage.includes('503') ||
        errorMessage.includes('server error') || errorMessage.includes('internal') ||
        errorMessage.includes('timeout') || errorMessage.includes('시간 초과') ||
        (isBillableEmptyResponse && allowPaidEmptyResponseRetry) ||
        errorMessage.includes('network') || errorMessage.includes('fetch') ||
        errorMessage.includes('econnreset') || errorMessage.includes('econnrefused');
      if (isRetryable && transientRetryCount < maxTransientRetries) {
        const delay = Math.min(2000 * Math.pow(2, transientRetryCount), 30000) + Math.floor(Math.random() * 1000);
        transientRetryCount++;
        console.log(`[Perplexity] 🔄 ${delay}ms 후 재시도...`);
        await sleepWithAbort(delay, signal);
        continue;
      }

      throw new Error(translatePerplexityError(lastError));
    }
  }

  throw new Error(`Perplexity 생성 실패: ${lastError ? translatePerplexityError(lastError) : '원인 불명'}`);
}

// ✅ [2026-01-25] callOpenAI 함수 - 기존 OpenAI API 호출 로직
export async function callOpenAI(
  prompt: string,
  temperature: number = 0.9,
  minChars: number = 2000,
  signal?: AbortSignal,
  options: { modelOverride?: string; submissionMode?: GenerationSubmissionMode } = {},
): Promise<string> {
  console.log('[OpenAI] JSON 형식 준수 요청 - 유니코드 이스케이프 4자리, 쉼표 필수');

  // ✅ [2026-02-24 FIX] 방어적 설정 로드 (callGemini/callPerplexity 패턴 통일)
  let config: any = null;
  try {
    const { loadConfig, applyConfigToEnv } = await import('./configManager.js');
    config = await loadConfig();
    applyConfigToEnv(config);
  } catch (e) {
    console.warn('[OpenAI] Config 로드 실패 (env 폴백 사용):', e);
  }

  const openAIClients = new Map<string, OpenAI>();
  function getOpenAIClient(apiKey?: string): OpenAI {
    const key = apiKey ?? process.env.OPENAI_API_KEY;
    if (!key) {
      throw new Error('OpenAI API 키가 설정되어 있지 않습니다. 환경설정 → API 키에서 OpenAI 키를 입력해주세요.');
    }
    if (isMaskedSecretValue(key)) {
      throw new Error('OpenAI API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 OpenAI 실제 API 키를 다시 입력해주세요.');
    }
    if (!openAIClients.has(key)) {
      openAIClients.set(key, new OpenAI({
        apiKey: key,
        maxRetries: 0,
        timeout: 120_000,
      }));
    }
    return openAIClients.get(key)!;
  }

  // ✅ [2026-03-23 FIX] config에서 직접 API 키를 가져와 전달 (process.env 폴백)
  // applyConfigToEnv가 빈 문자열일 때 delete process.env.OPENAI_API_KEY 하므로
  // config.openaiApiKey가 있으면 직접 전달해야 확실히 로드됨
  const rawConfigApiKey = config?.openaiApiKey?.trim() || undefined;
  const envOpenAiKey = process.env.OPENAI_API_KEY?.trim() || undefined;
  if (isMaskedSecretValue(rawConfigApiKey) && !envOpenAiKey) {
    throw new Error(
      'OpenAI API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 OpenAI 실제 API 키를 다시 입력해주세요.'
    );
  }
  const configApiKey = !isMaskedSecretValue(rawConfigApiKey) ? rawConfigApiKey : undefined;
  if (configApiKey) {
    console.log(`[OpenAI] ✅ config에서 직접 API 키 로드됨 (길이: ${configApiKey.length})`);
  } else {
    console.log(`[OpenAI] config.openaiApiKey 없음, process.env.OPENAI_API_KEY 폴백 (${process.env.OPENAI_API_KEY ? '있음' : '없음'})`);
  }
  const directOpenAiApiKey = configApiKey || envOpenAiKey;
  if (!directOpenAiApiKey) {
    throw new Error('OpenAI API 키가 설정되어 있지 않습니다. 환경설정 → API 키에서 OpenAI 키를 입력해주세요.');
  }
  if (isMaskedSecretValue(directOpenAiApiKey)) {
    throw new Error('OpenAI API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 OpenAI 실제 API 키를 다시 입력해주세요.');
  }
  const client = getOpenAIClient(configApiKey);
  const diagnosticsEnabled = isOpenAiDiagnosticsEnabled();
  if (diagnosticsEnabled) {
    emitOpenAiDiagnosticLog(
      `CONFIG keySource=${configApiKey ? 'config.openaiApiKey' : 'OPENAI_API_KEY'} keyLength=${directOpenAiApiKey.length} ` +
      `baseUrl=${sanitizeOpenAiUrlForLog(process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1')} ` +
      `platform=${process.platform}/${process.arch}`,
    );
  }

  // UI selector -> current API model is resolved by the registry SSOT.
  // Legacy selector values remain valid so existing user configs upgrade in place.
  const uiSelectedModel = config?.primaryGeminiTextModel || '';
  const customModel = options.modelOverride?.trim()
    || process.env.OPENAI_STRUCTURED_MODEL?.trim()
    || '';
  const selectedOpenAiProfile = resolveTextModelProfileForVendor(
    uiSelectedModel,
    'openai',
    'openai-gpt41',
    customModel,
  );
  let openAIModels: string[];
  const useOpenAIGrounding = !customModel && uiSelectedModel === 'openai-gpt4o-search';
  if (!customModel && uiSelectedModel === 'openai-gpt4o-search') {
    openAIModels = [OPENAI_TEXT_MODELS.TERRA];
    console.log('[OpenAI] 🔎 GPT-6.1 Terra Responses API — web_search ON');
  } else {
    const activeProfile = selectedOpenAiProfile;
    openAIModels = [activeProfile.model];
    console.log(`[OpenAI] ${activeProfile.displayName} (${activeProfile.tier}) — 폴백 없음`);
  }
  const modelsToTry = openAIModels;

  let lastError: Error | null = null;
  // [v2.11.136] gpt-5.x는 reasoning 토큰을 이 예산에서 함께 소비하므로 헤드룸을
  // 더한 예산이 필요하다. modelsToTry 중 하나라도 reasoning 계열이면 헤드룸 적용.
  // [2026-12-08] Shared family check: the old gpt-5 name-prefix test missed every gpt-6.x model (4080 limit, empty body).
  const usesReasoningModel = modelsToTry.some((m) => isOpenAiReasoningModel(m));
  // Call spacing is planned from the plain output budget; the reasoning headroom only widens the request limit.
  const maxCompletionTokens = getOpenAiMaxCompletionTokens(minChars);
  let maxCompletionTokensRequested = getOpenAiMaxCompletionTokens(minChars, { reasoningModel: usesReasoningModel });
  // [2026-09-22 audit P0] finish_reason=length on a non-empty body: one retry with a raised budget.
  const OPENAI_MAX_COMPLETION_CEILING = 32000;
  let truncationRetryUsed = false;
  const allowAutomaticRetry = shouldAllowAutomaticProviderRetry(options.submissionMode);
  const maxAttemptsPerModel = allowAutomaticRetry ? 99 : 1;
  const maxTransientRetriesPerModel = 0;
  const openAiRateLimitPatienceMs = getOpenAiRateLimitPatienceMs();

  for (const modelName of modelsToTry) {
    const timeoutMs = getOpenAiContentTimeoutMs(minChars, modelName);
    let rateLimitWaitedMs = 0;
    let rateLimitRetryCount = 0;
    let transientRetryCount = 0;
    let preflightDone = false;

    for (let retry = 0; retry < maxAttemptsPerModel; retry++) {
      try {
        console.log(`[OpenAI] 시도: ${modelName} (${retry + 1}), 타임아웃: ${timeoutMs / 1000}초, 한도 대기 누적: ${Math.round(rateLimitWaitedMs / 1000)}초`);

        // ✅ [2026-05-25 v2.10.356] preemptive throttling — RPM 한도 도달 직전이면 호출자 측에서 대기
        //   사용자 보고 "OpenAI 60s backoff 후에도 RPM 초과 자꾸 뜸" 근본 차단
        // ✅ [2026-06-02] 호출 간 최소 간격(기본 10s) 강제 — 글 1편당 다수 호출 burst를 직렬 분산.
        //   타임아웃 타이머 생성 전에 대기해야 간격 대기가 API 타임아웃 예산을 깎지 않는다.
        await openaiRpmThrottler.throttle(getOpenAiMinIntervalMs(modelName, maxCompletionTokens), signal);

        // ✅ [2026-03-16] system/user 분리: AI 규칙 인식률 향상
        const { system: oaiSystem, user: oaiUser } = splitPromptByMarker(prompt);

        const isSearchModel = useOpenAIGrounding;
        const baseParams: any = {
          model: modelName,
          messages: [
            ...(oaiSystem ? [{ role: 'system' as const, content: oaiSystem }] : []),
            { role: 'user' as const, content: oaiUser },
          ],
          max_completion_tokens: maxCompletionTokensRequested,
          };
        if (!isSearchModel) {
          const activeProfile = resolveTextModelProfile(modelName);
          if (isOpenAiReasoningModel(modelName)) {
            baseParams.reasoning_effort = activeProfile.reasoningEffort || selectedOpenAiProfile.reasoningEffort || 'high';
          } else {
            baseParams.temperature = temperature;
            baseParams.top_p = 0.9;
          }
          baseParams.response_format = { type: 'json_object' };
        }
        let response: any;
        if (isSearchModel) {
          response = await callOpenAIResponsesRest(
            directOpenAiApiKey,
            buildOpenAiSearchResponseParams({
              model: modelName,
              system: oaiSystem,
              user: oaiUser,
              maxOutputTokens: maxCompletionTokensRequested,
            }),
            timeoutMs,
            signal,
            diagnosticsEnabled,
          );
        } else {
          try {
            response = await callOpenAIChatCompletionsRest(directOpenAiApiKey, baseParams, timeoutMs, signal, diagnosticsEnabled);
          } catch (restError) {
            const restMessage = normalizeErrorMessage(restError).toLowerCase();
            if (
              !allowAutomaticRetry
              || (!restMessage.includes('fetch api를 사용할 수 없습니다') && !restMessage.includes('fetch api'))
            ) {
              throw restError;
            }

            console.warn('[OpenAI] native fetch 사용 불가 → SDK 보조 경로로 동일 모델 1회 호출');
            const timeoutLabel = `OpenAI API 호출 시간 초과 (${timeoutMs / 1000}초)`;
            const requestAbort = createProviderTimeoutSignal(timeoutMs, timeoutLabel, signal);
            try {
              const createPromise = client.chat.completions.create(
                baseParams,
                {
                  signal: requestAbort.signal,
                  timeout: timeoutMs,
                  maxRetries: 0,
                } as any,
              );

              response = await withProviderTimeout(
                createPromise,
                timeoutMs,
                timeoutLabel,
                signal,
              );
            } catch (requestError) {
              throw requestAbort.normalizeError(requestError);
            } finally {
              requestAbort.dispose();
            }
          }
        }
        // ✅ [2026-05-25 v2.10.356] 호출 성공 기록 — RPM 적응형 가속에 활용
        openaiRpmThrottler.recordCall();
        const text = isSearchModel
          ? extractOpenAiResponseText(response)
          : response?.choices?.[0]?.message?.content?.trim() || '';

        // ✅ [2026-03-19] 사용량 추적
        const oaiUsage = isSearchModel
          ? readOpenAiResponseUsage(response)
          : {
              inputTokens: (response as any)?.usage?.prompt_tokens || 0,
              outputTokens: (response as any)?.usage?.completion_tokens || 0,
              // [2026-09-04 비용] 캐시 읽기 토큰은 단가가 다르다 — 대시보드가 실효 비용을 알게 넘긴다.
              cacheReadTokens: (response as any)?.usage?.prompt_tokens_details?.cached_tokens || 0,
            };
        trackApiUsage('openai', {
          inputTokens: oaiUsage.inputTokens,
          outputTokens: oaiUsage.outputTokens,
          cacheReadTokens: (oaiUsage as any).cacheReadTokens || 0,
          model: modelName,
        });

        if (!text) {
          const finishReason = isSearchModel
            ? String(response?.status || response?.incomplete_details?.reason || 'unknown')
            : String(response?.choices?.[0]?.finish_reason || 'unknown');
          const reasoningTokens = Number(
            response?.usage?.completion_tokens_details?.reasoning_tokens ||
            response?.usage?.output_tokens_details?.reasoning_tokens ||
            0,
          );
          const emptyResponseError: any = new Error(
            `OpenAI 빈 응답 (finish_reason=${finishReason}, output_tokens=${oaiUsage.outputTokens}, reasoning_tokens=${reasoningTokens})`,
          );
          emptyResponseError.status = 200;
          emptyResponseError.code = 'empty_response';
          emptyResponseError.type = 'empty_model_output';
          emptyResponseError.response = { status: 200 };
          // [2026-12-08] Reasoning ate the output limit: take the same-model raised-limit retry below, not a generic failure.
          if (isOpenAiEmptyTruncation(text, finishReason, isSearchModel ? String(response?.incomplete_details?.reason || '') : undefined)) throw new OpenAiEmptyTruncationError(modelName, finishReason, oaiUsage.outputTokens, emptyResponseError);
          throw emptyResponseError;
        }

        const nonEmptyFinishReason = isSearchModel
          ? String(response?.status === 'incomplete' ? (response?.incomplete_details?.reason || 'incomplete') : '')
          : String(response?.choices?.[0]?.finish_reason || '');
        if (isTruncatedFinishReason('openai', nonEmptyFinishReason)) {
          throw new OutputTruncatedError('openai', modelName, nonEmptyFinishReason, text, oaiUsage.outputTokens);
        }

        console.log(`[OpenAI] ✅ 성공: ${modelName}, ${text.length}자`);
        console.log(`[OpenAI] 📋 응답 미리보기: ${text.substring(0, 200)}...`);
        withActiveRun((run) => {
          run.recordModel(minChars < 1000 ? 'side(openai)' : 'body', 'openai', modelName);
          if (minChars >= 1000) run.writeModelOutput(text, { stage: 'body', provider: 'openai', model: modelName, finishReason: nonEmptyFinishReason || 'stop' });
        });
        return text;

      } catch (error) {
        lastError = error as Error;
        if (error instanceof OutputTruncatedError) {
          if (!truncationRetryUsed && !options.submissionMode?.toString().includes('strict')) {
            truncationRetryUsed = true;
            const raised = raisedOutputBudget(maxCompletionTokensRequested, OPENAI_MAX_COMPLETION_CEILING);
            console.warn(`[OpenAI] ✂️ OUTPUT_TRUNCATED (${error.finishReason}, ${error.partialText.length}자) → max_completion_tokens ${maxCompletionTokensRequested} → ${raised} 로 1회 재호출`);
            maxCompletionTokensRequested = raised;
            retry -= 1; // the budget fix gets its own slot even in single-submission mode
            continue;
          }
          // [2026-12-08] Marked here, not before the retry: a truncation the raised-limit retry recovered left the run flagged
          //   truncated, and the finished article was sent to manual review.
          withActiveRun((run) => run.updateMeta({ outputTruncated: true }));
          console.error(`[OpenAI] ❌ OUTPUT_TRUNCATED — 잘린 응답을 성공으로 처리하지 않습니다 (${error.message})`);
          throw finalizeOpenAiTruncation(error, modelName, truncationRetryUsed);
        }
        const errorMessage = (error as Error).message?.toLowerCase() || '';
        const failure = classifyOpenAiFailure(error);

        if (
          diagnosticsEnabled &&
          !preflightDone &&
          failure.kind !== 'RATE_LIMIT' &&
          failure.kind !== 'BILLING_OR_CREDIT'
        ) {
          preflightDone = true;
          // PREFLIGHT_NON_BLOCKING: run the free /models diagnostic only after
          // a paid request fails, so successful generations consume no extra RPM.
          void runOpenAiDiagnosticPreflight(directOpenAiApiKey, modelName, timeoutMs, signal).catch((preflightError) => {
            emitOpenAiDiagnosticLog(
              `PREFLIGHT_NON_BLOCKING generationContinues=false kind=${classifyOpenAiDiagnosticError(preflightError)}`,
              'warn',
            );
          });
        }

        // ✅ [2026-02-24 FIX] 에러 분류: 즉시 실패 vs 재시도 가능 vs 다음 모델

        // 1) 인증 오류 → 즉시 throw (재시도 무의미)
        if (failure.kind === 'AUTH_INVALID_KEY') {
          throw new Error(buildOpenAiGenerationFailureMessage(error, modelName));
        }
        if (failure.kind === 'PROJECT_OR_PERMISSION_FORBIDDEN') {
          throw new Error(buildOpenAiGenerationFailureMessage(error, modelName));
        }

        // 2) 결제/크레딧 오류 → 진짜 billing hard limit만 즉시 throw
        // ✅ [2026-04-09 FIX] 429 rate limit의 'quota' 키워드를 billing으로 오판하던 버그 수정
        // OpenAI 429 에러: "You exceeded your current quota" → 일시적 rate limit일 수 있음
        // 진짜 billing 에러: billing_hard_limit_reached, insufficient_quota (영구적)
        if (failure.kind === 'BILLING_OR_CREDIT') {
          throw new Error(buildOpenAiGenerationFailureMessage(error, modelName));
        }

        // 3) 모델 없음 → 다음 모델로 즉시 이동 (재시도 불필요)
        if (failure.kind === 'MODEL_NOT_FOUND_OR_NO_ACCESS') {
          throw new Error(buildOpenAiGenerationFailureMessage(error, modelName));
        }

        // ✅ [v2.7.94] 429/quota/rate-limit → 명확한 안내 후 throw (자동 폴백 금지)
        //   사용자 지시: "다른걸로 폴백되면 그모델로하지 뭐하러 모델을 선택해서 하겠니"
        //   기존(v2.7.93까지): break로 다음 모델 자동 전환 → 사용자 선택 무시
        //   수정: throw로 명확한 원인 + 해결 방법 안내
        const isQuotaOrRateLimit = failure.kind === 'RATE_LIMIT';
        if (isQuotaOrRateLimit) {
          // ✅ RPM 한도는 1분 단위로 복구 → 같은 모델 유지 + 누진 backoff retry
          //   v2.10.355까지: 60s 1회 retry → 사용자 보고 "재시도 후에도 실패"
          //   v2.10.356: 60→90→120 시퀀스 작성했으나 maxRetries=2라 실제론 1회만 발동(버그)
          //   v2.11.x [2026-06-02]: 30s → 60s → 90s → 120s 누진 4회 실제 발동 (maxRetries 동기화)
          //   모델 변경 아니라 [[feedback_no_fallback]] 룰과 충돌 없음.
          // ✅ [2026-06-06] OpenAI 선택 존중 + patient mode:
          //   RPM/TPM은 사용자가 돈으로 올리기보다 기다리길 원하는 경우가 많다.
          //   4회 고정 retry 후 실패하지 않고, reset/retry-after 힌트를 반영해 12분까지 같은 모델로 대기한다.
          const isHardQuota = isOpenAiHardQuotaError(error, errorMessage);
          if (!isHardQuota) {
            const fallbackBackoffMs = getQuotaBackoffMs(rateLimitRetryCount);
            const backoffMs = getOpenAiRateLimitWaitMs(error, fallbackBackoffMs);
            const nextWaitedMs = rateLimitWaitedMs + backoffMs;
            openaiRpmThrottler.record429(backoffMs);

            if (allowAutomaticRetry && nextWaitedMs <= openAiRateLimitPatienceMs) {
              rateLimitRetryCount++;
              const logMsg =
                `⏳ [OpenAI ${modelName}] 요청/토큰 한도 대기 — ${Math.round(backoffMs / 1000)}초 후 같은 모델로 자동 재시도 ` +
                `(누적 ${formatWaitDurationKo(nextWaitedMs)}/${formatWaitBudgetKo(openAiRateLimitPatienceMs)} 허용, 자동 폴백 없음)`;
              console.warn(logMsg);
              if (typeof (globalThis as any).window !== 'undefined' && typeof (globalThis as any).window.appendLog === 'function') {
                (globalThis as any).window.appendLog(logMsg);
              }
              await sleepWithAbort(backoffMs, signal);
              rateLimitWaitedMs = nextWaitedMs;
              continue; // 같은 모델 재시도
            }
          }

          console.error(`[OpenAI] ❌ ${modelName} 할당량/속도 제한 — patient wait exhausted or hard quota`);
          throw new Error(
            `🚫 [OpenAI ${modelName}] API 한도를 초과했습니다.\n\n` +
            `📌 원인: ${isHardQuota ? '월간 결제/크레딧 한도 소진' : `요청/토큰 한도(RPM/TPM) 초과 — 앱이 약 ${formatWaitDurationKo(rateLimitWaitedMs)} 대기했지만 아직 풀리지 않음`}\n\n` +
            `💡 해결 방법:\n` +
            `  1) 그대로 다시 누르면 앱이 같은 모델로 천천히 대기하며 재시도합니다.\n` +
            `  2) 한도가 자주 걸리면 환경변수 OPENAI_MIN_INTERVAL_MS를 더 크게 설정하거나 잠시 후 실행하세요.\n` +
            `  3) 결제/크레딧 문제라면 platform.openai.com → Billing에서 월 한도·잔액을 확인하세요.\n\n` +
            `⚠️ 자동으로 다른 모델로 전환하지 않습니다 (사용자가 선택한 모델 존중).`
          );
        }

        // 5) 서버/네트워크 에러 → 대기 후 재시도
        const isConnectionIssue = isOpenAiConnectionIssue(error, errorMessage);
        const isRetryable = [
          'OPENAI_SERVER_ERROR',
          'REQUEST_TIMEOUT',
          'DNS_LOOKUP_FAILED',
          'TLS_OR_CERTIFICATE_FAILED',
          'SOCKET_CONNECTION_FAILED',
          'NETWORK_FETCH_FAILED',
          'EMPTY_RESPONSE',
        ].includes(failure.kind);

        if (isRetryable) {
          const retryKind = isConnectionIssue ? '연결 오류' : '일시 오류';
          console.log(`[OpenAI] ⚠️ ${modelName} ${retryKind} (${transientRetryCount + 1}/${maxTransientRetriesPerModel + 1}): ${failure.providerMessage}`);
          if (transientRetryCount < maxTransientRetriesPerModel) {
            const delay = Math.min(5000 * Math.pow(2, transientRetryCount), 30000) + Math.floor(Math.random() * 1000);
            transientRetryCount++;
            const retryMsg = `🔌 [OpenAI ${modelName}] ${retryKind} 감지 - ${Math.round(delay / 1000)}초 후 같은 모델로 재시도합니다.`;
            console.log(`[OpenAI] ${retryMsg}`);
            if (typeof (globalThis as any).window !== 'undefined' && typeof (globalThis as any).window.appendLog === 'function') {
              (globalThis as any).window.appendLog(retryMsg);
            }
            await sleepWithAbort(delay, signal);
            continue; // 같은 모델 재시도
          }
          throw new Error(buildOpenAiGenerationFailureMessage(error, modelName, {
            requestCount: transientRetryCount + 1,
            automaticRetryCount: transientRetryCount,
          }));
        }

        // 구조화되지 않은 4xx/알 수 없는 오류도 원본 원인을 보존하고 즉시 종료한다.
        // 선택하지 않은 모델이나 새 유료 요청으로 조용히 전환하지 않는다.
        throw new Error(buildOpenAiGenerationFailureMessage(error, modelName));
      }
    }
  }

  if (lastError) {
    throw new Error(buildOpenAiGenerationFailureMessage(lastError, modelsToTry.join(', ')));
  }

  throw new Error(
    '[OPENAI_REQUEST_FAILED:UNKNOWN]\n' +
    `OpenAI 모델 요청을 시작하지 못했습니다. 선택 모델: ${modelsToTry.join(', ') || '(none)'}`,
  );
}


// ✅ [2026-01-25] getAnthropicClient 헬퍼 함수 복원
const anthropicClients = new Map<string, Anthropic>();
function getAnthropicClient(apiKey?: string): Anthropic {
  const key = apiKey ?? process.env.CLAUDE_API_KEY;
  if (!key) {
    throw new Error('Claude API 키가 설정되어 있지 않습니다. 환경설정 → API 키에서 Claude 키를 입력해주세요.');
  }
  if (isMaskedSecretValue(key)) {
    throw new Error('Claude API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 Claude 실제 API 키를 다시 입력해주세요.');
  }
  if (!anthropicClients.has(key)) {
    anthropicClients.set(key, new Anthropic({ apiKey: key }));
  }
  return anthropicClients.get(key)!;
}


// ✅ 에이전트 모드 — 사용자 본인 codex/claude 구독 CLI로 글 생성 (별도 API 키 불필요, 플랜 한도 적용).
//   모든 글생성 모드(SEO/홈피드/쇼핑/사진)가 공유하는 agentCli 서비스를 호출한다(중복 구현 금지).
//   silent 폴백 절대 금지: 미설치/미로그인/한도소진은 AgentCliError 그대로 throw → 차단형 모달.
interface CallAgentOptions {
  signal?: AbortSignal;
  /** Content mode (seo/homefeed/affiliate/photo) — tailors the autonomous self-critique. */
  mode?: string;
  /** When true, send the prompt as-is (no writing envelope). Use for judge/eval calls. */
  raw?: boolean;
  /** Native structured-output schema. Only explicit V3 generation supplies this. */
  schema?: Record<string, unknown>;
  /** Disable the legacy autonomous-writing wrapper when the prompt is already complete. */
  agenticEnvelope?: boolean;
  /** Opaque main-process product-policy context for the final CLI boundary. */
  agentProductPolicyContext?: AgentProductPolicyContext;
  /** 'light' = short helper call (title, judge); default 'main' = long generation. */
  tier?: 'main' | 'light';
  /** [2026-11-04 Release C1] When set, wrap the prompt as a harmony session instead of the plain agentic envelope. */
  harmony?: AgentHarmonyContext;
}

async function callAgent(
  provider: 'agent-codex' | 'agent-claude' | 'agent-gemini',
  prompt: string,
  opts: CallAgentOptions = {},
): Promise<string> {
  const {
    signal,
    mode,
    raw,
    schema,
    agenticEnvelope,
    agentProductPolicyContext,
    tier,
    harmony,
  } = opts;
  const { generateWithAgent } = await import('./agentCli/index.js');
  const { AGENTIC_TIMEOUT_MS } = await import('./agentCli/agenticEnvelope.js');
  const { selectAgentTaskPrompt } = await import('./agentCli/agentHarmonyEnvelope.js');
  const { agentTextProviderToCli } = await import('./runtime/modelRegistry.js');
  const cliProvider = agentTextProviderToCli(provider);
  /*
   * [2026-09-10 사장님] "에이전트 속 에이전트 모델은 왜 안 뜨니."
   * 러너는 모델 플래그를 받을 준비가 돼 있었는데(codex -m, claude/agy --model) 아무도
   * 채우지 않아 늘 CLI 기본 모델로 돌았다. 설정에 적어 둔 이름을 그대로 넘긴다 —
   * 비어 있으면 undefined 라 종전과 같다.
   */
  const { resolveAgentModel, describeAgentModelFailure } = await import('./runtime/agentModelPolicy.js');
  let agentModel: string | undefined;
  try {
    agentModel = resolveAgentModel(provider, (await loadConfig()) as unknown as Record<string, unknown>);
  } catch (error) {
    console.warn('[Agent] 모델 설정 로드 실패 — CLI 기본 모델로 진행:', (error as Error)?.message);
  }
  // Activate the CLI's own reasoning loop (analyze -> draft -> self-critique -> revise -> JSON)
  // instead of a one-shot pass. Iteration runs inside one subscription call (plan usage applies).
  // Judge/eval calls (raw) skip the writing envelope — they are not content generation.
  const shouldWrapAgenticEnvelope = !raw && agenticEnvelope !== false;
  // [2026-11-04 Release C1] Without `harmony` selectAgentTaskPrompt IS wrapAsAgenticTask(prompt, mode) — flag OFF sends today's prompt.
  const agenticPrompt = selectAgentTaskPrompt(prompt, { mode, raw, agenticEnvelope, harmony });
  const modeTag = raw ? 'raw' : (mode || 'generic');
  const harmonyActive = shouldWrapAgenticEnvelope && !!harmony;
  console.log(`[Agent] 🤖 ${cliProvider} 구독 CLI로 콘텐츠 생성 시작 (${harmonyActive ? `조화 모드: ${harmony!.mode}` : `자율 반복 모드: ${modeTag}`}, 프롬프트 ${agenticPrompt.length}자, 제한 ${Math.round(AGENTIC_TIMEOUT_MS / 1000)}초, 별도 API 키 불필요 · 플랜 한도 적용)`);
  let result;
  try {
    result = await generateWithAgent(
      {
        provider: cliProvider,
        prompt: agenticPrompt,
        schema,
        model: agentModel,
        tier,
        timeoutMs: AGENTIC_TIMEOUT_MS,
        signal,
      },
      agentProductPolicyContext,
    );
  } catch (error) {
    /*
     * [2026-09-10] 고른 모델 때문에 실패했을 수 있다는 것을 사용자가 알아야 한다.
     * CLI 는 모르는 모델을 거부하는데 그 실패가 일반 오류로 떨어져, 자기가 고른 모델
     * 때문인지 알 방법이 없었다. 모델을 안 골랐으면 원문 그대로 나간다.
     */
    const err = error as Error;
    err.message = describeAgentModelFailure(agentModel, err.message ?? '');
    throw err;
  }
  console.log(`[Agent] ✅ ${cliProvider} 응답 수신 (${result.durationMs}ms, ${result.text.length}자, 모델 ${agentModel || 'CLI 기본'})`);
  // [2026-09-22 audit P0] Subscription engines are models too — record the body stage and the
  // D snapshot so the fact-preservation metric and the model-override gate cover this path.
  withActiveRun((run) => {
    const modelLabel = `${cliProvider}(구독)${agentModel ? `:${agentModel}` : ''}`;
    const stage = raw ? `side(${provider})` : 'body';
    run.recordModel(stage, provider, modelLabel);
    if (!raw) run.writeModelOutput(result.text, { stage: 'body', provider, model: modelLabel, finishReason: 'agent' });
  });
  return result.text;
}

export async function callClaude(
  prompt: string,
  temperature: number = 0.9,
  minChars: number = 2000,
  signal?: AbortSignal,
  options: { modelOverride?: string; submissionMode?: GenerationSubmissionMode } = {},
): Promise<string> {
  console.log('[Claude] JSON 형식 준수 요청 - 유니코드 이스케이프 4자리, 쉼표 필수');

  // ✅ [2026-02-24 FIX] 방어적 설정 로드 (callGemini/callPerplexity 패턴 통일)
  let config: any = null;
  try {
    const { loadConfig, applyConfigToEnv } = await import('./configManager.js');
    config = await loadConfig();
    applyConfigToEnv(config);
  } catch (e) {
    console.warn('[Claude] Config 로드 실패 (env 폴백 사용):', e);
  }

  const timeoutMs = getTimeoutMs(minChars, 0, prompt.length);
  console.log(`[Claude] 시작: 목표 ${minChars}자, 타임아웃 ${timeoutMs / 1000}초`);

  // ✅ [2026-03-23 FIX] config에서 직접 API 키를 가져와 전달 (process.env 폴백)
  // callOpenAI와 동일한 패턴: applyConfigToEnv가 빈 문자열일 때 delete하므로 직접 전달 필요
  const rawConfigClaudeKey = config?.claudeApiKey?.trim() || undefined;
  const envClaudeKey = process.env.CLAUDE_API_KEY?.trim() || undefined;
  if (isMaskedSecretValue(rawConfigClaudeKey) && !envClaudeKey) {
    throw new Error('Claude API 키가 실제 키가 아니라 마스킹된 표시값으로 저장되어 있습니다. 환경설정에서 Claude 실제 API 키를 다시 입력해주세요.');
  }
  const configClaudeKey = !isMaskedSecretValue(rawConfigClaudeKey) ? rawConfigClaudeKey : undefined;
  if (configClaudeKey) {
    console.log(`[Claude] ✅ config에서 직접 API 키 로드됨 (길이: ${configClaudeKey.length})`);
  } else {
    console.log(`[Claude] config.claudeApiKey 없음, process.env.CLAUDE_API_KEY 폴백 (${process.env.CLAUDE_API_KEY ? '있음' : '없음'})`);
  }
  const client = getAnthropicClient(configClaudeKey);

  // Resolve legacy UI selectors through the registry; never cross-model fallback.
  const uiSelectedModel = config?.primaryGeminiTextModel || '';
  const customModel = options.modelOverride?.trim()
    || process.env.CLAUDE_STRUCTURED_MODEL?.trim()
    || '';
  const selectedClaudeProfile = resolveTextModelProfileForVendor(
    uiSelectedModel,
    'claude',
    'claude-sonnet',
    customModel,
  );
  const claudeModels = [selectedClaudeProfile.model];
  console.log(`[Claude] UI 선택: ${selectedClaudeProfile.displayName} (${selectedClaudeProfile.tier}) — 폴백 없음`);

  // 환경 변수로 지정된 모델이 있으면 대체
  const modelsToTry = claudeModels;

  let lastError: Error | null = null;
  const allowAutomaticRetry = shouldAllowAutomaticProviderRetry(options.submissionMode);
  const maxAttemptsPerModel = allowAutomaticRetry ? 99 : 1;
  const maxTransientRetriesPerModel = allowAutomaticRetry ? 5 : 0;
  const claudeRateLimitPatienceMs = getClaudeRateLimitPatienceMs();

  // 각 모델을 순차적으로 시도
  for (const modelName of modelsToTry) {
    // adaptive-thinking 모델(temperature 미수용)은 창 하한을 따로 받는다 — 중앙 resolver 가 정한다.
    const effectiveTimeoutMs = getClaudeContentTimeoutMs(minChars, modelName, 0, prompt.length);
    let rateLimitWaitedMs = 0;
    let rateLimitRetryCount = 0;
    let transientRetryCount = 0;
    let claudeEffort = initialClaudeEffort(modelName, 'medium'); // null: not an adaptive-thinking model, or the server refused effort

    for (let retry = 0; retry < maxAttemptsPerModel; retry++) {
      try {
        console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
        console.log(`[Claude] 콘텐츠 생성 시작`);
        console.log(`  • 모델: ${modelName} (${retry + 1})`);
        console.log(`  • 목표 분량: ${minChars}자`);
        console.log(`  • 타임아웃: ${effectiveTimeoutMs / 1000}초${effectiveTimeoutMs !== timeoutMs ? ` (adaptive-thinking 하한 적용, 기본 ${timeoutMs / 1000}초)` : ''}`);
        console.log(`  • Temperature: ${temperature}`);
        console.log(`  • 한도 대기 누적: ${Math.round(rateLimitWaitedMs / 1000)}초`);
        console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

        const startTime = Date.now();

        // ✅ [2026-03-16] promptSplitter 모듈로 system/user 분리 (인라인 코드 제거)
        // Anthropic API는 system을 top-level 파라미터로 받음
        const { system: claudeSystem, user: claudeUser } = splitPromptByMarker(prompt);
        await throttleProviderRequest('Claude', modelName, getClaudeMinIntervalMs(modelName), signal);

        // Prompt caching: Anthropic charges cache writes at 1.25x input and
        // cache reads at 0.1x. Mark the large static system prompt as cacheable
        // so subsequent posts within the 5-minute TTL reuse it at ~90% discount.
        //
        // SDK 0.21.1 safety: this SDK version types `system` as `string` only
        // (messages.d.ts:348), so we pass the array form via `as any` and guard
        // against runtime rejection with a try/catch that falls back to the
        // plain-string system. This keeps the request working even if the
        // server or SDK ever stops accepting the array form.
        //
        // Prompt cache is opt-in. It is a same-request feature when supported,
        // but older SDK/server combinations may reject the array form and cause
        // an extra retry. Keep one-click generation to one provider call by default.
        const CACHE_MIN_CHARS = 4000;
        const cacheDisabled = process.env.CLAUDE_PROMPT_CACHE_DISABLED === '1';
        const cacheOptIn = process.env.CLAUDE_PROMPT_CACHE_ENABLED === '1';
        const useSystemCache = allowAutomaticRetry
          && cacheOptIn
          && !cacheDisabled
          && !!claudeSystem
          && claudeSystem.length >= CACHE_MIN_CHARS;

        // Adaptive-thinking models reject/deprecate temperature. Omitting it
        // lets the current Claude model apply its native quality policy.
        const usesAdaptiveThinking = !supportsClaudeTemperature(modelName);
        const buildRequest = (withCache: boolean): any => ({
          model: modelName,
          max_tokens: usesAdaptiveThinking ? 16384 : 8192,
          ...(usesAdaptiveThinking ? {} : { temperature: temperature }),
          ...claudeEffortField(claudeEffort),
          ...(claudeSystem
            ? {
                system: withCache
                  ? [{ type: 'text', text: claudeSystem, cache_control: { type: 'ephemeral' } }]
                  : claudeSystem,
              }
            : {}),
          messages: [{ role: 'user' as const, content: claudeUser }],
        });

        // ✅ [v2.10.28] Anthropic SDK signal 전달 — 사용자 취소 시 fetch 즉시 abort
        const claudeOpts = signal ? { signal } as any : undefined;
        let createPromise: Promise<any>;
        if (useSystemCache) {
          // Attempt cached form; on any failure that looks like an SDK/schema
          // issue, silently retry with the plain string form.
          createPromise = (async () => {
            try {
              return await (client.messages.create as any)(buildRequest(true), claudeOpts);
            } catch (cacheErr: any) {
              const msg = String(cacheErr?.message || cacheErr || '');
              const looksLikeSchemaError = /system|content|cache_control|type|400|invalid/i.test(msg);
              if (looksLikeSchemaError) {
                console.warn(`[Claude] ⚠️ 캐시 적용 요청 거부됨 (${msg.substring(0, 120)}) → 레거시 string 형식으로 재시도`);
                return await (client.messages.create as any)(buildRequest(false), claudeOpts);
              }
              throw cacheErr;
            }
          })();
        } else {
          createPromise = (client.messages.create as any)(buildRequest(false), claudeOpts);
        }

        const response = await withProviderTimeout(
          createPromise,
          effectiveTimeoutMs,
          `Claude API 호출 시간 초과 (${effectiveTimeoutMs / 1000}초)`,
          signal,
        );

        const responseTime = Date.now() - startTime;
        console.log(`[Claude] API 응답 수신: ${responseTime}ms`);
        console.log(`[Claude] ${describeClaudeResponse(response, claudeEffort)}`);
        // Count the call before any failure below: a reply cut at max_tokens was billed in full.
        const claudeUsage = (response as any).usage;
        const cacheCreate = claudeUsage?.cache_creation_input_tokens || 0;
        const cacheRead = claudeUsage?.cache_read_input_tokens || 0;
        // Anthropic usage fields are disjoint: input_tokens excludes cached
        // segments. Pass cache counts separately so the tracker applies the
        // 1.25x (write) / 0.1x (read) multipliers instead of full input price.
        trackApiUsage('claude', {
          inputTokens: claudeUsage?.input_tokens || 0,
          outputTokens: claudeUsage?.output_tokens || 0,
          cacheCreationTokens: cacheCreate,
          cacheReadTokens: cacheRead,
          model: modelName,
        });

        // 텍스트 추출
        let text = (response.content as any[])
          .map((block: any) => ('text' in block ? block.text : ''))
          .join('');

        // ✅ UTF-8 인코딩 문제 해결 (한글 깨짐 방지)
        const hasKorean = /[가-힣]/.test(text);
        const hasReplacementChar = text.includes('\ufffd') || text.includes('�');

        if (!hasKorean || hasReplacementChar) {
          console.log('[Claude] 한글 인코딩 문제 감지, 복구 시도...');
          text = fixUtf8Encoding(text);
        }

        console.log('[Claude] 응답 길이:', text.length, '자');

        // [2026-09-22 audit P0] stop_reason=max_tokens is OUTPUT_TRUNCATED, not success.
        // [2026-12-08] An empty body that hit the cap is the same thing (thinking used the whole budget), so it takes the
        //   one same-model lower-effort retry in the catch below. The run is marked truncated only when that path ends in failure.
        const claudeStopReason = String((response as any)?.stop_reason || '');
        const claudeTruncated = isTruncatedFinishReason('claude', claudeStopReason);
        if (!text.trim() && !claudeTruncated) {
          throw new Error('Claude 응답이 비어 있습니다.');
        }
        if (claudeTruncated) {
          console.error(`[Claude] ❌ OUTPUT_TRUNCATED (stop_reason=${claudeStopReason}, ${text.length}자) — 잘린 응답을 성공으로 처리하지 않습니다`);
          throw new OutputTruncatedError('claude', modelName, claudeStopReason, text, Number((response as any)?.usage?.output_tokens || 0));
        }

        // ✅ [2026-03-19] 사용량 추적 (the tracker call itself runs right after the reply arrives, above)
        if (useSystemCache) {
          if (cacheRead > 0) {
            console.log(`[Claude] 💰 캐시 히트: ${cacheRead} 토큰 재사용 (0.1x 단가) — 절감 적용됨`);
          } else if (cacheCreate > 0) {
            console.log(`[Claude] 📝 캐시 생성: ${cacheCreate} 토큰 write (1.25x 단가, 이후 5분간 재사용 가능)`);
          } else {
            console.log(`[Claude] ⚠️ 캐시 미적용: 시스템 프롬프트가 1024 토큰 미만이거나 서버가 스킵`);
          }
        }
        const elapsed = (Date.now() - startTime) / 1000;
        console.log(`✅ [Claude] 생성 완료: ${text.length}자, ${elapsed.toFixed(1)}초`);
        withActiveRun((run) => {
          run.recordModel(minChars < 1000 ? 'side(claude)' : 'body', 'claude', modelName);
          if (minChars >= 1000) run.writeModelOutput(text, { stage: 'body', provider: 'claude', model: modelName, finishReason: claudeStopReason || 'end_turn' });
        });
        return text;

      } catch (error) {
        lastError = error as Error;
        if (error instanceof OutputTruncatedError) {
          const lowered = effortAfterTruncation(claudeEffort); // medium -> low, once; null: nothing left to lower
          if (!lowered) { // never retried as a transient error
            withActiveRun((run) => run.updateMeta({ outputTruncated: true })); // only a truncation nothing recovered marks the run
            throw finalizeClaudeTruncation(error, claudeEffort);
          }
          console.warn(`[Claude] ✂️ OUTPUT_TRUNCATED (${error.finishReason}, ${error.partialText.length}자) → effort ${claudeEffort} → ${lowered} 로 같은 모델 1회 재호출`);
          claudeEffort = lowered;
          retry -= 1; // the one same-model retry gets its own slot even in single-submission mode
          continue;
        }
        if (claudeEffort && isClaudeEffortRejectionError(error)) { // an unbilled 400: repeat the same request once, minus effort
          console.warn(`[Claude] ⚠️ ${modelName} 이 effort 설정을 받지 않아 빼고 같은 모델로 1회 재호출`);
          rememberClaudeEffortRejected(modelName);
          claudeEffort = null;
          retry -= 1;
          continue;
        }
        const errorMessage = (error as Error).message?.toLowerCase() || '';
        const errorStr = safeStringifyError(error).toLowerCase();
        const statusText = String((error as any)?.status ?? (error as any)?.response?.status ?? '');

        // ✅ [2026-02-24 FIX] 에러 분류: 즉시 실패 vs 재시도 가능 vs 다음 모델

        // 1) 인증 오류 → 즉시 throw (재시도 무의미)
        const isAuthError = errorMessage.includes('401') || errorMessage.includes('403') ||
          errorMessage.includes('unauthorized') || errorMessage.includes('forbidden') ||
          errorMessage.includes('invalid api key') || errorMessage.includes('invalid_api_key') ||
          errorMessage.includes('authentication');
        if (isAuthError) {
          throw new Error(`Claude API 키가 유효하지 않습니다. 환경설정에서 API 키를 확인해주세요.\n원본 오류: ${(error as Error).message}`);
        }

        // 2) 크레딧 부족 오류 → 즉시 throw
        const isCreditError = errorMessage.includes('credit') ||
          errorMessage.includes('balance') || errorMessage.includes('too low') ||
          errorStr.includes('credit');
        if (isCreditError) {
          throw new Error(
            `Claude API 크레딧이 부족합니다. Anthropic Console에서 크레딧을 충전해주세요.\n` +
            `원본 오류: ${(error as Error).message}`
          );
        }

        // 3) 모델 없음/접근 불가 → 즉시 throw with 친절 안내 (v2.7.37)
        const isModelNotFound = (errorMessage.includes('not_found') && errorMessage.includes('model')) ||
          (errorMessage.includes('404') && (errorMessage.includes('model') || errorStr.includes('not_found'))) ||
          errorMessage.includes('does not exist') ||
          errorMessage.includes('does not have access');
        if (isModelNotFound) {
          // ✅ [v2.7.37] sonnet/opus 안 됨 보고 대응 — 친절 진단 메시지
          const isSonnetOrOpus = modelName.includes('sonnet') || modelName.includes('opus');
          if (isSonnetOrOpus) {
            throw new Error(
              `Claude ${modelName} 모델에 접근할 수 없습니다.\n` +
              `\n` +
              `가능한 원인:\n` +
              `1. Anthropic Console(console.anthropic.com)에 로그인 → Settings → Plan 확인\n` +
              `2. 무료/체험 등급 키는 Sonnet/Opus 미접근. 유료 결제 필요\n` +
              `3. 신규 모델은 활성화 신청 필요할 수 있음 (workspace 설정)\n` +
              `4. Claude Haiku는 작동 확인됨 — 같은 키로 Haiku 사용 또는 Console에서 권한 확인\n` +
              `\n` +
              `원본 오류: ${(error as Error).message}`
            );
          }
          console.log(`[Claude] ⚠️ 모델 ${modelName} 없음, 다음 모델 시도`);
          break;
        }

        const isRateLimit = statusText === '429' ||
          errorMessage.includes('429') ||
          errorMessage.includes('rate limit') ||
          errorMessage.includes('too many requests');
        if (isRateLimit) {
          const fallbackWaitMs = Math.min(10_000 * Math.pow(1.5, rateLimitRetryCount), 90_000);
          const waitMs = getClaudeRateLimitWaitMs(error, fallbackWaitMs);
          const nextWaitedMs = rateLimitWaitedMs + waitMs;

          if (allowAutomaticRetry && nextWaitedMs <= claudeRateLimitPatienceMs) {
            rateLimitRetryCount++;
            rateLimitWaitedMs = nextWaitedMs;
            recordProviderRateLimitBackoff('Claude', modelName, waitMs);
            const logMsg =
              `⏳ [Claude ${modelName}] 요청/토큰 한도 대기 — ${Math.round(waitMs / 1000)}초 후 같은 모델로 자동 재시도 ` +
              `(누적 ${formatWaitDurationKo(rateLimitWaitedMs)}/${formatWaitBudgetKo(claudeRateLimitPatienceMs)}, 자동 폴백 없음)`;
            console.warn(logMsg);
            if (typeof (globalThis as any).window !== 'undefined' && typeof (globalThis as any).window.appendLog === 'function') {
              (globalThis as any).window.appendLog(logMsg);
            }
            await sleepWithAbort(waitMs, signal);
            continue;
          }

          throw new Error(
            `Claude API 요청/토큰 한도(RPM/TPM)를 초과했습니다. 앱이 같은 모델로 ${formatWaitDurationKo(rateLimitWaitedMs)} 대기했지만 아직 제한이 풀리지 않았습니다.\n` +
            `원본 오류: ${(error as Error).message}`
          );
        }

        // 4) 재시도 가능한 에러 → 대기 후 재시도 (같은 모델)
        const isBillableEmptyResponse =
          errorMessage.includes('비어 있습니다') || errorMessage.includes('empty');
        if (isBillableEmptyResponse && !allowPaidEmptyResponseRetry) {
          throw new Error(
            `Claude가 빈 응답을 반환했습니다. 추가 비용을 막기 위해 자동 재호출하지 않았습니다. 원본 오류: ${(error as Error).message}`,
          );
        }

        const isRetryable =
          errorMessage.includes('overloaded') ||
          errorMessage.includes('529') || // Anthropic overloaded
          errorMessage.includes('500') || errorMessage.includes('502') || errorMessage.includes('503') ||
          errorMessage.includes('server error') || errorMessage.includes('internal error') ||
          errorMessage.includes('시간 초과') || errorMessage.includes('timeout') ||
          (isBillableEmptyResponse && allowPaidEmptyResponseRetry) ||
          errorMessage.includes('network') || errorMessage.includes('fetch') ||
          errorMessage.includes('econnreset') || errorMessage.includes('econnrefused');

        if (isRetryable) {
          console.log(`[Claude] ⚠️ ${modelName} 재시도 가능 에러 (${transientRetryCount + 1}/${maxTransientRetriesPerModel + 1}): ${(error as Error).message}`);
          if (transientRetryCount < maxTransientRetriesPerModel) {
            const delay = Math.min(2000 * Math.pow(2, transientRetryCount), 30000) + Math.floor(Math.random() * 1000);
            transientRetryCount++;
            console.log(`[Claude] 🔄 ${delay}ms 후 재시도...`);
            await sleepWithAbort(delay, signal);
            continue; // 같은 모델 재시도
          }
          throw new Error(`Claude API 일시 오류가 반복되어 중단했습니다. 원본 오류: ${(error as Error).message}`);
        }

        // 5) 알 수 없는 에러 → 선택 모델 유지 원칙상 즉시 명확히 실패
        throw new Error(`Claude API 오류: ${(error as Error).message}`);
      }
    }
  }

  // 모든 모델 시도 실패
  throw new Error(
    `Claude 모델을 사용할 수 없습니다. 시도한 모델: ${modelsToTry.join(', ')}\n` +
    `마지막 오류: ${lastError?.message || '알 수 없는 오류'}`
  );
}

/**
 * ✅ [2026-02-08] Gemini Google Search Grounding 기반 웹 리서치
 * - 네이버 API/RSS 소스 수집 실패 시 Google 검색을 통해 정보 수집
 * - 공식 사이트, 전문 블로그, 뉴스 등에서 신뢰성 높은 정보 직접 리서치
 * - 키워드에 대한 전문적/체계적 콘텐츠를 생성 소스로 반환
 */
/**
 * ✅ [2026-02-08] Perplexity Sonar 실시간 웹 검색 기반 리서치
 * - 네이버 API/RSS 소스 수집 실패 시 Perplexity의 실시간 웹 검색으로 정보 수집
 * - Sonar 모델은 검색 + 생성이 통합되어 있어 리서치에 최적
 * - Gemini Grounding보다 먼저 시도 (더 빠르고 가벼움)
 */
/**
 * ✅ [2026-02-08] Gemini Grounding 기반 공식 사이트 URL 검색
 * - 글 내용/키워드를 분석하여 관련 공식 사이트 URL을 동적으로 검색
 * - HTTP HEAD 요청으로 URL 유효성 검증 (404/에러 페이지 차단)
 * - 행동 유발 카테고리 (비즈니스, 티켓, 여행 등)에서 활용
 */
export async function findRelevantOfficialSite(
  keyword: string,
  category?: string,
  bodySnippet?: string
): Promise<{
  url: string;
  siteName: string;
  description: string;
  success: boolean;
}> {
  console.log(`\n🔗 [공식사이트 검색] 키워드: "${keyword}", 카테고리: "${category || '미지정'}"`);
  const emptyResult = { url: '', siteName: '', description: '', success: false };

  try {
    // API 키 로드
    let apiKey: string | undefined;
    try {
      const { loadConfig, applyConfigToEnv } = await import('./configManager.js');
      const config = await loadConfig();
      applyConfigToEnv(config);
      apiKey = config?.geminiApiKey?.trim() || process.env.GEMINI_API_KEY;
      // [2026-07-30] 이 조회도 googleSearch 도구를 붙여 과금된다. 비용 보호 기본 OFF —
      // 못 찾으면 링크를 넣지 않을 뿐이고, URL을 지어내는 것보다 안전하다.
      if (!isGroundingExplicitlyEnabled(config as any)) {
        console.log(`[공식사이트 검색] ${describeGroundingDecision(false)} — 조회 생략`);
        return emptyResult;
      }
    } catch (e) {
      // 설정을 못 읽으면 과금하지 않는다 (fail-closed).
      console.warn('[공식사이트 검색] ⚠️ 설정 확인 실패 → 비용 보호로 생략');
      return emptyResult;
    }

    if (!apiKey) {
      console.log('[공식사이트 검색] ⚠️ Gemini API 키 없음');
      return emptyResult;
    }

    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const client = new GoogleGenerativeAI(apiKey.trim());

    // 키워드 컨텍스트 활용
    const contextInfo = bodySnippet
      ? `\n글 내용 요약: "${bodySnippet.substring(0, 300)}"`
      : '';

    const searchPrompt = `
아래 키워드/주제에 대해 Google 검색을 통해 일반 사용자들이 실제로 방문하는 가장 대표적인 공식 사이트 URL을 1개만 찾아주세요.

키워드: "${keyword}"
카테고리: "${category || '일반'}"${contextInfo}

[중요 조건]
1. 반드시 실제 존재하는, 접속 가능한 URL만 제공
2. 공공기관, 정부 사이트, 공식 브랜드 사이트, 대형 서비스 사이트 우선
3. 에러 페이지, 없는 페이지, 리다이렉트만 되는 페이지 절대 금지
4. 네이버 블로그, 개인 블로그, 광고성 페이지 절대 금지
5. 사용자가 해당 주제에 대해 실제로 "여기를 방문해야겠다"고 느낄 사이트

[예시]
- "청년 지원금" → https://www.youthcenter.go.kr (온라인청년센터)
- "인터파크 티켓" → https://tickets.interpark.com (인터파크 티켓)
- "여권 발급" → https://www.passport.go.kr (여권 안내)
- "건강검진 예약" → https://www.nhis.or.kr (국민건강보험공단)
- "KTX 예매" → https://www.letskorail.com (한국철도공사)

[출력 형식 - 반드시 아래 형식으로만 응답]
URL: (실제 URL)
사이트명: (사이트 이름)
설명: (한 줄 설명)
`.trim();

    const model = client.getGenerativeModel({
      model: GEMINI_TEXT_MODELS.FLASH,
      // @ts-ignore
      tools: [{ googleSearch: {} }],
    });

    const result = await Promise.race([
      model.generateContent({
        contents: [{ role: 'user', parts: [{ text: searchPrompt }] }],
        generationConfig: {
          temperature: 0.1, // 정확도 최우선
          maxOutputTokens: 500,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('공식사이트 검색 타임아웃 (30초)')), 30000)
      ),
    ]);

    const text = result.response.text().trim();
    if (!text) {
      console.log('[공식사이트 검색] ⚠️ 빈 응답');
      return emptyResult;
    }

    // URL 추출
    const urlMatch = text.match(/URL:\s*(https?:\/\/[^\s\n]+)/i);
    const siteNameMatch = text.match(/사이트명:\s*(.+)/);
    const descMatch = text.match(/설명:\s*(.+)/);

    if (!urlMatch || !urlMatch[1]) {
      // 텍스트에서 URL 직접 추출 시도
      const fallbackUrl = text.match(/(https?:\/\/[^\s\n\)]+)/);
      if (!fallbackUrl) {
        console.log('[공식사이트 검색] ⚠️ URL을 추출할 수 없음');
        return emptyResult;
      }
      // URL만 추출된 경우
      const rawUrl = fallbackUrl[1].replace(/[.,;:!?]$/, '');
      const validated = await validateUrl(rawUrl);
      if (!validated) return emptyResult;
      return { url: rawUrl, siteName: keyword, description: '', success: true };
    }

    const rawUrl = urlMatch[1].replace(/[.,;:!?]$/, '');
    const siteName = siteNameMatch?.[1]?.trim() || keyword;
    const description = descMatch?.[1]?.trim() || '';

    // ✅ URL 유효성 검증 (HTTP HEAD)
    const isValid = await validateUrl(rawUrl);
    if (!isValid) {
      console.log(`[공식사이트 검색] ❌ URL 검증 실패: ${rawUrl}`);
      return emptyResult;
    }

    console.log(`✅ [공식사이트 검색] 검증 완료: ${siteName} (${rawUrl})`);
    return { url: rawUrl, siteName, description, success: true };

  } catch (error) {
    console.warn(`[공식사이트 검색] ⚠️ 실패: ${(error as Error).message}`);
    return emptyResult;
  }
}

/**
 * URL 유효성 검증: HTTP HEAD 요청으로 200 응답인지 확인
 * 에러 페이지, 404, 리다이렉트 루프 등 차단
 */
async function validateUrl(url: string): Promise<boolean> {
  try {
    console.log(`   🔍 URL 검증 중: ${url}`);

    // 기본 형식 검증
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;

    // 블랙리스트: 블로그, 광고, 검색 페이지 차단
    const blacklist = [
      'blog.naver.com', 'tistory.com', 'brunch.co.kr',
      'google.com/search', 'search.naver.com',
      'ad.', 'ads.', 'click.', 'redirect.',
      'bit.ly', 'goo.gl', 'tinyurl.com', // 단축 URL 차단
    ];
    if (blacklist.some(bl => url.includes(bl))) {
      console.log(`   ❌ 블랙리스트 URL: ${url}`);
      return false;
    }

    // ✅ [2026-02-08 강화] GET 요청으로 실제 페이지 내용까지 검증
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
      },
    });

    clearTimeout(timeoutId);

    // 1단계: HTTP 상태 코드 확인
    if (!response.ok) {
      console.log(`   ❌ HTTP 오류: ${response.status} ${url}`);
      return false;
    }

    // ✅ [2026-07-02] 200이지만 redirect follow 후 최종 URL이 에러 페이지인 경우 차단.
    //   실측: bokjiro.go.kr/ssis-crms → 200 + 최종 /error/error.html (본문 문구 스캔으론 못 걸러짐).
    //   canonical 판정은 automation/editorOfficialSiteTail.ts의 isErrorPageUrl과 동일 규칙.
    try {
      const finalUrl = (response as { url?: string }).url || url;
      const finalPath = new URL(finalUrl).pathname.toLowerCase();
      if (/(?:^|\/)(?:error|errors|404|403|500|nopage|not[-_]?found)(?:\/|\.|$)|error[._-]?(?:page|html?|jsp|do|aspx?|php)/i.test(finalPath)) {
        console.log(`   ❌ 에러 페이지 리다이렉트 감지: ${finalUrl} (원본: ${url})`);
        return false;
      }
    } catch { /* URL 파싱 실패 시 기존 흐름 유지 */ }

    // 2단계: 페이지 본문에서 에러 페이지 키워드 감지
    const body = await response.text();
    const bodyLower = body.toLowerCase().substring(0, 5000); // 앞부분만 확인

    // 에러 페이지 감지 키워드 (한국어 + 영어)
    const errorKeywords = [
      // 한국어 에러 페이지
      '페이지를 찾을 수 없습니다',
      '요청하신 페이지를 찾을 수 없',
      '존재하지 않는 페이지',
      '잘못된 주소',
      '페이지가 존재하지 않',
      '서비스 점검 중',
      '접근 권한이 없습니다',
      '서비스 종료',
      '준비 중입니다',
      // 영어 에러 페이지
      'page not found',
      '404 not found',
      'this page doesn\'t exist',
      'the page you requested',
      'cannot be found',
      'no longer available',
      'has been removed',
      'access denied',
      '403 forbidden',
      '500 internal server error',
      'service unavailable',
      'under maintenance',
      'coming soon',
    ];

    const isErrorPage = errorKeywords.some(kw => bodyLower.includes(kw));

    if (isErrorPage) {
      // title 태그로 교차 확인
      const titleMatch = body.match(/<title[^>]*>([^<]+)<\/title>/i);
      const pageTitle = titleMatch?.[1]?.trim() || '';
      console.log(`   ❌ 에러 페이지 감지! title: "${pageTitle.substring(0, 50)}" URL: ${url}`);
      return false;
    }

    // 3단계: 페이지에 실질적인 콘텐츠가 있는지 확인
    // body가 너무 짧으면 빈 페이지로 간주 (리다이렉트 루프 등)
    if (body.length < 200) {
      console.log(`   ❌ 빈 페이지/리다이렉트: 본문 ${body.length}자 ${url}`);
      return false;
    }

    console.log(`   ✅ URL 검증 통과: ${response.status} (${body.length}자) ${url}`);
    return true;
  } catch (error) {
    console.log(`   ❌ URL 접속 불가: ${(error as Error).message}`);
    return false;
  }
}

export async function researchWithPerplexity(keyword: string): Promise<{
  content: string;
  title: string;
  success: boolean;
}> {
  console.log(`\n🔍 [Perplexity Research] 실시간 웹 검색 리서치 시작: "${keyword}"`);
  const startTime = Date.now();

  try {
    // API 키 확인
    let apiKey: string | undefined;
    let perplexityModel: string = 'sonar';
    try {
      const { loadConfig, applyConfigToEnv } = await import('./configManager.js');
      const config = await loadConfig();
      applyConfigToEnv(config);
      apiKey = config?.perplexityApiKey?.trim() || process.env.PERPLEXITY_API_KEY;
      perplexityModel = config?.perplexityModel || process.env.PERPLEXITY_MODEL || 'sonar';
    } catch (e) {
      apiKey = process.env.PERPLEXITY_API_KEY;
      perplexityModel = process.env.PERPLEXITY_MODEL || 'sonar';
    }

    if (!apiKey) {
      console.log('[Perplexity Research] ⚠️ Perplexity API 키 없음 → 건너뜀');
      return { content: '', title: '', success: false };
    }

    const OpenAI = (await import('openai')).default;
    const client = new OpenAI({
      apiKey: apiKey.trim(),
      baseURL: 'https://api.perplexity.ai',
    });

    const researchPrompt = `
아래 키워드에 대해 실시간 웹 검색을 통해 최신 정보를 수집하고,
블로그 글 작성에 활용할 수 있는 체계적인 리서치 자료를 한국어로 작성해주세요.

🔍 키워드: "${keyword}"

[필수 수집 항목]
1. 핵심 정보: 정의, 개념, 배경
2. 상세 내용: 특징, 장단점, 종류/분류
3. 실용 정보: 구체적 방법, 팁, 주의사항
4. 최신 동향: 트렌드, 통계, 최근 변화
5. 전문가 의견: 공식 기관/브랜드 정보

[출력 규칙]
- 각 항목을 소제목과 함께 구조화
- 구체적인 수치, 날짜, 출처 포함
- 최소 2000자 이상 상세히 작성
- 실제 검색 결과 기반으로 정확하게 작성
- 서두 안내문, 자료 소개, 후속 제안(제목 후보·홍보 문구·완성 글 제안 등), 맺음 인사는 쓰지 않는다. 사실 항목만 쓴다.
`.trim();

    const response = await Promise.race([
      client.chat.completions.create({
        model: perplexityModel, // ✅ [2026-03-19 FIX] 하드코딩 'sonar' 제거 → 사용자 설정 perplexityModel 존중
        messages: [
          {
            role: 'system',
            content: '당신은 전문 리서치 어시스턴트입니다. 실시간 웹 검색 결과를 바탕으로 정확하고 최신의 정보를 체계적으로 정리합니다.'
          },
          { role: 'user', content: researchPrompt },
        ],
        max_tokens: 4096,
        temperature: 0.3,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Perplexity 리서치 타임아웃 (60초)')), 60000)
      ),
    ]);

    const content = response.choices[0]?.message?.content?.trim() || '';

    if (!content || content.length < 200) {
      console.warn(`[Perplexity Research] ⚠️ 결과 부족 (${content?.length || 0}자)`);
      return { content: '', title: '', success: false };
    }

    // HTML 태그 정리
    const cleanedContent = content
      .replace(/<\/?u>/gi, '')
      .replace(/<\/?b>/gi, '')
      .replace(/<\/?i>/gi, '')
      .replace(/<\/?em>/gi, '')
      .replace(/<\/?strong>/gi, '');

    const elapsed = Date.now() - startTime;
    console.log(`✅ [Perplexity Research] 리서치 완료! ${cleanedContent.length}자 (${elapsed}ms)`);

    // [2026-09-03 self-run 08:14] A research note has no title — its first line is a section
    // header ("## 핵심 정보: 정의, 개념, 배경"). Taking it as the title fed sourceAssembler's
    // baseTitle and the article came out as "핵심 정보: 정의 주말에 떠나는 …". The keyword is the title.
    // Chat intro/offer lines are not material either — see researchNoteHygiene.
    return { content: stripResearchNoteChatter(cleanedContent), title: keyword, success: true };
  } catch (error) {
    const errMsg = (error as Error).message;
    // API 키 오류는 로그만 남기고 조용히 실패
    if (errMsg.includes('401') || errMsg.includes('API key') || errMsg.includes('unauthorized')) {
      console.log(`[Perplexity Research] ⚠️ API 키 인증 실패 → 건너뜀`);
    } else {
      console.warn(`[Perplexity Research] ⚠️ 리서치 실패: ${errMsg}`);
    }
    return { content: '', title: '', success: false };
  }
}

export async function researchWithGeminiGrounding(keyword: string): Promise<{
  content: string;
  title: string;
  sources: string[];
  success: boolean;
}> {
  console.log(`\n🔍 [Gemini Grounding] Google 검색 기반 웹 리서치 시작: "${keyword}"`);
  const startTime = Date.now();

  try {
    // API 키 로드
    let apiKey: string | undefined;
    try {
      const { loadConfig, applyConfigToEnv } = await import('./configManager.js');
      const config = await loadConfig();
      applyConfigToEnv(config);
      apiKey = config?.geminiApiKey?.trim() || process.env.GEMINI_API_KEY;
    } catch (e) {
      apiKey = process.env.GEMINI_API_KEY;
    }

    if (!apiKey) {
      console.warn('[Gemini Grounding] ⚠️ Gemini API 키 없음');
      return { content: '', title: '', sources: [], success: false };
    }

    // [2026-07-30] 함수 레벨 비용 게이트 — 호출자가 여러 곳(수집 폴백, 웹 리서치)이라
    // 각 호출부만 막으면 새 경로가 생길 때 다시 새어나간다. 여기서 최종 차단한다.
    try {
      const { loadConfig: loadCfgForGrounding } = await import('./configManager.js');
      const groundingCfg = await loadCfgForGrounding();
      if (!isGroundingExplicitlyEnabled(groundingCfg as any)) {
        console.log(`[Gemini Grounding] ${describeGroundingDecision(false)} — 리서치 생략`);
        return { content: '', title: '', sources: [], success: false };
      }
    } catch {
      // 설정을 못 읽으면 과금 쪽으로 기울지 않는다 (fail-closed).
      console.warn('[Gemini Grounding] ⚠️ 설정 확인 실패 → 비용 보호로 생략');
      return { content: '', title: '', sources: [], success: false };
    }

    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const client = new GoogleGenerativeAI(apiKey.trim());

    // Research uses the current balanced model; no hidden cross-tier fallback.
    const modelsToTry = [GEMINI_TEXT_MODELS.FLASH];

    const researchPrompt = `
당신은 전문 리서치 어시스턴트입니다. 아래 키워드/주제에 대해 Google 검색을 통해 최신 정보를 수집하고, 
블로그 글 작성에 활용할 수 있는 체계적인 리서치 자료를 작성해주세요.

🔍 키워드: "${keyword}"

[필수 수집 항목]
1. 핵심 정보: 정의, 개념, 배경
2. 상세 내용: 특징, 장단점, 종류/분류
3. 실용 정보: 구체적 방법, 팁, 주의사항
4. 최신 동향: 트렌드, 통계, 최근 변화
5. 전문가 의견: 공식 기관/브랜드 정보

[출력 형식]
- 한국어로 작성
- 각 항목을 소제목과 함께 구조화
- 구체적인 수치, 날짜, 출처 포함
- 분량 기준 없음. 확인된 것만 쓰고 없으면 짧아도 된다 — 채우려고 일반론을 덧붙이지 마라
- 실제 정보 기반으로 정확하게 작성 (추측 금지)
`.trim();

    for (const modelName of modelsToTry) {
      try {
        console.log(`[Gemini Grounding] 모델 ${modelName}으로 리서치 시도...`);

        const model = client.getGenerativeModel({
          model: modelName,
          // @ts-ignore - googleSearch tool은 SDK 타입에 아직 미반영될 수 있음
          tools: [{ googleSearch: {} }],
        });

        const result = await Promise.race([
          model.generateContent({
            contents: [{ role: 'user', parts: [{ text: researchPrompt }] }],
            generationConfig: {
              temperature: 0.3, // 정보 정확도를 위해 낮은 temperature
              maxOutputTokens: 8000,
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Grounding 타임아웃 (90초)')), 90000)
          ),
        ]);

        const response = result.response;
        const text = response.text();

        if (!text || text.trim().length < 200) {
          console.warn(`[Gemini Grounding] ⚠️ ${modelName}: 결과 부족 (${text?.length || 0}자)`);
          continue;
        }

        // 출처(grounding sources) 추출
        const sources: string[] = [];
        try {
          const candidates = response.candidates;
          if (candidates && candidates[0]) {
            const groundingMetadata = (candidates[0] as any).groundingMetadata;
            if (groundingMetadata?.groundingChunks) {
              for (const chunk of groundingMetadata.groundingChunks) {
                if (chunk.web?.uri) {
                  sources.push(chunk.web.uri);
                }
              }
            }
            if (groundingMetadata?.webSearchQueries) {
              console.log(`[Gemini Grounding] 검색 쿼리: ${groundingMetadata.webSearchQueries.join(', ')}`);
            }
          }
        } catch (e) {
          // 출처 추출 실패는 무시
        }

        const elapsed = Date.now() - startTime;
        console.log(`✅ [Gemini Grounding] 리서치 완료! ${text.length}자, ${sources.length}개 출처 (${elapsed}ms)`);

        // [2026-09-03] Same as researchWithPerplexity: a grounding note's first line is a section
        // header, not a title. The keyword stays the title.
        return {
          content: stripResearchNoteChatter(text),
          title: keyword,
          sources,
          success: true,
        };
      } catch (modelError) {
        const errMsg = (modelError as Error).message;
        console.warn(`[Gemini Grounding] ⚠️ ${modelName} 실패: ${errMsg}`);

        // 타임아웃이면 다음 모델 시도
        if (errMsg.includes('타임아웃')) continue;
        // 모델 미지원이면 다음 모델 시도
        if (errMsg.includes('404') || errMsg.includes('not found') || errMsg.includes('not supported')) continue;
        // 기타 오류도 다음 모델 시도
        continue;
      }
    }

    console.warn('[Gemini Grounding] ⚠️ 모든 모델에서 리서치 실패');
    return { content: '', title: '', sources: [], success: false };
  } catch (error) {
    console.error(`[Gemini Grounding] ❌ 리서치 실패: ${(error as Error).message}`);
    return { content: '', title: '', sources: [], success: false };
  }
}

type ContentPromptVariant = 'legacy' | 'v3';

/**
 * Post-draft model calls below use legacy prompts or unstructured responses.
 * Only the exact legacy driver may execute them; unknown runtime values fail closed.
 */
export function shouldRunLegacyPostDraftLlm(promptVariant: unknown): boolean {
  return promptVariant === 'legacy';
}

/**
 * URL 모드인데 키워드가 비어 있으면 원문에서 핵심 검색 키워드를 정해 metadata에 채운다.
 * 이미 사용자가 키워드를 넣었으면 손대지 않는다.
 */
/**
 * [2026-09-03 사장님] 보조 LLM 호출(키워드 선정·소제목 보정)은 사용자가 고른 엔진으로만 — 벤더 하드코딩 금지,
 * 키 있는 다른 벤더로 조용히 넘어가지 않는다. 고른 엔진의 키/구독이 없으면 null (호출 측이 그 단계를 건너뛴다).
 */
const museGenerationSignal = new AsyncLocalStorage<AbortSignal | undefined>();

function isMuseTextProvider(value: unknown): value is 'muse-web' | 'muse-code' {
  return value === 'muse-web' || value === 'muse-code';
}

async function callMuseText(
  provider: 'muse-web' | 'muse-code',
  prompt: string,
  options: { signal?: AbortSignal; timeoutMs?: number; stage?: string } = {},
): Promise<string> {
  const generate = provider === 'muse-code' ? runMuseCodeText : generateMuseWebText;
  const text = await generate(prompt, { signal: options.signal ?? museGenerationSignal.getStore(), timeoutMs: options.timeoutMs });
  withActiveRun(run => {
    run.recordModel(options.stage || `side(${provider})`, provider, provider);
    if (options.stage === 'body') run.writeModelOutput(text, { stage: 'body', provider, model: provider, finishReason: 'complete' });
  });
  return text;
}

interface SideTaskRoute {
  readonly engine: string;
  /** True for subscription CLIs (codex/claude/gemini) — they take minutes, not seconds. */
  readonly subscription?: boolean;
  readonly callModel: (prompt: string, options?: { maxTokens?: number; timeoutMs?: number; signal?: AbortSignal }) => Promise<string>;
}

/**
 * [2026-09-22 audit P0] Side calls that touch the article (blueprint, throughline judge,
 * quote patch, heading repair, issue discipline) are quality-critical: they run on the
 * user's own primary model ('quality' tier). Mechanical helpers (keyword picking) keep
 * the cheap 'utility' tier. Every resolved model is recorded on the active generation run.
 */
async function resolveSideTaskRoute(
  source: ContentSource,
  stage: string = 'side-task',
  tier: 'quality' | 'utility' = 'quality',
): Promise<SideTaskRoute | null> {
  const { loadConfig } = await import('./configManager.js');
  const { resolveSelectedEngineRoute } = await import('./main/ipc/paraphraseAnalysisHandlers.js');
  const config = ((await loadConfig().catch(() => null)) as Record<string, unknown> | null) ?? {};
  const generator = String(source.generator || '').trim();
  const selected = generator || config.primaryGeminiTextModel;
  if (isMuseTextProvider(selected)) {
    return { engine: selected, subscription: true, callModel: (prompt, options) => callMuseText(selected, prompt, { signal: options?.signal, timeoutMs: options?.timeoutMs, stage }) };
  }
  const route = resolveSelectedEngineRoute(generator, config, { tier });
  if (route) {
    withActiveRun((run) => run.recordModel(`${stage}(${tier})`, generator, route.engine));
    console.log(`[SideTask] ${stage}: engine=${route.engine} tier=${tier} (selected=${generator})`);
  }
  return route;
}

/**
 * [2026-09-22 P1] One batched relevance judge for ambiguous-band sources. Returns null when the
 * selected engine has no route (then the lexical verdict stands) or the answer cannot be parsed.
 */
async function judgeAmbiguousSources(
  source: ContentSource,
  keyword: string,
  entries: ReadonlyArray<{ id: string; title: string; score: number }>,
  documents: ReadonlyArray<{ id: string; title: string; body: string; cleanedBody?: string }>,
): Promise<Record<string, { verdict: 'accept' | 'reject' | 'unknown'; model: string }> | null> {
  const route = await resolveSideTaskRoute(source, 'source-judge', 'utility');
  if (!route) {
    console.log(`[SourceJudge] 선택 엔진 라우트 없음 — 애매 자료 ${entries.length}건은 어휘 판정 유지`);
    return null;
  }
  const byId = new Map(documents.map((d) => [d.id, d] as const));
  const items = entries.slice(0, 6).map((e) => {
    const d = byId.get(e.id);
    const body = String(d?.cleanedBody ?? d?.body ?? '').replace(/\s+/g, ' ').slice(0, 600);
    return `- id: ${e.id}
  제목: ${String(d?.title || e.title).slice(0, 120)}
  본문 앞부분: ${body}`;
  }).join('\n');
  const prompt = `주제 "${keyword}"에 대한 블로그 글의 근거 자료로 아래 문서가 실제로 그 주제를 다루는지 판정하라.
제목·검색 스니펫에 단어가 겹치는 것만으로는 부족하다. 본문이 주제의 핵심 대상(entity)을 실제로 다뤄야 accept 다.
같은 단어 한두 개만 겹치는 다른 주제의 글은 reject 다. 확신이 없으면 unknown.

${items}

JSON 으로만 답하라: {"verdicts":[{"id":"S01","verdict":"accept|reject|unknown"}]}`;
  try {
    const raw = await route.callModel(prompt, { maxTokens: 400, timeoutMs: route.subscription ? 180_000 : 30_000 });
    const parsed = safeParseJson<{ verdicts?: Array<{ id?: string; verdict?: string }> }>(raw);
    const list = Array.isArray(parsed?.verdicts) ? parsed.verdicts : [];
    const out: Record<string, { verdict: 'accept' | 'reject' | 'unknown'; model: string }> = {};
    for (const v of list) {
      const id = String(v?.id || '').trim();
      const verdict = v?.verdict === 'accept' || v?.verdict === 'reject' ? v.verdict : 'unknown';
      if (id && entries.some((e) => e.id === id)) out[id] = { verdict, model: route.engine };
    }
    console.log(`[SourceJudge] engine=${route.engine} 애매 ${entries.length}건 → ${Object.entries(out).map(([id, v]) => `${id}:${v.verdict}`).join(' ') || '(응답 없음)'}`);
    return Object.keys(out).length > 0 ? out : null;
  } catch (error) {
    console.warn(`[SourceJudge] 판정 실패 — 어휘 판정 유지: ${(error as Error)?.message}`);
    return null;
  }
}

async function ensureUrlModePrimaryKeyword(source: ContentSource): Promise<void> {
  try {
    const rawText = String((source as any).rawText || '');
    const isUrlMode = !!(source as any).url
      || source.sourceType === 'naver_news'
      || source.sourceType === 'daum_news';
    if (!isUrlMode || rawText.length < 200) return;

    const metadata = ((source as any).metadata ||= {}) as { keywords?: unknown[] };
    const existing = Array.isArray(metadata.keywords)
      ? String(metadata.keywords[0] ?? '').trim()
      : '';
    const derivedByUpgrade = (metadata as any).keywordOrigin === 'upgrade-analysis';
    if (existing && source.contentMode === 'affiliate' && derivedByUpgrade) {
      /*
       * [2026-09-02 사장님 승인 ②] 쇼핑 경로는 상위호환 1단 분석이 메인 키워드를 모델 판단으로만 정한다
       * (닥터웰: "닥터웰 종아리 마사지기", 검색량 80). 사람들이 실제로 치는 상품 검색어 중 검색량이 확실히
       * 더 큰 것이 있으면 그것을 메인으로, 기존은 서브로 내린다. 검색량을 못 구하면 바꾸지 않는다.
       */
      // [2026-09-03 사장님] 키워드 선정도 고른 엔진으로 — OpenAI 키를 박아 쓰지 않는다.
      const shoppingRoute = await resolveSideTaskRoute(source, 'shopping-keyword', 'utility');
      if (!shoppingRoute) return;
      const { resolveShoppingSearchKeyword, createNaverVolumeLookup } =
        await import('./content/urlModeKeywordResolve.js');
      const lookupVolume = await createNaverVolumeLookup();
      const productName = stripStoreTagBrackets(String((source as any).metadata?.productInfo?.name || (source as any).title || '').trim());
      const pick = await resolveShoppingSearchKeyword(rawText, productName, existing, {
        inferCandidates: shoppingRoute.callModel,
        lookupVolume,
      });
      if (pick.replaced) {
        const rest = (metadata.keywords as unknown[]).map((k) => String(k ?? '').trim()).filter((k) => k && k !== pick.keyword);
        metadata.keywords = [pick.keyword, ...rest];
        console.log(`[ShoppingKeyword] 메인 키워드 교체: "${existing}" → "${pick.keyword}" (${pick.reason}) · 후보 ${pick.candidates.join(' / ')}`);
      } else {
        console.log(`[ShoppingKeyword] 메인 키워드 유지: "${existing}" (${pick.reason})`);
      }
      return;
    }
    if (existing) return;

    const route = await resolveSideTaskRoute(source, 'url-keyword', 'utility');
    if (!route) {
      console.log(`[UrlKeyword] 선택 엔진(${String((source as any).generator || '미지정')})의 키/구독 없음 — 키워드 미선정으로 진행`);
      return;
    }

    const { resolveUrlModeKeyword, createNaverVolumeLookup } =
      await import('./content/urlModeKeywordResolve.js');

    const pick = await resolveUrlModeKeyword(
      rawText,
      String((source as any).title || (source as any).sourceTitle || '').trim() || undefined,
      {
        inferCandidates: route.callModel,
        lookupVolume: await createNaverVolumeLookup(),
      },
    );

    if (!pick.keyword) {
      console.log('[UrlKeyword] 키워드 미선정 — 기존 동작 유지');
      return;
    }

    metadata.keywords = [pick.keyword, ...pick.candidates.filter((c) => c !== pick.keyword)];
    // [2026-09-22 audit item 22] candidates are LLM-inferred (volume-checked only for the main pick).
    (metadata as any).keywordOrigin = (metadata as any).keywordOrigin || 'url-mode-llm';
    // [2026-11-17] Kept for exposure tracking: with an empty keyword field this pick is the only real search keyword.
    //   Stored on the run, not on `source`: the source object is copied several times before and after this point.
    withActiveRun((run) => run.updateMeta({ extra: { ...(run.meta.extra || {}), urlKeywordPick: { keyword: pick.keyword, decidedBy: pick.decidedBy } } }));
    console.log(
      `[UrlKeyword] 핵심 키워드 확정: "${pick.keyword}" (${pick.decidedBy}, ${pick.reason}) `
      + `· 후보 ${pick.candidates.join(' / ')}`,
    );
  } catch (error) {
    console.warn('[UrlKeyword] 키워드 확정 실패 — 기존 동작 유지:', (error as Error)?.message);
  }
}

/**
 * [2026-11-17] Search keyword for EXPOSURE TRACKING ONLY, for posts made without a URL and without a typed
 * keyword (title-only posts, scheduled posts). Called by main after generation; the result is never fed back
 * into the prompt. Returns null unless a candidate has measured search volume (content/trackingKeywordPick.ts).
 */
export async function resolveTrackingKeywordPick(
  source: ContentSource,
  generated: unknown,
): Promise<{ keyword: string; decidedBy: 'search-volume' } | null> {
  try {
    const { pickTrackingOnlyKeyword, trackingPickText } = await import('./content/trackingKeywordPick.js');
    const { createNaverVolumeLookup } = await import('./content/urlModeKeywordResolve.js');
    const lookupVolume = await createNaverVolumeLookup();
    if (!lookupVolume) return null;
    const route = await resolveSideTaskRoute(source, 'url-keyword', 'utility');
    if (!route) return null;
    const title = String((generated as { selectedTitle?: unknown } | null)?.selectedTitle || source.title || '').trim();
    const pick = await pickTrackingOnlyKeyword(trackingPickText(source, generated), title, {
      inferCandidates: route.callModel,
      lookupVolume,
    });
    console.log(pick
      ? `[TrackingKeyword] 노출 측정용 검색어: "${pick.keyword}" (검색량 확인)`
      : '[TrackingKeyword] 검색량이 확인된 검색어 없음 — 제목으로 색인만 확인');
    return pick;
  } catch (error) {
    console.warn('[TrackingKeyword] 검색어 선정 실패 — 색인 확인만:', (error as Error)?.message);
    return null;
  }
}

async function generateStructuredContentInternal(
  source: ContentSource,
  options: GenerateOptions = {},
  promptVariant: ContentPromptVariant,
): Promise<StructuredContent> {
  const isV3Prompt = promptVariant === 'v3';
  // Side tasks must use the explicit engine override too, before the main draft is submitted.
  if (options.provider && source.generator !== options.provider) {
    source = { ...source, generator: options.provider };
  }
  // Renderer IPC never exposes the legacy retry mode. Keep the public default
  // at one provider submission even for legacy prompts, because a timeout can
  // occur after a billable provider has already accepted the request.
  const submissionMode = options.submissionMode ?? DEFAULT_GENERATION_SUBMISSION_MODE;
  const allowAutomaticProviderRetry = shouldAllowAutomaticProviderRetry(submissionMode);
  const allowLegacyPostDraftLlm = shouldRunLegacyPostDraftLlm(promptVariant);
  // [2026-09-04 사장님 결정] "한 번 생성에 완성도를 담아라" — 게이트가 미달이라고 하면 다시 쓰는 장치가 환경변수
  //   opt-in(=== '1') 과 1회 제출 정책에 묶여 실제 앱에서는 한 번도 돌지 않았다(라이브 58점도 그냥 통과).
  //   기본 ON 으로 바꾸고 opt-out(=== '0') 만 남긴다. 추가 유료 생성은 글당 최대 1회(QUALITY_ATTEMPT_LIMIT),
  //   전송 오류·파싱 실패 재시도는 여전히 MAX_ATTEMPTS(1회 제출) 를 따른다.
  const allowPaidPostGenerationRepair =
    !isV3Prompt
    && process.env.CONTENT_ALLOW_PAID_POST_GENERATION_REPAIR !== '0'
    // 쇼핑커넥트는 품질 점수 때문에 두 번째 유료 생성을 호출하지 않는다.
    // 첫 호출에서 전환 계약을 적용하고 부족한 결과는 경고 후 발행한다.
    && source.contentMode !== 'affiliate';
  // [2026-09-06 approved] Shopping keeps skipping the second full paid generation, but the throughline
  //   judge (one small side call) and its patch (one partial rewrite) run there too — without them the
  //   9/6 shopping smoke produced no [Throughline] line at all. Other patch reasons stay affiliate-off.
  const allowThroughlineRepair = !isV3Prompt && process.env.CONTENT_ALLOW_PAID_POST_GENERATION_REPAIR !== '0';

  // [2026-08-23] URL만 넣고 생성할 때의 핵심 검색 키워드 확정.
  //   SEO 제목 강제(배치강제·커버리지 게이트·제목 품질 게이트)는 전부
  //   metadata.keywords[0]에 매여 있는데, URL 입력엔 그 값이 비어 있어 전부 스킵됐다.
  //   실측: 특별재난지역 기사 URL → "거제 통영 특별재난지역, 통영은 왜 2곳만 먼저인가"
  //   (검색량이 붙은 말은 "재난지원금"이었다.)
  //   실패는 전부 미선정으로 흡수한다 — 예전 동작 그대로이고 생성이 죽지 않는다.
  await ensureUrlModePrimaryKeyword(source);
  /*
   * [2026-09-02 사장님 승인 ③] 최종 제목 게이트(finalizeStructuredContent)는 동기라 여기서 상위 글 제목을 미리 받아
   * source 에 실어 둔다. 게이트가 후보를 채점할 때 상위 글 다수와 어긋나면 감점한다. 실패하면 빈 배열 — 대조 없이 진행.
   */
  if (source.contentMode === 'affiliate') {
    try {
      const serpKeyword = getPrimaryKeywordFromSource(source);
      if (serpKeyword) {
        const { fetchSerpTitles } = await import('./analytics/serpProbe.js');
        const serpTitles = await fetchSerpTitles(serpKeyword, 10);
        (source as any).serpTitles = serpTitles;
        console.log(`[SerpTitles] "${serpKeyword}" 상위 글 제목 ${serpTitles.length}개 확보 — 제목 게이트 대조용`);
      }
    } catch (serpError) {
      console.warn('[SerpTitles] 상위 글 제목 조회 실패 — 대조 없이 진행:', (serpError as Error)?.message);
    }
  }

  // ✅ [SPEC-IMAGE-NARRATIVE-2026 Phase 2] image-narrative mode branch
  if (source.contentMode === 'image-narrative') {
    const { buildNarrativeContent } = await import('./imageNarrative/narrativeBuilder/builder.js');
    const { aggregateInferences } = await import('./imageNarrative/inferenceAggregator/aggregator.js');

    const imgOpts = source.imageNarrative;
    if (!imgOpts?.images?.length) {
      throw new Error('[image-narrative] imageNarrative.images 배열이 비어 있습니다.');
    }

    // A per-request engine must also govern photo analysis and paid side calls.
    const cfg = await loadConfig();
    const { applyConfigToEnv } = await import('./configManager.js');
    applyConfigToEnv(cfg);
    const textEngine = String(cfg.primaryGeminiTextModel || '');
    const explicitEngine = options.provider ?? source.generator;
    const defaultEngine = isAgentTextProvider(textEngine) || isMuseTextProvider(textEngine)
      ? textEngine : textEngine.startsWith('claude-') ? 'claude' : imgOpts.provider ?? 'gemini';
    // Legacy photo forms pass Gemini as a placeholder for saved subscription engines.
    const useSavedAgent = explicitEngine === 'gemini' && isAgentTextProvider(textEngine);
    const narrativeTextProvider = useSavedAgent ? textEngine : explicitEngine || defaultEngine;
    const narrativeTextModel = narrativeTextProvider === 'claude' && textEngine.startsWith('claude-') ? textEngine : undefined;
    if (narrativeTextProvider === 'claude' && cfg.claudeApiKey != null && (!cfg.claudeApiKey.trim() || cfg.claudeApiKey.trim().startsWith('enc:'))) {
      throw new Error('환경설정에서 Claude API 키를 확인해 주세요.');
    }
    if (narrativeTextProvider === 'muse-code' || options.provider === 'muse-code' || source.generator === 'muse-code') {
      throw new Error('Muse Code는 사진 분석 모드를 지원하지 않습니다. 일반 글 생성에서 사용해 주세요.');
    }
    if (narrativeTextProvider === 'muse-web' || options.provider === 'muse-web' || source.generator === 'muse-web') {
      throw new Error('Muse 웹은 사진 분석 모드를 지원하지 않습니다. 일반 글 생성에서 사용해 주세요.');
    }
    assertResolvedContentGeneratorProviderAllowed(
      narrativeTextProvider,
      options.agentProductPolicyContext,
    );

    const imageInputs = imgOpts.images.map((img, i) => ({
      imageId: `img-${i}`,
      buffer: img.buffer,
      mimeType: img.mimeType,
    }));

    const { isAgentCliVisionProvider, aggregateInferencesViaAgentCli } = await import('./imageNarrative/visionInference/agentCliVisionAdapter.js');
    if (narrativeTextProvider === 'agent-gemini') throw new Error('Antigravity는 사진 인식을 지원하지 않습니다.');
    if (narrativeTextProvider === 'perplexity') throw new Error('Perplexity는 사진 인식을 지원하지 않습니다.');
    const visionOptions = { mode: imgOpts.mode ?? 'auto', context: imgOpts.context };
    const plan = isAgentCliVisionProvider(narrativeTextProvider)
      ? await aggregateInferencesViaAgentCli(imageInputs, { ...visionOptions, provider: narrativeTextProvider, signal: options.signal })
      : await aggregateInferences(imageInputs, {
        ...visionOptions,
        provider: narrativeTextProvider === 'claude' || narrativeTextProvider === 'openai' || narrativeTextProvider === 'gemini'
          ? narrativeTextProvider : imgOpts.provider ?? 'gemini',
      });

    const narrativeContent = await buildNarrativeContent(plan, {
      provider: narrativeTextProvider as any,
      textModel: narrativeTextModel,
      sentenceEnding: source.sentenceEnding,
      context: imgOpts.context,
      agentProductPolicyContext: options.agentProductPolicyContext,
    });
    // [2026-07-30] 사진 모드 조기 리턴이 휴머나이저를 통째로 우회하던 공백 봉인.
    // (humanizeContent 단일 호출부 불변식 유지를 위해 전용 패스 모듈 사용)
    const { applyNarrativeHumanizePass } = await import('./imageNarrative/narrativeBuilder/humanizePass.js');
    return applyNarrativeHumanizePass(narrativeContent, source.toneStyle);
  }

  if (!source?.rawText || !source.rawText.trim()) {
    throw new Error('원본 텍스트가 비어 있습니다. 키워드 또는 URL을 다시 확인해주세요.');
  }
  // Resolve and enforce the final text provider before acquiring capacity or calling a model.
  let provider = options.provider ?? source.generator ?? 'gemini';
  assertResolvedContentGeneratorProviderAllowed(provider, options.agentProductPolicyContext);
  if (promptVariant === 'v3' && !supportsContentQualityV3NativeSchema(provider)) {
    throw new Error('[content-quality-v3] provider_schema_unavailable');
  }
  const userSelectedProvider = provider; // ✅ [2026-04-11] 사용자가 선택한 원래 엔진 보존 (폴백 방지용)
  // ✅ 기본 글자수: 3000자 (풍부한 내용 + 최적 분량, 양보다 질 최극상)
  let minChars = options.minChars ?? 2500; // ✅ [v1.4.14] 3000→2500 (출력 토큰 -15%, SEO 안전 1500자 이상 유지)
  // [2026-11-25] A body length the user typed in the request field raises the working target (time limit, output budget).
  const requestRaisedMinChars = raiseMinCharsForRequest(minChars, source.customPrompt);
  // [2026-11-27] Always say what was read: a request under the default target used to leave no trace in the log.
  const requestedBodyLength = parseRequestedBodyLength(source.customPrompt);
  if (requestedBodyLength) {
    console.log(`[ContentGenerator] 📏 요청 분량: ${describeRequestedLength(requestedBodyLength)}${requestedBodyLength.spaces === 'excluded' ? ' (공백 제외)' : ''}`);
  }
  if (requestRaisedMinChars > minChars) {
    console.log(`[ContentGenerator] 📏 요청사항의 본문 분량 반영: ${minChars} → ${requestRaisedMinChars}자`);
    minChars = requestRaisedMinChars;
  }
  if (source.contentMode === 'affiliate') {
    // [2026-11-27] The evidence-sized target must not go under a length the user asked for.
    const evidenceSizedTarget = raiseMinCharsForRequest(resolveAffiliateContentLengthTarget(source, minChars), source.customPrompt);
    if (evidenceSizedTarget < minChars) {
      console.log(`[ContentGenerator] 🛒 쇼핑 근거량 기반 분량 조정: ${minChars} → ${evidenceSizedTarget}자 (반복 경고문 방지)`);
      minChars = evidenceSizedTarget;
    }
  }

  // ✅ [v2.7.27] Adaptive Limiter — 메인 스레드 lag 발생 시 동시성 자동 다운
  const { globalLimiter } = await import('./runtime/adaptiveLimiter.js');
  const release = await globalLimiter.acquire('content');
  try {

  // ✅ [핵심 수정] 에러 페이지 크롤링 감지 - 쇼핑커넥트 모드에서만 캡차/에러 페이지 방지
  // ✅ [2026-01-21 FIX] SEO/홈피드 모드에서는 이 로직을 건너뜀 (키워드에 '오류' 포함 시 오작동 방지)
  const isShoppingConnectMode = source.contentMode === 'affiliate' || source.isReviewType === true ||
    (source.url && (source.url.includes('smartstore.naver.com') ||
      source.url.includes('brand.naver.com') ||
      source.url.includes('naver.me')));

  // rawText뿐만 아니라 title에서도 에러 키워드 감지 (쇼핑커넥트 모드에서만)
  const errorKeywords = [
    '에러페이지', '에러 페이지', '에러 - ', '시스템오류', '시스템 오류',
    '접속이 불안정', '서비스 접속이', 'error page', 'system error', 'error -',
    '접근이 차단', '캡차', 'captcha', '로그인이 필요', 'access denied',
    '페이지를 찾을 수 없', '존재하지 않는 페이지', 'not found', '404',
    '점검 중', '서버 오류', '일시적 오류', '접속 불가', '차단되었습니다',
    'blocked', 'denied', 'forbidden', 'unauthorized', '권한이 없습니다'
  ];

  // ✅ [2026-02-16 FIX] 에러 페이지 감지 개선: rawText 앞부분(500자) + title에서만 검사
  // 실제 에러 페이지는 짧고(500자 미만) 맨 앞에 에러 메시지가 나옴
  // rawText가 1500자 이상이면 실제 상품 정보가 크롤링된 것으로 간주
  const rawTextLength = source.rawText?.length || 0;
  const isLikelyRealContent = rawTextLength > 1500;
  const textHead = `${(source.rawText || '').substring(0, 500)} ${source.title || ''}`.toLowerCase();
  const hasErrorKeyword = errorKeywords.some(kw => textHead.includes(kw.toLowerCase()));

  // ✅ [2026-01-21 FIX] 에러 페이지 감지는 쇼핑커넥트 모드에서만!
  // ✅ [2026-02-16 FIX] rawText가 충분히 길면 실제 콘텐츠로 간주 (에러 페이지 오판 방지)
  const isErrorPage = isShoppingConnectMode && hasErrorKeyword && !isLikelyRealContent;

  // ✅ 디버그 로그
  if (textHead.includes('에러') || textHead.includes('오류')) {
    console.log(`[ContentGenerator] 🔍 에러 키워드 감지 분석:`);
    console.log(`   - isShoppingConnectMode: ${isShoppingConnectMode}`);
    console.log(`   - rawText 길이: ${rawTextLength}자`);
    console.log(`   - isLikelyRealContent (>1500자): ${isLikelyRealContent}`);
    console.log(`   - title: "${source.title || '없음'}"`);
    console.log(`   - hasErrorKeyword: ${hasErrorKeyword}`);
    console.log(`   - isErrorPage (최종): ${isErrorPage}`);
  }

  if (isErrorPage) {
    // ✅ [2026-03-15 FIX] 에러 페이지 감지 시 검색 API 폴백 완전 제거 (다른 제품 콘텐츠 주입 방지)
    // 기존: searchShopping으로 스토어명/키워드 검색 → 다른 제품 rawText 대체 → 다른 제품 글 생성 버그
    // 변경: 에러 페이지 감지되면 즉시 에러 throw
    console.warn('[ContentGenerator] ⚠️ 에러 페이지 감지 - 검색 API 폴백 없이 에러 반환');
    console.log('[ContentGenerator] 📋 source 정보:', {
      url: source.url,
      title: source.title,
      rawTextLength: source.rawText?.length,
    });

    throw new Error(
      '❌ 제휴 링크 크롤링 실패: 에러 페이지가 감지되었습니다.\n\n' +
      '🔧 해결 방법:\n' +
      '1. 제휴 링크가 유효한지 확인해주세요\n' +
      '2. 잠시 후 다시 시도해주세요 (네이버 측 일시적 문제일 수 있음)\n' +
      '3. 직접 브라우저에서 제휴 링크를 열어 상품 페이지가 정상적으로 표시되는지 확인해주세요\n\n' +
      '💡 팁: smartstore.naver.com 또는 brand.naver.com 직접 URL을 사용하면 더 안정적입니다.'
    );
  }

  // ✅ 하이브리드 모드 비활성화 (2024-01-02)
  // 기존: SEO + 홈판 동시 생성 후 결과 합침 → API 비용 2배, 모드 구분 무의미
  // 변경: 사용자가 선택한 모드만 사용 → API 비용 절감, 모드별 명확한 구분
  // const requestedMode = (options as any).contentMode || source.contentMode || 'seo';
  // const skipHybrid = (source as any).__skipHybrid === true;
  // if (!skipHybrid && (requestedMode === 'seo' || requestedMode === 'homefeed')) {
  //   const baseSource: ContentSource = { ...source, contentMode: 'seo' };
  //   const overlaySource: ContentSource = { ...source, contentMode: 'homefeed' };
  //   (baseSource as any).__skipHybrid = true;
  //   (overlaySource as any).__skipHybrid = true;
  //
  //   try {
  //     const seoPromise = generateStructuredContent(baseSource, options);
  //     const homePromise = (async () => {
  //       await new Promise((r) => setTimeout(r, 800));
  //       return generateStructuredContent(overlaySource, options);
  //     })();
  //     const [seo, home] = await Promise.all([seoPromise, homePromise]);
  //     return mergeSeoWithHomefeedOverlay(seo, home, source);
  //   } catch (err) {
  //     try {
  //       const seo = await generateStructuredContent(baseSource, options);
  //       const home = await generateStructuredContent(overlaySource, options);
  //       return mergeSeoWithHomefeedOverlay(seo, home, source);
  //     } catch {
  //       throw err;
  //     }
  //   }
  // }

  // ✅ [v1.4.5] config 로드 (Lite Mode 설정 확인용)
  let config: any = null;
  if (!isV3Prompt) {
    try {
      const { loadConfig } = await import('./configManager.js');
      config = await loadConfig();
    } catch (e) {
      // config 로드 실패 시 무시 (기본값 사용)
    }
  }
  const costPolicy: ContentGenerationCostPolicy = isV3Prompt
    ? Object.freeze({
      costSaverOn: true,
      maxAttempts: 0,
      allowLlmTitlePatch: false,
      allowLlmIntroPatch: false,
      allowQualityGateSelfCritique: false,
      useFreeQuotaBeforePaid: false,
      modelTier: 'value',
      qualityDirective: '',
    })
    : resolveContentGenerationCostPolicy(config);

  // [SPEC-PROMPT-2026-REFRESH Phase 3-A / v2.10.235] AI 탭 친화 모드 활성 시 minChars 상향
  //   조건: aiTabFriendlyMode === true (사용자 명시 ON) + mode === 'seo'
  //   동작: minChars를 6000으로 상향 (AI 탭 채택 평균 6,000~8,000자).
  //   주의: 자료 외 사실 채우기 금지 — Phase 1 F1~F4 룰이 자동 적용되어 자료 부족 영역은 (자료 부족) 명시.
  if (
    promptVariant !== 'v3'
    && config?.aiTabFriendlyMode === true
    && (source.contentMode === 'seo' || source.contentMode === 'mate' || !source.contentMode)
  ) {
    if (minChars < 6000) {
      console.log(`[ContentGenerator] 🎯 AI 탭 친화 모드 활성 — minChars ${minChars} → 6000자 상향`);
      minChars = 6000;
    }
    // source 플래그 세팅 — buildModeBasedPrompt에서 ai-tab-friendly.prompt 합쳐서 system prompt 강화.
    source.aiTabFriendly = true;
  }

  // [SPEC-PROMPT-2026-REFRESH Phase 3-B / v2.10.236] Claude Sonnet abstention 모드 강화
  //   조건: claudeAbstentionMode === true + provider === 'claude' (Sonnet) 동시.
  //   동작: source에 강한 abstention 지시 플래그 세팅 → buildModeBasedPrompt에서 추가 룰 inject.
  //   비용 경고: Sonnet은 Gemini Flash 대비 토큰 ×10 비용 — 사용자 명시 동의 필수.
  //   Gemini Flash 사용자도 base.prompt의 F6 abstention 룰이 적용되므로 무료 효과 일부 누림.
  if (!isV3Prompt && config?.claudeAbstentionMode === true && provider === 'claude') {
    console.log('[ContentGenerator] 🛡️ Claude Sonnet abstention 모드 활성 — 환각률 ↓, 토큰 ×10 비용');
    (source as any).claudeAbstentionStrong = true;
  }

  // ✅ [2026-01-26 FIX] provider가 명시적으로 전달되지 않으면 gemini 기본값 사용
  // Perplexity는 renderer에서 명시적으로 'perplexity'로 전달될 때만 사용
  if (!provider) {
    provider = 'gemini';
  }
  console.log(`[ContentGenerator] 사용 엔진: ${provider} (목표: ${minChars}자)`);

  const openAiContentMaxAttempts = isV3Prompt
    ? 0
    : readNonNegativeIntegerEnv('OPENAI_CONTENT_MAX_ATTEMPTS', 0);
  const agentContentMaxAttempts = isV3Prompt
    ? 0
    : readNonNegativeIntegerEnv('AGENT_CONTENT_MAX_ATTEMPTS', 0);
  const isAgentProvider = provider === 'agent-codex' || provider === 'agent-claude' || provider === 'agent-gemini';
  const isSingleSubmissionConnector = isAgentProvider || isMuseTextProvider(provider);
  const baseMaxAttempts = isSingleSubmissionConnector
    ? agentContentMaxAttempts
    : provider === 'openai'
      ? Math.max(openAiContentMaxAttempts, costPolicy.maxAttempts)
      : costPolicy.maxAttempts;
  const sameEngineReliabilityMinAttempts = isV3Prompt || isSingleSubmissionConnector
    ? 0
    : readNonNegativeIntegerEnv('CONTENT_SAME_ENGINE_MIN_ATTEMPTS', 0);
  const promptRepairMinAttempts = 0;
  const generationQualityMode = String(source.contentMode || 'seo');
  const qualityTargetMinAttempts = 0;
  const configuredMaxAttempts = Math.max(
    baseMaxAttempts,
    sameEngineReliabilityMinAttempts,
    promptRepairMinAttempts,
    qualityTargetMinAttempts,
  );
  const MAX_ATTEMPTS = isV3Prompt || !allowAutomaticProviderRetry
    ? CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY.maxTopLevelRetries
    : configuredMaxAttempts;
  // 품질 미달로 인한 재생성만 한 번 더 허용한다 — 전송·파싱 재시도(attempt < MAX_ATTEMPTS)와는 별개의 예산.
  const QUALITY_ATTEMPT_LIMIT = allowPaidPostGenerationRepair ? MAX_ATTEMPTS + 1 : MAX_ATTEMPTS;
  const RETRY_DELAYS = [0, 1200, 2000, 3000, 4500, 6000, 8000];
  console.log(`[ContentGenerator] 품질 정책: tier=${costPolicy.modelTier}, costSaver=${costPolicy.costSaverOn ? 'ON' : 'OFF'}, same-engine retries=${MAX_ATTEMPTS}, reliability=${sameEngineReliabilityMinAttempts}, promptRepair=${promptRepairMinAttempts}, quality90=${qualityTargetMinAttempts}`);

  // ✅ Gemini 전용 강화 재시도 시스템
  // provider 내부 재시도 위에 전체 파이프라인 재실행이 겹치지 않도록 기본 1회만 허용.
  let networkErrorCount = 0;
  const GEMINI_MAX_RETRIES = isV3Prompt || !allowAutomaticProviderRetry
    ? CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY.maxNetworkRetries
    : Math.max(0, Number(process.env.GEMINI_NETWORK_MAX_RETRIES ?? 1));
  const GEMINI_RETRY_DELAYS = [1200, 2000, 3000, 4500, 6000, 8000, 10000];

  if (provider === 'gemini') {
    console.log(`[ContentGenerator] Gemini 전용 네트워크 재시도: 최대 ${GEMINI_MAX_RETRIES}회`);
  }

  // ✅ 성공률 통계 추적
  const statsFile = promptVariant === 'v3'
    ? undefined
    : path.join(app.getPath('userData'), 'content-generation-stats.json');
  let stats = { total: 0, success: 0, failed: 0, attempts: { first: 0, second: 0, third: 0, fourth: 0 } };

  if (statsFile) {
    try {
      if (fsSync.existsSync(statsFile)) {
        const statsData = fsSync.readFileSync(statsFile, 'utf-8');
        stats = JSON.parse(statsData);
      }
    } catch (error) {
      console.warn('[ContentGenerator] 통계 파일 읽기 실패, 새로 시작:', (error as Error).message);
    }

    stats.total++;
  }

  // LLM이 목표치보다 짧게 생성되는 경향을 보완하기 위해
  // 연령대/사용자 설정 최소 글자수(minChars)에 적절한 여유를 두고 요청합니다.
  // 제목만 생성하는 경우(minChars < 1000)는 요청 글자수를 줄여서 빠르게 처리
  const isTitleOnly = minChars < 1000;
  // AI에게 요청할 글자수: 1.5배 요청
  // - 2000자 목표 → 3000자 요청 → 실제 2000~2500자 생성
  // 단, 네이버 제한의 80%를 넘지 않음 (80,000자)
  const SAFE_MAX_CHARS = Math.floor(100000 * 0.8); // 80,000자
  const requestMultiplier = isTitleOnly ? 1.5 : 1.2;
  const requestedMinChars = isTitleOnly
    ? Math.round(minChars * requestMultiplier)
    : Math.min(Math.round(minChars * requestMultiplier), SAFE_MAX_CHARS);
  // 검증 기준: 완화 적용 (75% 달성 시 통과)
  // - 75% 이상이면 통과 (2000자 목표 → 1500자 이상이면 OK)
  // - 50% 이상이면 경고만 하고 통과
  // - 50% 미만일 때만 재시도
  const validationMinChars = Math.round(minChars * 0.75); // 75% 달성 시 통과
  const warningMinChars = Math.round(minChars * 0.50); // 경고 기준 50%

  let extraInstruction = '';

  /*
   * [SPEC-BLUEPRINT-2026 Phase 2 · 2026-09-04] 본문 호출 전에 설계도 1회.
   *   실측(09-03~04): 모델은 규칙("인용하라")은 무시하고 재료(발언 원문 5개)는 따른다.
   *   그래서 고른 엔진의 저비용 라우트로 자료에서 발언·사실·독자 상황·소제목 후보를
   *   먼저 뽑아 [원본 텍스트] 뒤에 재료로 준다. 실패·타임아웃은 생략(폴백 엔진 없음).
   *   끄기: CONTENT_BLUEPRINT=0. 쇼핑(affiliate)·V3 는 대상 아님.
   */
  let blueprintBlock = '';
  let blueprintQuotes: string[] = [];
  let blueprintQuoteItems: Array<{ text: string; speaker: string }> = [];
  let blueprintReaderSituation = '';
  let blueprintAngle = '';
  let blueprintOffTopic: string[] = [];
  let blueprintRoute: Awaited<ReturnType<typeof resolveSideTaskRoute>> = null;
  const blueprintMode = String(source.contentMode || 'seo');
  // [2026-09-05] 사용자 확정 제목(키워드 그대로 / 수동 지정). 설계도의 angle 과 본문 호출
  //   양쪽에 전달한다 — 지금까지는 잠금이 생성 후 치환이라, 모델이 자기 제목을 상정하고
  //   본문을 써서 제목 따로 본문 따로가 됐다("한 번 입은 옷" 실사고).
  const confirmedTitleForBody = resolveKeywordAsTitleValue(source)
    || normalizeManualTitleOverride((source as any).manualTitleOverride);
  // [2026-12-25 owner] One-page instruction for homefeed / shopping articles (compactPrompt/compactSelect). It picks its own
  //   facts from the material, so the separate blueprint call is skipped as well.
  const compactMode = resolveCompactMode({
    harmony: resolveAgentHarmonyRequest({ flag: source.agentHarmony, provider: String(provider), isV3Prompt, mode: blueprintMode, compact: true }),
    provider: String(provider),
    mode: blueprintMode,
    source,
    config,
  });
  const blueprintEligible = !isV3Prompt
    && !compactMode
    && process.env.CONTENT_BLUEPRINT !== '0'
    && ['seo', 'homefeed', 'custom', 'mate', 'business'].includes(blueprintMode)
    && String((source as any).rawText || '').length >= 200;
  if (blueprintEligible) {
    blueprintRoute = await resolveSideTaskRoute(source, 'blueprint');
    const route = blueprintRoute;
    if (!route) {
      console.log(`[Blueprint] 선택 엔진(${String(source.generator || '미지정')})의 라우트 없음 — 설계도 생략`);
    } else {
      const topicKeyword = getPrimaryKeywordFromSource(source) || String(source.title || '').trim();
      const material = resolveBlueprintMaterial(source as any);
      const blueprintRun = await generateBlueprint(
        {
          keyword: topicKeyword,
          subjectHint: blueprintMode === 'homefeed' && !confirmedTitleForBody
            ? findCardSubject(source.customPrompt, topicKeyword, material) : undefined,
          mode: blueprintMode,
          // [2026-09-11] 설계도에는 자르기 전 원본을 준다 — 본문 호출은 그대로 둔다.
          material,
          confirmedTitle: confirmedTitleForBody || undefined,
        },
        {
          complete: (prompt, options) => route.callModel(prompt, {
            ...options,
            ...(route.subscription ? { timeoutMs: 300_000 } : {}),
          }),
          log: (message) => console.log(message),
          // [2026-09-04] 라벨은 'claude(구독)' 이라 'agent-' 로 시작하지 않는다. 구독 CLI 는 분 단위가 걸리므로
          //   플래그로 판별한다 — 라벨로 재던 탓에 에이전트 모드에서 설계도가 매번 45초에 잘렸다.
          timeoutMs: route.subscription ? 300_000 : 45_000,
          dumpRaw: process.env.BLUEPRINT_DEBUG === '1',
        },
      );
      if (blueprintRun.result) {
        blueprintBlock = renderBlueprintMaterial(blueprintRun.result.blueprint, { quoteFloor: 2, mode: blueprintMode });
        blueprintQuotes = blueprintRun.result.blueprint.quotes.map((q) => q.text);
        blueprintQuoteItems = blueprintRun.result.blueprint.quotes.map((q) => ({ text: q.text, speaker: q.speaker }));
        blueprintReaderSituation = blueprintRun.result.blueprint.readerSituation;
        blueprintAngle = blueprintRun.result.blueprint.angle;
        blueprintOffTopic = blueprintRun.result.blueprint.offTopic.slice();
        console.log(`[Blueprint] 📐 엔진 ${route.engine} · 재료 ${blueprintBlock.length}자 · ${blueprintRun.elapsedMs}ms`);
        const quoteWarning = missingQuoteSignalWarning(String(blueprintMode || ''), blueprintQuotes.length);
        if (quoteWarning) console.warn(quoteWarning);
        /*
         * [SPEC-EVENT-RETRIEVAL-2026 Phase 1] 중심 사건과 이어지지 않는 자료를 강등한다.
         *
         * 사장님 실측: "김서현 류현진 평행이론" 글에 송영진 151km 기사가 섞여 들어왔다.
         * 주제 게이트 4곳은 전부 어휘 겹침이라 같은 낱말을 쓰는 다른 사건을 통과시킨다.
         * 여기서는 축이 다르다 — 설계도가 알려준 중심 인물·날짜가 그 문서에 **언급조차
         * 되지 않으면** 다른 사건이다. 버리지 않고 offTopic 으로 넘겨 본문에서 빼게 한다.
         */
        const centralEvent = blueprintRun.result.blueprint.centralEvent;
        if (centralEvent) {
          const split = splitByCentralMention(String((source as any).rawText || ''), centralEvent);
          if (split.demoted.length > 0) {
            console.log(
              `[EventCohesion] 🎯 중심 사건: 인물 ${centralEvent.people.join('·') || '없음'}`
              + ` · 날짜 ${centralEvent.dates.join('·') || '없음'}`
              + ` · ${centralEvent.eventType || '유형 미상'}`,
            );
            for (const reason of split.reasons) console.log(`[EventCohesion] ⬇️ 강등 — ${reason}`);
            const demotedSubjects = split.demoted
              .map((doc) => doc.trim().split(String.fromCharCode(10)).find((line) => line.trim().length > 0) || '')
              .map((line) => line.replace(/^[【\[]|[】\]]$/gu, '').trim().slice(0, 60))
              .filter(Boolean);
            blueprintOffTopic = [...new Set([...blueprintOffTopic, ...demotedSubjects])];
          }
        }
      }
    }
  }
  let supplementalInstructionInitialized = false;
  let metrics: { searchVolume?: number; documentCount?: number } | undefined;
  let lastFailReason = ''; // ✅ [2026-03-23] 실패 원인 추적
  let _fidelityRetryUsed = false; // ✅ [Phase 7-B] Source Fidelity 자동 재시도 1회 가드
  let _titleAnswerRetryUsed = false; // [2026-09-06] 제목 약속 미이행 재생성 1회 가드
  let _qualityGateRetryUsed = false; // ✅ [v2.10.178 Phase 2] qualityGate decision='regenerate' 재시도 1회 가드
  let _quality90FollowupRetryUsed = false; // 90점 미달 patch 후에도 부족하면 추가 전체 재생성 1회
  let _distinctnessJudgeUsed = false; // ✅ [Gap C 시맨틱] 섹션 변별 LLM 판정 — 생성당 1회만 호출(비용 가드)
  let _throughlineJudgeUsed = false; // [2026-09-06 R3] 관통 판정(제목 질문→결론 복귀) — 생성당 1회(비용 가드)
  let _affiliateAuthenticityRetryUsed = false;
  let _shoppingValidationRetryUsed = false;
  // ✅ [2026-04-03] signal 추출 — 중지 시 즉시 abort
  const signal = options.signal;

  const callSelectedProviderForQualityRepair = (
    prompt: string,
    expectedBodyChars = 1500,
  ): Promise<string> => {
    const repairChars = Math.min(4500, Math.max(1500, expectedBodyChars));
    if (isMuseTextProvider(provider)) return callMuseText(provider, prompt, { signal });
    if (provider === 'agent-codex' || provider === 'agent-claude' || provider === 'agent-gemini') {
      return callAgent(provider, prompt, {
        signal,
        raw: true,
        agentProductPolicyContext: options.agentProductPolicyContext,
      });
    }
    if (provider === 'openai') return callOpenAI(prompt, 0.2, repairChars, signal, { submissionMode });
    if (provider === 'claude') return callClaude(prompt, 0.2, repairChars, signal, { submissionMode });
    if (provider === 'perplexity') return callPerplexity(prompt, 0.2, repairChars, signal, { submissionMode });
    return callGemini(prompt, 0.2, repairChars, {
      useGrounding: false,
      signal,
      submissionMode,
    });
  };

  let jsonParseRetryUsed = false;
  /*
   * [2026-09-23 실사고 20260923-000352-221hos] 품질 개선 재생성 직전의 **완성본**을 들고 간다.
   * 재생성이 타임아웃·공급자 오류·파싱 실패 등으로 죽어도 사용자가 글을 잃지 않게 하기 위함이다.
   * 판정을 바꾸지 않는다 — 여기 담긴 quality/publishDecision 을 그대로 되돌려준다.
   */
  // 2026-11-04: passedGate = the kept draft had passed QualityGate90 — a rewrite that then misses it restores this draft.
  let lastSuccessfulArtifact: { content: StructuredContent; attempt: number; trigger: string; passedGate: boolean } | null = null;
  const keepArtifactBeforeRegeneration = (content: StructuredContent, at: number, trigger: string, passedGate = false): void => {
    lastSuccessfulArtifact = { content, attempt: at, trigger, passedGate };
    console.log(`[Regeneration] 직전 성공본 보존 (attempt=${at}, 사유="${trigger}"${passedGate ? ', 품질 기준 통과본' : ''})`);
  };
  const getKeptArtifact = (): { content: StructuredContent; attempt: number; trigger: string; passedGate: boolean } | null => lastSuccessfulArtifact;
  /**
   * 재생성이 실패했을 때 직전 성공본을 돌려준다. 돌려주지 않는 경우는 둘뿐이다 —
   * 보존된 결과가 없거나(최초 생성부터 실패), 사용자가 직접 중지한 경우.
   * **품질 점수·publishDecision 은 손대지 않는다.** 성공으로 둔갑시키지 않는 것이 이 함수의 계약이다.
   */
  const recoverLastSuccessfulArtifact = (error: unknown, at: number): StructuredContent | null => {
    const kept = lastSuccessfulArtifact;
    if (!kept) return null;
    const meta = buildRegenerationFallbackMetadata({ error, attempt: at, regenerationTrigger: kept.trigger });
    if (isUserAbortFailure(meta.fallbackReason)) return null;
    const preservedDecision = String((kept.content as any)?.quality?.decision
      ?? (kept.content as any)?._generationIntegrity?.publishDecision
      ?? '');
    for (const line of describeRegenerationFallback(meta, preservedDecision)) console.warn(line);
    withActiveRun((run) => run.updateMeta({
      extra: { ...(run.meta.extra || {}), regenerationFallback: meta },
    }));
    /*
     * 성공 경로와 같은 최종 정리를 거쳐 돌려준다 — 편집기가 받는 상태가 같아야 한다.
     * 단 repairHeadingsBeforeFinalize(모델 호출)는 부르지 않는다: 방금 그 엔진이 실패한 상황에서
     * 복구 경로가 또 모델을 기다리면 같은 사고를 반복한다. 순수 정리(finalize)만 적용한다.
     */
    const finalized = finalizeStructuredContent(kept.content, source, promptVariant);
    // 판정은 그대로, 상태만 덧붙인다.
    return Object.assign(finalized, { _regenerationFallback: meta }) as StructuredContent;
  };
  for (let attempt = 0; attempt <= QUALITY_ATTEMPT_LIMIT; attempt += 1) {
    try {
      // ✅ [2026-04-03] 매 시도 전 abort 체크
      throwIfContentGenerationAborted(signal);

      // 재시도 전 대기 (Rate Limit 회피)
      if (attempt > 0) {
        const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
        console.log(`[ContentGenerator] 재시도 ${attempt}/${MAX_ATTEMPTS}: ${delay / 1000}초 대기 후 재개`);
        // 재생성을 시작할 때: attempt / 직전 성공본 보유 / 사유 / 창 / 엔진을 한 줄로 남긴다.
        const keptForLog = getKeptArtifact();
        console.log(describeRegenerationStart({
          attempt,
          hasPreviousArtifact: !!keptForLog,
          trigger: keptForLog?.trigger || '동일 엔진 복구 재시도',
          timeoutMs: getContentProviderTimeoutMs(minChars, 0, 0),
          provider,
          model: String((source as any)?.modelOverride || ''),
        }));
        await sleepWithAbort(delay, signal);
        // ✅ [2026-04-03] 대기 후에도 abort 체크
        throwIfContentGenerationAborted(signal);
      }

      // 재시도 시에도 동일한 분량 요청 (일관성 유지)
      const adjustedMinChars = requestedMinChars;

      console.log(`[ContentGenerator] 시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}: 요청 글자수 ${adjustedMinChars}자`);

      console.log(`[ContentGenerator] 시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}: 요청 글자수 ${adjustedMinChars}자`);

      if (!supplementalInstructionInitialized) {
        if (!isV3Prompt) {
        // 이미지 존재는 제품을 직접 보거나 사용했다는 증거가 아니다.
        if (source.images && source.images.length > 0) {
          extraInstruction += `\n\n[참고 이미지 정보]\n사용 가능한 제품 이미지 ${source.images.length}장이 있습니다. 이미지에서 확인되지 않은 감각·크기·사용 장면은 만들지 마세요.`;
        }

      // ✅ [2026-01-21 FIX] 쇼핑커넥트 모드: 제품 리뷰 블로그 스타일 지시문 추가
      // 쇼핑몰 후기글이 아닌 "개인 블로그 제품 리뷰글" 스타일로 작성
      if (isShoppingConnectMode) {
        // ✅ [2026-01-21] 상품 카테고리 자동 감지 및 프롬프트 주입
        const productName = (source as any)?.productInfo?.name || source.title || '';
        const categoryResult = detectProductCategory(productName, source.rawText?.slice(0, 500));

        // 카테고리별 적절한 표현 및 금지 표현 지침
        let categoryGuidance = '';
        if (categoryResult.confidence !== 'low') {
          categoryGuidance = `

════════════════════════════════════════
📦 [상품 카테고리: ${categoryResult.categoryKorean}] - 필수 준수
════════════════════════════════════════

이 상품은 "${categoryResult.categoryKorean}" 카테고리로 분류됐습니다.
- 카테고리에 맞는 어휘라도 제품 정보·사용자 경험·구매자 후기에 실제로 있는 내용만 사용합니다.
- 식품의 맛·향·식감, 화장품의 발림성·흡수감, 의류의 착용감, 가전의 소음·설치감처럼 직접 확인이 필요한 표현은 근거 없이 만들지 않습니다.
- 다른 카테고리의 상투어를 섞지 않습니다.
`;
        }

        extraInstruction += categoryGuidance;
        extraInstruction += `\n\n[쇼핑커넥트 문체 보정]
- 쇼핑몰 구매평이나 광고 문안이 아니라, 친한 친구에게 구매 판단 기준을 알려주는 글로 쓴다.
- 장점과 단점을 따로 나열하는 데 그치지 말고 어떤 상황에서 장점·불편이 되는지 구체적으로 연결한다.
- 작성자 실사용 여부는 AFFILIATE AUTHENTICITY CONTRACT의 근거 모드를 따른다.`;
        console.log('[ContentGenerator] 🛒 쇼핑커넥트 모드: 근거 기반 친구 말투 보정 적용');
      }
        }
        supplementalInstructionInitialized = true;
      }

      // Reuse the same measurements on quality retries, including unavailable results.
      if (!isV3Prompt && attempt === 0 && config) {
        try {
          const primaryKeyword = getPrimaryKeywordFromSource(source);
          if (primaryKeyword) metrics = await trendAnalyzer.getKeywordMetrics(primaryKeyword, config);
        } catch {
          console.warn('[ContentGenerator] 네이버 지표 수집 실패, 지표 없이 계속합니다.');
        }
      }

      // ✅ [2026-02-11] buildPrompt() 데드 호출 제거 - buildModeBasedPrompt()만 사용
      let raw: string = ''; // ✅ [2026-02-04] undefined 방지 - 빈 문자열로 초기화

      // ✅ 다양성 극대화를 위해 temperature 높임 (매번 다른 글 생성)
      // ✅ 모드별 프롬프트 및 온도 설정 가져오기
      const mode = (source.contentMode || 'seo') as PromptMode;
      // [2026-11-04 Release C1] Observe-mode harmony session: flag + Claude API/Claude Code/Codex + a text mode (photo returns earlier) + legacy prompt only.
      const agentHarmonyRequest = resolveAgentHarmonyRequest({ flag: source.agentHarmony, provider: String(provider), isV3Prompt, mode, compact: Boolean(compactMode) });
      // [2026-11-04 Release C2] Under a live harmony session the outer LLM repairs below are warn-only (one log line each);
      //   fact-type regeneration and the JSON completeness retry never ask this gate. Flag OFF: always false, no extra work.
      //   "Live" = requested AND this attempt's response carried a packet that extracted (an agent that ignored the envelope,
      //   or a retry without a packet, runs every repair as today). Evaluated lazily at each skip decision, after the parse.
      let harmonyPacketSeen = false;
      const harmonyLive = () => Boolean(agentHarmonyRequest) && harmonyPacketSeen;
      const harmonySkips = createHarmonyRepairGate(harmonyLive).skips;
      let systemPrompt = isV3Prompt
        ? buildContentQualityV3Prompt(createContentQualityV3InitialPromptOptions({
            mode,
            source,
            minChars,
          }))
        : compactMode
          ? buildCompactPromptFromSource(source, compactMode, {
              keyword: getPrimaryKeywordFromSource(source) || '',
              confirmedTitle: confirmedTitleForBody || '',
              price: formatPrice(source.productPrice) ?? formatPrice(source.productInfo?.price) ?? undefined,
              // The first attempt's extra instruction is category wording for the long prompt; a retry's says what went wrong.
              retryInstruction: attempt > 0 ? extraInstruction : '',
              provider: String(provider),
            })
          : buildModeBasedPrompt(source, mode, metrics, adjustedMinChars);
      if (compactMode) {
        console.log(`[PromptBuilder] 📄 한 장짜리 지시문 사용 — ${compactMode}, 전체 ${systemPrompt.length}자(자료 ${String(source.rawText || '').length}자)`);
        withActiveRun((run) => run.updateMeta({ extra: { ...(run.meta.extra || {}), compactPrompt: compactMode } }));
      }

      if (!isV3Prompt && !compactMode) {
        systemPrompt += `\n\n${costPolicy.qualityDirective}`;

        if (extraInstruction.trim()) {
          systemPrompt += `\n\n[RUNTIME RETRY AND CONTEXT INSTRUCTIONS]\n${extraInstruction.trim()}`;
        }

        if (source.contentPolicyPrompt) {
          systemPrompt = `${source.contentPolicyPrompt}\n\n${systemPrompt}`;
          console.log('[ContentPolicy] Recent-post context injected before model generation.');
        }

        // Legacy-only prompt augmentation. V3 keeps one compact, cache-stable system contract.
        try {
          const { buildAdaptiveLearningDirective } = await import('./analytics/serpHistory.js');
          const { app } = await import('electron');
          const userDataPath = app.getPath('userData');
          const adaptiveDirective = buildAdaptiveLearningDirective(userDataPath, 30, 2);
          if (adaptiveDirective) {
            systemPrompt = adaptiveDirective + '\n' + systemPrompt;
            console.log('[AdaptiveLearning] 📚 자동 학습 보완 지시 주입 (누적 history 기반)');
          }
        } catch { /* silent — 정상 흐름 유지 */ }

        // [2026-08-23] contentMode 전달 필수 — 이 지시문은 시스템 프롬프트 맨 앞에 붙어
        //   모드 프롬프트보다 위에서 작동한다. 모드를 안 넘기면 홈판/트래픽헌터로 URL 글을
        //   뽑아도 "원본 형식 추종" 절이 모드 계약을 눌러 기사 재구성체가 나온다.
        if (blueprintBlock) {
          // 편별 재료는 [원본 텍스트] 뒤(user 파트)에 둔다 — system 접두가 바뀌면 캐시가 통째로 빠진다.
          systemPrompt = insertBlueprintIntoPrompt(systemPrompt, blueprintBlock);
          console.log('[Blueprint] 📐 설계도 재료를 [원본 텍스트] 뒤에 주입 (키워드 사실 목록 대체)');
        }

        // [2026-09-05] 확정 제목을 본문 호출에 알린다. 잠금은 생성 후 치환이라 모델은
        //   여태 자기 제목을 상정하고 본문을 썼다 — 제목은 공감형인데 본문이 다른 질문에
        //   답하는 어긋남의 뿌리. 편별 재료이므로 [원본 텍스트] 뒤(user 파트)에 둔다.
        //   V3 는 자체 제목 계약(v3TitleContract)이 있어 제외한다.
        if (confirmedTitleForBody && !isV3Prompt) {
          systemPrompt = insertBlueprintIntoPrompt(systemPrompt, [
            `[확정 제목] "${confirmedTitleForBody}"`,
            '- 이 제목은 사용자가 확정했다. 다른 제목을 짓지 말고 selectedTitle 에 이 제목을 그대로 쓴다.',
            '- 도입부·소제목·본문 전체가 이 제목이 던지는 질문에 답한다. 자료에 있어도 이 질문에 답하지 않는 내용은 관련 단어가 같아도 쓰지 않는다.',
          ].join('\n'));
          console.log(`[ContentGenerator] 📌 확정 제목을 본문 호출에 주입: "${confirmedTitleForBody.slice(0, 40)}"`);
        }

        const urlModeDirective = buildUrlModeDirective({
          ...(source as any),
          contentMode: (source as any).contentMode,
        });
        if (urlModeDirective) {
          systemPrompt = urlModeDirective + systemPrompt;
          console.log(`[ContentGenerator] 📜 URL 모드 강화 지시 prepend (사실 보존 + 형식은 ${(source as any).contentMode || '기본'} 모드 우선)`);
        } else if (!blueprintBlock) {
          // [2026-08-26 사장님 지시] "URL 글생성뿐만 아니라 키워드로 글생성도 마찬가지야."
          //   키워드 모드도 검색·크롤링으로 모은 자료를 재료로 쓴다. 재료가 있는데 결과물이
          //   그 사실을 안 담는 문제는 URL 모드와 같다. 목록 형태도 같게 준다.
          //   URL 지시문이 붙은 경우에는 그 안에 이미 목록이 들어 있어 중복 주입하지 않는다.
          const keywordChecklist = buildKeywordFactChecklist((source as any).rawText, undefined, { contentMode: (source as any).contentMode });
          if (keywordChecklist.block) {
            systemPrompt = keywordChecklist.block + systemPrompt;
            console.log(`[ContentGenerator] 📋 키워드 모드 사실 목록 prepend (${keywordChecklist.facts.length}개)`);
          }
        }

        const phase4SkipDict =
          isLlmRubricEnabled({ useLlmRubric: (source as any).useLlmRubric })
          || (source as any).skipDictInjection === true;
        if (phase4SkipDict) {
          const personaCard = buildPersonaCard(detectCategory(source.toneStyle || 'general'));
          systemPrompt = personaCard + '\n' + systemPrompt;
          console.log('[ContentGenerator] 🎭 페르소나 카드 prepend (skipDictInjection 모드)');
        }
      }

      if (!isV3Prompt && !compactMode) {
        const voiceCheck = homefeedVoiceCheck(source, mode);
        if (voiceCheck) systemPrompt += `\n\n${voiceCheck}`;
      }

      // ✅ [v2.10.172] 레거시 Gemini 본문 생성은 *반드시* grounding ON (팩트 보장)
      //   기존 (v1.4.4 ~ v2.10.171): smartGrounding 동적 결정
      //     - URL 모드: rawText < 1000 → ON, 그 외 OFF (v2.10.170 비용 절감)
      //     - 키워드 모드: rawText < 2000 OR !hasKeywordInRawText → ON
      //   변경: 레거시 본문 생성은 항상 grounding ON. 사용자 enableSearchGrounding 토글만 따름.
      //   사유: "팩트가 꼭 필요" — 환각/추정 차단이 비용 $0.035/글보다 우선
      // Content Quality V3는 고정 upstream 근거만 사용해 비용과 품질 평가를 재현할 수 있도록
      // primary schema 호출의 grounding을 끈다. 별도 upstream 리서치/근거 수집은 유지한다.
      const rawTextLen = (source.rawText || '').length;
      const isUrlMode = !!source.url || source.sourceType === 'naver_news' || source.sourceType === 'daum_news';
      /*
       * [2026-09-22 audit P0] Honest grounding state. The body call in callGemini has
       * `useGrounding = false` hard-coded since 2026-08-04 (cost policy: "자동으로 하는 구간은
       * 전부 다 끊어줘"). The old log said "Grounding: ON (강제)" while the request went out
       * without tools. UI/log/meta now say what is actually sent: OFF for body generation.
       * Grounded research (Perplexity / Gemini googleSearch) is an explicit opt-in in
       * sourceAssembler and is reported separately via source.metadata.researchGroundingUsed.
       */
      const primaryDraftGrounding = false;
      const groundingRequested = (source as any).metadata?.researchGroundingRequested === true;
      const groundingActuallyUsed = (source as any).metadata?.researchGroundingUsed === true;
      withActiveRun((run) => run.updateMeta({ groundingRequested, groundingActuallyUsed }));
      if (isV3Prompt) {
        console.log('[ContentGenerator] 🧠 V3 schema generation: Grounding OFF (fixed upstream evidence; reproducible cost/quality gate)');
      } else {
        console.log(`[ContentGenerator] 🧠 Grounding: OFF (본문 호출은 검색 도구 없이 나간다 — 2026-08-04 비용 정책) | research grounding requested=${groundingRequested} used=${groundingActuallyUsed} | mode=${isUrlMode ? 'URL' : 'KEYWORD'}, rawText=${rawTextLen}자`);
      }

      // ✅ [Phase 7.4-y] 모드별 호출 온도는 contentTemperaturePolicy 단일 소스에서 관리.
      const temperature = resolvePromptTemperature(mode);

      console.log(`[ContentGenerator] AI 호출 모드: ${mode}, 온도: ${temperature}`);

      // ✅ 3. AI 엔진 호출 (프롬프트/온도 반영)
      // Keep the unwrapped source for evidence verification. The API gets the same instructions as the CLI.
      const bodyPrompt = provider === 'claude' && !isV3Prompt && !compactMode
        ? (await import('./agentCli/agentHarmonyEnvelope.js')).selectAgentTaskPrompt(systemPrompt, { mode, harmony: agentHarmonyRequest })
        : systemPrompt;
      let rawResponse = '';
      console.log(`[ContentGenerator] 시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}: ${provider} API 호출 중...`);
      // [2026-09-22 audit P0-6] C-final-prompt: what is actually sent (secrets redacted by the store).
      withActiveRun((run) => {
        const split = splitPromptByMarker(bodyPrompt);
        const sourceChars = String(source.rawText || '').length;
        run.writeFinalPrompt({ system: split.system, user: split.user, full: bodyPrompt });
        run.updateMeta({
          inputChars: bodyPrompt.length,
          instructionChars: Math.max(0, bodyPrompt.length - sourceChars),
          sourceChars,
          extra: { ...(run.meta.extra || {}), attempt: attempt + 1, temperature },
        });
      });
      // [2026-09-22 P1] Dev gate: measure the composed prompt without a paid call
      //   (scripts/prompt-budget-report.cjs reads C-final-prompt.txt). Never set in production.
      if (process.env.PROMPT_DRY_RUN === '1') {
        withActiveRun((run) => run.finish({ publishDecision: 'PROMPT_DRY_RUN' as any }));
        throw new Error('PROMPT_DRY_RUN: 프롬프트 측정용 중단 — 모델 호출 없음');
      }
      try {
        const apiStart = Date.now();

        // ✅ [2026-04-03 FIX] signal abort 시 즉시 reject하는 래퍼
        const withAbortRace = <T>(promise: Promise<T>): Promise<T> => {
          if (!signal) return promise;
          if (signal.aborted) return Promise.reject(createContentGenerationAbortError(signal));
          return new Promise<T>((resolve, reject) => {
            const onAbort = () => reject(createContentGenerationAbortError(signal));
            signal.addEventListener('abort', onAbort, { once: true });
            promise.then(
              (v) => { signal.removeEventListener('abort', onAbort); resolve(v); },
              (e) => { signal.removeEventListener('abort', onAbort); reject(e); }
            );
          });
        };

        // ✅ [v2.10.28] signal을 callX에 직접 전달 — SDK 레벨 fetch abort
        if (isMuseTextProvider(provider)) {
          rawResponse = await withAbortRace(callMuseText(provider, systemPrompt, { signal, stage: 'body' }));
        } else if (provider === 'agent-codex' || provider === 'agent-claude' || provider === 'agent-gemini') {
          rawResponse = await withAbortRace(callAgent(provider, systemPrompt, {
            signal,
            mode,
            // The one-page instruction already carries the packet contract: no envelope around it.
            agenticEnvelope: !isV3Prompt && !compactMode,
            schema: isV3Prompt ? CONTENT_QUALITY_V3_OUTPUT_SCHEMA : undefined,
            agentProductPolicyContext: options.agentProductPolicyContext,
            // [2026-11-04 Release C1] Flag OFF: no `harmony` key at all — the options object is exactly what it was.
            ...(agentHarmonyRequest ? { harmony: agentHarmonyRequest } : {}),
          }));
        } else if (provider === 'openai') {
          rawResponse = await withAbortRace(callOpenAI(systemPrompt, temperature, adjustedMinChars, signal, {
            submissionMode,
          }));
        } else if (provider === 'claude') {
          rawResponse = await withAbortRace(callClaude(bodyPrompt, temperature, adjustedMinChars, signal, {
            submissionMode,
          }));
        } else if (provider === 'perplexity') {
          // ✅ [2026-01-25] Perplexity AI (Sonar) 실시간 검색 기반 콘텐츠 생성
          rawResponse = await withAbortRace(callPerplexity(systemPrompt, temperature, adjustedMinChars, signal, {
            submissionMode,
          }));
        } else {
          // 레거시는 기존 grounding을 유지하고 exact V3 schema 호출만 OFF.
          rawResponse = await withAbortRace(callGemini(systemPrompt, temperature, adjustedMinChars, {
            useGrounding: primaryDraftGrounding,
            signal,
            executionPolicy: isV3Prompt
              ? CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY
              : undefined,
            submissionMode,
          }));
        }
        raw = rawResponse; // Assign rawResponse to raw for subsequent processing
        console.log(`[ContentGenerator] API 완료: ${provider} (${Date.now() - apiStart}ms)`);

        // 성공 시 네트워크 에러 카운트 초기화
        networkErrorCount = 0;
        // ✅ [2026-02-04] 방어 코드: raw?.length 사용 (undefined 방지)
        console.log(`[ContentGenerator] 시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}: ${provider} API 응답 받음 (길이: ${raw?.length || 0})`);

        // ✅ [2026-02-23 FIX] AI 거부/메타 응답 사전 감지 (Perplexity "I appreciate..." 패턴)
        // Perplexity Sonar 모델이 시스템 프롬프트를 거부하고 자기소개를 하는 경우를 사전 차단
        if (raw && !raw.trim().startsWith('{') && !raw.trim().startsWith('[')) {
          const refusalPatterns = [
            /^I appreciate/i,
            /^I cannot/i,
            /^I'm (Perplexity|an AI)/i,
            /^I need to clarify/i,
            /^Thank you for/i,
            /^I understand your/i,
            /^As an AI/i,
          ];
          const isRefusal = refusalPatterns.some(p => p.test(raw.trim()));
          if (isRefusal) {
            console.warn(`[ContentGenerator] ⚠️ AI 거부 응답 감지 (${provider}): "${raw.substring(0, 80)}..."`);
            if (typeof window !== 'undefined' && typeof (window as any).appendLog === 'function') {
              (window as any).appendLog(`⚠️ ${provider} 엔진이 프롬프트를 거부했습니다. 재시도합니다...`);
            }
            // ✅ 마지막 시도든 아니든 동일 provider로 재시도 (Gemini 폴백 제거)
            extraInstruction = prependInvalidJsonResponseInstruction(extraInstruction);
            if (attempt < MAX_ATTEMPTS) {
              lastFailReason = `AI 거부 응답 (${raw.substring(0, 60)}...)`;
              continue;
            }
            // 마지막 시도: 거부 응답에서도 JSON 추출 시도 (후속 코드에서 safeParseJson이 처리)
            console.warn(`[ContentGenerator] ⚠️ ${provider} 최종 거부 → JSON 추출 시도로 진행`);
          }
        }

      } catch (apiError) {
        const errorMsg = (apiError as Error).message || '';
        const isNetworkError =
          errorMsg.includes('타임아웃') ||
          errorMsg.includes('timeout') ||
          errorMsg.includes('네트워크') ||
          errorMsg.includes('network') ||
          errorMsg.includes('ECONNRESET') ||
          errorMsg.includes('ENOTFOUND') ||
          errorMsg.includes('fetch failed') ||
          errorMsg.includes('응답 대기 시간 초과') ||
          errorMsg.includes('연결 실패') || // ✅ 한글화된 네트워크 오류 처리
          // ✅ 503 서버 과부하 오류 추가 (Gemini API 과부하 시)
          errorMsg.includes('503') ||
          errorMsg.includes('overloaded') ||
          errorMsg.includes('Service Unavailable') ||
          errorMsg.includes('서버 오류') ||
          errorMsg.includes('500') ||
          errorMsg.includes('502') ||
          errorMsg.includes('504');

        if (isNetworkError && provider === 'gemini') {
          networkErrorCount++;

          // ✅ Gemini 전용: 네트워크 에러 시 더 많이 재시도 (폴백 없음)
          if (networkErrorCount <= GEMINI_MAX_RETRIES) {
            const retryDelay = GEMINI_RETRY_DELAYS[Math.min(networkErrorCount - 1, GEMINI_RETRY_DELAYS.length - 1)];

            console.log(`\n${'='.repeat(60)}`);
            console.log(`[Gemini 재시도] ⏳ 네트워크 에러 ${networkErrorCount}/${GEMINI_MAX_RETRIES}`);
            console.log(`[Gemini 재시도] 💡 ${retryDelay / 1000}초 후 자동 재시도합니다...`);
            console.log(`[Gemini 재시도] 📡 인터넷 연결을 확인해주세요.`);
            console.log(`${'='.repeat(60)}\n`);

            // 점진적 대기 후 재시도
            await sleepWithAbort(retryDelay, signal);
            continue;
          }

          // ✅ [2026-04-11 FIX] 네트워크 재시도 소진 → 타 엔진 자동 폴백 제거
          // callGemini 내부에서 이미 모델 순환(Flash→Lite→Pro)을 수행하므로,
          // 여기서 추가 재시도 없이 즉시 throw하여 사용자에게 실패 원인 표시
        }

        // ✅ [2026-04-11 FIX] 할당량 초과(429) — 타 엔진 자동 폴백 제거
        // callGemini 내부에서 이미 모델별 429 재시도 + 순환을 처리하므로,
        // 여기까지 올라온 429는 모든 모델이 소진된 상태. 즉시 throw.
        if (isQuotaExceededMessage(apiError, errorMsg)) {
          console.warn(`[ContentGenerator] ${provider} 할당량 초과 — 모든 내부 모델 소진. 즉시 실패 처리.`);
        }

        // 네트워크 에러가 아닌 경우 (API 키 문제 등) 그대로 throw
        throw apiError;
      }

      // ⚠️ JSON 파싱 시도 (safeParseJson이 이미 JSON5와 여러 재시도 로직 포함)
      let parsed: StructuredContent;
      try {
        // [2026-12-25] A draft that stops after one section parses fine — ask the same engine once more before anything else runs.
        // [2026-12-26] Once per article, and it uses up the parse retry below: together they had asked for the same post four times.
        //   The Claude API bills per call: shopping posts there are asked again only by people who agreed to paid follow-up calls.
        const mayAskAgain = !jsonParseRetryUsed
          && (allowPaidPostGenerationRepair || provider !== 'claude' || (config as { claudeApiReviewConsent?: unknown } | null)?.claudeApiReviewConsent === true);
        parsed = compactMode
          ? await finishDraftOnce(
            () => safeParseJson<StructuredContent>(raw),
            mayAskAgain ? async () => {
              jsonParseRetryUsed = true;
              return safeParseJson<StructuredContent>(await callSelectedProviderForQualityRepair(bodyPrompt, adjustedMinChars));
            } : null,
            signal,
          )
          : safeParseJson<StructuredContent>(raw);
        // [2026-12-26] Which angles the writer weighed, and which were already taken: shown in the log, never published.
        // [2026-12-31] Business posts: the tags are put together from the job, the place and the customer's words before the notes leave.
        if (source.contentMode === 'business' && parsed && typeof parsed === 'object') parsed = { ...parsed, hashtags: businessTagsFor(parsed, source, getPrimaryKeywordFromSource(source)) };
        const angled = takeAngleNotes(parsed);
        // [2026-12-28] "[사진: …]" marks leave the text before anything reads it; the scene stays on its heading for the photo search.
        parsed = takePhotoNotes(angled.article);
        if (parsed !== angled.article) console.log('[사진 표시] 본문의 [사진: …] 줄을 빼고 사진 찾는 말로 옮겼습니다.');
        for (const note of angled.notes) console.log(`[각도 찾기] ${note}`);
        console.log(`[ContentGenerator] 시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}: JSON 파싱 성공`);
        // [2026-11-04 Release C1] Harmony session: strip harmonyPacket/complementReport from the article FIRST (they must never
        //   reach bodyPlain or the publish payload), then verify against the real material, attach `_agentHarmony`, log, write
        //   H-agent-harmony.json and the ledger. Observe only — never throws, never edits the article. Flag OFF: skipped entirely.
        if (agentHarmonyRequest) {
          const harmonyRun = withActiveRun((run) => run) ?? null;
          const harmonyRecord = handleAgentHarmonyResponse(parsed, {
            rawText: String(source.rawText || ''),
            systemPrompt,
            engine: String(provider),
            model: harmonyRun?.meta.actualModelsUsed.find((m) => m.stage === 'body')?.model || harmonyRun?.meta.selectedModel || '',
            mode: String(mode),
            runId: harmonyRun?.runId || '',
            run: harmonyRun,
          });
          // [2026-11-04 Release C2] Only a response whose packet extracted counts as a harmony session for the outer repairs.
          harmonyPacketSeen = Boolean(harmonyRecord.packet);
          if (!harmonyPacketSeen) console.log(HARMONY_NO_PACKET_LOG);
        }
        // [2026-09-22 audit P0 item 19] Required-field contract: a title-only or heading-less object is
        //   PARTIAL_RESPONSE, not success. It is treated like a parse failure (retry budget applies).
        if (!isV3Prompt) {
          const completeness = assertResponseComplete(parsed, STRUCTURED_CONTENT_SCHEMA);
          withActiveRun((run) => run.updateMeta({ jsonComplete: completeness.complete }));
          if (!completeness.complete) {
            const fatal = completeness.missing.some((m) => m === 'selectedTitle' || m === 'introduction|bodyPlain');
            const detail = describeCompleteness(parsed, STRUCTURED_CONTENT_SCHEMA) + writerStopReason(parsed);
            if (fatal) {
              throw new PartialResponseError(`PARTIAL_RESPONSE: ${detail}`, 'body', parsed as unknown as Record<string, unknown>);
            }
            // Non-fatal gaps (e.g. a heading without content) are recorded; the integrity gate turns
            // jsonComplete=false into MANUAL_REVIEW instead of silently auto-publishing.
            console.warn(`[ContentGenerator] ⚠️ JSON 불완전(비치명): ${detail}`);
          }
        }

        // ✅ [2026-04-11 FIX] 제목 개행 제거 — AI가 selectedTitle에 줄바꿈을 넣으면
        // 제목이 잘리거나 본문 첫 줄이 제목에 포함되는 버그 발생
        if (!isV3Prompt) {
          if (parsed.selectedTitle && typeof parsed.selectedTitle === 'string') {
            parsed.selectedTitle = parsed.selectedTitle.replace(/[\r\n]+/g, ' ').trim();
          }
          if (Array.isArray(parsed.titleCandidates)) {
            parsed.titleCandidates = parsed.titleCandidates.map((c: any) => ({
              ...c,
              text: typeof c?.text === 'string' ? c.text.replace(/[\r\n]+/g, ' ').trim() : c?.text,
            }));
          }

          /*
           * [2026-08-26] 글 맨 앞 사실 요약 표.
           *
           * 프롬프트로 "표를 써라"고 지시했지만 모델이 계속 흘렸다. 조립된 시스템
           * 프롬프트가 40,377자였고 표 지시는 83% 지점(뒤쪽=강한 위치)에 있었는데도
           * 안 나왔다. 같은 프롬프트에서 해시태그는 나왔는데, 그건 JSON 스키마 필드라
           * 구조적으로 강제되기 때문이다. 그래서 표도 스키마 필드로 받고 마크다운
           * 조립은 코드가 한다 — 형식이 어긋날 여지가 없다.
           */
          // [2026-09-15] 화면에서 요약표를 껐으면 조립하지 않는다. 스키마에서도 뺐으므로 보통 값 자체가 없지만,
          //   모델이 굳이 채워 보내도 여기서 막는다 — 끈 것은 끈 것이다.
          const summaryTableOn = source.includeSummaryTable !== false;
          const withTable = summaryTableOn
            ? appendSummaryTable(parsed.introduction, (parsed as any).summaryTable)
            : '';
          if (!summaryTableOn) {
            console.log('[SummaryTable] 화면 설정으로 요약표 생략');
          }
          if (withTable && withTable !== String(parsed.introduction || '').trim()) {
            const rowCount = normalizeSummaryRows((parsed as any).summaryTable).length;
            console.log(`[SummaryTable] 요약 표 ${rowCount}행을 도입부 뒤에 배치 (도입부 → 표 → 첫 소제목)`);
            parsed.introduction = withTable;
          } else if (Array.isArray((parsed as any).summaryTable)) {
            console.log('[SummaryTable] 쓸 수 있는 행이 없어 표 생략 (라벨·값이 비었거나 2행 미만)');
          }

          // [2026-08-08] Re-rank the titles this call already paid for.
          //   The evaluator-driven swap used to live only in generateTitleOnlyPatch, which is
          //   gated behind CONTENT_ALLOW_PAID_POST_GENERATION_REPAIR (never set in production —
          //   a second billable generation is against policy). So the title evaluator never
          //   touched a shipped title, and a weak selectedTitle went out as-is. Agent CLIs in
          //   particular echo the input keyword when they cut the task short, which the user
          //   sees as "자동 생성을 골랐는데 키워드가 그대로 나온다".
          //   Candidates are already in the response, so this costs nothing.
          if (!source.useKeywordAsTitle && !source.manualTitleOverride) {
            const titleKeyword = getPrimaryKeywordFromSource(source) || '';
            /*
             * [2026-09-06 사장님: "특히 쇼핑모드로 제목을 생성해줄때가 문제야"] 닥터웰 DR-5180 실측.
             * 쇼핑 후보 3개는 같은 상품에 구매 질문만 다른 제목이고 본문은 모델이 고른 하나에만 답한다.
             * 여기서 점수로 갈아타면("매일 꺼내 쓰기엔 어떨까" 70 → "착용 방식이 편할까" 100) 본문 소제목
             * 어디에도 없는 질문이 제목이 된다 — 16편 전수에서 교체 4/4 가 본문 축을 벗어났다.
             * 쇼핑은 약속을 바꾸지 않는 교체(에코·길이)만 두고, 교체가 하던 순기능(스토어 꼬리표
             * "그레이 본체+다리" 제거)은 최종 게이트와 같은 헬퍼로 제자리에서 처리한다.
             */
            if (mode === 'affiliate') {
              parsed.selectedTitle = stripOptionCombo(stripStoreTagBrackets(String(parsed.selectedTitle || ''))).trim();
            }
            const pick = selectBestTitleCandidate({
              selectedTitle: parsed.selectedTitle,
              candidates: parsed.titleCandidates,
              keyword: titleKeyword,
              mode: mode as never, // 길이 계약(모드별 상한)을 함께 본다
              // [2026-11-04 Release C2] The harmony session already compared the candidates against the material: only echo / length may swap.
              preservePromise: mode === 'affiliate' || harmonyPreservesTitlePromise(harmonyLive()),
              scoreTitle: (t) => evaluateTitleQuality(
                t,
                titleKeyword,
                mode,
                source.categoryHint as string | undefined,
                source.articleType,
              ).score,
              // [2026-12-08] Homefeed picks by gate issues -> hook devices -> the uncapped score (the 0~100 score ties at 100).
              scoreTitleRaw: (t) => evaluateTitleQualityDetailed(t, titleKeyword, mode, source.categoryHint as string | undefined, source.articleType).rawScore,
              // [2026-12-08] A double-quoted fragment in a homefeed title must be in the collected source or the written body.
              isQuoteGrounded: (t) => isHomefeedQuoteGrounded(t, [
                source.rawText, source.title, parsed.introduction, parsed.bodyPlain, parsed.conclusion,
                JSON.stringify(parsed.headings ?? '').replace(/\\[nrt]/g, ' '),
              ]),
            });
            if (pick.changed) {
              console.log(
                `[TitleSelect] 제목 교체(${pick.reason}, ${pick.fromScore}점 → ${pick.toScore}점): `
                + `"${String(parsed.selectedTitle || '').slice(0, 40)}" → "${pick.title.slice(0, 40)}"`,
              );
              parsed.selectedTitle = pick.title;
            }
          }
        }

        if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'recover-loose-structured-content-fields')) {
          const looseRecovery = recoverLooseStructuredContentFields(parsed);
          if (looseRecovery.bodyRecovered || looseRecovery.headingsRecovered) {
            // [v2.11.140] The output schema has no bodyPlain field, so synthesizing the
            // body from headings happens on EVERY generation — that is the normal path,
            // not a malformed response. Only unexpected recoveries stay WARN so real
            // anomalies remain visible instead of drowning in a per-run false alarm.
            const isNormalBodySynthesis =
              looseRecovery.bodySource === 'headings' && !looseRecovery.headingsRecovered;
            const logFn = isNormalBodySynthesis ? console.log : console.warn;
            logFn(
              `[ContentGenerator] ${isNormalBodySynthesis ? '본문 합성(스키마 정상 경로)' : '느슨한 AI 응답 구조 복구'}: ` +
              `body=${looseRecovery.bodySource || 'none'}, headings=${looseRecovery.headingsSource || 'none'}`
            );
          }
        }
      } catch (parseError) {
        console.error(`[ContentGenerator] 시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}: JSON 파싱 실패 - 재시도 필요:`, (parseError as Error).message);
        console.error(`[ContentGenerator] 📋 파싱 실패한 raw 응답 앞 300자: ${raw?.substring(0, 300)}`);
        lastFailReason = `JSON 파싱 실패: ${(parseError as Error).message?.substring(0, 100)}`;

        // 마지막 시도가 아니면 재시도
        // [2026-09-22 P1] 정상 schema → 안전 repair → 재시도. 파싱 실패는 응답을 이미 받은 뒤라 과금 모호성이
        //   없으므로, 전송 재시도 예산(MAX_ATTEMPTS)이 0인 구독 에이전트 경로도 품질 예산 안에서 1회 재시도한다.
        //   불완전 JSON 에서 제목만 건져 성공 처리하는 옛 동작은 없다(PartialResponseError).
        const jsonRetryAllowed = attempt < MAX_ATTEMPTS
          || (attempt < QUALITY_ATTEMPT_LIMIT && !jsonParseRetryUsed);
        if (jsonRetryAllowed) {
          if (!(attempt < MAX_ATTEMPTS)) jsonParseRetryUsed = true;
          console.log(`[시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}] 재시도 중... AI에게 더 엄격한 JSON 형식 요청`);
          // ✅ [v1.4.14] 30줄 → 3줄로 축약. 재시도 시 토큰 -90%
          extraInstruction = prependJsonParseRetryInstruction({ attempt, previousInstruction: extraInstruction });
          continue; // 다음 시도로
        } else {
          // 마지막 시도도 실패
          throw parseError;
        }
      }

      if (isV3Prompt) {
        const v3TitleContract = resolveContentQualityV3TitleContract(source);
        const v3Finalization = finalizeContentQualityV3Draft(parsed, {
          titleContract: v3TitleContract,
        });
        const v3AdvisoryIssues: ContentQualityV3PublicationIssueCode[] = [];
        let v3Content: StructuredContent;

        if (v3Finalization.ok) {
          v3Content = v3Finalization.content;
        } else {
          lastFailReason = `[content-quality-v3] ${v3Finalization.issueCode}`;
          console.warn(`[ContentGenerator] ${lastFailReason} — 경고로 보존하고 계속합니다.`);
          // A missing/invalid output structure has no safe draft to publish.
          // Every semantic/title/quality finding remains a warning and is
          // carried into the main-process publication ticket instead.
          if (v3Finalization.issueCode.startsWith('structured_output_')) {
            throw new Error(lastFailReason);
          }
          v3Content = parsed;
          v3AdvisoryIssues.push(v3Finalization.issueCode);
        }

        if (source.contentMode === 'business') {
          try {
            v3Content = enforceContentQualityV3BusinessGuard(v3Content, source);
          } catch (error) {
            console.warn(
              `[ContentGenerator] business quality warning: ${(error as Error).message}`,
            );
            v3AdvisoryIssues.push('business_safety_failed');
          }
        }

        if (source.contentMode === 'affiliate') {
          const v3GuardDecision = evaluateContentQualityV3AffiliateGuard({
            content: v3Content,
            source,
            minimumBodyChars: validationMinChars,
            // A user click must send one provider request. Local repair is
            // allowed, but quality feedback must not trigger another call.
            authenticityRetryAvailable: false,
            shoppingQualityRetryAvailable: false,
          });
          if (v3GuardDecision.action === 'accept') {
            v3Content = v3GuardDecision.content;
          } else {
            const issueCode = v3GuardDecision.action === 'fail'
              ? 'affiliate_authenticity_failed'
              : 'affiliate_shopping_quality_failed';
            console.warn(
              `[ContentGenerator] ${issueCode} — 경고로 보존하고 계속합니다.`,
            );
            v3AdvisoryIssues.push(issueCode);
          }
        }

        // [2026-07-25] 계약 제목(그대로 사용/수동 지정)은 제공자 순종 여부와
        // 무관하게 최종 강제한다. advisory mismatch 때 parsed의 패러프레이즈
        // 제목이 그대로 리턴되어, renderer측 패치가 없는 플로우에서 "입력한
        // 키워드 그대로 제목"이 무시되던 근본 지점. lock 후에는 발행 경계의
        // 제목 계약 재검증도 실측값 일치로 통과한다. kind 분기는 legacy
        // finalize(manual→applyManualTitleOverride, keyword→lock)와 동일 계약.
        if (v3TitleContract) {
          v3Content = Object.freeze(
            v3TitleContract.kind === 'manual'
              ? applyManualTitleOverride(v3Content, v3TitleContract.expectedTitle) as StructuredContent
              : applyKeywordAsTitleLock(v3Content, v3TitleContract.expectedTitle),
          );
        }

        return registerContentQualityV3GeneratedContent(
          materializeContentQualityV3ForLegacyConsumers(v3Content),
          {
            source,
            minimumBodyChars: validationMinChars,
            safetyMode: 'advisory',
            advisoryIssues: v3AdvisoryIssues,
          },
        );
      }

      // ✅ CRITICAL: bodyPlain 복구 로직 (Gemini가 'body' 필드로 반환하는 경우 처리)
      // AI가 bodyPlain 대신 body로 반환하거나, headings에만 content가 있는 경우 복구
      if (
        shouldRunLegacySemanticPostDraftMutation(promptVariant, 'recover-missing-body-plain')
        && (!parsed.bodyPlain || parsed.bodyPlain.trim().length === 0)
      ) {
        // 1차: 'body' 필드에서 복구 시도
        if ((parsed as any).body && typeof (parsed as any).body === 'string' && (parsed as any).body.trim().length > 0) {
          parsed.bodyPlain = (parsed as any).body;
          console.warn('[ContentGenerator] bodyPlain 누락 → body 필드에서 복구');
        }
        // 2차: headings의 content/summary에서 복구 시도
        else if (parsed.headings && parsed.headings.length > 0) {
          const headingContents: string[] = [];
          for (const h of parsed.headings) {
            const headingTitle = h.title || '';
            const headingBody = h.content || h.summary || '';
            if (headingTitle && headingBody) {
              headingContents.push(`${headingTitle}\n\n${headingBody}`);
            } else if (headingBody) {
              headingContents.push(headingBody);
            }
          }
          if (headingContents.length > 0) {
            parsed.bodyPlain = headingContents.join('\n\n\n');
            console.warn(`[ContentGenerator] bodyPlain 누락 → headings에서 복구 (${headingContents.length}개 섹션)`);
          }
        }
        // 3차: bodyHtml에서 텍스트 추출
        else if (parsed.bodyHtml && parsed.bodyHtml.trim().length > 0) {
          parsed.bodyPlain = parsed.bodyHtml
            .replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
            .trim();
          console.warn('[ContentGenerator] bodyPlain 누락 → bodyHtml에서 복구');
        }
      }

      // 이스케이프 문자 정리 (JSON 파싱 후)
      if (parsed.bodyPlain) {
        parsed.bodyPlain = cleanEscapeSequences(parsed.bodyPlain);
      }
      if (parsed.bodyHtml) {
        parsed.bodyHtml = cleanEscapeSequences(parsed.bodyHtml);
      }

      // ⚠️ CRITICAL: 중복 소제목 제거 (AI가 같은 소제목을 반복하는 경우)
      if (parsed.bodyPlain && parsed.headings && parsed.headings.length > 0) {
        const __ppDedupe = contentTextOf(parsed);
        if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'remove-duplicate-headings')) {
          parsed.bodyPlain = removeDuplicateHeadings(parsed.bodyPlain, parsed.headings);
        }

        // ⚠️ CRITICAL: 전체 글 구조 반복 감지 및 제거
        if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'remove-repeated-full-content')) {
          parsed.bodyPlain = removeRepeatedFullContent(parsed.bodyPlain, parsed.headings);
        }
        recordPostProcessStep('removeDuplicateHeadings+RepeatedContent', __ppDedupe, contentTextOf(parsed));
      }

      // ⚠️ 소제목 순서 및 중복 검증 (첫 시도 실패 → 1회 재시도 → 통과)
      // ✅ 성능과 품질 균형: 한 번만 재시도, 두 번째도 실패하면 통과
      const headingOrderValidation = validateHeadingOrder(parsed.headings, source.articleType);
      const isLastAttempt = attempt >= MAX_ATTEMPTS;
      const duplicateContentValidation = detectDuplicateContent(parsed.bodyPlain || '', parsed.headings, isLastAttempt);

      if (allowPaidPostGenerationRepair && !duplicateContentValidation.valid && attempt < QUALITY_ATTEMPT_LIMIT) {
        const errs = duplicateContentValidation.errors.slice(0, 3).join(', ');
        console.warn(`[ContentGenerator] 중복/패턴 하드게이트 실패: ${errs}`);
        lastFailReason = `중복/패턴 감지: ${errs}`;
        // ✅ [v1.4.14] 5줄 → 1줄 축약
        extraInstruction = prependDuplicatePatternRetryInstruction({
          errors: errs,
          previousInstruction: extraInstruction,
        });
        continue;
      }

      if (!headingOrderValidation.valid || !duplicateContentValidation.valid) {
        const validationErrors = [
          ...headingOrderValidation.errors,
          ...duplicateContentValidation.errors
        ];

        // ✅ 첫 번째 시도에서만 한 번 재시도 (속도와 품질 균형)
        if (allowPaidPostGenerationRepair && attempt < QUALITY_ATTEMPT_LIMIT) {
          console.warn(`[ContentGenerator] 검증 실패 (1회 재시도): ${validationErrors.slice(0, 2).join(', ')}`);
          extraInstruction = prependValidationRetryInstruction(extraInstruction);
          continue; // 한 번만 재시도
        }

        // ✅ 두 번째 시도(attempt >= 1)에서는 경고 후 바로 통과
        console.warn(`[ContentGenerator] 검증 경고 (통과 처리): ${validationErrors.length}개 이슈`);

        if (!parsed.quality) {
          parsed.quality = {
            aiDetectionRisk: 'low',
            legalRisk: 'safe',
            seoScore: 70,
            originalityScore: 70,
            readabilityScore: 70,
            warnings: [],
          };
        }
        if (!parsed.quality.warnings) {
          parsed.quality.warnings = [];
        }
        parsed.quality.warnings.push(`검증 경고: ${validationErrors.slice(0, 2).join(', ')}`);
      }

      if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'validate-structured-content')) {
        validateStructuredContent(parsed, source);
      }

      // ✅ 제목 전체가 그대로 붙어버린 소제목들에서 제목 부분을 한 번 더 제거 (모드/카테고리 무관 공통 처리)
      // [2026-09-03] 소제목이 "과 신규 가입" 처럼 앞이 잘린 채 나왔는데 어느 단계가 잘랐는지 로그로는 못 잡았다.
      //   모델 원출력 소제목을 여기 한 줄 남긴다 — 변환 전후를 비교하는 유일한 기준점.
      console.log(`[Headings] 모델 원출력 소제목: ${JSON.stringify((parsed.headings || []).map((h: any) => String(h?.title || '')))}`);
      if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'strip-selected-title-prefix-from-headings')) {
        stripSelectedTitlePrefixFromHeadings(parsed);
      }

      // ✅ [2026-07-03] 소제목 앞 "{화제 인물}까지 " 매달린 훅 제거 (실명 강제 프롬프트 오버적용).
      //   (a) 즉시 반복("박지성까지 박지성...")은 컨텍스트 무관, (b) 제목 주어 매달림("박지성까지 팬들이...")은
      //   연예/스포츠 등 인물 중심 글에서만(맛집 "김치찌개까지 맛있는" 통합형 오탐 방지).
      if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'strip-leading-subject-hook-from-headings')) {
        let _personCentricHeadings = false;
        try {
          const { inferHallucinationCategory } = require('./content/hallucinationCheck');
          _personCentricHeadings = inferHallucinationCategory({
            contentMode: source.contentMode,
            toneStyle: source.toneStyle,
            categoryHint: source.categoryHint,
          }) === 'celebrity';
        } catch { /* best-effort */ }
        stripLeadingSubjectHookFromHeadings(parsed, _personCentricHeadings);
      }

      // ✅ [소제목 최적화 마스터 모듈] - 구조 검증 후, 모드별 헤딩 타이틀만 보정
      // [2026-09-01] 바꾸기 직전 제목을 찍어 둔다. 그래야 무엇이 바뀌었는지 알고
      //   본문에 그것만 반영할 수 있다. 이 스냅샷이 없으면 동기화는 아무것도 하지 않는다.
      const headingTitlesBeforeOptimize = snapshotHeadingTitles(parsed as any);
      const __ppHeadings = contentTextOf(parsed);
      if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'optimize-headings-for-mode')) {
        optimizeHeadingsForMode(parsed, source);
      }
      recordPostProcessStep('headingPrefixStrip+optimizeHeadingsForMode', __ppHeadings, contentTextOf(parsed));

      // ✅ [소제목 본문 동기화] - 보정된 소제목을 본문에도 반영한다.
      //   발행은 headings[] 가 아니라 bodyPlain 을 타이핑하므로, 여기서 반영하지 않으면
      //   보정이 독자에게 도달하지 않는다. 게다가 발행 코드가 소제목 문자열을 본문에서
      //   글자 그대로 찾기 때문에(editorHelpers:935 · :966) 어긋나면 이미지 자리도 잃는다.
      syncHeadingsWithBodyPlain(parsed, headingTitlesBeforeOptimize);

      // ✅ [v2.10.297] HTML 태그 박멸 — 모든 모드에 무조건 적용 (모드별 검증 함수 우회 시에도 보장)
      sanitizeContentHtmlTags(parsed);
      // [2026-09-22 audit P0-4] Evidence-aware attribution: named sources that exist in the
      //   material are KEPT ("보건복지부 발표에 따르면"); only sources absent from the evidence
      //   lose the attribution phrase, and every decision is recorded on the run.
      {
        const __ppAttr = contentTextOf(parsed);
        const evidence = buildAttributionEvidence(source);
        sanitizeContentFakeSources(parsed, { evidence });
        const report = (parsed as any)._attributionReport;
        recordPostProcessStep('sanitizeContentFakeSources(evidence-aware)', __ppAttr, contentTextOf(parsed), {
          reason: report ? `supported=${report.supported} unsupported=${(report.unsupported || []).length} stripped=${(report.stripped || []).length}` : undefined,
        });
        if (report && Array.isArray(report.unsupported) && report.unsupported.length > 0) {
          withActiveRun((run) => run.updateMeta({ extra: { ...(run.meta.extra || {}), unsupportedAttributions: report.unsupported } }));
        }
      }

      // ✅ 모드별 전용 검증 (제목/도입부/톤 등 추가 체크)
      validateSeoContent(parsed, source);      // SEO 모드: 키워드/숫자/트리거 검증
      validateHomefeedContent(parsed, source); // 홈판 모드: 소제목/도입부/기자체 검증
      validateBusinessContent(parsed, source); // ✅ [v1.4.24] business 모드: 가짜 번호/광고법/CTA 검증

      // [2026-06-23] "키워드 그대로 제목으로 사용" 모드: 아래 제목 품질 패치/재생성을 전면 스킵하고
      //   키워드를 verbatim으로 고정한다. 이 패치 블록(seo/homefeed/affiliate)이 useKeywordAsTitle
      //   플래그를 무시하고 클릭유도형/키워드-prefix 제목으로 덮어써서 "키워드 그대로"가 안 먹고
      //   "종합소득세 환급일 지연 이유, 들어오지? (2026년 최신)" 같은 결과가 나오던 버그.
      const _useKwTitle = !!source.useKeywordAsTitle;
      if (_useKwTitle) {
        // keywordForTitle 우선, 비어 있으면 source의 기본 키워드로 폴백 — 플로우(단일/풀오토/연속)마다
        // 전달 필드가 달라도 verbatim이 작동하도록.
        const _kw = resolveKeywordAsTitleValue(source);
        if (_kw) {
          parsed = applyKeywordAsTitleLock(parsed as any, _kw) as StructuredContent;
        }
      }

      if (allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && !_useKwTitle && (mode === 'seo' || mode === 'mate')) {
        const seoKeyword = getPrimaryKeywordFromSource(source);
        const issues = computeSeoTitleCriticalIssues(parsed.selectedTitle, seoKeyword);
        if (issues.length > 0 && attempt < QUALITY_ATTEMPT_LIMIT) {
          // [2026-11-04 Release B] A confirmed (locked / keyword) title or an agent engine never pays for this rewrite.
          const seoTitlePatchContext = { isAgent: isAgentTextProvider(provider), confirmedTitle: confirmedTitleForBody, mode: 'seo' };
          if (costPolicy.allowLlmTitlePatch && shouldRunLlmTitlePatch(seoTitlePatchContext)) {
            try {
              const patch = await generateTitleOnlyPatch(
                source,
                'seo',
                source.categoryHint,
                provider,
                options.agentProductPolicyContext,
              );
              if (patch.selectedTitle) parsed.selectedTitle = patch.selectedTitle;
              if (patch.titleCandidates && patch.titleCandidates.length > 0) {
                parsed.titleCandidates = patch.titleCandidates;
                parsed.titleAlternatives = patch.titleAlternatives || patch.titleCandidates.map(c => c.text);
              }
              if (!parsed.quality) {
                parsed.quality = {
                  aiDetectionRisk: 'low',
                  legalRisk: 'safe',
                  seoScore: 70,
                  originalityScore: 70,
                  readabilityScore: 70,
                  warnings: [],
                };
              }
              parsed.quality.warnings = [
                ...(parsed.quality.warnings || []),
                `TitlePatch(seo): ${issues.join(', ')}`,
              ];
            } catch {
            }
          } else if (costPolicy.allowLlmTitlePatch) {
            console.log(llmTitlePatchSkipLog('TitlePatch', seoTitlePatchContext, issues.join(', ')));
          } else {
            console.log(`[TitlePatch] costSaver ON — SEO 제목 LLM 패치 생략, 로컬 보정 적용: ${issues.join(', ')}`);
          }

          // 패치 후에는 키워드 포함 여부만 경고한다. 앞쪽 강제 이동은 제목 의미를 깨뜨릴 수 있다.
          if (seoKeyword && parsed.selectedTitle) {
            const kwWords = seoKeyword.trim().split(/[\s,/\-]+/).filter((w: string) => w.length >= 2);
            const firstKwWord = kwWords[0] || seoKeyword.trim();
            const patchedTitle = parsed.selectedTitle.trim();
            const kwIdx = patchedTitle.indexOf(firstKwWord);
            if (kwIdx < 0) {
              console.warn(`[TitlePatch] SEO 제목에 핵심 주제어가 없음. 다음 품질 게이트에서 재평가: "${patchedTitle}"`);
            }
          }
        }
      }

      // [SPEC-BLUEPRINT-2026 Phase 3] 필드 바인딩 집계 — 도입부는 설계도 readerSituation 으로, 인용은 삽입 보정으로.
      let blueprintIntroPatched = 0;
      if (allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && !_useKwTitle && mode === 'homefeed') {
        const hfKeyword = getPrimaryKeywordFromSource(source);
        // [2026-09-11] 결함 검사만으로는 밋밋한 제목이 무결점으로 통과해 후킹 패치가
        //   한 번도 안 돌았다(실측 37편 중 13편 35%). 후킹 하한을 합류시켜, 결함이
        //   없어도 대조·인용·결론차단이 전부 없으면 패치 경로로 보낸다.
        // [2026-09-17] 판정은 homefeedTitleGate 한 곳에서 한다 — 재작성 수용 판정과 같은 기준을 써야
        //   "고치라고 보냈는데 더 나빠진 것을 받아들이는" 일이 안 생긴다.
        const titleIssues = computeHomefeedTitleGateIssues(parsed.selectedTitle, hfKeyword);
        /*
         * [2026-09-17] 게이트가 무엇을 봤는지 항상 남긴다.
         *
         * 이 줄이 없던 동안, 세 기준을 어긴 제목이 그대로 발행됐는데도 로그에는 아무 흔적이
         * 없어 "게이트가 안 돌았나 / 통과시켰나 / 예산에 막혔나" 를 가릴 수 없었다.
         * 자동 발행에서는 판정이 안 보이면 없는 규칙과 같다.
         */
        console.warn(
          `[TitleGate] homefeed "${String(parsed.selectedTitle || '').slice(0, 28)}" — `
          + `${titleIssues.length === 0 ? '통과' : `미달 ${titleIssues.length}건: ${titleIssues.join(' / ')}`}`
          + ` · attempt=${attempt}/${QUALITY_ATTEMPT_LIMIT} · llmPatch=${costPolicy.allowLlmTitlePatch}`,
        );
        if (titleIssues.length > 0 && attempt < QUALITY_ATTEMPT_LIMIT) {
          // [2026-11-04 Release B] The 66 s rewrite on the LOCKED-title regeneration was thrown away by applyManualTitleOverride;
          //   agent engines choose the title inside the same session call. The gate issues above are still computed and logged.
          const hfTitlePatchContext = { isAgent: isAgentTextProvider(provider), confirmedTitle: confirmedTitleForBody, mode: 'homefeed' };
          if (costPolicy.allowLlmTitlePatch && shouldRunLlmTitlePatch(hfTitlePatchContext)) {
            try {
              const patch = await generateTitleOnlyPatch(
                source,
                'homefeed',
                resolvePromptCategoryHint(source, 'homefeed'),
                provider,
                options.agentProductPolicyContext,
              );
              /*
               * [2026-09-17] 재작성 결과가 더 나쁘면 받지 않는다.
               * 실측: 미달 2건짜리 제목을 고치라고 보냈더니 미달 3건(장치 0개)이 돌아왔고,
               * 비교 없이 그대로 받아들인 뒤 attempt 예산이 끝나 되돌릴 수도 없었다.
               */
              const verdict = judgeTitleReplacement(parsed.selectedTitle, patch.selectedTitle, hfKeyword);
              console.warn(`[TitleGate] 재작성 ${verdict.accept ? '반영' : '거절'} — ${verdict.reason}`);
              if (verdict.accept) {
                parsed.selectedTitle = patch.selectedTitle!;
                if (patch.titleCandidates && patch.titleCandidates.length > 0) {
                  parsed.titleCandidates = patch.titleCandidates;
                  parsed.titleAlternatives = patch.titleAlternatives || patch.titleCandidates.map(c => c.text);
                }
              }
              if (!parsed.quality) {
                parsed.quality = {
                  aiDetectionRisk: 'low',
                  legalRisk: 'safe',
                  seoScore: 70,
                  originalityScore: 70,
                  readabilityScore: 70,
                  warnings: [],
                };
              }
              parsed.quality.warnings = [
                ...(parsed.quality.warnings || []),
                `TitlePatch(homefeed): ${titleIssues.join(', ')} → ${verdict.reason}`,
              ];
            } catch {
            }
          } else if (costPolicy.allowLlmTitlePatch) {
            console.log(llmTitlePatchSkipLog('TitleGate', hfTitlePatchContext, titleIssues.join(' / ')));
          } else {
            console.log(`[TitlePatch] costSaver ON — 홈판 제목 LLM 패치 생략, 로컬 보정 적용: ${titleIssues.join(', ')}`);
          }

          // 제목 패치 결과는 품질 게이트에서 다시 평가한다. 사후 문자열 재배치는
          // 제목의 의미와 자연스러운 호흡을 깨뜨리므로 수행하지 않는다.
        }

        // ✅ 비용 절감 모드 기본 ON — 도입부 재작성 비활성화 (사용자 명시 OFF 시에만 동작)
        const introCheckContext = {
          title: parsed.selectedTitle,
          headings: parsed.headings,
          conclusion: parsed.conclusion,
          names: [hfKeyword, ...getSecondaryKeywordsFromSource(source)],
          sourceText: source.rawText,
        };
        const introIssues = computeHomefeedIntroCriticalIssues(parsed.introduction, introCheckContext);
        // [2026-09-04] 도입부 패치는 짧은 호출이라 재생성 예산(attempt 상한)에 묶지 않는다 — 1차에서 고친 도입부가
        //   Faithfulness 재생성으로 날아가고, 2차에서는 attempt 상한에 막혀 다시 못 고치던 구멍.
        //   [2026-12-01 v2.11.414] 걸린 곳만 고쳐 쓰기: the rewrite also runs under a harmony session (subscription engines
        //   used to publish the defect as written), and its answer is used only when judgeIntroFix accepts it.
        if (allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && introIssues.length > 0 && costPolicy.allowLlmIntroPatch) {
          console.log(describeIntroFixStart(introIssues));
          const introFixStartedAt = Date.now();
          const patch = await generateHomefeedIntroOnlyPatch(
            source,
            parsed,
            provider,
            options.agentProductPolicyContext,
            introIssues,
            blueprintReaderSituation,
          );
          const introIssuesAfter = patch?.introduction ? computeHomefeedIntroCriticalIssues(patch.introduction, introCheckContext) : introIssues;
          const introFixVerdict = judgeIntroFix({
            before: String(parsed.introduction || ''),
            after: String(patch?.introduction || ''),
            issuesBefore: introIssues,
            issuesAfter: introIssuesAfter,
            referenceText: [parsed.selectedTitle, ...(Array.isArray(parsed.headings) ? parsed.headings.map((h: any) => `${h?.title || ''} ${h?.content || ''}`) : []), parsed.conclusion, source.rawText].filter(Boolean).join(' '),
          });
          console.log(describeIntroFix(introFixVerdict, { issuesBefore: introIssues.length, issuesAfter: introIssuesAfter.length, elapsedMs: Date.now() - introFixStartedAt }));
          if (introFixVerdict.accepted && patch?.introduction) {
            parsed.introduction = patch.introduction;
            blueprintIntroPatched = 1;
            if (!parsed.quality) {
              parsed.quality = {
                aiDetectionRisk: 'low',
                legalRisk: 'safe',
                seoScore: 70,
                originalityScore: 70,
                readabilityScore: 70,
                warnings: [],
              };
            }
            parsed.quality.warnings = [
              ...(parsed.quality.warnings || []),
              `IntroPatch(homefeed): ${introIssues.join(', ')}`,
            ];
          }
        }
      }

      // [SPEC-BLUEPRINT-2026 Phase 3] 인용 삽입 보정 — 설계도에 검증된 발언이 있는데 본문에 직접 인용이 0이면
      //   본문 재생성 대신 짧은 호출로 자리와 연결 문장만 받아 넣는다. 발언 원문은 글자 단위로 대조한다.
      let blueprintQuoteInserted = 0;
      if (allowPaidPostGenerationRepair && blueprintRoute && blueprintQuoteItems.length > 0 && Array.isArray(parsed.headings) && parsed.headings.length > 0) {
        const { countDirectQuotes } = await import('./content/quoteCoverage.js');
        const bodyForQuotes = [parsed.introduction, ...parsed.headings.map((h: any) => h.content), parsed.conclusion].filter(Boolean).join('\n');
        // [2026-11-04 Release C2] Warn-only under a harmony session (the verified quotes were already handed to the session): the log line is the record.
        if (countDirectQuotes(bodyForQuotes) === 0 && harmonySkips('quote-insertion-patch', () => `직접 인용 0건 (검증된 발언 ${blueprintQuoteItems.length}개)`)) {
          // skipped — no insertion call
        } else if (countDirectQuotes(bodyForQuotes) === 0) {
          const { runQuoteInsertionPatch } = await import('./content/blueprint/quoteInsertionPatch.js');
          const patched = await runQuoteInsertionPatch(
            {
              headings: parsed.headings.map((h: any) => ({ title: String(h.title || ''), content: String(h.content || '') })),
              quotes: blueprintQuoteItems,
            },
            { complete: blueprintRoute.callModel, log: (message) => console.log(message) },
          );
          if (patched.inserted > 0) {
            parsed.headings = parsed.headings.map((h: any, i: number) => ({ ...h, content: patched.headings[i].content }));
            blueprintQuoteInserted = patched.inserted;
          }
        }
      }
      if (blueprintBlock) {
        console.log(`[Blueprint] 바인딩: 도입부 패치 ${blueprintIntroPatched} · 인용 삽입 ${blueprintQuoteInserted}`);
      }
      // [2026-09-06 R1] 설계도가 답하기로 한 질문을 결과에 남긴다. 지금까지는 프롬프트에 넣고 버려서,
      //   완성된 결론이 그 질문으로 돌아왔는지 사후에 대조할 기준이 어디에도 없었다.
      if (blueprintAngle) (parsed as any).__blueprintAngle = blueprintAngle;

      // [2026-09-05] 설계도가 "빼라"고 한 주제가 본문에 남았는지 사후 확인. 지금까지는
      //   프롬프트 한 줄로 부탁만 하고 검사가 없어, 보관법 글에 중고거래·섬유 폐기물
      //   섹션이 그대로 실렸다. 경고-only — 발행은 막지 않고 로그와 warnings 에 남긴다.
      if (blueprintOffTopic.length > 0 && Array.isArray(parsed.headings)) {
        try {
          const { findOffTopicRemnants } = await import('./content/blueprint/offTopicPostCheck.js');
          const remnants = findOffTopicRemnants(blueprintOffTopic, parsed.headings);
          if (remnants.length > 0) {
            const summary = remnants
              .map((hit) => `"${hit.subject}" → 소제목 "${hit.heading}"`)
              .join(' · ');
            console.warn(`[Blueprint] ⚠️ 제외 주제가 본문에 남음(${remnants.length}건): ${summary}`);
            if (!parsed.quality) {
              parsed.quality = {
                aiDetectionRisk: 'low', legalRisk: 'safe',
                seoScore: 70, originalityScore: 70, readabilityScore: 70, warnings: [],
              };
            }
            parsed.quality.warnings = [
              ...(parsed.quality.warnings || []),
              `[제외주제 잔존] ${summary}`,
            ];
          }
        } catch { /* 검사 실패로 생성을 잃지 않는다 */ }
      }

      // ✅ [v2.10.300] TitlePatch/IntroPatch 후 HTML sanitize 재적용 —
      //   patch가 generateTitleOnlyPatch / generateHomefeedIntroOnlyPatch로 새 LLM 호출 →
      //   반환된 selectedTitle/titleCandidates/introduction에 HTML 태그가 들어올 수 있음.
      //   라인 7484의 첫 sanitize는 patch 전에만 적용되므로, patch 후 한 번 더 박멸.
      sanitizeContentHtmlTags(parsed);

      // ✅ [v1.4.18] 소제목 키워드 누락 사후 패치 — 재시도 없이 즉시 보정
      // SEO/홈판 모드에서 메인 키워드가 빠진 소제목을 자동으로 키워드 포함 형태로 변환
      if (
        shouldRunLegacySemanticPostDraftMutation(promptVariant, 'apply-heading-keyword-patch')
        && (mode === 'seo' || mode === 'homefeed' || mode === 'mate')
        && Array.isArray(parsed.headings)
      ) {
        const primaryKw = getPrimaryKeywordFromSource(source);
        if (primaryKw) {
          // ✅ [v2.10.227] 사용자 보고: 소제목 "5월 5월 25일 이후 잔액 소멸 이유" (5월 중복)
          //   원인 후보: (a) 따옴표·특수문자 포함된 kwCore가 heading의 평문과 매칭 실패 → 패치 강제 발동,
          //              이후 sanitizer가 따옴표만 제거해 결과적으로 단어 중복
          //              (b) LLM이 자체 prefix를 추가했고 HeadingPatch가 한번 더 추가 (이미 dedup pass 통과한 케이스)
          //   방어: ① kwCore의 선행/후행 punct 제거 ② 패치 후 "kwCore kwCore" 연속 중복 collapse
          //   [2026-08-14] maxPatches를 모드별로 분기 — 홈판은 검색어 접두가 노출이 아니라
          //   광고 신호다. 정리(조사 prefix 제거·중복 collapse)는 유지하고 강제 접두만 끈다.
          // [2026-09-01] 패치 전 제목을 찍어 둔다 — 아래 재동기화가 이 스냅샷으로 본문을 고친다.
          const titlesBeforeKeywordPatch = snapshotHeadingTitles(parsed as any);
          const headingPatch = applyHeadingKeywordPatch(parsed.headings as any, primaryKw, {
            maxPatches: resolveHeadingKeywordPatchMax(mode),
          });
          parsed.headings = headingPatch.headings as any;
          if (!headingPatch.core) {
            console.log(`[HeadingPatch] ⏭️ kwCore가 빈 문자열 — 패치 스킵 (${headingPatch.reason})`);
          } else if (!headingPatch.shouldPatch) {
            console.log(`[HeadingPatch] ⏭️ 강제 prefix 스킵: reason=${headingPatch.reason}, kwCore="${headingPatch.core}"`);
          }
          if (headingPatch.targetPrefixCleanedCount > 0) {
            console.log(`[HeadingPatch] 🔧 선두 대상 조사 prefix ${headingPatch.targetPrefixCleanedCount}건 제거 (kwCore="${headingPatch.core}")`);
          }
          if (headingPatch.dedupedCount > 0) {
            console.log(`[HeadingDedup] 🔧 선두 중복 ${headingPatch.dedupedCount}건 제거 (kwCore="${headingPatch.core}")`);
          }
          if (headingPatch.patchedCount > 0) {
            if (!parsed.quality) {
              parsed.quality = {
                aiDetectionRisk: 'low',
                legalRisk: 'safe',
                seoScore: 70,
                originalityScore: 70,
                readabilityScore: 70,
                warnings: [],
              };
            }
            parsed.quality.warnings = [
              ...(parsed.quality.warnings || []),
              `HeadingPatch(${mode}): ${headingPatch.patchedCount}개 소제목에 메인 키워드 자동 추가`,
            ];
            // bodyPlain 재동기화 — [2026-09-01] 스냅샷을 넘겨야 실제로 반영된다.
            //   이걸 안 넘기던 동안 SEO 메인키워드 앞배치가 독자에게 도달하지 않았다.
            try { syncHeadingsWithBodyPlain(parsed, titlesBeforeKeywordPatch); } catch { /* ignore */ }
          }
        }
      }

      // ✅ [SPEC-KEYWORD-ENDGAME Phase 3] 세부키워드 커버리지 게이트 (SEO 모드만) — 서브키워드
      //   (사용자 추가분+블루오션)가 본문 어디에도 없으면 관련 소제목에 패치(롱테일 다면 노출).
      //   본문 어디든 있으면 자연 커버로 무변경. fail-open.
      if (
        shouldRunLegacySemanticPostDraftMutation(promptVariant, 'enforce-sub-keyword-coverage')
        && mode === 'seo'
        && Array.isArray(parsed.headings)
      ) {
        try {
          const _allKw: string[] = ((source.metadata as any)?.keywords || []).map((k: any) => String(k || '').trim()).filter(Boolean);
          const _subKws = _allKw.slice(1);
          if (_subKws.length > 0) {
            const { enforceSubKeywordCoverage } = require('./content/subKeywordCoverageGate');
            // [2026-08-26] 소제목 강제 패치는 끈다(기본값). 붙이면 "카자흐스탄 렌터카 공증
            //   전현무 렌터카 대여 장면에서 시작된 논란" 같은 소제목이 발행된다(실측).
            //   롱테일 노출은 해시태그 전략이 본문을 건드리지 않고 담당한다.
            const titlesBeforeSubKwPatch = snapshotHeadingTitles(parsed as any);
            const cov = enforceSubKeywordCoverage(parsed, _subKws, { maxKeywords: 3 });
            const covered = cov.items.filter((i: any) => i.inHeadings || i.inBody).length;
            const missed = cov.items.length - covered;
            console.log(
              `[SubKwCoverage] 서브키워드 ${cov.items.length}개 중 자연커버 ${covered}`
              + (missed > 0 ? ` · 미커버 ${missed} (소제목은 건드리지 않음 — 해시태그로 보완)` : ''),
            );
            if (cov.patchedCount > 0) {
              try { syncHeadingsWithBodyPlain(parsed, titlesBeforeSubKwPatch); } catch { /* ignore */ }
            }
          }
        } catch (e) {
          console.warn('[SubKwCoverage] 게이트 스킵:', (e as Error)?.message);
        }
      }

      const customPromptAdherence = assessCustomPromptAdherence(parsed, source);
      if (customPromptAdherence.checked) {
        if (!parsed.quality) {
          parsed.quality = {
            aiDetectionRisk: 'low',
            legalRisk: 'safe',
            seoScore: 70,
            originalityScore: 70,
            readabilityScore: 70,
            warnings: [],
          };
        }
        (parsed.quality as any).customPromptAdherence = {
          score: customPromptAdherence.score,
          passed: customPromptAdherence.passed,
          missingTerms: customPromptAdherence.missingTerms.slice(0, 10),
          foundForbiddenTerms: customPromptAdherence.foundForbiddenTerms.slice(0, 8),
          missingFeatures: customPromptAdherence.missingFeatures,
        };

        // [2026-11-04 Release C2] Under a harmony session a miss is warn-only: the final-warning branch below keeps it in quality.warnings.
        if (allowPaidPostGenerationRepair && !customPromptAdherence.passed && attempt < QUALITY_ATTEMPT_LIMIT
          && !harmonySkips('prompt-adherence-regenerate', () => customPromptAdherence.issues.join(' / '))) {
          lastFailReason = `사용자 프롬프트 미준수: ${customPromptAdherence.issues.join(' / ')}`;
          console.warn(`[PromptAdherence] 🔁 자동 보정 재시도: ${lastFailReason}`);
          extraInstruction = `${customPromptAdherence.retryInstruction}\n${extraInstruction}`;
          continue;
        }

        if (!customPromptAdherence.passed) {
          parsed.quality.warnings = [
            ...(parsed.quality.warnings || []),
            `사용자 프롬프트 준수 경고(${customPromptAdherence.score}점): ${customPromptAdherence.issues.join(' / ')}`,
          ];
          console.warn(`[PromptAdherence] ⚠️ 최종 경고 후 통과: ${customPromptAdherence.issues.join(' / ')}`);
        } else {
          console.log(`[PromptAdherence] ✅ 사용자 프롬프트 준수 통과 (${customPromptAdherence.score}점)`);
        }
      }

      // ✅ [SPEC-PROMPT-2026-REFRESH Phase 1 / v2.10.231] 일반론 도망 + 인용 부족 감지
      //   배경: LLM이 RAG 자료를 받고도 "고양이는 생선을 좋아합니다" 같은 보편 진술로 도망치는 패턴.
      //   조치: 일반론 트리거 15개 어휘 + 인용 토큰 [자료N] 밀도 측정 → 임계 초과 시 quality.warnings 추가.
      //   [v2.10.234 Phase 1b] 첫 시도(attempt === 0)에서 임계 초과 시 재생성 트리거 추가.
      //   [v2.10.237 PlatitudeDetector v2] ROUGE-L overlap + 사실 단락 인용 배치 비율 추가 검증.
      //     source.factCheckRawSource 가 있으면(RAG 활성 케이스) overlap 자동 측정.
      let platitudeReportRef: ReturnType<typeof detectPlatitudes> | null = null;
      try {
        const ragSourceForCheck = (source as any).factCheckRawSource as string | undefined;
        const platitudeReport = detectPlatitudes(parsed, { ragSource: ragSourceForCheck });
        platitudeReportRef = platitudeReport;
        if (platitudeReport.exceedsThreshold) {
          console.warn(`[PlatitudeDetector] ⚠️ ${platitudeReport.reason}`);
          if (!parsed.quality) {
            parsed.quality = {
              aiDetectionRisk: 'low',
              legalRisk: 'safe',
              seoScore: 70,
              originalityScore: 70,
              readabilityScore: 70,
              warnings: [],
            };
          }
          parsed.quality.warnings = [
            ...(parsed.quality.warnings || []),
            `Faithfulness 경고: ${platitudeReport.reason}`,
          ];
          // 원본 보고서 보존 — 추후 재생성 트리거 판단용
          (parsed as any).platitudeReport = platitudeReport;
        } else {
          const overlapInfo = platitudeReport.rougeLOverlap >= 0
            ? `, RAG overlap ${platitudeReport.rougeLOverlap.toFixed(2)}`
            : '';
          const placementInfo = platitudeReport.factualParagraphCount > 0
            ? `, 사실단락 인용 ${(platitudeReport.citationPlacementRatio * 100).toFixed(0)}%`
            : '';
          console.log(
            `[PlatitudeDetector] ✅ 통과 — 일반론 ${platitudeReport.platitudeHitCount}회, 인용 밀도 ${platitudeReport.citationDensity.toFixed(2)}${overlapInfo}${placementInfo}`,
          );
        }
      } catch (platitudeErr: any) {
        console.warn('[PlatitudeDetector] 감지 중 예외 — graceful skip:', platitudeErr?.message || platitudeErr);
      }

      // ✅ [v2.10.234 Phase 1b] 일반론 도망 감지 시 첫 시도(attempt === 0)에서 재생성 트리거
      //   재생성 시 prompt에 faithfulness 강화 추가 지시 + 일반론 어휘 명시 회피 요청.
      //   2회 이상 시도부터는 재생성 X (속도 vs 품질 균형 — 기존 검증 실패 재시도 패턴과 동일).
      // ✅ [2026-05-31 S2] attempt===0 한정 → attempt < QUALITY_ATTEMPT_LIMIT 로 확대.
      //   2회 이상 시도에서도 일반론 도망이 감지되면 재생성(여전히 MAX_ATTEMPTS로 bounded).
      //   기존엔 첫 시도만 잡아 재시도 중 다시 일반론이 나와도 통과되던 갭(분석 팀3) 차단.
      // [2026-09-22 audit P0 item 15] A repeated ending or a few filler phrases are NOT a reason to pay for a
      //   full regeneration: they are reported per section (sectionHits) as warnings. The only faithfulness
      //   failure that still regenerates is `overlapTooLow` — the draft ignored the material (ROUGE-L < 0.15).
      if (platitudeReportRef && platitudeReportRef.exceedsThreshold && !platitudeReportRef.overlapTooLow) {
        const sectionNote = (platitudeReportRef.sectionHits || []).filter((h) => h.hits > 0).map((h) => `${h.heading}(${h.hits})`).join(', ');
        console.warn(`[PlatitudeDetector] ℹ️ 섹션 단위 경고만 기록 — 전체 재생성 없음${sectionNote ? `: ${sectionNote}` : ''}`);
        withActiveRun((run) => run.updateMeta({ extra: { ...(run.meta.extra || {}), platitudeSectionHits: platitudeReportRef.sectionHits } }));
      }
      if (allowPaidPostGenerationRepair && platitudeReportRef && platitudeReportRef.overlapTooLow && attempt < QUALITY_ATTEMPT_LIMIT) {
        console.warn(`[ContentGenerator] 🔄 Faithfulness 실패(자료 무시, overlap ${platitudeReportRef.rougeLOverlap.toFixed(2)}) — 재시도(attempt ${attempt})`);
        lastFailReason = `Faithfulness 실패: ${platitudeReportRef.reason}`;
        const platitudeList = platitudeReportRef.matchedTriggers.slice(0, 5).join(', ');
        const { extractDirectQuotes } = await import('./content/quoteCoverage.js');
        extraInstruction = prependFaithfulnessRetryInstruction({
          matchedTriggers: platitudeList,
          previousInstruction: extraInstruction,
          quoteCandidates: blueprintQuotes.length > 0 ? blueprintQuotes : extractDirectQuotes(source.rawText, 5),
        });
        continue;
      }

      // ✅ [Gap A — SPEC-REVIEW-001 확장] 재시도 소진 후에도 임계 초과(terminal).
      //   여기 도달했다는 건 위 재시도 조건(attempt < QUALITY_ATTEMPT_LIMIT)이 false라는 뜻 →
      //   더 이상 재생성 기회가 없는데도 Faithfulness가 미해결인 상태다.
      //   기존엔 quality.warnings 한 줄만 남기고 그대로 발행되던 갭.
      //   - 항상: aiDetectionRisk='high'로 격상 + 구조적 경고(UI 위험 표시가 정직해짐).
      //   - 품질·문체 평가는 항상 경고로 남기고, 생성·발행 흐름을 중단하지 않는다.
      if (platitudeReportRef && platitudeReportRef.exceedsThreshold) {
        if (!parsed.quality) {
          parsed.quality = {
            aiDetectionRisk: 'high',
            legalRisk: 'safe',
            seoScore: 70,
            originalityScore: 70,
            readabilityScore: 70,
            warnings: [],
          };
        }
        parsed.quality.aiDetectionRisk = 'high';
        parsed.quality.warnings = [
          ...(parsed.quality.warnings || []),
          `Faithfulness 미해결(재시도 ${MAX_ATTEMPTS + 1}회 소진): ${platitudeReportRef.reason}`,
        ];
        console.warn(
          `[ContentGenerator] ⚠️ Faithfulness 미해결로 발행 — aiDetectionRisk=high 격상: ${platitudeReportRef.reason}`,
        );
      }

      // ✅ [Gap C 시맨틱 — SPEC-REVIEW-001 확장] 옵트인 섹션 변별 판정.
      //   어휘 중복도(C2)는 좋은 글과 텅 빈 글을 분리 못 함(실측). 그래서 선택 엔진(Gemini=무료)에
      //   "각 H2가 서로 다른 정보 단위인가"를 직접 묻는다. 기본 OFF, ungrounded 키워드 글 한정,
      //   생성당 1회만 호출(비용 가드), fail-open(판정 실패는 통과 처리).
      if (
        allowAutomaticProviderRetry
        && allowLegacyPostDraftLlm
        && isSemanticDistinctnessJudgeEnabled()
        && !_distinctnessJudgeUsed
        && mode !== 'affiliate'
        && !isShoppingConnectMode
        && !hasGroundingSource(source)
      ) {
        _distinctnessJudgeUsed = true; // 호출 여부와 무관하게 1회로 제한
        const judgeCaller = async (jp: string): Promise<string> => {
          if (isMuseTextProvider(provider)) return callMuseText(provider, jp, { signal });
          const jt = 0.2; // 결정적 JSON 유도
          const jc = 300; // <1000 → 60초 타임아웃 + 짧은 JSON 응답 길이거부 없음 (각 호출 내부 타임아웃+signal로 abort)
          if (provider === 'agent-codex' || provider === 'agent-claude' || provider === 'agent-gemini') {
            return callAgent(provider, jp, {
              signal,
              raw: true,
              tier: 'light',
              agentProductPolicyContext: options.agentProductPolicyContext,
            });
          }
          if (provider === 'openai') return callOpenAI(jp, jt, jc, signal, { submissionMode });
          if (provider === 'claude') return callClaude(jp, jt, jc, signal, { submissionMode });
          if (provider === 'perplexity') return callPerplexity(jp, jt, jc, signal, { submissionMode });
          return callGemini(jp, jt, jc, { signal, submissionMode });
        };
        const verdict = await judgeSectionDistinctness(parsed, judgeCaller);
        if (verdict.judged && !verdict.distinct) {
          console.warn(`[DistinctnessJudge] 🔁 섹션 중복 감지: ${verdict.reason}`);
          // [2026-11-04 Release C2] Warn-only under a harmony session: falls to the terminal warning below (aiDetectionRisk high).
          if (allowPaidPostGenerationRepair && attempt < QUALITY_ATTEMPT_LIMIT && !harmonySkips('distinctness-regenerate', verdict.reason)) {
            lastFailReason = `섹션 중복(시맨틱): ${verdict.reason}`;
            extraInstruction = prependSectionDistinctnessRetryInstruction(extraInstruction);
            continue;
          }
          // terminal: 재생성 기회 소진 → 갭 A와 동일하게 high 격상 + 옵트인 차단.
          if (!parsed.quality) {
            parsed.quality = {
              aiDetectionRisk: 'high', legalRisk: 'safe',
              seoScore: 70, originalityScore: 70, readabilityScore: 70, warnings: [],
            };
          }
          parsed.quality.aiDetectionRisk = 'high';
          parsed.quality.warnings = [
            ...(parsed.quality.warnings || []),
            `섹션 중복 미해결(시맨틱): ${verdict.reason}`,
          ];
          console.warn(`[DistinctnessJudge] ⚠️ 섹션 중복 미해결로 발행 — aiDetectionRisk=high 격상`);
        } else {
          console.log(`[DistinctnessJudge] ✅ ${verdict.judged ? '변별 양호' : '판정 생략'} — ${verdict.reason}`);
        }
      }

      // ✅ [2026-02-01] 쇼핑커넥트(affiliate) 모드 제목 검증 및 패치
      // ✅ [FIX] 모든 시도에서 제목 패치 적용 (attempt < QUALITY_ATTEMPT_LIMIT 조건 제거)
      // ✅ [2026-02-04 FIX] isShoppingConnectMode도 체크하여 URL 기반 쇼핑커넥트에서도 제목 패치 작동
      if (allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && !_useKwTitle && (isShoppingConnectMode || mode === 'affiliate')) {
        const titleIssues = computeAffiliateTitleCriticalIssues(parsed.selectedTitle, source);
        const affiliateTitlePatchContext = { isAgent: isAgentTextProvider(provider), confirmedTitle: confirmedTitleForBody, mode: 'affiliate' };
        if (titleIssues.length > 0 && costPolicy.allowLlmTitlePatch && shouldRunLlmTitlePatch(affiliateTitlePatchContext)) {
          try {
            console.log(`[ContentGenerator] 🛒 쇼핑커넥트 제목 이슈 감지: ${titleIssues.join(', ')}`);
            const patch = await generateTitleOnlyPatch(
              source,
              'affiliate',
              source.categoryHint,
              provider,
              options.agentProductPolicyContext,
            );
            if (patch.selectedTitle) {
              console.log(`[ContentGenerator] ✅ 제목 패치 적용: "${patch.selectedTitle}"`);
              parsed.selectedTitle = patch.selectedTitle;
            }
            if (patch.titleCandidates && patch.titleCandidates.length > 0) {
              parsed.titleCandidates = patch.titleCandidates;
              parsed.titleAlternatives = patch.titleAlternatives || patch.titleCandidates.map(c => c.text);
            }
            if (!parsed.quality) {
              parsed.quality = {
                aiDetectionRisk: 'low',
                legalRisk: 'safe',
                seoScore: 70,
                originalityScore: 70,
                readabilityScore: 70,
                warnings: [],
              };
            }
            parsed.quality.warnings = [
              ...(parsed.quality.warnings || []),
              `TitlePatch(affiliate): ${titleIssues.join(', ')}`,
            ];
          } catch {
          }
        } else if (titleIssues.length > 0 && costPolicy.allowLlmTitlePatch) {
          console.log(llmTitlePatchSkipLog('TitlePatch', affiliateTitlePatchContext, titleIssues.join(', ')));
        } else if (titleIssues.length > 0) {
          console.log(`[TitlePatch] costSaver ON — 쇼핑커넥트 제목 LLM 패치 생략: ${titleIssues.join(', ')}`);
        }
      }

      const optimized = shouldRunLegacySemanticPostDraftMutation(promptVariant, 'optimize-for-viral')
        ? optimizeForViral(parsed, source)
        : parsed;
      let finalStructuredContent = optimized;

      // ⚡ 과대광고 필터링 (AI 대신 후처리로 이동 - 타임아웃 방지)
      // V3에서는 광범위 치환(수치·의학·가격 표현 포함)이 사실 의미를 바꿀 수 있어 전체 스킵.
      // HTML/가짜 출처/escape/internal-marker 등 검증 가능한 subtractive cleanup은 아래에서 유지한다.
      if (
        shouldRunLegacySemanticPostDraftMutation(promptVariant, 'filter-exaggerated-content')
        && optimized.bodyPlain
      ) {
        console.log('[ContentGenerator] 과대광고 필터링 적용 중...');
        const __ppExag = contentTextOf(optimized);
        optimized.bodyPlain = filterExaggeratedContent(optimized.bodyPlain);
        recordPostProcessStep('filterExaggeratedContent', __ppExag, contentTextOf(optimized));
      }

      // 최적화 후에도 이스케이프 문자 정리
      const __ppMarkers = contentTextOf(optimized);
      if (optimized.bodyPlain) {
        optimized.bodyPlain = cleanEscapeSequences(optimized.bodyPlain);
      }
      if (optimized.bodyHtml) {
        optimized.bodyHtml = cleanEscapeSequences(optimized.bodyHtml);
      }

      // ✅ [자료]/[자료N] 인용 토큰 제거 — Faithfulness 측정(detectPlatitudes, 위 7821)용
      //   내부 마커이므로 발행 본문엔 노출되면 안 됨. 측정이 끝난 뒤 최종 단계에서 strip.
      //   앞 공백까지 함께 제거해 "한다 [자료]." → "한다." 형태로 깔끔히.
      // ✅ [발행 안전] 내부 마커([자료N]·[원본 텍스트]·[Article Content]) 일괄 제거 — 발행물 절대 노출 금지.
      const stripCitationTokens = stripInternalMarkers;
      if (optimized.bodyPlain) optimized.bodyPlain = stripCitationTokens(optimized.bodyPlain);
      if (optimized.bodyHtml) optimized.bodyHtml = stripCitationTokens(optimized.bodyHtml);
      // ✅ 도입부/마무리 필드도 strip — 날짜 "기준" 못박기·마커가 도입부에 남는 케이스 차단(별도 필드라 누락됐었음).
      if (typeof (optimized as any).introduction === 'string') (optimized as any).introduction = stripCitationTokens((optimized as any).introduction);
      if (typeof (optimized as any).conclusion === 'string') (optimized as any).conclusion = stripCitationTokens((optimized as any).conclusion);
      // 제목 누출이 가장 치명적 — selectedTitle/title + 소제목 title까지 일괄 제거.
      if (typeof (optimized as any).selectedTitle === 'string') {
        (optimized as any).selectedTitle = stripCitationTokens((optimized as any).selectedTitle);
      }
      if (typeof (optimized as any).title === 'string') {
        (optimized as any).title = stripCitationTokens((optimized as any).title);
      }
      if (Array.isArray(optimized.headings)) {
        optimized.headings = optimized.headings.map((h: any) => ({
          ...h,
          ...(typeof h.title === 'string' ? { title: stripCitationTokens(h.title) } : {}),
          ...(typeof h.content === 'string' ? { content: stripCitationTokens(h.content) } : {}),
          ...(typeof h.body === 'string' ? { body: stripCitationTokens(h.body) } : {}),
        }));
      }
      // [2026-09-22 live 셀토스] 이 단계가 추적되지 않아 "2026년 9월 1일 기준으로" 삭제가 보이지 않았다.
      recordPostProcessStep('cleanEscape+stripInternalMarkers', __ppMarkers, contentTextOf(optimized));

      const compactLength = characterCount(optimized.bodyPlain, minChars);
      const plainLength = visibleCharacterCount(optimized.bodyPlain);
      if (plainLength !== compactLength) {
        console.log(`[ContentGenerator] 본문 분량: 표시 ${plainLength}자 / 공백 제외 ${compactLength}자`);
      }

      // ✅ [Phase 7-B] Source Fidelity 자동 재시도 (한 호출에 1회만)
      // 길이 검증 *전에* — fidelity 미달이면 LLM에 누락 fact 명시해 재요청.
      if (allowPaidPostGenerationRepair && !_fidelityRetryUsed && (source.url || (source.rawText ?? '').length >= 500) && attempt < QUALITY_ATTEMPT_LIMIT) {
        try {
          const { checkSourceFidelity, extractResultBody, buildFidelityRetryInstruction } = require('./content/sourceFidelityCheck');
          const _rb = extractResultBody(optimized as any);
          // ✅ [v2.10.173] URL 모드 strict 임계 — 원본 100% 보존 강제
          const _isUrlModeForRetry = !!source.url || source.sourceType === 'naver_news' || source.sourceType === 'daum_news';
          /*
           * [2026-09-04 실측] 압축률·보존율 재시도는 URL 모드(원문 한 편 재구성)에서만 뜻이 있다.
           *   키워드 모드의 rawText 는 여러 출처를 모은 15~45K자라 3,000자 본문은 압축률 7~34% 로
           *   항상 미달 — 기준선 배치에서 매 편 통과 불가능한 유료 재생성 1회가 붙었다(편당 +$0.15).
           *   키워드 모드의 사실 규율은 조작 검사·설계도 사실 발췌·게이트가 맡는다. 환각 표지 검사는 유지.
           */
          // [2026-12-26] The one-page instruction chooses its facts on purpose, and related articles added behind a link are not the
          //   original: both had every link post written a second time.
          const _fid = _isUrlModeForRetry && !compactMode
            ? checkSourceFidelity({
              rawText: withoutSupplement(source.rawText),
              resultBody: _rb,
              minCompressionRatio: 0.85,
              minRetentionScore: 0.92,
            })
            : null;

          // [v2.10.169] 환각 표지 탐지 — sentiment mismatch + 부정 키워드 환각
          let _hallucinationFail = false;
          let _hallRetryInstruction = '';
          try {
            const { checkHallucination, buildHallucinationRetryInstruction, inferHallucinationCategory } = require('./content/hallucinationCheck');
            // ✅ [v2.10.176] 카테고리별 사전 분기 — false-positive 차단
            const _hallCategoryRetry = inferHallucinationCategory({
              contentMode: source.contentMode,
              toneStyle: source.toneStyle,
              categoryHint: source.categoryHint,
            });
            const _hall = checkHallucination(source.rawText ?? '', _rb, _hallCategoryRetry);
            if (_hall.isLikelyHallucinated) {
              _hallucinationFail = true;
              _hallRetryInstruction = buildHallucinationRetryInstruction(_hall);
              console.error(`[Hallucination] 🚨 강한 환각 감지 — 자동 재시도 트리거 (cat=${_hallCategoryRetry}, P${_hall.positiveOriginal}/N${_hall.negativeOriginal} → P${_hall.positiveResult}/N${_hall.negativeResult})`);
            }
          } catch { /* hallucination 모듈 실패 시 무시 */ }

          if ((_fid && !_fid.passed) || _hallucinationFail) {
            _fidelityRetryUsed = true;
            console.warn(`[Fidelity] Phase 7-B 자동 재시도: ${_fid?.reason ?? ''}${_hallucinationFail ? ' + 환각 의심' : ''}`);
            // ✅ [v2.10.173] URL 모드 strict 임계를 재시도 지시문에도 반영
            const _fidInstruction = _fid ? buildFidelityRetryInstruction(_fid, { minCompressionRatio: 0.85, minRetentionScore: 0.92 }) : '';
            extraInstruction = `${_fidInstruction}\n${_hallRetryInstruction}\n${extraInstruction}`;
            keepArtifactBeforeRegeneration(optimized, attempt, `Fidelity ${_fid?.reason ?? ''}${_hallucinationFail ? ' + 환각 의심' : ''}`);
            continue; // for 루프 다음 attempt — 같은 attempt 카운트 보존
          }
        } catch (_e) { /* fidelity 모듈 실패 시 정상 흐름 */ }
      }

      // Final near-threshold output still deserves the real quality/safety
      // evaluation. Aborting before scoring discarded otherwise usable posts.
      const finalNearThresholdQualityEvaluation = isQuality90Mode(generationQualityMode)
        && shouldRunFinalQualityEvaluation({
          visibleChars: plainLength,
          validationMinChars,
          warningMinChars,
          attempt,
          maxAttempts: MAX_ATTEMPTS,
        });
      if (finalNearThresholdQualityEvaluation) {
        console.warn(
          `[ContentGenerator] 최종 본문이 권장 분량보다 짧지만 품질 검사를 계속합니다: ${plainLength}자 / 권장 ${validationMinChars}자`,
        );
      }

      /*
       * [2026-09-04 사장님 결정] "걷어내버리고 — 제목의 궁금증을 본문이 확실히 풀고, 환각이 없고, 알차고,
       *   모드에 맞게 노출급이면 글이 짧아도 상관없다." 길이는 게이트의 입장 조건이 아니다.
       *   이전: 본문이 요청 분량의 75% 아래면(최종 시도 50~75% 예외) 품질·안전 평가를 통째로 건너뛰고
       *   경고만 남긴 채 반환했다 — 2차 재측정 SEO 2편(1,142·1,188자)이 평가 없이 나갔다.
       *   이제 길이와 무관하게 같은 게이트를 지난다. 짧은 글이 문제라면 게이트의 항목(첫 화면 답·근거·
       *   상투구·인용)이 잡고, 길이 자체로는 재생성·차단하지 않는다(feedback_body_length_not_a_criterion).
       */
      const evaluateQualityRegardlessOfLength = true;
      // 검증: 질과 길이의 균형
      if (evaluateQualityRegardlessOfLength || plainLength >= validationMinChars || finalNearThresholdQualityEvaluation) {
        // ✅ 성공 통계 업데이트
        if (statsFile) {
          stats.success++;
          if (attempt === 0) stats.attempts.first++;
          else if (attempt === 1) stats.attempts.second++;
          else if (attempt === 2) stats.attempts.third++;
          else if (attempt === 3) stats.attempts.fourth++;
        }

        const successRate = stats.total > 0 ? Math.round((stats.success / stats.total) * 100) : 0;
        console.log(`[ContentGenerator] ✅ 성공! (시도 ${attempt + 1}번째) | 전체 성공률: ${successRate}% (${stats.success}/${stats.total})`);
        // [2026-09-15] Quality ledger reads which attempt produced the draft (1-based). A later `continue` overwrites it.
        if (optimized.quality) (optimized.quality as any).generationAttempt = attempt + 1;

        // ✅ AI 탐지 회피 처리 (Humanizer) - 고속 최적화
        console.log('[ContentGenerator] 🔄 AI 탐지 회피 + 네이버 최적화 처리 시작...');
        resetHumanizerLog(); // 로그 플래그 리셋

        // AI 탐지 위험도 분석
        const riskAnalysis = analyzeAiDetectionRisk(optimized.bodyPlain || '');
        console.log(`[ContentGenerator] AI 탐지 위험도: ${riskAnalysis.score}/100`);

        // SEO/Homefeed/Mate는 개인 표현·감탄사·동의어를 새로 삽입하지 않는다.
        // 의미와 근거를 보존하는 cleanup만 적용한다.
        // [2026-09-22 P1 확정] DEFAULT = LIGHT (deterministic, protected spans). 'strong' only when the user
        //   explicitly chose it — request field, then config.humanizerIntensity, then env. Never by mode.
        let configuredHumanizerIntensity: string | undefined;
        try {
          configuredHumanizerIntensity = String((await loadConfig() as any)?.humanizerIntensity || '').trim() || undefined;
        } catch { /* config unavailable → default light */ }
        const humanizeIntensity = resolveHumanizeIntensity(
          (source.contentMode || 'seo') as PromptMode,
          ((source as any).humanizerIntensity || configuredHumanizerIntensity || process.env.HUMANIZER_INTENSITY) as 'off' | 'light' | 'strong' | undefined,
        );

        // Humanize 적용
        if (
          shouldRunLegacySemanticPostDraftMutation(promptVariant, 'humanize-content')
          && optimized.bodyPlain
        ) {
          const __ppHuman = contentTextOf(optimized);
          optimized.bodyPlain = humanizeContent(optimized.bodyPlain, humanizeIntensity, false, source.toneStyle);
          recordPostProcessStep(`humanize:${humanizeIntensity}`, __ppHuman, contentTextOf(optimized));
        }
        if (
          shouldRunLegacySemanticPostDraftMutation(promptVariant, 'humanize-html-content')
          && optimized.bodyHtml
        ) {
          optimized.bodyHtml = humanizeHtmlContent(optimized.bodyHtml, humanizeIntensity);
        }

        // ✅ [v2.11.134] 팩트체크 엔진 드롭다운 + 자동 폴백 라우터.
        //   auto: 크롤링 자료 대조 → (자료 빈약 시) 네이버 API → (키 있으면) Perplexity.
        //   [2026-08-28] 호출부를 content/postDraftFactCheck 로 뽑았다 — 분량 미달 분기에서도
        //   같은 검사를 돌려야 하기 때문이다(그 분기가 팩트체크를 통째로 건너뛰고 있었다).
        if (allowLegacyPostDraftLlm) {
          const __ppFact = contentTextOf(optimized);
          await applyPostDraftFactCheck(optimized as any, source as any, () => loadConfig() as any);
          recordPostProcessStep('applyPostDraftFactCheck', __ppFact, contentTextOf(optimized));
        }

        // ✅ [2026-09-04 사장님 실측 10항] 사건/의혹 글 자동 검수 — 규칙 탐지 + 저비용 LLM 1회 교정.
        //   프롬프트(issue-claim-discipline)로 억제하고도 남는 것을 여기서 잡는다.
        //   이슈형 카테고리에서만 돌고, 교정문이 규칙에 다시 걸리면 그 치환은 버린다.
        //   팩트체크와 달리 promptVariant 게이트 밖에 둔다 — 이건 legacy 후처리가 아니라
        //   변형과 무관하게 항상 받아야 하는 검수다.
        {
          const __ppIssue = contentTextOf(optimized);
          await applyIssueDisciplineAudit(
            optimized as any,
            source as any,
            () => resolveSideTaskRoute(source, 'issue-discipline'),
          );
          recordPostProcessStep('applyIssueDisciplineAudit', __ppIssue, contentTextOf(optimized));
        }

        // quality에 AI 탐지 정보 추가
        if (!optimized.quality) {
          optimized.quality = {
            aiDetectionRisk: 'low',
            legalRisk: 'safe',
            seoScore: 0,
            originalityScore: 0,
            readabilityScore: 0,
            warnings: [],
          };
        }
        optimized.quality.aiDetectionRisk = riskAnalysis.score >= 50 ? 'high' : riskAnalysis.score >= 25 ? 'medium' : 'low';
        if (riskAnalysis.issues.length > 0) {
          optimized.quality.warnings = [
            ...(optimized.quality.warnings || []),
            `AI 탐지 위험 요소: ${riskAnalysis.issues.join(', ')}`,
          ];
        }

        console.log(`[ContentGenerator] ✅ AI 탐지 회피 처리 완료 (강도: ${humanizeIntensity})`);

        // ✅ 네이버 최적화 처리 (2025.12 로직 대응)
        console.log('[ContentGenerator] 🚀 2025년 12월 네이버 최적화 처리 시작...');
        resetOptimizerLog(); // 로그 플래그 리셋

        // 중복 제거 + 저품질 제거 + 전문성 강화 + 애드포스트 최적화
        // Phase 3: LLM rubric 활성 또는 source.skipDictInjection=true 시 사전 후처리 OFF
        const skipDictInjection =
          isLlmRubricEnabled({ useLlmRubric: (source as any).useLlmRubric })
          || (source as any).skipDictInjection === true;
        if (optimized.bodyPlain) {
          if (shouldRunLegacySemanticPostDraftMutation(promptVariant, 'optimize-content-for-naver')) {
            const __ppOpt = contentTextOf(optimized);
            optimized.bodyPlain = optimizeContentForNaver(
              optimized.bodyPlain,
              source.toneStyle,
              false,
              { skipDictInjection },
            );
            recordPostProcessStep('optimizeContentForNaver', __ppOpt, contentTextOf(optimized));
          }

          // Phase 5: Self-critique 2-pass — LLM이 자기 글을 페르소나 관점에서 점검 + 부분 재작성
          if (
            allowAutomaticProviderRetry
            && allowLegacyPostDraftLlm
            && isSelfCritiqueEnabled({ enableSelfCritique: (source as any).enableSelfCritique })
          ) {
            const personaCard = buildPersonaCard(detectCategory(source.toneStyle || 'general'));
            const critiqued = await selfCritiqueAndRewrite(
              optimized.bodyPlain,
              personaCard,
              (prompt: string) => callSelectedProviderForQualityRepair(prompt, optimized.bodyPlain?.length || 1500),
            );
            if (critiqued.rewrote) {
              console.log(`[ContentGenerator] ✍️ Self-critique 재작성 적용 (${critiqued.source})`);
              const __ppCrit = contentTextOf(optimized);
              optimized.bodyPlain = critiqued.body;
              recordPostProcessStep('selfCritiqueAndRewrite', __ppCrit, contentTextOf(optimized), { modelUsed: 'selected-provider(quality-repair)' });
            } else {
              console.log(`[ContentGenerator] ✍️ Self-critique no-op (${critiqued.source})`);
            }
          }
        }
        if (
          shouldRunLegacySemanticPostDraftMutation(promptVariant, 'optimize-html-for-naver')
          && optimized.bodyHtml
        ) {
          optimized.bodyHtml = optimizeHtmlForNaver(optimized.bodyHtml);
        }

        // 네이버 점수 분석 — LLM rubric (semantic) vs deterministic keyword counter
        const useLlmRubric = allowAutomaticProviderRetry
          && allowLegacyPostDraftLlm
          && isLlmRubricEnabled({ useLlmRubric: (source as any).useLlmRubric });
        const deterministicFallback = () => analyzeNaverScore(optimized.bodyPlain || '');
        const naverScore = useLlmRubric
          ? await analyzeContentBySemantic(
              optimized.bodyPlain || '',
              (prompt: string) => callSelectedProviderForQualityRepair(prompt, 1500),
              deterministicFallback,
            )
          : deterministicFallback();
        const scoreSource = (naverScore as any).source ?? 'deterministic';
        console.log(`[ContentGenerator] 네이버 최적화 점수: ${naverScore.score}/100 (source: ${scoreSource})`);
        console.log(`[ContentGenerator] - 전문성: ${naverScore.details.expertise}, 독창성: ${naverScore.details.originality}`);
        console.log(`[ContentGenerator] - 가독성: ${naverScore.details.readability}, 참여도: ${naverScore.details.engagement}`);

        // quality에 네이버 점수 추가
        if (optimized.quality) {
          optimized.quality.seoScore = naverScore.score;
          optimized.quality.originalityScore = naverScore.details.originality;
          optimized.quality.readabilityScore = naverScore.details.readability;
          if (naverScore.suggestions.length > 0) {
            optimized.quality.warnings = [
              ...(optimized.quality.warnings || []),
              ...naverScore.suggestions.map(s => `💡 ${s}`),
            ];
          }
        }

        console.log('[ContentGenerator] ✅ 네이버 최적화 완료');

        // ✅ [v2.10.177 Phase 1 + v2.10.178 Phase 2.1] 통합 quality gate 계산 + 안전성 재시도
        //   Phase 1: 기존 점수와 동시 계산, decision은 로그+메타로만 보존
        //   Phase 2.1: safety < 50 (강한 환각·금지패턴 신호) 시 자동 재시도 1회 활성화
        //   다른 decision('patch' 등)은 다음 릴리즈에서 단계적 확대
        let _gateResult: any = null;
        let _quality90Assessment: ReturnType<typeof assessQuality90Gate> | null = null;
        // 2026-06-28: 실제 결과 기준 90점 게이트 대상 모드.
        // 기존에는 여기서 decision='pass'(80점 이상)이면 결과가 그대로 내려가
        // SEO/홈판/메이트 90점 목표와 실제 산출물이 어긋날 수 있었다.
        const _modeForGate = (source.contentMode === 'homefeed' || source.contentMode === 'affiliate' || source.contentMode === 'business' || source.contentMode === 'custom' || source.contentMode === 'mate')
          ? source.contentMode
          : 'seo';
        // [2026-09-04] 발행될 모양(문단 묶음 뒤)으로 평가한다 — 묶기 전 본문을 재서 "문단이 길어" 오탐이 났다.
        // [2026-09-04] bodyPlain 은 소제목 본문만 합성한 것이라 도입부(introduction)가 없다 — 게이트가 "첫 화면" 을
        //   첫 소제목 본문에서 찾았고, 도입부 패치를 두 번 해도 같은 지적이 났다. 독자가 보는 순서(도입부 → 본문)로 평가한다.
        // [2026-09-06 R0] 결론(conclusion)도 같은 이유로 편입 — 게이트가 결론을 한 번도 읽지 않아 어떤 지시도 결론에 닿지 못했다.
        //   patch 후 재평가도 같은 텍스트를 써야 앞뒤 점수가 비교된다(이전엔 재평가가 도입부조차 빼고 쟀다).
        const _gateBodyText = () => readerOrderTextForEvaluation(
          { introduction: (optimized as any).introduction, bodyPlain: optimized.bodyPlain, conclusion: optimized.conclusion },
          homefeedParagraphSentences(source.contentMode),
        );
        try {
          const { evaluate: evaluateQuality } = require('./content/qualityEvaluator');
          _gateResult = evaluateQuality({
            body: _gateBodyText(),
            title: optimized.selectedTitle || '',
            headings: optimized.headings || [],
            rawText: source.rawText || '',
            primaryKeyword: getPrimaryKeywordFromSource(source),
            secondaryKeywords: getSecondaryKeywordsFromSource(source),
            mode: _modeForGate,
            contentMode: source.contentMode,
            toneStyle: source.toneStyle,
            categoryHint: source.categoryHint,
            firstPartyEvidenceAvailable: hasExplicitFirstPartyEvidence(source),
            groundingText: buildQualityGateGroundingText(source),
            affiliateEvidenceMode: source.contentMode === 'affiliate'
              ? classifyAffiliateEvidence(source).mode
              : undefined,
            aiExperienceOptIn: source.aiExperienceGeneration === true,
            sourceIsUrl: !!(source as any).url || source.sourceType === 'naver_news' || source.sourceType === 'daum_news',
          });
          const _modeLabelMap: Record<string, string> = { seo: 'SEO', homefeed: '홈판', affiliate: '제휴', business: '비즈니스', custom: '커스텀', mate: '메이트' };
          const _modeLabel = _modeLabelMap[_modeForGate] || _modeForGate;
          console.log(`[QualityGate] 🎯 ${_modeLabel} 모드 점수 ${_gateResult.modeScore.score}/100 · 종합 ${_gateResult.finalScore}/100 (안전 ${_gateResult.safetyScore.score} · 사람다움 ${_gateResult.humanlikeScore.score}) | decision=${_gateResult.decision}`);
          if (_gateResult.modeScore.issues.length > 0) {
            console.log(`[QualityGate] mode issues: ${_gateResult.modeScore.issues.slice(0, 2).join(' / ')}`);
          }
          if (_gateResult.humanlikeScore.issues.length > 0) {
            console.log(`[QualityGate] humanlike issues: ${_gateResult.humanlikeScore.issues.slice(0, 2).join(' / ')}`);
          }
          if (_gateResult.safetyScore.issues.length > 0) {
            console.log(`[QualityGate] safety issues: ${_gateResult.safetyScore.issues.slice(0, 2).join(' / ')}`);
          }
          _quality90Assessment = assessQuality90Gate(_gateResult, _modeForGate, { plainRegister: isPlainRegisterPost(source, _modeForGate) });
          if (_quality90Assessment.miss) {
            console.warn(`[QualityGate90] 🚧 자동 발행 하한 미달 — ${_quality90Assessment.blockingReasons.join(', ')}`);
          } else if (_quality90Assessment.nearTargetAccepted) {
            console.warn(`[QualityGate90] 90점 목표 근접 통과 — mode=${_gateResult.modeScore.score}, final=${_gateResult.finalScore}`);
          } else if (_quality90Assessment.enabled) {
            console.log(`[QualityGate90] ✅ 실제 결과 90점 기준 통과 (${_modeForGate})`);
          }
          // quality 객체에 점수 + decision 동봉 (UI 가시화는 다음 릴리즈)
          if (optimized.quality) {
            (optimized.quality as any).qualityGate = {
              finalScore: _gateResult.finalScore,
              modeScore: _gateResult.modeScore.score,
              safetyScore: _gateResult.safetyScore.score,
              humanlikeScore: _gateResult.humanlikeScore.score,
              decision: _gateResult.decision,
              quality90Target: _quality90Assessment.enabled ? 90 : null,
              quality90TargetReached: _quality90Assessment.targetReached,
              quality90NearTargetAccepted: _quality90Assessment.nearTargetAccepted,
              quality90Miss: _quality90Assessment.miss,
              quality90Reasons: _quality90Assessment.reasons,
            };
            if (_quality90Assessment.nearTargetAccepted) {
              optimized.quality.warnings = [
                ...(optimized.quality.warnings || []),
                `QualityGate90 목표 근접 통과: mode=${_gateResult.modeScore.score}, final=${_gateResult.finalScore}`,
              ];
            }
          }
        } catch (gateErr) {
          console.warn('[QualityGate] 평가 실패 (정상 흐름 유지):', (gateErr as Error)?.message);
        }

        // [2026-09-06 R3] 관통 판정 — 제목이 던진 질문을 도입·본문·결론이 끝까지 붙잡았는지 선택 엔진에 1회 묻는다.
        //   소비자는 아래 기존 재생성/patch 뿐이다(새 재생성 트리거 없음 — 편당 비용을 늘리지 않는다).
        //   재생성이 어차피 뜨면 지시만 얹고, 아니면 patch(본문+결론 재작성)를 부른다. 도입만 어긋난 경우는
        //   patch 가 도입을 못 만지므로 경고로만 남긴다. costSaver 가 selfCritique 를 막으면 판정도 돌지 않는다
        //   — 판정만 하고 못 고치는 호출은 낭비다. 쇼핑도 판정+관통 patch 는 돈다(allowThroughlineRepair).
        /*
         * [2026-09-06 사장님] "글 올리면 굳이 글을 신경 안 써도 되게" — 기준 1번(제목의 궁금증을 본문이 푸는가).
         *   [09-07 라이브] 처음엔 게이트 앞(Fidelity 옆)에 뒀더니 제목이 확정되기 전이라 약속이 2개 미만으로 잡혀
         *   조용히 건너뛰었다(응답 50% 글이 그대로 나감). 게이트·제목 보정을 지난 뒤, 90점 재시도 바로 앞에서 검사한다.
         *   TitleAnswer 는 그동안 로그만 남겼다. 59편 실측: 본문 응답률 60% 미만 10편(17%), 0% 도 나갔다.
         *   다른 기준은 게이트가 잡아 다시 쓰게 하는데 이것만 빠져 있었다. 바닥(0.6) 아래면 미상환 항목을
         *   그대로 적어 한 번 다시 쓰게 한다. 새 차단은 없다 — 두 번째도 미달이면 그대로 나간다(경고 로그).
         */
        if (allowPaidPostGenerationRepair && !_titleAnswerRetryUsed && attempt < QUALITY_ATTEMPT_LIMIT) {
          try {
            const _taHeadings = Array.isArray((optimized as any)?.headings) ? (optimized as any).headings : [];
            const _taTitle = String((optimized as any)?.selectedTitle || (optimized as any)?.title || '');
            const _ta = checkTitleAnswer({
              title: _taTitle,
              mode: String(source.contentMode || ''),
              primaryKeyword: getPrimaryKeywordFromSource(source as any),
              introduction: String((optimized as any)?.introduction || ''),
              body: [
                ..._taHeadings.map((h: any) => `${h?.title || ''}\n${h?.content || ''}`),
                (optimized as any)?.conclusion,
              ].filter(Boolean).join('\n'),
            });
            console.log(`[TitleAnswer] 검사: ${_ta.checked ? `응답 ${Math.round(_ta.answerRate * 100)}% (약속 ${_ta.promised.length}: ${_ta.promised.join(', ')})` : '판정 재료 부족(약속 2개 미만 또는 본문 없음)'} · 제목 "${_taTitle.slice(0, 60)}"`);
            // [2026-11-04 Release C2] Warn-only under a harmony session: the [TitleAnswer] 검사 line above already shows the miss.
            if (shouldRetryForTitleAnswer(_ta) && harmonySkips('title-answer-regenerate', () => `응답 ${Math.round(_ta.answerRate * 100)}%`)) {
              // skipped — no regeneration
            } else if (shouldRetryForTitleAnswer(_ta)) {
              _titleAnswerRetryUsed = true;
              const _bodyForUnpaid = [String((optimized as any)?.introduction || ''), ..._taHeadings.map((h: any) => `${h?.title || ''} ${h?.content || ''}`), String((optimized as any)?.conclusion || '')].join(' ');
              const _unpaid = _ta.promised.filter((word) => !_bodyForUnpaid.includes(word));
              console.warn(`[TitleAnswer] 🔁 제목 약속 미이행 — 재생성 1회 (응답 ${Math.round(_ta.answerRate * 100)}%, 미상환: ${_unpaid.join(', ') || _ta.echoedOnly.join(', ')})`);
              extraInstruction = `${buildTitleAnswerRetryInstruction(_taTitle, _ta, _unpaid.length > 0 ? _unpaid : _ta.echoedOnly, source.contentMode)}\n${extraInstruction}`;
              keepArtifactBeforeRegeneration(optimized, attempt, 'TitleAnswer 제목 약속 미이행', Boolean(_quality90Assessment) && !_quality90Assessment?.miss);
              continue; // 같은 attempt 카운트 보존 — Fidelity 재시도와 같은 규칙
            }
          } catch (_e) { console.warn('[TitleAnswer] 검사 실패 (정상 흐름 유지):', (_e as Error)?.message || _e); }
        }

        let _throughline: ThroughlineJudgement | null = null;
        if (
          allowThroughlineRepair
          && allowLegacyPostDraftLlm
          && costPolicy.allowQualityGateSelfCritique
          && _gateResult
          && !_throughlineJudgeUsed
          && isThroughlineJudgeEnabled()
        ) {
          _throughlineJudgeUsed = true;
          _throughline = await judgeThroughline(optimized as any, () => resolveSideTaskRoute(source, 'throughline-judge'));
          console.log(describeThroughline(_throughline));
          (optimized as any).__throughline = _throughline;
        }
        const _throughlineDirective = _throughline ? buildThroughlineDirective(_throughline) : '';
        const _throughlinePatch = Boolean(_throughline?.judged && !_throughline.holds && _throughline.patchable);
        if (_throughlineDirective && optimized.quality) {
          optimized.quality.warnings = [
            ...(optimized.quality.warnings || []),
            `흐름 관통 실패(${_throughline!.breakAt}): ${_throughline!.reason}`,
          ];
        }

        // [2026-09-06] Shopping first-person voice audit — buyer-review sentences copied verbatim, and
        //   reviewer usage numbers / purchase / family claims rewritten as the author's (9/3 voice rule).
        //   Consumer is the same single patch slot the throughline judge uses: no extra paid call.
        let _reviewVoice: ReviewVoiceAudit | null = null;
        if (isAffiliateFirstPersonVoice(source) && optimized.bodyPlain) {
          _reviewVoice = auditReviewVoice({
            body: optimized.bodyPlain,
            conclusion: optimized.conclusion,
            reviews: source.productReviews || [],
            ignore: [source.productInfo?.name || '', source.title || '', getPrimaryKeywordFromSource(source) || ''],
          });
          console.log(describeReviewVoice(_reviewVoice));
          (optimized as any).__reviewVoice = _reviewVoice;
          if (_reviewVoice.patchable && optimized.quality) {
            optimized.quality.warnings = [
              ...(optimized.quality.warnings || []),
              ..._reviewVoice.issues.map((issue) => `쇼핑 1인칭 화자 위반(${issue.code}): ${issue.message}`),
            ];
          }
        }
        const _reviewVoiceDirective = _reviewVoice ? buildReviewVoiceDirective(_reviewVoice) : '';
        const _reviewVoicePatch = Boolean(_reviewVoiceDirective);

        // ✅ [v2.10.179 Phase 2.2] qualityGate decision='regenerate' 전체 자동 재시도 활성화
        //   v2.10.178: safety < 50 (환각·금지패턴)만 활성화
        //   v2.10.179: decision='regenerate' 전체 — finalScore < 60도 포함 (근본적 미달)
        //   여전히 1회 한도 (_qualityGateRetryUsed) + attempt 여유 조건
        if (
          allowPaidPostGenerationRepair
          && _gateResult
          && (_gateResult.decision === 'regenerate' || _quality90Assessment?.miss)
          && !_qualityGateRetryUsed
          && attempt < QUALITY_ATTEMPT_LIMIT
          // [2026-11-04 Release C2] Warn-only under a harmony session; a 90-point miss ends in the "경고 후 계속" warning below.
          && !harmonySkips('quality-gate-regenerate', () => (_quality90Assessment?.miss
            ? String(_quality90Assessment?.reasons.join(', '))
            : `decision=${_gateResult.decision} final=${_gateResult.finalScore}`))
        ) {
          _qualityGateRetryUsed = true;
          const _gateDirective = _quality90Assessment?.miss
            ? _quality90Assessment.directive
            : plainRegisterRetryDirective(source, _modeForGate, _gateResult.retryDirective);
          const _trigger = _quality90Assessment?.miss
            ? `QualityGate90 ${_quality90Assessment.reasons.join(', ')}`
            : (_gateResult.safetyScore.score < 50
                ? `safety ${_gateResult.safetyScore.score} < 50`
                : `finalScore ${_gateResult.finalScore} < 60`);
          console.warn(`[QualityGate] 🚨 ${_trigger} — 자동 재시도 트리거 (decision=${_gateResult.decision})`);
          // [R3] 관통 판정 지시는 재생성에 편승한다 — 재생성은 게이트가 소유하고, 판정은 지시만 보탠다.
          extraInstruction = `${_throughlineDirective ? `${_throughlineDirective}\n` : ''}${_gateDirective}\n${extraInstruction}`;
          keepArtifactBeforeRegeneration(optimized, attempt, `QualityGate ${_trigger}`);
          continue; // for 루프 다음 attempt
        }

        // ✅ [v2.10.180 Phase 2.3] qualityGate decision='patch' 시 selfCritique 자동 호출
        //   조건: decision='patch' (finalScore 60~79) — *부분 수정으로 충분*한 케이스
        //   regenerate는 이미 위에서 처리(continue), pass는 그대로 진행, patch만 여기 도달
        //   사용자 enableSelfCritique 토글 *무시*하고 자동 활성화 (qualityGate 신호가 더 정확)
        //   retryDirective를 selfCritique에 전달 → 구체적 미달 항목 우선 수정
        // ✅ [2026-05-31 S2] humanlike 플로어 — finalScore는 통과(pass)했지만 사람다움 점수만
        //   낮은 경우(mode/safety가 높여줌)에도 selfCritique로 사람답게 보정. 이전엔 pass면 무조치라
        //   "AI 티" 글이 그대로 발행되던 갭(분석 팀3 지적) 차단.
        const _humanFloorMiss =
          _gateResult
          && _gateResult.decision === 'pass'
          && _gateResult.humanlikeScore.score < 55;
        const _quality90HardMiss = Boolean(_quality90Assessment?.miss);
        // [2026-09-06 R0] 결론도 patch 대상 — 게이트 지시가 결론을 짚어도 고칠 수 있게 함께 넘기고 갈라 받는다.
        const _patchConclusion = String(optimized.conclusion || '').trim();
        // [R3] 관통 지시가 있으면 게이트 지시 앞에 둔다 — 결론 복귀가 먼저, 점수 항목은 그 다음.
        const _patchDirective = [_throughlineDirective, _reviewVoiceDirective, _quality90Assessment?.directive || plainRegisterRetryDirective(source, _modeForGate, _gateResult?.retryDirective)].filter(Boolean).join('\n');
        const _throughlinePatchLabel = [
          _throughlinePatch ? `흐름 관통 실패(${_throughline?.breakAt})` : '',
          _reviewVoicePatch ? `쇼핑 화자 위반(${_reviewVoice?.issues.map((i) => i.code).join(',')})` : '',
        ].filter(Boolean).join(' · ');
        // [2026-09-06] Shopping enters this patch only for a throughline miss or a voice violation; every other reason still needs the full repair flag.
        const _allowGatePatch = allowPaidPostGenerationRepair || (allowThroughlineRepair && (_throughlinePatch || _reviewVoicePatch));
        // [2026-11-04 Release C2] Under a harmony session the gate-only selfCritique rewrite is warn-only (the session self-critiqued with
        //   the same criteria). A throughline / shopping-voice patch is a different step and still runs. Same eligibility as the `if` below.
        const _harmonyGatePatchSkip = !_throughlinePatch && !_reviewVoicePatch
          && _allowGatePatch
          && allowLegacyPostDraftLlm
          && Boolean(_gateResult)
          && Boolean(optimized.bodyPlain)
          && (_gateResult.decision === 'patch' || _humanFloorMiss || _quality90HardMiss)
          && (costPolicy.allowQualityGateSelfCritique || _quality90HardMiss)
          && harmonySkips('quality-gate-patch', () => (_quality90HardMiss
            ? String(_quality90Assessment?.reasons.join(', '))
            : (_humanFloorMiss ? `human=${_gateResult.humanlikeScore.score}<55` : `final=${_gateResult.finalScore}`)));
        if (
          _allowGatePatch
          && allowLegacyPostDraftLlm
          && _gateResult
          && optimized.bodyPlain
          && (_gateResult.decision === 'patch' || _humanFloorMiss || _quality90HardMiss || _throughlinePatch || _reviewVoicePatch)
          && (costPolicy.allowQualityGateSelfCritique || _quality90HardMiss)
          && !_harmonyGatePatchSkip
        ) {
          try {
            const _patchPersona = buildPersonaCard(detectCategory(source.toneStyle || 'general'));
            const _patchReason = _quality90HardMiss
              ? `QualityGate90 미달(${_quality90Assessment?.reasons.join(', ')})`
              : (_humanFloorMiss ? `humanlike 플로어 미달(human=${_gateResult.humanlikeScore.score}<55)` : (_throughlinePatchLabel || `patch decision (final=${_gateResult.finalScore})`));
            console.log(`[QualityGate] 📝 ${_patchReason} — selfCritique 자동 활성화`);
            const _patchResult = await selfCritiqueAndRewrite(
              optimized.bodyPlain,
              _patchPersona,
              (prompt: string) => callSelectedProviderForQualityRepair(prompt, (optimized.bodyPlain?.length || 1500) + _patchConclusion.length),
              _patchDirective,
              _patchConclusion || undefined,
            );
            if (_patchResult.rewrote) {
              const _conclusionChanged = typeof _patchResult.conclusion === 'string' && _patchResult.conclusion !== _patchConclusion;
              console.log(`[QualityGate] ✅ patch 적용 (${_patchResult.source}) — 본문 부분 재작성됨${_conclusionChanged ? ' · 결론도 수정' : ''}`);
              optimized.bodyPlain = _patchResult.body;
              if (_conclusionChanged) optimized.conclusion = _patchResult.conclusion;
              if (_reviewVoice) {
                // Re-audit only to record what the single patch left behind — there is no second patch.
                const _reviewVoiceAfter = auditReviewVoice({
                  body: optimized.bodyPlain,
                  conclusion: optimized.conclusion,
                  reviews: source.productReviews || [],
                  ignore: [source.productInfo?.name || '', source.title || '', getPrimaryKeywordFromSource(source) || ''],
                });
                console.log(`[ReviewVoice] patch 후: ${describeReviewVoice(_reviewVoiceAfter).replace('[ReviewVoice] ', '')}`);
                (optimized as any).__reviewVoiceAfterPatch = _reviewVoiceAfter;
              }
              try {
                const { evaluate: evaluateQualityAfterPatch } = require('./content/qualityEvaluator');
                _gateResult = evaluateQualityAfterPatch({
                  body: _gateBodyText(),
                  title: optimized.selectedTitle || '',
                  headings: optimized.headings || [],
                  rawText: source.rawText || '',
                  primaryKeyword: getPrimaryKeywordFromSource(source),
                  secondaryKeywords: getSecondaryKeywordsFromSource(source),
                  mode: _modeForGate,
                  contentMode: source.contentMode,
                  toneStyle: source.toneStyle,
                  categoryHint: source.categoryHint,
                  firstPartyEvidenceAvailable: hasExplicitFirstPartyEvidence(source),
                  groundingText: buildQualityGateGroundingText(source),
                  affiliateEvidenceMode: source.contentMode === 'affiliate'
                    ? classifyAffiliateEvidence(source).mode
                    : undefined,
                  aiExperienceOptIn: source.aiExperienceGeneration === true,
                  sourceIsUrl: !!(source as any).url || source.sourceType === 'naver_news' || source.sourceType === 'daum_news',
                });
                _quality90Assessment = assessQuality90Gate(_gateResult, _modeForGate, { plainRegister: isPlainRegisterPost(source, _modeForGate) });
                console.log(`[QualityGate90] patch 후 재평가: mode=${_gateResult.modeScore.score}/100 · final=${_gateResult.finalScore}/100 · human=${_gateResult.humanlikeScore.score}/100 · miss=${_quality90Assessment.miss}`);
              } catch (recheckErr) {
                console.warn('[QualityGate90] patch 후 재평가 실패:', (recheckErr as Error)?.message);
              }
              if (optimized.quality) {
                (optimized.quality as any).qualityGate.patchApplied = true;
                (optimized.quality as any).qualityGate.finalScore = _gateResult.finalScore;
                (optimized.quality as any).qualityGate.modeScore = _gateResult.modeScore.score;
                (optimized.quality as any).qualityGate.safetyScore = _gateResult.safetyScore.score;
                (optimized.quality as any).qualityGate.humanlikeScore = _gateResult.humanlikeScore.score;
                (optimized.quality as any).qualityGate.decision = _gateResult.decision;
                (optimized.quality as any).qualityGate.quality90TargetReached = _quality90Assessment?.targetReached ?? false;
                (optimized.quality as any).qualityGate.quality90NearTargetAccepted = _quality90Assessment?.nearTargetAccepted ?? false;
                (optimized.quality as any).qualityGate.quality90Miss = _quality90Assessment?.miss ?? false;
                (optimized.quality as any).qualityGate.quality90Reasons = _quality90Assessment?.reasons ?? [];
              }
            } else {
              console.log(`[QualityGate] patch no-op (${_patchResult.source})`);
            }
          } catch (patchErr) {
            console.warn('[QualityGate] patch 실패 (정상 흐름 유지):', (patchErr as Error)?.message);
          }
        } else if (allowLegacyPostDraftLlm && _gateResult && optimized.quality && (_gateResult.decision === 'patch' || _humanFloorMiss)) {
          optimized.quality.warnings = [
            ...(optimized.quality.warnings || []),
            `QualityGate LLM patch skipped by ${_harmonyGatePatchSkip ? 'harmony session' : 'cost saver'} (${_humanFloorMiss ? `human=${_gateResult.humanlikeScore.score}` : `final=${_gateResult.finalScore}`})`,
          ];
          if (!_harmonyGatePatchSkip) console.log('[QualityGate] costSaver ON — LLM selfCritique 생략, 로컬 휴머나이즈 결과 유지');
        }

        if (
          allowPaidPostGenerationRepair
          && _quality90Assessment?.miss
          && !_quality90FollowupRetryUsed
          && attempt < QUALITY_ATTEMPT_LIMIT
          && !harmonySkips('quality-gate-regenerate', () => String(_quality90Assessment?.reasons.join(', ')))
        ) {
          _quality90FollowupRetryUsed = true;
          console.warn(`[QualityGate90] 🔁 patch 후에도 90점 미달 — 추가 전체 재시도 (${_quality90Assessment.reasons.join(', ')})`);
          extraInstruction = `${_quality90Assessment.directive}\n${extraInstruction}`;
          keepArtifactBeforeRegeneration(optimized, attempt, `QualityGate90 patch 후 미달 (${_quality90Assessment.reasons.join(', ')})`);
          continue;
        }

        if (allowPaidPostGenerationRepair && _quality90Assessment?.miss && attempt < QUALITY_ATTEMPT_LIMIT) {
          // [2026-11-04 Release C2] Warn-only under a harmony session: falls through to the "경고 후 계속" warning below.
          if (!harmonySkips('quality-gate-regenerate', () => String(_quality90Assessment?.reasons.join(', ')))) {
            console.warn(`[QualityGate90] 🔁 90점 미달 결과를 반환하지 않고 남은 동일 엔진 시도를 사용합니다 (${attempt + 1}/${MAX_ATTEMPTS + 1})`);
            extraInstruction = `${_quality90Assessment.directive}\n${extraInstruction}`;
            keepArtifactBeforeRegeneration(optimized, attempt, `QualityGate90 90점 미달 (${_quality90Assessment.reasons.join(', ')})`);
            continue;
          }
        }

        if (_quality90Assessment?.miss) {
          // 2026-11-04: a repair rewrite that misses the gate while the kept draft had passed it → return the kept draft (own verdict).
          if (shouldRestoreKeptDraft(getKeptArtifact(), true)) {
            const keptBefore = getKeptArtifact();
            console.warn(`[Regeneration] 다시 쓴 글이 품질 기준에 못 미쳐(${_quality90Assessment.blockingReasons.join(', ')}) 직전 성공본(attempt=${keptBefore?.attempt}, 사유="${keptBefore?.trigger}")으로 되돌립니다 — 판정은 그대로`);
            const restoredBetter = recoverLastSuccessfulArtifact(new Error(`REGENERATION_WORSE: ${_quality90Assessment.blockingReasons.join(', ')}`), attempt);
            if (restoredBetter) return restoredBetter;
          }
          if (optimized.quality) {
            optimized.quality = {
              ...optimized.quality,
              warnings: [
                ...(optimized.quality.warnings || []),
                `QualityGate90 경고 후 계속: ${_quality90Assessment.blockingReasons.join(', ')}`,
              ],
            };
            (optimized.quality as any).qualityGate = {
              ...((optimized.quality as any).qualityGate || {}),
              quality90AdvisoryAccepted: true,
            };
          }
          console.warn(
            `[QualityGate90] 경고 후 계속: ${_quality90Assessment.blockingReasons.join(', ')}`,
          );
        }

        // ✅ [v2.10.187 Phase 3.6+] 자동 SERP 벤치마크 — opt-out 방식
        //   v2.10.186까지: 기본 OFF (opt-in) → 대부분 사용자가 효과 못 봄 (사용자 지적)
        //   v2.10.187+: 명시 false가 아니면 ON (undefined도 ON) — API 키 있을 때만 작동
        //   사용자가 명시적으로 OFF 한 경우만 OFF. 그 외는 자동 활성화.
        //   결과: optimized.quality.serpBenchmark 메타에 동봉
        //   실패 시: silent (정상 흐름 유지)
        try {
          const _autoCfg = await loadConfig();
          // ✅ 핵심 변경: !== false로 변경 (undefined도 ON 처리, 사용자 명시 OFF만 OFF)
          const _autoEnabled = (_autoCfg as any).autoSerpBenchmark !== false;
          const _serpClientId = (_autoCfg as any).naverSearchClientId || (_autoCfg as any).naverDatalabClientId || '';
          const _serpSecret = (_autoCfg as any).naverSearchClientSecret || (_autoCfg as any).naverDatalabClientSecret || '';
          if (_autoEnabled && _serpClientId && _serpSecret && optimized.bodyPlain && optimized.bodyPlain.length >= 100) {
            // [2027-01-01] A title in the keyword's place has no first page; the words the article is about do.
            const { fetchSerpTitles } = await import('./analytics/serpProbe.js');
            const _autoKw = await wordsForFirstPage(getPrimaryKeywordFromSource(source), { title: optimized.selectedTitle || '', text: optimized.bodyPlain }, fetchSerpTitles);
            if (_autoKw && _autoKw.length >= 2) {
              // ✅ [v2.10.196 Phase 3.13] probeSerp → probeUnifiedSerp 업그레이드
              //   정적(API) + 동적(통합탭 HTML) 통합 분석 — 키워드 진입 난이도까지 산출
              const { probeUnifiedSerp } = await import('./analytics/unifiedSerpProbe.js');
              const { analyzeBenchmark } = await import('./analytics/benchmarkAnalyzer.js');
              const _autoMode = (source.contentMode === 'homefeed' || source.contentMode === 'affiliate' || source.contentMode === 'business')
                ? source.contentMode
                : 'seo';
              console.log(`[AutoSerpBenchmark] 🔍 통합 분석 시작: "${_autoKw}" (mode=${_autoMode})`);
              const _unifiedReport = await probeUnifiedSerp(_autoKw, _serpClientId, _serpSecret, {
                display: 10,
                mode: _autoMode as any,
              });
              const _serpReport = _unifiedReport.staticReport;
              rememberProbe(_serpReport);
              console.log(`[AutoSerpBenchmark] 🎯 검색 첫 화면: ${_unifiedReport.difficulty.reasoning}`);

              if (_gateResult && _serpReport.baseline) {
                // [2026-12-30] The gate marks ours against its material; the posts have none to be marked against. Compare on one sheet.
                const { evaluateForComparison } = await import('./analytics/comparisonSheet.js');
                const _ours = evaluateForComparison({ title: optimized.selectedTitle || '', body: optimized.bodyPlain, keyword: _autoKw, mode: _autoMode as any });
                const _ourConcrete = (_ours.modeScore.details as Record<string, number>).concreteNumberCount ?? 0;
                const _ourExp = (_ours.humanlikeScore.details as Record<string, number>).directExperience ?? 0;
                const _bench = analyzeBenchmark(_ours, optimized.bodyPlain.length, _ourConcrete, _ourExp, _serpReport);
                console.log(`[AutoSerpBenchmark] ${_bench.summary}`);
                console.log(`[AutoSerpBenchmark] 우선순위 보완 ${_bench.topPriorityFix.length}건, 강점 ${_bench.strengths.length}건`);
                if (optimized.quality) {
                  (optimized.quality as any).serpBenchmark = {
                    keyword: _bench.keyword,
                    ourFinalScore: _bench.ourFinalScore,
                    serpAvgFinalScore: _bench.serpAvgFinalScore,
                    serpMedianFinalScore: _bench.serpMedianFinalScore,
                    ranking: _bench.ranking,
                    summary: _bench.summary,
                    topPriorityFix: _bench.topPriorityFix,
                    strengths: _bench.strengths,
                    signalGapsCount: _bench.signalGaps.length,
                    // ✅ [v2.10.196] 통합 분석 결과 — 난이도 tier + 스마트블록/인플루언서
                    difficulty: _unifiedReport.difficulty,
                    hasSmartblock: _unifiedReport.dynamicReport?.hasSmartblock ?? false,
                    influencerCount: _unifiedReport.dynamicReport?.influencerCount ?? 0,
                    totalCards: _unifiedReport.dynamicReport?.totalCards ?? 0,
                  };
                }

                // ✅ [v2.10.190 Phase 3.8.1] SERP 결과 누적 저장 — 실측 통계용
                //   userData/serp-benchmark-history.json에 append (최근 200개 유지)
                //   추정 효과 종결 — 사용자 자기 글들의 실측 추이 확인 가능
                try {
                  const { appendHistory } = await import('./analytics/serpHistory.js');
                  const { app } = await import('electron');
                  const userDataPath = app.getPath('userData');
                  appendHistory(userDataPath, {
                    timestamp: new Date().toISOString(),
                    keyword: _bench.keyword,
                    mode: _autoMode,
                    ourFinalScore: _bench.ourFinalScore,
                    serpAvgFinalScore: _bench.serpAvgFinalScore,
                    serpMedianFinalScore: _bench.serpMedianFinalScore,
                    ranking: _bench.ranking,
                    topPriorityFix: _bench.topPriorityFix,
                    strengths: _bench.strengths,
                    // ✅ [v2.10.197 Phase 3.14] 난이도 정보 동봉 (history 분석용)
                    difficultyTier: _unifiedReport.difficulty.tier,
                    hasSmartblock: _unifiedReport.difficulty.hasSmartblock,
                    influencerRatio: _unifiedReport.difficulty.influencerRatio,
                  });
                } catch { /* history 저장 실패는 silent (정상 흐름 유지) */ }
              }
            }
          }
        } catch (autoErr) {
          console.warn('[AutoSerpBenchmark] 자동 벤치마크 실패 (정상 흐름 유지):', (autoErr as Error)?.message);
        }

        // ✅ [2026 100점] 쇼핑커넥트 모드: 금지 패턴 자동 검증
        const contentMode = source.contentMode || 'seo';
        if (contentMode === 'affiliate') {
          const disclosureRepair = stripModelGeneratedShoppingDisclosures(optimized);
          if (disclosureRepair.repaired) {
            finalStructuredContent = {
              ...disclosureRepair.content,
              bodyHtml: recoverContentQualityV3BodyHtml(disclosureRepair.content.bodyPlain),
            };
            console.warn('[Shopping Connect] 모델이 생성한 공정위/제휴 고지 문구를 제거하고 사용자 설정 원문 경로를 유지합니다.');
          }
          /*
           * [2026-09-10 실측] 이 모드의 노출률이 45% 로 가장 낮았다(홈판·SEO 83%).
           * 저장본 11편을 갈라 보니 제목 모양이 갈랐다 — 모델명·판촉 브래킷이
           * 미노출군 5/6, 상황어가 노출군 4/5. 상품명으로 검색하면 상위가
           * 스마트스토어·공식몰이라 블로그가 낄 자리가 없다.
           *
           * 막지 않는다. 근거를 로그에 남겨 사람이 판단하게 한다 — 표본 11편으로
           * 발행을 막을 근거는 못 된다(게이트는 경고까지라는 원칙과도 같다).
           */
          const titleShape = auditAffiliateTitleShape(finalStructuredContent.selectedTitle);
          if (titleShape.issues.length > 0) {
            console.warn(
              `[ShoppingTitle] ⚠️ 검색에서 불리한 제목 모양 ${titleShape.issues.length}건 — "${String(finalStructuredContent.selectedTitle).slice(0, 50)}"`,
            );
            for (const issue of titleShape.issues) console.warn(`[ShoppingTitle]    · ${issue.message}`);
          }
          const evidenceMode = classifyAffiliateEvidence(source).mode;
          const authenticity = auditAffiliateAuthenticity({
            title: finalStructuredContent.selectedTitle,
            body: finalStructuredContent.bodyPlain,
            evidenceMode,
            aiExperienceOptIn: source.aiExperienceGeneration === true,
          });
          const reviewDepth = auditAffiliateReviewDepth({
            title: finalStructuredContent.selectedTitle,
            body: finalStructuredContent.bodyPlain,
            productReviews: source.productReviews,
            aiExperienceOptIn: source.aiExperienceGeneration === true,
          });

          if (allowPaidPostGenerationRepair && authenticity.score < 85 && !_affiliateAuthenticityRetryUsed && attempt < QUALITY_ATTEMPT_LIMIT) {
            _affiliateAuthenticityRetryUsed = true;
            extraInstruction = `${authenticity.retryDirective}\n${extraInstruction}`;
            lastFailReason = `쇼핑 진정성 ${authenticity.score}/100: ${authenticity.issues.map(issue => issue.code).join(', ')}`;
            console.warn(`[Shopping Authenticity] 재작성: ${lastFailReason}`);
            continue;
          }

          const affiliateAuthenticityAdvisoryAccepted = authenticity.score < 85 || authenticity.hardFail;
          if (affiliateAuthenticityAdvisoryAccepted) {
            console.warn(`[Shopping Authenticity] 쇼핑커넥트 진정성 경고 후 계속: ${authenticity.score}/100`);
          }

          const existingQuality = finalStructuredContent.quality || {
            aiDetectionRisk: 'low' as const,
            legalRisk: 'safe' as const,
            seoScore: 0,
            originalityScore: 0,
            readabilityScore: 0,
            warnings: [],
          };
          finalStructuredContent = {
            ...finalStructuredContent,
            quality: {
              ...existingQuality,
              warnings: Array.from(new Set([
                ...(existingQuality.warnings || []),
                ...(reviewDepth.issues.length > 0
                  ? [`[쇼핑커넥트 후기 품질 경고] ${reviewDepth.issues.map(issue => issue.code).join(', ')}`]
                  : []),
              ])),
              affiliateAuthenticity: {
                score: authenticity.score,
                evidenceMode,
                hardFail: authenticity.hardFail,
                advisoryAccepted: affiliateAuthenticityAdvisoryAccepted,
              },
              affiliateReviewDepth: reviewDepth,
            } as any,
          };
          console.log(`[Shopping Authenticity] 검수 완료: ${authenticity.score}/100 (${evidenceMode})`);

          const validation = validateShoppingConnectContent(finalStructuredContent, validationMinChars);
          const shoppingQualityDisposition = resolveShoppingConnectQualityDisposition(validation.score);
          const shoppingQualityPublishable = shoppingQualityDisposition.qualityFloorReached;
          if (allowPaidPostGenerationRepair && !shoppingQualityPublishable && !_shoppingValidationRetryUsed && attempt < QUALITY_ATTEMPT_LIMIT) {
            _shoppingValidationRetryUsed = true;
            const corrections = validation.feedback
              .filter(message => message.startsWith('❌') || message.startsWith('⚠️'))
              .join('\n- ');
            extraInstruction = `[쇼핑커넥트 품질 재작성]\n- ${corrections}\n광고 문구가 아닌 실제 구매 판단 정보로 보완하고 발행 하한 ${SHOPPING_CONNECT_PUBLISH_MIN_SCORE}점 이상, 목표 ${SHOPPING_CONNECT_TARGET_SCORE}점에 가깝게 다시 작성하세요.${reviewDepth.retryDirective ? `\n\n${reviewDepth.retryDirective}` : ''}\n${extraInstruction}`;
            console.warn(`[Shopping Connect] 품질 ${validation.score}/100 — 발행 하한 ${SHOPPING_CONNECT_PUBLISH_MIN_SCORE}점 이상을 위해 전체 재작성`);
            continue;
          }
          const shoppingQualityAdvisoryAccepted = shoppingQualityDisposition.advisoryAccepted;
          if (shoppingQualityAdvisoryAccepted) {
            console.warn(
              `[Shopping Connect] 쇼핑커넥트 품질 경고 후 계속: ${validation.score}/100`,
            );
          }
          if (finalStructuredContent.quality) {
            (finalStructuredContent.quality as any).shoppingValidation = {
              score: validation.score,
              ...shoppingQualityDisposition,
              feedback: validation.feedback,
            };
          }
          if (shoppingQualityDisposition.nearTargetAccepted) {
            console.warn(`[Shopping Connect] 90점 목표 근접 통과: ${validation.score}/100 (발행 하한 ${SHOPPING_CONNECT_PUBLISH_MIN_SCORE})`);
          }
          if (validation.score < 100) {
            console.warn(`[Shopping Connect] ⚠️ 품질 점수: ${validation.score}/100`);
            validation.feedback.forEach(f => console.log(`[Shopping Connect] ${f}`));

            // quality에 검증 결과 추가
            if (!finalStructuredContent.quality) {
              finalStructuredContent.quality = {
                aiDetectionRisk: 'low',
                legalRisk: 'safe',
                seoScore: 70,
                originalityScore: 70,
                readabilityScore: 70,
                warnings: [],
              };
            }
            finalStructuredContent.quality.warnings = [
              ...(finalStructuredContent.quality.warnings || []),
              `[쇼핑커넥트 검증] 품질 ${validation.score}/100`,
              ...validation.feedback.filter(f => f.startsWith('❌') || f.startsWith('⚠️')),
            ];
          } else {
            console.log(`[Shopping Connect] ✅ 품질 점수: ${validation.score}/100 (완벽!)`);
          }
        }

        // 통계 파일 저장 (exact V3는 영속 통계를 사용하지 않음)
        if (statsFile) {
          try {
            await fs.writeFile(statsFile, JSON.stringify(stats, null, 2), 'utf-8');
          } catch (error) {
            console.warn('[ContentGenerator] 통계 파일 저장 실패:', (error as Error).message);
          }
        }

        // ✅ 최종 구조화 및 클리닝 (이모지, [공지], ?: 등 제거)
        if (finalStructuredContent !== optimized) {
          await repairHeadingsBeforeFinalize(finalStructuredContent, source, compactMode);
          return finalizeStructuredContent(finalStructuredContent, source, promptVariant);
        }
        await repairHeadingsBeforeFinalize(optimized, source, compactMode);
        return finalizeStructuredContent(optimized, source, promptVariant);
      }

      // ✅ [v1.4.14] 50% 이상이면 경고만 하고 통과 (재시도 비용 절감) - 60→50%로 완화
      const minAcceptableChars = warningMinChars; // 50% 기준
      if (plainLength >= minAcceptableChars) {
        if (isQuality90Mode(generationQualityMode)) {
          if (allowPaidPostGenerationRepair && attempt < QUALITY_ATTEMPT_LIMIT) {
            lastFailReason = `90점 품질 모드 본문 길이 미달: ${plainLength}자 / 최소 검증선 ${validationMinChars}자`;
            extraInstruction = buildContentExpansionRetryInstruction({
              plainLength,
              minChars,
              requestedMinChars,
              attempt,
              safeMaxChars: SAFE_MAX_CHARS,
            });
            console.warn(`[QualityGate90] ${lastFailReason} — 명시적 유료 보정으로 재작성`);
            continue;
          }
          console.warn(
            `[QualityGate90] 권장 분량 미달 결과를 경고와 함께 반환: ${plainLength}자 / 권장 ${validationMinChars}자`,
          );
        }
        console.warn(`[ContentGenerator] 글자수 경고: ${plainLength}자 (목표: ${minChars}자, ${Math.round((plainLength / minChars) * 100)}%)`);

        // ✅ 경고 후 통과도 성공으로 카운트
        if (statsFile) {
          stats.success++;
          if (attempt === 0) stats.attempts.first++;
          else if (attempt === 1) stats.attempts.second++;
          else if (attempt === 2) stats.attempts.third++;
          else if (attempt === 3) stats.attempts.fourth++;
        }

        const successRate = stats.total > 0 ? Math.round((stats.success / stats.total) * 100) : 0;
        console.log(`[ContentGenerator] ✅ 경고 후 통과 (시도 ${attempt + 1}번째) | 전체 성공률: ${successRate}% (${stats.success}/${stats.total})`);

        // 통계 파일 저장
        if (statsFile) {
          try {
            await fs.writeFile(statsFile, JSON.stringify(stats, null, 2), 'utf-8');
          } catch (error) {
            console.warn('[ContentGenerator] 통계 파일 저장 실패:', (error as Error).message);
          }
        }
        // 경고를 quality에 추가
        if (!optimized.quality) {
          optimized.quality = {
            aiDetectionRisk: 'low',
            legalRisk: 'safe',
            seoScore: 0,
            originalityScore: 0,
            readabilityScore: 0,
            warnings: [],
          };
        }
        if (!optimized.quality.warnings) {
          optimized.quality.warnings = [];
        }
        // [2026-09-01] 분량 미달을 사용자 경고로 띄우지 않는다 — 분량은 판정 기준이 아니다.
        console.log(`[ContentGenerator] 본문 ${plainLength}자 (요청 ${minChars}자) — 분량은 판정 기준이 아니다`);

        // ✅ 이모지 자동 제거 (AI가 생성한 이모지 제거)
        await repairHeadingsBeforeFinalize(optimized, source, compactMode);
        return finalizeStructuredContent(optimized, source, promptVariant);
      }

      // 60% 미만일 때만 재시도
      if (attempt === MAX_ATTEMPTS) {
        if (isQuality90Mode(generationQualityMode)) {
          console.warn(
            `[QualityGate90] 권장 분량 미달 결과를 경고와 함께 반환: ${plainLength}자 / 권장 ${validationMinChars}자`,
          );
        }
        // ✅ [2026-03-23 FIX] 최종 시도에서는 글자수에 관계없이 항상 경고 후 통과
        // 이전: 50% 미만이면 throw → 발행 전체 실패
        // 수정: 짧은 글이라도 발행하는 것이 에러보다 나음
        console.warn(`[ContentGenerator] 글자수 경고 (최종): ${plainLength}자 (목표: ${minChars}자, ${Math.round((plainLength / minChars) * 100)}%)`);
        if (!optimized.quality) {
          optimized.quality = {
            aiDetectionRisk: 'low',
            legalRisk: 'safe',
            seoScore: 0,
            originalityScore: 0,
            readabilityScore: 0,
            warnings: [],
          };
        }

        if (!optimized.quality.warnings) {
          optimized.quality.warnings = [];
        }

        /*
         * [2026-09-01] 분량 미달 경고를 사용자에게 띄우지 않는다.
         *
         * 사장님 판단: "2000자가 안 되어도 제목에 대한 후킹이나 내용에 대한 답변이
         * 정확하게 들어가 있다면 분량은 굳이 신경 안 써도 상위노출이나 홈판노출이 가능하다."
         * 이 판단이 검증된 근거와 맞는다 — "2,000자 기준" 은 새벽 조사에서 출처 없는
         * 속설로 분류해 폐기했고, D.I.A.+ 는 길이가 아니라 "질의 의도가 문서에 실제로
         * 포함되어 있는지" 를 본다.
         *
         * 실측: 제미나이 SEO 글 647자에서 제목 상환 86% · 본문 응답 86% · 지어낸 수치 0건.
         * 짧지만 답을 갚았는데 앱은 "목표 2500자, 26%" 라고 경고했다.
         *
         * 경고를 남겨두면 사용자가 분량을 채우려 하고, 채우기는 뻔한 말을 부른다.
         * 분량 대신 답을 재는 지표(TitlePayoff · TitleAnswer)가 이미 로그로 나간다.
         * 진단용 로그는 남기되 사용자 경고 목록에는 넣지 않는다.
         */
        console.log(`[ContentGenerator] 본문 ${plainLength}자 (요청 ${minChars}자) — 분량은 판정 기준이 아니다`);

        // ✅ 성공 통계 (경고 후 통과)
        if (statsFile) {
          stats.success++;
          if (attempt === 0) stats.attempts.first++;
          else if (attempt === 1) stats.attempts.second++;
          else if (attempt === 2) stats.attempts.third++;
          else if (attempt === 3) stats.attempts.fourth++;
        }
        const successRate = stats.total > 0 ? Math.round((stats.success / stats.total) * 100) : 0;
        console.log(`[ContentGenerator] ✅ 최종 경고 후 통과 (시도 ${attempt + 1}번째) | 전체 성공률: ${successRate}% (${stats.success}/${stats.total})`);

        if (statsFile) {
          try {
            await fs.writeFile(statsFile, JSON.stringify(stats, null, 2), 'utf-8');
          } catch (error) {
            console.warn('[ContentGenerator] 통계 파일 저장 실패:', (error as Error).message);
          }
        }

        // [2026-08-28] 분량이 모자란 글이야말로 팩트체크가 필요하다.
        //   짧은 초안은 모델이 재료를 제대로 못 쓴 결과라 할루시네이션 위험이 더 크다.
        //   이전에는 이 분기가 후처리를 통째로 건너뛰어, Gemini 같이 짧게 쓰는 엔진은
        //   팩트체크를 한 번도 받지 못했다(실측 2026-08-28).
        if (allowLegacyPostDraftLlm) {
          await applyPostDraftFactCheck(optimized as any, source as any, () => loadConfig() as any);
        }

        // ✅ [2026-09-04 사장님 실측 10항] 사건/의혹 글 자동 검수 — 규칙 탐지 + 저비용 LLM 1회 교정.
        //   프롬프트(issue-claim-discipline)로 억제하고도 남는 것을 여기서 잡는다.
        //   이슈형 카테고리에서만 돌고, 교정문이 규칙에 다시 걸리면 그 치환은 버린다.
        //   팩트체크와 달리 promptVariant 게이트 밖에 둔다 — 이건 legacy 후처리가 아니라
        //   변형과 무관하게 항상 받아야 하는 검수다.
        {
          await applyIssueDisciplineAudit(
            optimized as any,
            source as any,
            () => resolveSideTaskRoute(source, 'issue-discipline'),
          );
        }

        await repairHeadingsBeforeFinalize(optimized, source, compactMode);
        return finalizeStructuredContent(optimized, source, promptVariant);
      }

      // 재시도 시 목표치 증가
      // - 1차 재시도: 1.20배 (20% 증가)
      // - 2차 재시도: 1.40배 (40% 증가)
      lastFailReason = `글자수 미달: ${plainLength}자 / 목표 ${minChars}자 (${Math.round((plainLength / minChars) * 100)}%)`;
      console.warn(`[ContentGenerator] ⚠️ 시도 ${attempt + 1}: ${lastFailReason}`);
      extraInstruction = buildContentExpansionRetryInstruction({
        plainLength,
        minChars,
        requestedMinChars,
        attempt,
        safeMaxChars: SAFE_MAX_CHARS,
      });

    } catch (error) {
      // 오류 처리
      const errMsg = (error as Error).message || '알 수 없는 오류';
      const terminalError = (
        promptVariant === 'v3' && errMsg.startsWith('[content-quality-v3] ')
      ) || isTerminalContentGenerationError(error);

      // ✅ [v1.4.41] 매번 lastFailReason 설정 (마지막 시도 포함) — "알 수 없음" 방지
      lastFailReason = errMsg.substring(0, 300);

      if (terminalError || attempt === MAX_ATTEMPTS) {
        // ✅ 실패 통계 업데이트 (exact V3는 영속 통계를 사용하지 않음)
        if (statsFile) stats.failed++;
        const successRate = stats.total > 0 ? Math.round((stats.success / stats.total) * 100) : 0;
        console.error(`[ContentGenerator] ❌ 실패! (${terminalError ? '재시도 불가 오류' : '최대 시도 횟수 초과'}) | 전체 성공률: ${successRate}% (${stats.success}/${stats.total})`);
        console.error(`[ContentGenerator] 마지막 에러: ${errMsg}`);

        // 통계 파일 저장
        if (statsFile) {
          try {
            await fs.writeFile(statsFile, JSON.stringify(stats, null, 2), 'utf-8');
          } catch (saveError) {
            console.warn('[ContentGenerator] 통계 파일 저장 실패:', (saveError as Error).message);
          }
        }

        // ✅ [v1.4.41] 원본 에러 메시지를 보존하여 throw — 사용자가 진짜 원인을 알 수 있도록
        // ✅ [2026-04-11] userSelectedProvider 사용 — 폴백으로 provider가 바뀌어도 원래 엔진명 표시
        const recovered = recoverLastSuccessfulArtifact(error, attempt);
        if (recovered) return recovered;
        throw new Error(`콘텐츠 생성 실패 (엔진: ${userSelectedProvider}, ${attempt + 1}회 시도): ${errMsg}`);
      }
      // 재시도 가능한 오류면 계속 — 단, 남은 시도가 없으면 직전 성공본으로 되돌린다.
      if (attempt >= QUALITY_ATTEMPT_LIMIT) {
        const recovered = recoverLastSuccessfulArtifact(error, attempt);
        if (recovered) return recovered;
      }
      console.warn(`[시도 ${attempt + 1}/${MAX_ATTEMPTS + 1}] 같은 엔진 복구 재시도:`, errMsg);
      extraInstruction = `${buildSameEngineRecoveryInstruction(provider, errMsg)}\n${extraInstruction}`;
    }
  }

  // ✅ 모든 시도 실패
  if (statsFile) stats.failed++;
  const successRate = stats.total > 0 ? Math.round((stats.success / stats.total) * 100) : 0;
  console.error(`[ContentGenerator] ❌ 실패! (모든 시도 실패) | 전체 성공률: ${successRate}% (${stats.success}/${stats.total})`);

  // 통계 파일 저장
  if (statsFile) {
    try {
      await fs.writeFile(statsFile, JSON.stringify(stats, null, 2), 'utf-8');
    } catch (saveError) {
      console.warn('[ContentGenerator] 통계 파일 저장 실패:', (saveError as Error).message);
    }
  }

  // ✅ [v1.4.41] 의미 있는 에러 메시지 — "알 수 없음" 대신 구체적 가이드
  // ✅ [2026-04-11] userSelectedProvider 사용 — 사용자가 선택한 엔진명 정확히 표시
  const finalReason = lastFailReason || '루프가 비정상 종료됨 (개발자 콘솔 로그 확인 필요)';
  // [2026-09-23] 시도를 다 썼어도 직전 성공본이 있으면 그것을 돌려준다 — 개선 실패로 글을 잃지 않는다.
  const recoveredAtEnd = recoverLastSuccessfulArtifact(new Error(finalReason), MAX_ATTEMPTS + 1);
  if (recoveredAtEnd) return recoveredAtEnd;
  throw new Error(`콘텐츠 생성 실패 (엔진: ${userSelectedProvider}, ${MAX_ATTEMPTS + 1}회 시도 후 실패): ${finalReason}`);
  } finally {
    // ✅ [v2.7.27] Adaptive Limiter 슬롯 반환
    release();
  }
}

export async function generateStructuredContent(
  source: ContentSource,
  options: GenerateOptions = {},
): Promise<StructuredContent> {
  // The chosen sentence ending arrives inside toneStyle ("friendly+da"); from here on it is a field of its own.
  // [2026-12-28] So does the title of a pasted LEWORD guide: it becomes this post's fixed title.
  const prepared = withInstructionTitle(withSentenceEnding(source));
  return museGenerationSignal.run(options.signal, () => generateStructuredContentWithRun(prepared, options));
}

async function loadCompactConfig(): Promise<Record<string, unknown> | null> {
  try {
    const { loadConfig } = await import('./configManager.js');
    return ((await loadConfig()) as unknown as Record<string, unknown> | null) ?? null;
  } catch {
    return null;
  }
}

async function loadSearchCredentials(): Promise<{ clientId?: string; clientSecret?: string }> {
  const config = (await loadCompactConfig()) ?? {};
  const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);
  return { clientId: text(config.naverClientId) ?? text(config.naverDatalabClientId), clientSecret: text(config.naverClientSecret) ?? text(config.naverDatalabClientSecret) };
}

async function generateStructuredContentWithRun(
  source: ContentSource,
  options: GenerateOptions,
): Promise<StructuredContent> {
  const startedAt = options.startedAt ?? Date.now();
  source = prepareExperienceVoice(source);
  if (options.provider && source.generator !== options.provider) {
    source = { ...source, generator: options.provider };
  }
  /*
   * [2026-09-22 audit P0-6] One runId per generation. Everything the pipeline does is written
   * under userData/generation-runs/<runId>/ (A search raw … G published payload, meta.json).
   * The run is module-active for the duration of this call (text generation is serialized).
   */
  const runKeyword = getPrimaryKeywordFromSource(source) || String(source.title || '').trim() || '(키워드 없음)';
  const runMode = String(source.contentMode || 'seo');
  const selectedProvider = String(options.provider ?? source.generator ?? 'gemini');
  const selectedModel = await resolveSelectedModelLabel(selectedProvider);
  const run = createGenerationRun({
    keyword: runKeyword,
    mode: runMode,
    selectedProvider,
    selectedModel,
    searchStatus: String((source.metadata as any)?.searchStatus?.overall || ''),
    searchFailures: (((source.metadata as any)?.searchStatus?.perSource || []) as Array<{ source: string; status: string; detail?: string }>)
      .filter((r) => r.status !== 'SEARCH_OK')
      .map((r) => ({ source: r.source, status: r.status, detail: r.detail })),
    sourceCounts: { sourceDocuments: Array.isArray((source.metadata as any)?.sourceDocuments) ? (source.metadata as any).sourceDocuments.length : 0 },
  });
  setActiveGenerationRun(run);
  run.writeSearchRaw({
    keyword: runKeyword,
    mode: runMode,
    searchStatus: (source.metadata as any)?.searchStatus ?? null,
    sourceDocuments: ((source.metadata as any)?.sourceDocuments || []).map((d: any) => ({
      id: d.id, title: d.title, url: d.url, sourceType: d.sourceType, sourceName: d.sourceName,
      pubDate: d.pubDate, publishedAt: d.publishedAt, dateStatus: d.dateStatus, sourceTier: d.sourceTier, bodyChars: String(d.body || '').length,
    })),
    rawTextChars: String(source.rawText || '').length,
    rssUrl: (source.metadata as any)?.rssUrl ?? null,
    url: source.url ?? null,
  });

  // [2026-08-26 사장님 실측] 발행된 글에 "발행 시각 07:27조회수를 기록한 관련 소식에
  //   따르면" 이 들어갔다. 원본 기사의 발행 시각·조회수가 재료로 흘러들어가 모델이
  //   사실인 양 엮었다. 크롤러 셀렉터를 언론사마다 쫓는 대신 여기서 한 번 더 거른다.
  //   생성기 입구라 URL·키워드 모드, IPC·내부 호출이 모두 이 지점을 지난다.
  // [2026-09-22 audit P0-1] Cleaning is now per source document (never across documents),
  //   relevance/freshness are applied, the writer gets labelled sources, and the loss is measured.
  const rawBefore = String(source.rawText || '');
  let pipeline = prepareSourceMaterial(source as any, runKeyword);
  console.log(pipeline.logLine);
  // [2026-09-22 P1] Relevance v2 second pass: only documents in the ambiguous score band go to ONE
  //   batched judge call on the user's selected engine (utility tier — never a vendor the user did not
  //   pick). 'reject' verdicts flip the document to REJECT_JUDGE_IRRELEVANT; the verdict and model are
  //   recorded in A2-source-ranking.json. No ambiguous docs → no call.
  const ambiguousEntries = pipeline.ranking.filter((e) => e.ambiguous);
  if (ambiguousEntries.length > 0) {
    const verdicts = await judgeAmbiguousSources(source, runKeyword, ambiguousEntries, pipeline.documents);
    if (verdicts) {
      pipeline = prepareSourceMaterial(source as any, runKeyword, { judgeVerdicts: verdicts });
      console.log(`${pipeline.logLine} judge=${Object.values(verdicts).map((v) => v.verdict).join(',')}`);
    }
  }
  run.writeSourceRanking(pipeline.ranking, { keyword: runKeyword, topicType: pipeline.metrics.topicType });
  if (pipeline.rawText !== rawBefore) {
    source = { ...source, rawText: pipeline.rawText };
    if (pipeline.documents.length > 0) {
      source = { ...source, metadata: { ...(source.metadata || {}), sourceDocuments: pipeline.documents } };
    }
  }
  // [2026-09-23 Quality Fix 1] 설계도도 채택된 자료만 본다. 이전에는 수집 원문(baseText)을 받아
  //   관련도 파이프라인이 탈락시킨 기사에서 인용을 뽑아 본문에 실었다(정책 3편 "정모(26)씨" 인터뷰).
  {
    const groundedSource = groundBlueprintMaterial(source as any, pipeline.rawText, pipeline.documents.length);
    if (groundedSource !== (source as any)) {
      source = groundedSource as typeof source;
      console.log(`[SourcePipeline] 설계도 재료를 채택 자료(${pipeline.metrics.acceptedSources}건)로 교체 — 탈락 자료 인용 차단`);
    }
  }
  const sourceBased = (source.metadata as any)?.realtimeCrawlRequested === true
    || (source.metadata as any)?.useRealTimeInfo === true
    || pipeline.metrics.rawSources > 0;
  // [2026-09-22 P1] SOURCE_EMPTY gate — a search-based article (real-time material was requested)
  //   with no accepted source and no material text must not reach the writer on any path
  //   (manual / homefeed / SmartScheduler / multi-account). The status is recorded before throwing
  //   so the run shows why nothing was written.
  const sourceStatus: string = (source.metadata as any)?.sourceStatus
    || (pipeline.metrics.acceptedSources === 0 && !pipeline.rawText.trim() ? 'SOURCE_EMPTY'
      : String((source.metadata as any)?.searchStatus?.overall || '') === 'SEARCH_PARTIAL' ? 'SOURCE_PARTIAL' : 'SOURCE_OK');
  if ((source.metadata as any)?.realtimeCrawlRequested === true && pipeline.metrics.acceptedSources === 0 && !pipeline.rawText.trim()) {
    run.updateMeta({ extra: { ...(run.meta.extra || {}), sourceBased, sourceStatus: 'SOURCE_EMPTY' } });
    run.finish({ publishDecision: 'MANUAL_REVIEW' as any });
    setActiveGenerationRun(null); // the try/finally below is not reached from here
    throw new Error(`SOURCE_EMPTY: "${runKeyword}" 근거 자료 0건 — 검색형 글은 자료 없이 쓰지 않습니다 (수동 검토 또는 재검색 필요)`);
  }
  run.updateMeta({
    sourceChars: pipeline.rawText.length,
    sourceCounts: {
      ...run.meta.sourceCounts,
      accepted: pipeline.metrics.acceptedSources,
      rejected: pipeline.metrics.rejectedSources,
      unknownDate: pipeline.metrics.unknownDateSources,
    },
    sourceRetention: {
      rawChars: pipeline.metrics.rawChars,
      cleanChars: pipeline.metrics.cleanChars,
      removedChars: pipeline.metrics.removedChars,
      removedRatio: pipeline.metrics.removedRatio,
      acceptedSources: pipeline.metrics.acceptedSources,
      rejectedSources: pipeline.metrics.rejectedSources,
      unknownDateSources: pipeline.metrics.unknownDateSources,
    },
    extra: { ...(run.meta.extra || {}), sourceBased, sourceStatus, sourcePipelineLevel: pipeline.metrics.level },
  });
  run.writeResearchInput(pipeline.rawText);
  // [2026-09-03 자체 실행 비평] 쇼핑 재료 위생 — 옵션 라벨("구성: (그레이)본체+다리")이 리뷰에 붙어 오고, 1인칭 옵트인에서는
  //   리뷰어 신상(인대 파열·복싱·부모님·2년 전 안마의자·강아지)이 한 화자에 붙었다. 프롬프트 금지로는 안 막혀 재료에서 지운다.
  //   productReviews 와 rawText 의 후기 섹션 둘 다(모델은 두 사본을 다 읽는다). 원본 source 는 바꾸지 않는다.
  if (source.contentMode === 'affiliate') {
    const memo = String((source as any).personalExperience ?? '').trim();
    const firstPerson = (source as any).aiExperienceGeneration === true && memo.length < 8;
    const hygiene = applyReviewMaterialHygiene(source, firstPerson);
    if (hygiene.changed > 0) {
      source = hygiene.source;
      console.log(`[ReviewHygiene] 리뷰 재료 정리 ${hygiene.changed}건 (옵션 라벨${firstPerson ? ' · 신상 절 제거' : ''})`);
    }
  }
  // [2026-12-27 owner] Before the first line: read the result page, find what nobody has answered, look it up. Any failure leaves the
  //   collected material as it is. The run keeps what was found (searchStudy) for the writer and the desk.
  //   [2026-12-30 owner] Beside it: what people who are in this trouble really tried and felt, so the article is about them.
  const studyWiring: Parameters<typeof studySource>[1] = {
    keyword: runKeyword,
    mode: resolveCompactMode({
      harmony: resolveAgentHarmonyRequest({ flag: source.agentHarmony, provider: selectedProvider, isV3Prompt: false, mode: runMode, compact: true }),
      provider: selectedProvider,
      mode: runMode,
      source,
      config: await loadCompactConfig(),
      beforeStudy: true,
    }),
    resolveRoute: () => resolveSideTaskRoute(source, 'search-study', 'utility'),
    credentials: await loadSearchCredentials(),
    signal: options.signal,
  };
  // [2027-01-01 owner] Shopping titles are found by search too: the search box says which words people type for this product.
  // [2027-01-02 owner] A fashion post says what the clothes are, where they are sold and for how much.
  const [studied, stories, searchedWords, outfit] = await Promise.all([studySource(source, studyWiring), livedStoriesFor(source, studyWiring), searchedWordsFor(source, runKeyword), outfitFor(source, studyWiring)]);
  source = withOutfit(withLivedStories(studied, stories), outfit);
  if (searchedWords) source = { ...source, searchedWords };
  throwIfContentGenerationAborted(options.signal);
  if (source.searchStudy || source.livedStories || source.outfit) run.writeResearchInput(String(source.rawText || ''));
  const activation = resolveProductionContentQualityV3Activation(
    source.contentMode,
    options.provider,
  );
  try {
    const result = await runContentPipeline<ContentSource, GenerateOptions, StructuredContent>({
      requestedMode: activation.requestedMode,
      contentMode: source.contentMode,
      v3Allowlist: activation.v3Allowlist,
      source,
      options,
      legacy: (legacySource, legacyOptions) => generateStructuredContentInternal(
        legacySource,
        legacyOptions,
        'legacy',
      ),
      v3: (v3Source, v3Options) => generateStructuredContentInternal(
        v3Source,
        v3Options,
        'v3',
      ),
      validate: validatePublishableContent,
    });
    // [2026-09-22 Critique Loop] Flag-gated (default OFF). Sees the same StructuredContent the
    //   publish path types (introduction / headings[].content / conclusion / CTA / hashtags) and
    //   returns a revised copy plus a summary; OFF returns the draft untouched with summary null.
    const { loadConfig: loadLoopConfig } = await import('./configManager.js');
    const loopConfig = ((await loadLoopConfig().catch(() => null)) as Record<string, unknown> | null) ?? null;
    const looped = await maybeRunQualityLoop({
      result,
      keyword: runKeyword,
      contentMode: String(source.contentMode || 'seo'),
      topicType: String(pipeline.metrics.topicType || 'EVERGREEN'),
      sourceBased,
      sourceDocuments: Array.isArray((source.metadata as any)?.sourceDocuments) ? (source.metadata as any).sourceDocuments : [],
      rawCorpus: String(source.rawText || ''),
      // Blueprint material (raw collected text) — the Writer's blueprint quotes/facts came from it.
      extraMaterial: String((source as any).blueprintMaterial || ''),
      relatedKeywords: Array.isArray((source.metadata as any)?.keywords) ? (source.metadata as any).keywords.slice(1).map((k: unknown) => String(k)) : [],
      relatedKeywordsAreLlmExpanded: ['upgrade-analysis', 'url-mode-llm'].includes(String((source.metadata as any)?.keywordOrigin || '')),
      run,
      config: loopConfig,
      resolveRoute: (stage) => resolveSideTaskRoute(source, stage, 'quality'),
    });
    // [2026-11-16 사장님 요청] Claude Code와 별도 검수에 동의한 Claude API 글을 점검한다.
    //   실패·시간 초과·안전 검사 탈락이면 점검 전 글 그대로 발행까지 간다. BLN_SEO_SKILL_REVIEW=0 이면 건너뛴다.
    // [2026-12-25 owner] Articles from the one-page instruction go past the desk once: same engine, material next to the draft.
    //   The Claude API route bills per call, so there it follows the same consent as the review below. On the other paid APIs it takes
    //   the place of the blueprint call the one-page instruction does without: one quality call either way.
    const deskMode = (run.meta.extra as { compactPrompt?: CompactMode } | undefined)?.compactPrompt;
    let reviewed = looped.content;
    // [2026-12-26] Both passes keep the draft on any error, so a stop by the person has to be read from the signal itself.
    throwIfContentGenerationAborted(options.signal);
    if (deskMode && (selectedProvider !== 'claude' || loopConfig?.claudeApiReviewConsent === true)) {
      const { runDeskEdit, DESK_EDIT_MAX_TOKENS, DESK_EDIT_TIMEOUT_MS } = await import('./content/deskEdit/deskEdit.js');
      const deskTimeoutMs = passTimeoutMs({ provider: selectedProvider, startedAt, wantedMs: DESK_EDIT_TIMEOUT_MS });
      const { followDeskEdits } = await import('./content/deskEdit/deskHarmony.js');
      const draftTitle = String(reviewed.selectedTitle || '');
      const now = new Date();
      const desk = await runDeskEdit({
        content: reviewed,
        mode: deskMode,
        ...deskContextFromSource(source, deskMode, formatPrice(source.productPrice) ?? formatPrice(source.productInfo?.price) ?? undefined),
        today: `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`,
        keyword: getPrimaryKeywordFromSource(source) || '',
        searched: deskMode === 'homefeed' && source.homefeedSeo === true,
        rivals: screenTitles(source.searchStudy),
        ending: keptEnding(source, reviewed),
        titleLocked: Boolean(resolveKeywordAsTitleValue(source) || normalizeManualTitleOverride((source as any).manualTitleOverride)),
        timeoutMs: deskTimeoutMs,
        resolveCall: async () => {
          const route = await resolveSideTaskRoute(source, 'desk-edit', 'quality');
          return route ? (prompt: string) => route.callModel(prompt, { timeoutMs: deskTimeoutMs ?? undefined, maxTokens: DESK_EDIT_MAX_TOKENS, signal: options.signal }) : null;
        },
      });
      throwIfContentGenerationAborted(options.signal);
      reviewed = desk.content;
      if (desk.changed > 0) updateAgentHarmonyPacket(reviewed, run, (packet) => followDeskEdits(packet, draftTitle, String(reviewed.selectedTitle || ''), desk.edits));
    }
    // [2026-12-28 owner] "Catch exactly whether this post would really be shown": people read the finished article, what they would still
    //   have to search for is looked up, and only the mends that win a blind choice are used (readerGate/). Any failure keeps the article.
    if (deskMode) {
      const { runReaderGate, READER_GATE_TIMEOUT_MS } = await import('./content/readerGate/runReaderGate.js');
      const { followDeskEdits } = await import('./content/deskEdit/deskHarmony.js');
      const now = new Date();
      const gate = await runReaderGate({
        content: reviewed,
        mode: deskMode,
        provider: selectedProvider,
        ...deskContextFromSource(source, deskMode),
        keyword: getPrimaryKeywordFromSource(source) || '',
        study: source.searchStudy,
        today: `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`,
        ending: keptEnding(source, reviewed),
        timeoutMs: passTimeoutMs({ provider: selectedProvider, startedAt, wantedMs: READER_GATE_TIMEOUT_MS }),
        search: searchWith({ mode: deskMode, credentials: await loadSearchCredentials() }, console.log),
        resolveCall: async () => {
          const route = await resolveSideTaskRoute(source, 'reader-gate', 'quality');
          return route ? (prompt: string, timeoutMs: number) => route.callModel(prompt, { timeoutMs, signal: options.signal }) : null;
        },
      });
      throwIfContentGenerationAborted(options.signal);
      reviewed = gate.content;
      if (gate.edits.length > 0) {
        const title = String(reviewed.selectedTitle || '');
        updateAgentHarmonyPacket(reviewed, run, (packet) => followDeskEdits(packet, title, title, gate.edits));
        if (gate.extraMaterial) {
          source = { ...source, rawText: `${String(source.rawText || '')}\n\n${gate.extraMaterial}` };
          run.writeResearchInput(String(source.rawText));
        }
      }
    }
    // [2026-12-27 owner] The homefeed title is settled on the finished article: several directions, three blind readers, one check
    //   against the text (titleContest/). It decides for itself which engines it runs on; any failure keeps the desk's title.
    if (deskMode === 'homefeed') {
      const { runTitleContest, TITLE_CONTEST_TIMEOUT_MS } = await import('./content/titleContest/runTitleContest.js');
      const { followContestTitle } = await import('./content/titleContest/contestGround.js');
      const deskTitle = String(reviewed.selectedTitle || '');
      const { content: contested, ground } = await runTitleContest({
        content: reviewed,
        mode: deskMode,
        provider: selectedProvider,
        material: deskContextFromSource(source, deskMode).material,
        keyword: getPrimaryKeywordFromSource(source) || '',
        searched: source.homefeedSeo === true,
        rivals: screenTitles(source.searchStudy),
        titleLocked: Boolean(resolveKeywordAsTitleValue(source) || normalizeManualTitleOverride((source as any).manualTitleOverride)),
        timeoutMs: passTimeoutMs({ provider: selectedProvider, startedAt, wantedMs: TITLE_CONTEST_TIMEOUT_MS }),
        resolveCall: async () => {
          const route = await resolveSideTaskRoute(source, 'title-contest', 'quality');
          return route ? (prompt: string, timeoutMs: number) => route.callModel(prompt, { timeoutMs, signal: options.signal }) : null;
        },
        resolveReader: async () => {
          const route = await resolveSideTaskRoute(source, 'title-reader', 'utility');
          return route ? (prompt: string, timeoutMs: number) => route.callModel(prompt, { timeoutMs, signal: options.signal }) : null;
        },
      });
      throwIfContentGenerationAborted(options.signal);
      reviewed = contested;
      if (ground) updateAgentHarmonyPacket(reviewed, run, (packet) => followContestTitle(packet, deskTitle, String(reviewed.selectedTitle || ''), ground));
    }
    const { runSeoSkillReview, SEO_REVIEW_TIMEOUT_MS } = await import('./content/seoSkill/seoSkillReview.js');
    const seoTimeoutMs = passTimeoutMs({ provider: selectedProvider, startedAt, wantedMs: SEO_REVIEW_TIMEOUT_MS });
    const seoReview = await runSeoSkillReview({
      content: reviewed,
      mode: String(source.contentMode || 'seo'),
      provider: selectedProvider,
      claudeApiReviewConsent: loopConfig?.claudeApiReviewConsent === true,
      resolveCall: async () => {
        const route = await resolveSideTaskRoute(source, 'seo-skill-review', 'quality');
        return route ? (prompt: string) => route.callModel(prompt, { timeoutMs: seoTimeoutMs ?? undefined, signal: options.signal }) : null;
      },
      timeoutMs: seoTimeoutMs,
    });
    throwIfContentGenerationAborted(options.signal);
    // [2026-12-31 owner] A business title names the city, the district, the neighbourhood and the kind of place the person wrote.
    let settled = seoReview.content;
    if (deskMode === 'business') {
      const before = String(settled.selectedTitle || '');
      settled = settleBusinessTitle(settled, source, getPrimaryKeywordFromSource(source) || undefined, Boolean(resolveKeywordAsTitleValue(source) || normalizeManualTitleOverride((source as any).manualTitleOverride)));
      const after = String(settled.selectedTitle || '');
      if (after !== before) {
        const { followDeskEdits } = await import('./content/deskEdit/deskHarmony.js');
        updateAgentHarmonyPacket(settled, run, (packet) => followDeskEdits(packet, before, after, []));
      }
    }
    if (source.searchedWords) {
      const before = String(settled.selectedTitle || '');
      const { settleShoppingTitle, SHOPPING_TITLE_TIMEOUT_MS } = await import('./content/shoppingTitle/settleShoppingTitle.js');
      settled = await settleShoppingTitle(settled, {
        found: source.searchedWords,
        locked: Boolean(resolveKeywordAsTitleValue(source) || normalizeManualTitleOverride((source as any).manualTitleOverride)),
        timeoutMs: passTimeoutMs({ provider: selectedProvider, startedAt, wantedMs: SHOPPING_TITLE_TIMEOUT_MS }),
        resolveCall: async () => {
          const route = await resolveSideTaskRoute(source, 'title-mend', 'utility');
          return route ? (prompt: string, timeoutMs: number) => route.callModel(prompt, { timeoutMs, signal: options.signal }) : null;
        },
      });
      throwIfContentGenerationAborted(options.signal);
      const after = String(settled.selectedTitle || '');
      if (after !== before) {
        const { followDeskEdits } = await import('./content/deskEdit/deskHarmony.js');
        updateAgentHarmonyPacket(settled, run, (packet) => followDeskEdits(packet, before, after, [{ why: '제목', find: before, replace: after, proof: '' }]));
      }
    }
    if (source.outfit) {
      const { settleOutfitList } = await import('./content/outfitShopping/settleOutfitList.js');
      const { outfitOffers } = await import('./main/services/outfitOfferStore.js');
      await outfitOffers.remember(source.outfit);
      settled = settleOutfitList(settled, source.outfit, String(source.contentMode || ''), getPrimaryKeywordFromSource(source) || '');
    }
    // [2026-11-04 Release C1] Post-processing may have cloned the article; put the harmony record back (no-op when flag OFF).
    restoreAgentHarmony(settled, run);
    const finished = attachGenerationIntegrity(settled, run, { sourceBased, selectedProvider, pipeline, qualityLoop: looped.summary, previousPostHookRegister: resolvePreviousPostHookRegister(source) });
    // [2026-12-30] 「고쳐서 다시 쓰기」 may come minutes later: keep what the article was written from, and mark the finished text, not the draft.
    await prepareRivalRewrite(finished, source, deskMode);
    // [2026-11-17] The URL-mode keyword pick travels on the result so callers can track exposure with it.
    const urlKeywordPick = (run.meta.extra as any)?.urlKeywordPick;
    return urlKeywordPick ? Object.assign(finished, { autoKeywordPick: urlKeywordPick }) : finished;
  } catch (error) {
    run.finish({ publishDecision: 'GENERATION_FAILED', extra: { ...(run.meta.extra || {}), error: String((error as Error)?.message || error).slice(0, 500) } });
    throw error;
  } finally {
    setActiveGenerationRun(null);
  }
}

/** Never fails the article: without it the card shows the draft's number and the mend works from the posts alone. */
async function prepareRivalRewrite(finished: StructuredContent, source: ContentSource, deskMode: CompactMode | undefined): Promise<void> {
  try {
    const mode = String(source.contentMode || 'seo');
    const context = deskContextFromSource(source, deskMode ?? 'seo');
    rememberWriting(finished, { ...context, mode, ending: keptEnding(source, finished) });
    const shown = (finished.quality as { serpBenchmark?: { keyword?: string } } | undefined)?.serpBenchmark;
    const { finishedBenchmark, sheetOf } = await import('./content/rivalRewrite/rivalScore.js');
    const report = shown?.keyword ? findProbe(shown.keyword, sheetOf(mode)) : null;
    if (shown && report) Object.assign(finished, { quality: { ...finished.quality, serpBenchmark: { ...shown, ...finishedBenchmark(finished, report) } } });
  } catch (error) {
    console.warn('[고쳐서 다시 쓰기] 준비를 건너뜁니다:', (error as Error)?.message);
  }
}

/** Label of the model the user selected for the provider (for meta / integrity). */
async function resolveSelectedModelLabel(provider: string): Promise<string> {
  if (isMuseTextProvider(provider)) return provider;
  try {
    const { loadConfig } = await import('./configManager.js');
    const config = ((await loadConfig().catch(() => null)) as Record<string, unknown> | null) ?? {};
    const { resolveQualityTierModel } = await import('./main/ipc/paraphraseAnalysisHandlers.js');
    if (provider === 'perplexity') return String(config.perplexityModel || 'sonar');
    if (provider.startsWith('agent-')) return `${provider}(구독)`;
    return resolveQualityTierModel(provider, config) || String(config.primaryGeminiTextModel || '');
  } catch {
    return '';
  }
}

/** [2026-09-22 Critique Loop] Compact loop summary carried on the content (issues stay in Q-ledger.json). */
function summarizeQualityLoopForContent(loop: QualityLoopSummary): NonNullable<StructuredContent['_qualityLoop']> {
  const { issues, ...rest } = loop;
  return { ...rest, issueCount: issues.length };
}

/**
 * [2026-09-22 audit P0 item 28] Attach the pipeline-integrity verdict to the result and close the run.
 * The publish boundary (BlogExecutor) reads `_generationIntegrity` and sends critical failures to
 * MANUAL_REVIEW instead of auto-publishing.
 */
function attachGenerationIntegrity(
  result: StructuredContent,
  run: ReturnType<typeof createGenerationRun>,
  ctx: { sourceBased: boolean; selectedProvider: string; pipeline: ReturnType<typeof prepareSourceMaterial>; qualityLoop?: QualityLoopSummary | null; previousPostHookRegister?: PreviousPostHookRegister },
): StructuredContent {
  const finalText = contentTextOf(result);
  const loop = ctx.qualityLoop ?? null;
  const baseIntegrity = evaluatePipelineIntegrity({
    sourceBased: ctx.sourceBased,
    searchStatus: run.meta.searchStatus,
    sourceCount: ctx.pipeline.metrics.acceptedSources,
    sourceRetentionRatio: ctx.pipeline.metrics.rawChars > 0 ? 1 - ctx.pipeline.metrics.removedRatio : undefined,
    factPreservationRate: typeof (run.meta.extra as any)?.factPreservationRate === 'number' ? (run.meta.extra as any).factPreservationRate : undefined,
    selectedProvider: ctx.selectedProvider,
    actualModelsUsed: run.meta.actualModelsUsed,
    destructiveScrubApplied: (run.meta.extra as any)?.destructiveScrubApplied === true,
    jsonComplete: run.meta.jsonComplete !== false,
    outputTruncated: run.meta.outputTruncated === true,
  });
  // [2026-09-22 Critique Loop] The loop's MANUAL_REVIEW (judge BLOCK, unresolved issues, preservation
  //   violation) joins the publish decision; QUALITY_CONVERGED / SKIPPED / flag OFF leave it untouched.
  const integrity = loop && loop.decision === 'MANUAL_REVIEW'
    ? { ...baseIntegrity, publishDecision: 'MANUAL_REVIEW' as const, reasons: [...baseIntegrity.reasons, ...loop.manualReviewReasons.map((r) => `QUALITY_LOOP: ${r}`)] }
    : baseIntegrity;
  console.log(describeIntegrity(integrity));
  run.writeFinalBeforePublish(finalText);
  run.finish({
    outputChars: finalText.length,
    publishDecision: integrity.publishDecision,
    integrity: integrity.flags,
    extra: { ...(run.meta.extra || {}), integrityReasons: integrity.reasons },
  });
  // Assigned in place: downstream V3 publication tickets and identity-based guards key on this object.
  if (!Object.isExtensible(result)) return result;
  // [2026-10-13 심층 리서치 A5] 생성 결과에 "자료 N건 · 확인된 사실 M · 단일 출처 K" 한 줄 — 화면 로그가 그대로 보여 준다.
  const researchLine = formatResearchStatsLine(ctx.pipeline.metrics);
  return Object.assign(result, {
    ...(loop ? { _qualityLoop: summarizeQualityLoopForContent(loop) } : {}),
    ...(researchLine ? {
      _researchStats: {
        sources: ctx.pipeline.metrics.acceptedSources,
        corroborated: ctx.pipeline.metrics.corroboratedFacts,
        singleSource: ctx.pipeline.metrics.singleSourceFacts,
        line: researchLine,
      },
    } : {}),
    ...(ctx.previousPostHookRegister ? { previousPostHookRegister: ctx.previousPostHookRegister } : {}),
    _generationRunId: run.runId,
    _generationIntegrity: {
      publishDecision: integrity.publishDecision,
      flags: integrity.flags,
      criticalFailures: integrity.criticalFailures,
      warnings: integrity.warnings,
      reasons: integrity.reasons,
      sourceCount: ctx.pipeline.metrics.acceptedSources,
      sourceBased: ctx.sourceBased,
      actualModelsUsed: run.meta.actualModelsUsed,
      selectedProvider: ctx.selectedProvider,
      selectedModel: run.meta.selectedModel,
    },
  }) as StructuredContent;
}

/**
 * Candidate runtime hook owned by the evaluation-only facade. Production code
 * must call generateStructuredContent so release activation cannot be forged
 * through request options.
 */
export async function runContentQualityV3CandidateRuntimeForEvaluationOnly(
  source: ContentSource,
  options: Omit<GenerateOptions, 'contentPipelineMode' | 'v3Allowlist'> = {},
): Promise<StructuredContent> {
  return generateStructuredContentInternal(source, options, 'v3');
}

/**
 * 병렬 콘텐츠 생성 함수
 * 여러 소스를 동시에 처리하여 속도 향상
 * @param sources 생성할 콘텐츠 소스 배열
 * @param options 생성 옵션
 * @param maxConcurrency 최대 동시 실행 개수 (기본값: 3)
 * @returns 생성된 콘텐츠 배열
 */
export async function generateContentsInParallel(
  sources: ContentSource[],
  options: GenerateOptions = {},
  maxConcurrency: number = 3
): Promise<Array<{ source: ContentSource; content: StructuredContent | null; error?: string }>> {
  console.log(`[병렬 처리] ${sources.length}개 콘텐츠를 최대 ${maxConcurrency}개씩 동시 생성합니다...`);

  const results: Array<{ source: ContentSource; content: StructuredContent | null; error?: string }> = [];
  const queue = [...sources];
  const inProgress: Promise<void>[] = [];

  const processOne = async (source: ContentSource, index: number) => {
    try {
      console.log(`[병렬 처리] [${index + 1}/${sources.length}] 생성 시작...`);
      const content = await generateStructuredContent(source, options);
      results.push({ source, content });
      console.log(`[병렬 처리] [${index + 1}/${sources.length}] ✅ 생성 완료`);
    } catch (error) {
      console.error(`[병렬 처리] [${index + 1}/${sources.length}] ❌ 생성 실패:`, (error as Error).message);
      results.push({ source, content: null, error: (error as Error).message });
    }
  };

  let completedCount = 0;

  while (queue.length > 0 || inProgress.length > 0) {
    // 동시 실행 개수만큼 작업 시작
    while (inProgress.length < maxConcurrency && queue.length > 0) {
      const source = queue.shift()!;
      const index = sources.indexOf(source);
      const promise = processOne(source, index).then(() => {
        completedCount++;
        console.log(`[병렬 처리] 진행률: ${completedCount}/${sources.length} (${Math.round((completedCount / sources.length) * 100)}%)`);
      });
      inProgress.push(promise);
    }

    // 하나라도 완료될 때까지 대기
    if (inProgress.length > 0) {
      await Promise.race(inProgress);
      // 완료된 작업 제거
      for (let i = inProgress.length - 1; i >= 0; i--) {
        const settled = await Promise.race([
          inProgress[i].then(() => true),
          Promise.resolve(false)
        ]);
        if (settled) {
          inProgress.splice(i, 1);
        }
      }
    }
  }

  console.log(`[병렬 처리] 전체 완료: 성공 ${results.filter(r => r.content).length}개, 실패 ${results.filter(r => !r.content).length}개`);

  return results;
}
