/**
 * Narrative Builder — converts a NarrativePlan into StructuredContent.
 *
 * Responsibilities:
 *   1. Ask the engine for the article (what it is told: photoPrompt.ts)
 *   2. Put every photo and its words in place (photoPlacement.ts)
 *   3. Have the lines that read as a machine's written again (photoTells.ts, photoMend.ts)
 *   4. Return the StructuredContent together with where each photo stands
 */

import { OPENAI_TEXT_MODELS, resolveTextModelProfileForVendor } from '../../runtime/modelRegistry.js';
import { pickClaudeAnswerText } from '../../main/ipc/claudeAnswerText.js';
import type {
  ImageNarrativeContext,
  NarrativePlan,
  NarrativeSection,
  VisionProvider,
} from '../types.js';
import type { StructuredContent } from '../../contentGenerator.js';
import type { AgentProductPolicyContext } from '../../agentCli/productPolicy.js';
import { businessFacts } from '../../content/compactPrompt/compactBusinessFacts.js';
import type { BusinessInfoPromptInput } from '../../content/businessInfoPromptBlock.js';
import { endingName, resolveSentenceEnding, type SentenceEnding } from '../../content/sentenceEnding.js';
import { hasImageNarrativeContext } from '../context.js';
import { isBusinessMode } from '../sceneModes.js';
import { mendPhotoLines } from './photoMend.js';
import { photoNumbers, placeByGroups, placeByWriter, toPlanSections, type DraftSection, type PlacedArticle } from './photoPlacement.js';
import { buildPhotoPrompt, describePhoto, koreanDate, loadPhotoRules } from './photoPrompt.js';
import { findEchoes, findMissingOffers, findOwnName, findPhotoTells, type PhotoLine, type PhotoTell } from './photoTells.js';

// ---------------------------------------------------------------------------
// Builder options
// ---------------------------------------------------------------------------

// Text-generation provider for the narrative writer. Extends VisionProvider with the agent
// CLIs (codex/claude/gemini subscription) — agent mode applies to the TEXT step only; image
// vision inference still uses a vision-capable vendor upstream.
export type NarrativeTextProvider = VisionProvider | 'agent-codex' | 'agent-claude' | 'agent-gemini';

export interface BuilderOptions {
  /** AI provider to use for content generation. Defaults to 'gemini'. */
  readonly provider?: NarrativeTextProvider;
  /** Saved writing selector, independent of the model used to analyse each photo. */
  readonly textModel?: string;
  /** How long the article may grow; never a length to fill. */
  readonly targetChars?: number;
  /** Speech style: formal / casual / friendly. Defaults to 'friendly'. */
  readonly toneStyle?: 'friendly' | 'formal' | 'casual';
  /** The ending the person picked; it wins over the ending palette below. */
  readonly sentenceEnding?: SentenceEnding;
  /** User-entered hints used to shape the final article. */
  readonly context?: ImageNarrativeContext;
  /** The saved shop form, used for work and promotional photos only. */
  readonly businessInfo?: BusinessInfoPromptInput;
  /** Photo ids in the order of the screen, so that "3번" in the notes means the same photo here. */
  readonly photoOrder?: readonly string[];
  /** AbortSignal to cancel a long-running generation. */
  readonly signal?: AbortSignal;
  /** Opaque main-process context required by subscription-backed agent execution. */
  readonly agentProductPolicyContext?: AgentProductPolicyContext;
}

// ---------------------------------------------------------------------------
// AI provider dispatch
// ---------------------------------------------------------------------------

