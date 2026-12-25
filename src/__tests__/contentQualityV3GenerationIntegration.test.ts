import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { shouldRunLegacyPostDraftLlm } from '../contentGenerator';

const root = path.resolve(__dirname, '..');
const read = (relativePath: string): string => fs.readFileSync(path.join(root, relativePath), 'utf8');

describe('Content Quality V3 production wiring', () => {
  const generator = read('contentGenerator.ts');
  const main = read('main.ts');
  const samplingPolicy = read('contentGeminiSamplingPolicy.ts');
  const requestContract = read('contentQualityV3/geminiRequestContract.ts');
  const currentEvidenceBindings = read('contentQualityV3/currentEvidenceBindings.ts');

  it('keeps the legacy implementation internal and routes the public API through the pure facade', () => {
    expect(generator).toMatch(/async function generateStructuredContentInternal\(/);
    expect(generator).toMatch(/export async function generateStructuredContent\(/);
    // [2026-09-22] generateStructuredContent awaits the pipeline to attach the run integrity verdict in place.
    expect(generator).toMatch(/const result = await runContentPipeline(?:<[^>]+>)?\(\{/);
    expect(generator).toMatch(/legacy:\s*\(legacySource, legacyOptions\)\s*=>\s*generateStructuredContentInternal\(\s*legacySource,\s*legacyOptions,\s*'legacy'/s);
    expect(generator).toMatch(/v3:\s*\(v3Source, v3Options\)\s*=>\s*generateStructuredContentInternal\(\s*v3Source,\s*v3Options,\s*'v3'/s);
    expect(generator).toMatch(/validate:\s*validatePublishableContent/);
  });

  it('uses only the source-reviewed release activation and ignores request routing fields', () => {
    expect(generator).toMatch(/const activation = resolveProductionContentQualityV3Activation\(\s*source\.contentMode,\s*options\.provider,\s*\)/);
    expect(generator).toMatch(/requestedMode:\s*activation\.requestedMode/);
    expect(generator).toMatch(/contentMode:\s*source\.contentMode/);
    expect(generator).toMatch(/v3Allowlist:\s*activation\.v3Allowlist/);
    expect(generator).not.toMatch(/requestedMode:\s*options\.contentPipelineMode/);
    expect(generator).not.toMatch(/v3Allowlist:\s*options\.v3Allowlist/);
    expect(generator).not.toMatch(/process\.env\.CONTENT_PIPELINE_MODE/);
    expect(main).not.toContain('contentPipelineMode');
    expect(main).not.toContain('v3Allowlist');
    expect(main).toMatch(/generateStructuredContentWithProductPolicy\(source, \{ provider, minChars, signal: genSignal, startedAt: generationStartedAt \} as any\)/);
  });

  it('selects the compact prompt only inside the v3 driver and preserves the legacy builder branch', () => {
    expect(generator).toMatch(/promptVariant\s*===\s*'v3'/);
    expect(generator).toMatch(/buildContentQualityV3Prompt\(createContentQualityV3InitialPromptOptions\(\{/);
    expect(generator).toMatch(/:\s*buildModeBasedPrompt\(source, mode, metrics, adjustedMinChars\)/);
    expect(generator).not.toMatch(/buildContentQualityV3Prompt\(\{[\s\S]{0,400}runtimeInstruction:\s*extraInstruction/);
    expect(generator).not.toMatch(/buildContentQualityV3Prompt\(\{[\s\S]{0,400}\bmetrics,/);
    expect(currentEvidenceBindings).toMatch(/buildContentQualityV3Prompt\(options\)/);
    expect(currentEvidenceBindings).toMatch(/createContentQualityV3InitialPromptOptions\(\{/);
    expect(currentEvidenceBindings).not.toMatch(/primaryKeyword:\s*evalCase\.primaryKeyword/);
  });

  it('uses one shared pure builder for the complete strict Gemini request envelope', () => {
    expect(generator).toMatch(/createContentQualityV3GeminiRequestEnvelope\(prompt\)/);
    expect(generator).toMatch(/executionPolicy:\s*isV3Prompt\s*\?\s*CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY\s*:\s*undefined/);
    expect(requestContract).toMatch(/splitPromptByMarker\(prompt\)/);
    expect(requestContract).toMatch(/buildGeminiGenerationConfig\(\{/);
    expect(requestContract).toMatch(/schema:\s*CONTENT_QUALITY_V3_OUTPUT_SCHEMA/);
    expect(requestContract).toMatch(/useGrounding:\s*false/);
    expect(requestContract).toMatch(/CONTENT_QUALITY_V3_GEMINI_MODEL/);
    expect(requestContract).toMatch(/safetySettings/);
    expect(generator).toMatch(/generateWithAgent\(\s*\{[\s\S]{0,240}\bschema,[\s\S]{0,240}\},\s*agentProductPolicyContext,\s*\)/);
    expect(generator).toMatch(/responseMimeType:\s*'application\/json'/);
    expect(samplingPolicy).toMatch(/responseSchema:\s*options\.schema/);
    expect(generator).toMatch(/supportsContentQualityV3NativeSchema\(provider\)/);
  });

  it('pins only explicit v3 Gemini generation to Flash-Lite ahead of saved UI selection', () => {
    expect(requestContract).toMatch(/model:\s*CONTENT_QUALITY_V3_GEMINI_MODEL/);
    expect(generator).toMatch(/strictRequestEnvelope\?\.model\s*\?\?/);
    expect(generator).toMatch(/const geminiModelConfig = effectiveModelOverride\s*\?\s*\{ \.\.\.config, primaryGeminiTextModel: effectiveModelOverride \}\s*:\s*config/);
  });

  it('never combines the v3 schema with Gemini search tools while preserving legacy grounding', () => {
    // [2026-09-22 audit] body grounding is honestly OFF (callGemini hard-codes useGrounding=false since 2026-08-04).
    expect(generator).toMatch(/const primaryDraftGrounding = false;/);
    expect(generator).toMatch(/callGemini\(systemPrompt, temperature, adjustedMinChars, \{\s*useGrounding: primaryDraftGrounding,\s*signal,\s*executionPolicy:/);
    expect(generator).toMatch(/const requestConfig:\s*any\s*=\s*strictRequestEnvelope\s*\?\s*createContentQualityV3GeminiSdkRequest\(strictRequestEnvelope\)/);
    expect(generator).toMatch(/if \(useGrounding\) \{\s*requestConfig\.tools = \[\{ googleSearch: \{\} \}\];\s*\}/);
  });

  it('keeps live metrics and supplemental category guidance on the exact legacy path', () => {
    expect(generator).toMatch(/if \(!isV3Prompt\) \{\s*\/\/[^\n]*[\s\S]{0,260}source\.images/);
    // The shared metric lookup runs once on the configured legacy path, outside V3 and subsequent quality attempts.
    expect(generator).toMatch(/if \(!isV3Prompt && attempt === 0 && config\) \{\s*try \{\s*const primaryKeyword = getPrimaryKeywordFromSource\(source\);\s*if \(primaryKeyword\) metrics = await trendAnalyzer\.getKeywordMetrics\(primaryKeyword, config\);/);
    expect(generator.match(/trendAnalyzer\.(?:getKeywordMetrics|getSearchVolume|getDocumentCount)\s*\(/g)).toEqual(['trendAnalyzer.getKeywordMetrics(']);
    expect(read('agents/trendAnalyzer.ts')).toMatch(/async getKeywordMetrics\([\s\S]{0,700}this\.getSearchVolume\(keyword,[\s\S]{0,200}this\.getDocumentCount\(keyword,/);
    expect(generator).toMatch(/if \(isShoppingConnectMode\) \{[\s\S]{0,300}detectProductCategory/);
  });

  it('enforces the branded V3 single-call policy at every retry and cache boundary', () => {
    expect(requestContract).toMatch(/maxTopLevelRetries:\s*0/);
    expect(requestContract).toMatch(/maxNetworkRetries:\s*0/);
    expect(requestContract).toMatch(/maxProviderCalls:\s*1/);
    expect(generator).toMatch(/const MAX_ATTEMPTS = isV3Prompt\s*\|\| !allowAutomaticProviderRetry\s*\? CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY\.maxTopLevelRetries/);
    expect(generator).toMatch(/const GEMINI_MAX_RETRIES = isV3Prompt\s*\|\| !allowAutomaticProviderRetry\s*\? CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY\.maxNetworkRetries/);
    expect(generator).toMatch(/const strictSingleCall =\s*options\.executionPolicy === CONTENT_QUALITY_V3_STRICT_SINGLE_CALL_POLICY/);
    expect(generator).toMatch(/const singleSubmission = strictSingleCall\s*\|\| !shouldAllowAutomaticProviderRetry\(options\.submissionMode\)/);
    expect(generator).toMatch(/const cacheEnabled = !singleSubmission && cacheEligibility\.enabled/);
    expect(generator).toMatch(/const resultCacheAllowed = !singleSubmission && minChars < 1000/);
    expect(generator).toMatch(/const perModelMaxRetries = singleSubmission \? 1 : 3/);
    expect(generator).toMatch(/const MAX_PROMPT_AUGMENTATIONS = strictSingleCall \? 0 : 2/);
    expect(generator).toMatch(/if \(singleSubmission\) throw error;/);
  });

  it('does not wrap the compact v3 contract in the legacy agentic envelope', () => {
    expect(generator).toMatch(/agenticEnvelope\?:\s*boolean/);
    expect(generator).toMatch(/agenticEnvelope:\s*!isV3Prompt/);
    expect(generator).toMatch(/agenticEnvelope\s*!==\s*false/);
  });

  it('keeps legacy prompt augmentations out of the compact v3 path', () => {
    expect(generator).toMatch(/if \(!isV3Prompt\) \{[\s\S]*costPolicy\.qualityDirective[\s\S]*buildAdaptiveLearningDirective[\s\S]*buildUrlModeDirective[\s\S]*buildPersonaCard[\s\S]*\}/);
  });

  it('fails closed when deciding whether post-draft legacy model calls may run', () => {
    expect(shouldRunLegacyPostDraftLlm('legacy')).toBe(true);
    expect(shouldRunLegacyPostDraftLlm('v3')).toBe(false);
    expect(shouldRunLegacyPostDraftLlm(undefined as never)).toBe(false);
    expect(shouldRunLegacyPostDraftLlm('V3' as never)).toBe(false);
  });

  it('keeps every post-draft non-schema model call behind the legacy-only policy', () => {
    expect(generator).toMatch(/const allowLegacyPostDraftLlm\s*=\s*shouldRunLegacyPostDraftLlm\(promptVariant\)/);

    expect(generator).toMatch(/if \(allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && !_useKwTitle && \(mode === 'seo' \|\| mode === 'mate'\)\)/);
    expect(generator).toMatch(/if \(allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && !_useKwTitle && mode === 'homefeed'\)/);
    expect(generator).toMatch(/if \(allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && introIssues\.length > 0[\s\S]{0,320}generateHomefeedIntroOnlyPatch/);
    expect(generator).toMatch(/if \(\s*allowAutomaticProviderRetry\s*&& allowLegacyPostDraftLlm\s*&& isSemanticDistinctnessJudgeEnabled\(\)[\s\S]{0,400}const judgeCaller =[\s\S]{0,1200}const verdict = await judgeSectionDistinctness\(parsed, judgeCaller\)/);
    expect(generator).toMatch(/if \(allowPaidPostGenerationRepair && allowLegacyPostDraftLlm && !_useKwTitle && \(isShoppingConnectMode \|\| mode === 'affiliate'\)\)/);

    // [v2.11.134] 팩트체크는 factCheckRouter(runFactCheck)로 이관 — 게이트 계약은 동일.
    // [2026-08-28] 호출부를 content/postDraftFactCheck 로 뽑았고 분량 미달 분기에도 붙였다.
    //   게이트는 그대로 allowLegacyPostDraftLlm 이다 — 호출지마다 확인한다.
    const factCheckCalls = generator.match(
      /if \(allowLegacyPostDraftLlm\) \{\s*(?:const __ppFact = contentTextOf\(optimized\);\s*)?await applyPostDraftFactCheck\(optimized as any, source as any/g,
    ) || [];
    expect(factCheckCalls.length).toBeGreaterThanOrEqual(2);
    expect(generator).toMatch(/if \(\s*allowAutomaticProviderRetry\s*&& allowLegacyPostDraftLlm\s*&& isSelfCritiqueEnabled/);
    expect(generator).toMatch(/const useLlmRubric = allowAutomaticProviderRetry\s*&&\s*allowLegacyPostDraftLlm\s*&& isLlmRubricEnabled/);
    // [2026-09-06] patch 게이트 첫 피연산자는 _allowGatePatch(= 유료 수리 OR 쇼핑 관통 patch) — 레거시 정책 가드는 그대로.
    expect(generator).toMatch(/const _allowGatePatch = allowPaidPostGenerationRepair \|\| \(allowThroughlineRepair && \(_throughlinePatch \|\| _reviewVoicePatch\)\);/);
    expect(generator).toMatch(/if \(\s*_allowGatePatch\s*&&\s*allowLegacyPostDraftLlm\s*&&\s*_gateResult[\s\S]{0,900}selfCritiqueAndRewrite/);

    expect(generator).toMatch(/if \(\s*allowPaidPostGenerationRepair\s*&&\s*_gateResult\s*&& \(_gateResult\.decision === 'regenerate' \|\| _quality90Assessment\?\.miss\)/);
    expect(generator).toMatch(/if \(\s*allowPaidPostGenerationRepair\s*&&\s*_quality90Assessment\?\.miss\s*&& !_quality90FollowupRetryUsed\s*&& attempt < QUALITY_ATTEMPT_LIMIT/);
    expect(generator).toMatch(/if \(allowPaidPostGenerationRepair && _quality90Assessment\?\.miss && attempt < QUALITY_ATTEMPT_LIMIT\)/);
  });

  it('keeps every semantic deterministic post-draft mutator behind the exact legacy policy', () => {
    expect(generator).toMatch(/if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'optimize-headings-for-mode'\)\) \{\s*optimizeHeadingsForMode\(parsed, source\);\s*\}/);
    // [2026-08-14] maxPatches는 모드별로 갈린다(홈판 0 / 검색 2). 이 계약이 잠그는 것은
    // "게이트 뒤에서만 돈다"이지 상수값이 아니므로 호출 형태만 확인한다.
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'apply-heading-keyword-patch'\)[\s\S]{0,2000}applyHeadingKeywordPatch\(parsed\.headings as any, primaryKw, \{\s*maxPatches: resolveHeadingKeywordPatchMax\(mode\),\s*\}\)/);
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'enforce-sub-keyword-coverage'\)[\s\S]{0,1200}enforceSubKeywordCoverage\(parsed, _subKws, \{ maxKeywords: 3 \}\)/);
    expect(generator).toMatch(/const optimized = shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'optimize-for-viral'\)\s*\? optimizeForViral\(parsed, source\)\s*:\s*parsed;/);
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'filter-exaggerated-content'\)[\s\S]{0,320}filterExaggeratedContent\(optimized\.bodyPlain\)/);
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'humanize-content'\)[\s\S]{0,180}humanizeContent\(optimized\.bodyPlain, humanizeIntensity, false, source\.toneStyle\)/);
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'humanize-html-content'\)[\s\S]{0,180}humanizeHtmlContent\(optimized\.bodyHtml, humanizeIntensity\)/);
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'optimize-content-for-naver'\)[\s\S]{0,260}optimizeContentForNaver\(\s*optimized\.bodyPlain,\s*source\.toneStyle,\s*false,\s*\{ skipDictInjection \},\s*\)/);
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'optimize-html-for-naver'\)[\s\S]{0,180}optimizeHtmlForNaver\(optimized\.bodyHtml\)/);

    for (const callName of [
      'optimizeHeadingsForMode',
      'applyHeadingKeywordPatch',
      'enforceSubKeywordCoverage',
      'optimizeForViral',
      'filterExaggeratedContent',
      'humanizeContent',
      'humanizeHtmlContent',
      'optimizeContentForNaver',
      'optimizeHtmlForNaver',
    ]) {
      expect(generator.match(new RegExp(`\\b${callName}\\(`, 'g')) ?? []).toHaveLength(1);
    }
  });

  it('carries the exact variant through finalization and gates remaining semantic finalizers', () => {
    expect(generator).toMatch(/export function finalizeStructuredContent\(\s*content: StructuredContent,\s*source: ContentSource,\s*promptVariant: ContentPromptVariant = 'legacy',\s*\)/);
    expect(generator.match(/return finalizeStructuredContent\(optimized, source, promptVariant\);/g) ?? []).toHaveLength(3);

    expect(generator).toMatch(/if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'truncate-heading-titles'\)\) \{\s*finalContent = truncateHeadingTitles\(finalContent, 60, \{ allowSentenceStyle: source\.contentMode === 'homefeed' \}\);\s*\}/);
    expect(generator).toMatch(/const allowLegacyOrdinalHeadingMarkerFix =\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'apply-ordinal-heading-marker-fix'\)/);
    expect(generator.match(/if \(allowLegacyOrdinalHeadingMarkerFix\) \{[\s\S]{0,120}applyOrdinalHeadingMarkerFix\(finalContent\)/g) ?? []).toHaveLength(3);
    expect(generator.match(/shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'apply-keyword-prefix-to-structured-content'\)/g) ?? []).toHaveLength(2);
    expect(generator.match(/\bapplyKeywordPrefixToStructuredContent\(finalContent,/g) ?? []).toHaveLength(2);
    expect(generator).toMatch(/try \{\s*if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'cleanup-title-tokens'\)\) \{[\s\S]{0,300}sanitizeTitleSpecialChars\(finalContent\.selectedTitle\)/);
    expect(generator).toMatch(/if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'repair-title-after-quality-gate'\)\) \{[\s\S]{0,400}removeDuplicatePhrasesFromTitle\(/);

    expect(generator).toMatch(/finalContent = applyManualTitleOverride\(finalContent, manualTitleOverride\)/);
    expect(generator).toMatch(/finalContent = applyKeywordAsTitleLock\(finalContent as any, kwTitle\)/);
    expect(generator).toMatch(/applyHomefeedNarrativeHookBlock\(finalContent, source\)/);
    expect(generator).toMatch(/applySeoQualityHookBlock\(finalContent, source\)/);
  });

  it('validates the exact v3 draft without legacy synthesis or heading rewrites', () => {
    expect(generator).toMatch(/if \(isV3Prompt\) \{\s*const v3TitleContract = resolveContentQualityV3TitleContract\(source\);[\s\S]{0,300}finalizeContentQualityV3Draft\(parsed/);
    const v3Start = generator.lastIndexOf(
      'if (isV3Prompt) {',
      generator.indexOf('const v3TitleContract = resolveContentQualityV3TitleContract(source);'),
    );
    const v3ReturnRegion = generator.slice(
      v3Start,
      generator.indexOf('// ??CRITICAL: bodyPlain', v3Start),
    );
    expect(v3ReturnRegion).toBeTruthy();
    expect(v3ReturnRegion).toMatch(/const v3AdvisoryIssues: ContentQualityV3PublicationIssueCode\[\] = \[\];/);
    expect(v3ReturnRegion).toMatch(/if \(v3Finalization\.ok\) \{/);
    expect(v3ReturnRegion).toMatch(/source\.contentMode === 'business'[\s\S]*?enforceContentQualityV3BusinessGuard\(v3Content, source\)/);
    expect(v3ReturnRegion).toMatch(/evaluateContentQualityV3AffiliateGuard\(\{[\s\S]*?content: v3Content,/);
    expect(v3ReturnRegion).toMatch(/authenticityRetryAvailable:\s*false/);
    expect(v3ReturnRegion).toMatch(/shoppingQualityRetryAvailable:\s*false/);
    expect(v3ReturnRegion).not.toContain("v3GuardDecision.action === 'retry-authenticity'");
    expect(v3ReturnRegion).not.toContain("v3GuardDecision.action === 'retry-shopping-quality'");
    expect(v3ReturnRegion).toMatch(/return registerContentQualityV3GeneratedContent\(\s*materializeContentQualityV3ForLegacyConsumers\(v3Content\),\s*\{[\s\S]{0,320}safetyMode:\s*'advisory'[\s\S]{0,320}advisoryIssues:\s*v3AdvisoryIssues[\s\S]{0,80}\},\s*\);/);
    expect(generator).not.toContain('buildContentQualityV3FinalizationRetryInstruction(');
    expect(generator).toContain('[content-quality-v3] ${v3Finalization.issueCode}');

    expect(generator).toMatch(/if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'recover-loose-structured-content-fields'\)\) \{[\s\S]{0,220}recoverLooseStructuredContentFields\(parsed\)/);
    expect(generator).toMatch(/if \(\s*shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'recover-missing-body-plain'\)[\s\S]{0,120}!parsed\.bodyPlain/);
    expect(generator).toMatch(/shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'remove-duplicate-headings'\)[\s\S]{0,160}parsed\.bodyPlain = removeDuplicateHeadings\(parsed\.bodyPlain, parsed\.headings\)/);
    expect(generator).toMatch(/shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'remove-repeated-full-content'\)[\s\S]{0,160}parsed\.bodyPlain = removeRepeatedFullContent\(parsed\.bodyPlain, parsed\.headings\)/);
    expect(generator.match(/\bremoveDuplicateHeadings\(parsed\.bodyPlain, parsed\.headings\)/g) ?? []).toHaveLength(1);
    expect(generator.match(/\bremoveRepeatedFullContent\(parsed\.bodyPlain, parsed\.headings\)/g) ?? []).toHaveLength(1);
    expect(generator.indexOf('removeDuplicateHeadings(parsed.bodyPlain, parsed.headings)')).toBeLessThan(
      generator.indexOf('removeRepeatedFullContent(parsed.bodyPlain, parsed.headings)'),
    );
    expect(generator).toMatch(/if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'validate-structured-content'\)\) \{\s*validateStructuredContent\(parsed, source\);\s*\}/);
    expect(generator).toMatch(/if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'strip-selected-title-prefix-from-headings'\)\) \{\s*stripSelectedTitlePrefixFromHeadings\(parsed\);\s*\}/);
    expect(generator).toMatch(/if \(shouldRunLegacySemanticPostDraftMutation\(promptVariant, 'strip-leading-subject-hook-from-headings'\)\) \{[\s\S]{0,800}stripLeadingSubjectHookFromHeadings\(parsed, _personCentricHeadings\)/);

    expect(generator.match(/\brecoverLooseStructuredContentFields\(parsed\)/g) ?? []).toHaveLength(1);
    expect(generator.match(/\bvalidateStructuredContent\(parsed, source\)/g) ?? []).toHaveLength(1);
    expect(generator.match(/\bstripSelectedTitlePrefixFromHeadings\(parsed\)/g) ?? []).toHaveLength(1);
    expect(generator.match(/\bstripLeadingSubjectHookFromHeadings\(parsed, _personCentricHeadings\)/g) ?? []).toHaveLength(1);
  });

  it('records production V3 quality findings as advisory metadata instead of a publication stop', () => {
    expect(generator).toMatch(/registerContentQualityV3GeneratedContent\([\s\S]{0,1000}safetyMode:\s*'advisory'/);
  });

  it('never sends a second V3 provider request merely to clear a quality finding', () => {
    const v3Start = generator.lastIndexOf(
      'if (isV3Prompt) {',
      generator.indexOf('const v3TitleContract = resolveContentQualityV3TitleContract(source);'),
    );
    const v3Region = generator.slice(
      v3Start,
      generator.indexOf('// ??CRITICAL: bodyPlain', v3Start),
    );

    expect(v3Region).toMatch(/authenticityRetryAvailable:\s*false/);
    expect(v3Region).toMatch(/shoppingQualityRetryAvailable:\s*false/);
    expect(v3Region).not.toContain("v3GuardDecision.action === 'retry-authenticity'");
    expect(v3Region).not.toContain("v3GuardDecision.action === 'retry-shopping-quality'");
    expect(v3Region).not.toContain('buildContentQualityV3FinalizationRetryInstruction(');
  });

  it('retains audited mode validators because they only sanitize or append deterministic quality telemetry', () => {
    expect(generator).toMatch(/validateSeoContent\(parsed, source\)/);
    expect(generator).toMatch(/validateHomefeedContent\(parsed, source\)/);
    expect(generator).toMatch(/validateBusinessContent\(parsed, source\)/);
  });

  it('retains nonsemantic cleanup, validators, metrics, and hard retry gates for v3', () => {
    expect(generator).toMatch(/validateStructuredContent\(parsed, source\)/);
    expect(generator).toMatch(/sanitizeContentHtmlTags\(parsed\)/);
    expect(generator).toMatch(/sanitizeContentFakeSources\(parsed, \{ evidence \}\)/);
    expect(generator).toMatch(/optimized\.bodyPlain = cleanEscapeSequences\(optimized\.bodyPlain\)/);
    expect(generator).toMatch(/optimized\.bodyPlain = stripCitationTokens\(optimized\.bodyPlain\)/);
    expect(generator).toMatch(/const riskAnalysis = analyzeAiDetectionRisk\(optimized\.bodyPlain \|\| ''\)/);
    expect(generator).toMatch(/const deterministicFallback = \(\) => analyzeNaverScore\(optimized\.bodyPlain \|\| ''\)/);
    expect(generator).toMatch(/checkSourceFidelity\(/);
    expect(generator).toMatch(/checkHallucination\(/);
    expect(generator).toMatch(/if \(\s*allowPaidPostGenerationRepair\s*&&\s*_gateResult\s*&& \(_gateResult\.decision === 'regenerate' \|\| _quality90Assessment\?\.miss\)/);
  });

  it('keeps production shadow dormant until side effects and comparison telemetry are isolated', () => {
    expect(generator).not.toMatch(/shadowQueue:\s*contentQualityV3ShadowQueue/);
    expect(generator).not.toMatch(/const\s+contentQualityV3ShadowQueue\s*=\s*createShadowQueue/);
  });
});