async function callProvider(
  systemPrompt: string,
  userPrompt: string,
  provider: NarrativeTextProvider,
  textModel?: string,
  signal?: AbortSignal,
  agentProductPolicyContext?: AgentProductPolicyContext,
  /** A repair of a few lines needs no drafting loop around it. */
  plain = false,
): Promise<string> {
  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n---\n\n${userPrompt}` : userPrompt;

  switch (provider) {
    case 'gemini':
      return callGeminiProvider(fullPrompt, signal);
    case 'openai':
      return callOpenAIProvider(fullPrompt, signal);
    case 'claude':
      return callClaudeProvider(fullPrompt, textModel, signal, plain);
    case 'agent-codex':
    case 'agent-claude':
    case 'agent-gemini':
      // 에이전트 모드 — 사용자 본인 구독 CLI로 글 작성 (공유 agentCli 서비스, 중복 구현 금지).
      // silent 폴백 금지: 실패는 AgentCliError 그대로 throw.
      return callAgentProvider(provider, fullPrompt, signal, agentProductPolicyContext, plain);
    default:
      // gemini (default branch)
      return callGeminiProvider(fullPrompt, signal);
  }
}

async function callAgentProvider(
  provider: 'agent-codex' | 'agent-claude' | 'agent-gemini',
  prompt: string,
  signal?: AbortSignal,
  agentProductPolicyContext?: AgentProductPolicyContext,
  plain = false,
): Promise<string> {
  const { generateWithAgent } = await import('../../agentCli/index.js');
  const { wrapAsAgenticTask, AGENTIC_TIMEOUT_MS } = await import('../../agentCli/agenticEnvelope.js');
  const { agentTextProviderToCli } = await import('../../runtime/modelRegistry.js');
  const cliProvider = agentTextProviderToCli(provider);
  // Same autonomous-iteration upgrade as the main content path: one-shot -> internal loop.
  // 'photo' tailors the self-critique to image-grounded writing.
  const result = await generateWithAgent(
    {
      provider: cliProvider,
      prompt: plain ? prompt : wrapAsAgenticTask(prompt, 'photo'),
      timeoutMs: AGENTIC_TIMEOUT_MS,
      signal,
    },
    agentProductPolicyContext,
  );
  return result.text;
}

async function callGeminiProvider(
  prompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) throw new Error('[NarrativeBuilder] GEMINI_API_KEY not set');

  const { getGeminiModel } = await import('../../gemini.js');
  const { model } = getGeminiModel();

  const controller = signal ? undefined : new AbortController();
  const effectiveSignal = signal ?? controller?.signal;

  const timeoutId = controller
    ? setTimeout(() => controller.abort(), 60_000)
    : null;

  try {
    const request = model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      // 2048 → 8192: 한국어 풀 포스트(제목+도입+소제목 5개+결론) JSON이 2048 토큰에서 잘려
      // "Failed to parse AI response as JSON" 발생. 8192로 상향해 truncation 방지.
      generationConfig: { temperature: 0.6, maxOutputTokens: 8192 },
    });
    const result = await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        effectiveSignal?.addEventListener('abort', () => {
          reject(effectiveSignal.reason ?? new Error('Gemini content generation timeout (60s)'));
        }, { once: true });
      }),
    ]);
    if (effectiveSignal?.aborted) throw new Error('Aborted');
    return result.response.text();
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function callOpenAIProvider(
  prompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const apiKey = process.env['OPENAI_API_KEY'];
  if (!apiKey) throw new Error('[NarrativeBuilder] OPENAI_API_KEY not set');

  const OpenAI = (await import('openai')).default;
  const client = new OpenAI({ apiKey });

  const response = await client.chat.completions.create(
    {
      model: OPENAI_TEXT_MODELS.TERRA,
      messages: [{ role: 'user', content: prompt }],
      reasoning_effort: 'high',
      max_completion_tokens: 16384,
      response_format: { type: 'json_object' },
    },
    { signal },
  );
  return response.choices[0]?.message?.content ?? '';
}

async function callClaudeProvider(
  prompt: string,
  textModel?: string,
  signal?: AbortSignal,
  plain = false,
): Promise<string> {
  const apiKey = process.env.CLAUDE_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new Error('[NarrativeBuilder] 환경설정에서 Claude API 키를 등록해 주세요.');
  const { model } = resolveTextModelProfileForVendor(textModel, 'claude', 'claude-sonnet');
  const { wrapAsAgenticTask } = await import('../../agentCli/agenticEnvelope.js');
  const { trackApiUsage } = await import('../../apiUsageTracker.js');

  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const client = new Anthropic({ apiKey });

  const message = await client.messages.create(
    {
      model,
      max_tokens: 16384,
      messages: [{ role: 'user', content: plain ? prompt : wrapAsAgenticTask(prompt, 'photo') }],
    },
    { signal },
  );

  trackApiUsage('claude', {
    model,
    inputTokens: message.usage?.input_tokens,
    outputTokens: message.usage?.output_tokens,
  });
  const answer = pickClaudeAnswerText(message);
  if (answer.trim()) return answer;
  throw new Error('[NarrativeBuilder] Unexpected Claude response format');
}

// ---------------------------------------------------------------------------
// JSON response parser
// ---------------------------------------------------------------------------

interface NarrativeJsonResponse {
  title?: string;
  introduction?: string;
  sections?: DraftSection[];
  conclusion?: string;
  tags?: string[];
  seoKeyword?: string;
}

function parseNarrativeJson(raw: string): NarrativeJsonResponse {
  // Strip markdown code fences if present
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as NarrativeJsonResponse;
  } catch (err) {
    const embeddedJson = extractFirstJsonObject(cleaned);
    if (embeddedJson) {
      try {
        return JSON.parse(embeddedJson) as NarrativeJsonResponse;
      } catch {
        // Fall through to the diagnostic error below.
      }
    }
    throw new Error(
      `[NarrativeBuilder] Failed to parse AI response as JSON. ` +
      `Raw (first 200 chars): ${cleaned.substring(0, 200)}`,
    );
  }
}

function extractFirstJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaping = false;

  for (let i = start; i < text.length; i++) {
    const char = text[i]!;
    if (escaping) {
      escaping = false;
      continue;
    }
    if (char === '\\') {
      escaping = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === '{') depth++;
    if (char === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// StructuredContent builder
// ---------------------------------------------------------------------------

function toStructuredContent(
  parsed: NarrativeJsonResponse,
  plan: NarrativePlan,
  article: PlacedArticle,
): StructuredContent {
  const sections = article.sections.map((section) => ({
    heading: section.heading,
    content: section.paragraphs.map(({ text }) => text).join('\n\n'),
    imageRef: section.paragraphs.find(({ imageRef }) => imageRef)?.imageRef ?? '',
  }));
  const tags = sanitizeStringArray(parsed.tags);
  const bodyParts = sections.map((s) => {
    const heading = s.heading ? `<h3>${escapeHtml(s.heading)}</h3>` : '';
    const content = paragraphsToHtml(s.content);
    return `${heading}\n${content}`.trim();
  });

  const introHtml = parsed.introduction
    ? paragraphsToHtml(parsed.introduction)
    : '';
  const conclusionHtml = parsed.conclusion
    ? paragraphsToHtml(parsed.conclusion)
    : '';

  const bodyHtml = [introHtml, ...bodyParts, conclusionHtml]
    .filter(Boolean)
    .join('\n\n');

  const bodyPlain = bodyHtml.replace(/<[^>]+>/g, '');
  const selectedTitle = sanitizePlainText(parsed.title) || '블로그 글';

  return {
    status: 'success',
    generationTime: new Date().toISOString(),
    selectedTitle,
    titleAlternatives: [],
    titleCandidates: [],
    bodyHtml,
    bodyPlain,
    headings: sections.map((s) => ({
      title: s.heading,
      // 섹션 본문을 summary에 실어 반자동 편집기(fillSemiAutoFields)가 소제목별 본문을
      // 재구성할 수 있게 한다. 비워두면 편집탭 본문이 제목만 남는다(2026-06 제보).
      summary: s.content,
      keywords: tags,
      imagePrompt: s.imageRef,
    })),
    hashtags: tags,
    images: plan.orderedResults.map((r) => ({
      heading: r.result.location_hint || r.result.scene_type,
      prompt: r.result.description_ko,
      placement: 'inline',
      alt: r.result.description_ko,
      caption: r.result.description_ko,
    })),
    metadata: {
      category: plan.mode,
      targetAge: 'all' as const,
      urgency: 'evergreen' as const,
      estimatedReadTime: `${Math.ceil(bodyPlain.length / 600)}분`,
      wordCount: bodyPlain.length,
      aiDetectionRisk: 'low' as const,
      legalRisk: 'safe' as const,
      seoScore: 0,
      keywordStrategy: sanitizePlainText(parsed.seoKeyword),
      publishTimeRecommend: '',
    },
    quality: {
      aiDetectionRisk: 'low' as const,
      legalRisk: 'safe' as const,
      seoScore: 0,
      originalityScore: 0,
      readabilityScore: 0,
      warnings: [...plan.warnings],
    },
    introduction: sanitizePlainText(parsed.introduction),
    conclusion: sanitizePlainText(parsed.conclusion),
  };
}

function paragraphsToHtml(text: string | undefined): string {
  const cleaned = sanitizePlainText(text);
  if (!cleaned) return '';

  return cleaned
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}

function sanitizePlainText(value: unknown): string {
  return String(value ?? '')
    .replace(/\u0000/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
}

function sanitizeStringArray(values: unknown): string[] {
  return Array.isArray(values)
    ? values.map(sanitizePlainText).filter(Boolean).slice(0, 20)
    : [];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#039;';
      default: return ch;
    }
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface PlacedNarrative {
  readonly content: StructuredContent;
  /** Same headings as the article, each with the photos that stand under it. */
  readonly sections: readonly NarrativeSection[];
}

/** The article line by line, in the words the repair call speaks: "2-1" is the first photo under the second heading. */
function linesOf(parsed: NarrativeJsonResponse, article: PlacedArticle): PhotoLine[] {
  const body = article.sections.flatMap((section, s) => section.paragraphs.map(({ text }, p) => ({ key: `${s + 1}-${p + 1}`, text })));
  return [{ key: 'intro', text: sanitizePlainText(parsed.introduction) }, ...body, { key: 'end', text: sanitizePlainText(parsed.conclusion) }].filter(({ text }) => text);
}

/** Everything the article may say, for the check and for the repair. */
function factsOf(plan: NarrativePlan, options: BuilderOptions): string {
  const numbers = photoNumbers(plan, options.photoOrder);
  const notes = hasImageNarrativeContext(options.context) ? Object.values(options.context).filter(Boolean).join('\n') : '';
  return [notes, isBusinessMode(plan.mode) ? businessFacts(options.businessInfo) : '', ...plan.orderedResults.map((item) => describePhoto(item, numbers.get(item.imageId)))].filter(Boolean).join('\n');
}

async function mendArticle(
  parsed: NarrativeJsonResponse,
  article: PlacedArticle,
  plan: NarrativePlan,
  options: BuilderOptions,
): Promise<{ readonly parsed: NarrativeJsonResponse; readonly article: PlacedArticle }> {
  const business = isBusinessMode(plan.mode);
  const facts = factsOf(plan, options);
  const lines = linesOf(parsed, article);
  // The camera's own words are in the facts; a line that is nothing else has to be written.
  const borrowed = article.sections.flatMap((section, s) => section.paragraphs.flatMap(({ imageRef }, p) =>
    (imageRef && article.borrowed.includes(imageRef) ? [{ key: `${s + 1}-${p + 1}`, why: '빠뜨린 사진이라 설명문만 있다. 이 사진 밑에 놓일 글을 한두 문장으로 쓴다' }] : [])));
  const given = factsWithoutCaptions(plan, options);
  const tells = joinTells([...borrowed, ...findPhotoTells(lines, given, business), ...findEchoes(lines.filter(({ key }) => key !== 'end' || !business), given), ...(business ? missingOffers(lines, article, plan) : []), ...(business && options.businessInfo?.blogOwner !== 'agency' ? findOwnName(lines.filter(({ key }) => key !== 'end'), options.businessInfo?.name) : [])]);
  if (tells.length === 0) return { parsed, article };
  try {
    const ask = (prompt: string): Promise<string> => callProvider('', prompt, options.provider ?? 'gemini', options.textModel, options.signal, options.agentProductPolicyContext, true);
    const ending = endingName(resolveSentenceEnding({ chosen: options.sentenceEnding, toneStyle: options.toneStyle }));
    const mended = await mendPhotoLines({ lines, tells, facts, ending, business, ask });
    console.log(`[NarrativeBuilder] 어색한 줄 ${tells.length}곳 가운데 ${mended.size}곳을 다시 썼습니다.`);
    return {
      parsed: { ...parsed, introduction: mended.get('intro') ?? parsed.introduction, conclusion: mended.get('end') ?? parsed.conclusion },
      article: { ...article, sections: article.sections.map((section, s) => ({ ...section, paragraphs: section.paragraphs.map((paragraph, p) => ({ ...paragraph, text: mended.get(`${s + 1}-${p + 1}`) ?? paragraph.text })) })) },
    };
  } catch (error) {
    if (options.signal?.aborted) throw error;
    // The article is already written; a failed polish must not cost it.
    console.warn(`[NarrativeBuilder] 다듬기를 건너뜁니다(글은 그대로): ${(error as Error).message}`);
    return { parsed, article };
  }
}

/** One line, one entry, with every reason it was found for. */
function joinTells(tells: readonly PhotoTell[]): PhotoTell[] {
  const keys = [...new Set(tells.map(({ key }) => key))];
  return keys.map((key) => {
    const own = tells.filter((tell) => tell.key === key);
    return { key, why: own.map(({ why }) => why).join('. '), ...(own.some(({ grow }) => grow) ? { grow: true } : {}) };
  });
}

function missingOffers(lines: readonly PhotoLine[], article: PlacedArticle, plan: NarrativePlan): PhotoTell[] {
  const printed = article.sections.flatMap((section, s) => section.paragraphs.flatMap(({ imageRef }, p) => {
    const words = plan.orderedResults.find((item) => item.imageId === imageRef)?.result.visible_text;
    return words ? [{ key: `${s + 1}-${p + 1}`, printed: words }] : [];
  }));
  return findMissingOffers(printed, lines.map(({ text }) => text).join('\n'), koreanDate(new Date()));
}

/** Notes, shop form and printed words only: a caption of the vision step is no licence to write "~하는 모습". */
function factsWithoutCaptions(plan: NarrativePlan, options: BuilderOptions): string {
  const notes = hasImageNarrativeContext(options.context) ? Object.values(options.context).filter(Boolean).join(' ') : '';
  return [notes, isBusinessMode(plan.mode) ? businessFacts(options.businessInfo) : '', ...plan.orderedResults.map((item) => item.result.visible_text ?? '')].join(' ');
}

/**
 * Writes the article and says where every photo stands.
 *
 * @throws Error if prompt loading or the AI call fails.
 */
export async function buildPlacedNarrative(
  plan: NarrativePlan,
  options: BuilderOptions = {},
): Promise<PlacedNarrative> {
  const rawResponse = await callProvider(
    await loadPhotoRules(plan.mode),
    buildPhotoPrompt(plan, options),
    options.provider ?? 'gemini',
    options.textModel,
    options.signal,
    options.agentProductPolicyContext,
  );
  if (!rawResponse || !rawResponse.trim()) {
    throw new Error('[NarrativeBuilder] AI provider returned empty response.');
  }

  const draft = parseNarrativeJson(rawResponse);
  const written = Array.isArray(draft.sections) ? draft.sections : [];
  const numbers = photoNumbers(plan, options.photoOrder);
  const placed = isBusinessMode(plan.mode) ? placeByWriter(written, plan, numbers) : placeByGroups(written, plan, numbers, options.context?.place);
  const { parsed, article } = await mendArticle(draft, placed, plan, options);
  return { content: toStructuredContent(parsed, plan, article), sections: toPlanSections(article) };
}

/** The article alone, for callers that keep their own photo places. */
export async function buildNarrativeContent(
  plan: NarrativePlan,
  options: BuilderOptions = {},
): Promise<StructuredContent> {
  return (await buildPlacedNarrative(plan, options)).content;
}
