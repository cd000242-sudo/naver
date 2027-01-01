/**
 * Narrative Builder — converts a NarrativePlan into StructuredContent.
 *
 * Responsibilities:
 *   1. Ask the engine for the article (what it is told: photoPrompt.ts)
 *   2. Put every photo and its words in place (photoPlacement.ts)
 *   3. Have the lines that read as a machine's written again (photoPolish.ts)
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
import type { BusinessInfoPromptInput } from '../../content/businessInfoPromptBlock.js';
import type { SentenceEnding } from '../../content/sentenceEnding.js';
import { tagsOf } from '../../content/businessLocal/businessArticle.js';
import { placeTitle } from '../../content/businessLocal/businessTitle.js';
import { keepPhotoOrder } from '../photoArrange.js';
import { isBusinessMode } from '../sceneModes.js';
import { photoNumbers, placeByGroups, placeByWriter, toPlanSections, type DraftSection, type PlacedArticle } from './photoPlacement.js';
import { factsOf, polishPhotoDraft } from './photoPolish.js';
import { withoutTrailingName } from './photoTells.js';
import { buildPhotoPrompt, koreanDate, loadPhotoRules, photoJobPlace } from './photoPrompt.js';
import type { PhotoStudy, PhotoStudyInput } from './photoStudy.js';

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
  /** Looks up what customers want to know (photoStudy.ts); asked for work and promotional photos only. */
  readonly research?: (input: Omit<PhotoStudyInput, 'word'>) => Promise<PhotoStudy | null>;
  /** Photo ids in the order of the screen, so that "3번" in the notes means the same photo here. */
  readonly photoOrder?: readonly string[];
  /** That order is the person's own: the article keeps it. */
  readonly keepOrder?: boolean;
  /** AbortSignal to cancel a long-running generation. */
  readonly signal?: AbortSignal;
  /** Opaque main-process context required by subscription-backed agent execution. */
  readonly agentProductPolicyContext?: AgentProductPolicyContext;
}

// ---------------------------------------------------------------------------
// AI provider dispatch
// ---------------------------------------------------------------------------

/** What the engine is told to be hard on while it drafts (agenticEnvelope.ts). */
type DraftLoop = 'photo' | 'shop-photo' | 'none';

async function callProvider(
  systemPrompt: string,
  userPrompt: string,
  provider: NarrativeTextProvider,
  textModel?: string,
  signal?: AbortSignal,
  agentProductPolicyContext?: AgentProductPolicyContext,
  /** 'none': a repair of a few lines needs no drafting loop around it. */
  loop: DraftLoop = 'photo',
): Promise<string> {
  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n---\n\n${userPrompt}` : userPrompt;

  switch (provider) {
    case 'gemini':
      return callGeminiProvider(fullPrompt, signal);
    case 'openai':
      return callOpenAIProvider(fullPrompt, signal);
    case 'claude':
      return callClaudeProvider(fullPrompt, textModel, signal, loop);
    case 'agent-codex':
    case 'agent-claude':
    case 'agent-gemini':
      // 에이전트 모드 — 사용자 본인 구독 CLI로 글 작성 (공유 agentCli 서비스, 중복 구현 금지).
      // silent 폴백 금지: 실패는 AgentCliError 그대로 throw.
      return callAgentProvider(provider, fullPrompt, signal, agentProductPolicyContext, loop);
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
  loop: DraftLoop = 'photo',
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
      prompt: loop === 'none' ? prompt : wrapAsAgenticTask(prompt, loop),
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
  loop: DraftLoop = 'photo',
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
      messages: [{ role: 'user', content: loop === 'none' ? prompt : wrapAsAgenticTask(prompt, loop) }],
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
  // A tag with a space in it is cut into words on the way to the publish window ("아랫집 천장 누수" became three tags).
  const tags = sanitizeStringArray(parsed.tags).map((tag) => tag.replace(/^#+|\s+/gu, '')).filter(Boolean);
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

/** One short question to the chosen engine, without the drafting loop. */
const askPlainly = (options: BuilderOptions) => (prompt: string): Promise<string> =>
  callProvider('', prompt, options.provider ?? 'gemini', options.textModel, options.signal, options.agentProductPolicyContext, 'none');

/**
 * Writes the article and says where every photo stands.
 *
 * @throws Error if prompt loading or the AI call fails.
 */
export async function buildPlacedNarrative(
  plan: NarrativePlan,
  options: BuilderOptions = {},
): Promise<PlacedNarrative> {
  const study = isBusinessMode(plan.mode) && options.research
    ? await options.research({ facts: factsOf(plan, options), businessInfo: options.businessInfo, today: koreanDate(new Date()), ask: askPlainly(options) }) : null;
  if (options.signal?.aborted) throw options.signal.reason ?? new Error('Aborted');
  const rawResponse = await callProvider(
    await loadPhotoRules(plan.mode),
    buildPhotoPrompt(plan, { ...options, study }),
    options.provider ?? 'gemini',
    options.textModel,
    options.signal,
    options.agentProductPolicyContext,
    isBusinessMode(plan.mode) ? 'shop-photo' : 'photo',
  );
  if (!rawResponse || !rawResponse.trim()) {
    throw new Error('[NarrativeBuilder] AI provider returned empty response.');
  }

  const answer = parseNarrativeJson(rawResponse);
  const draft = isBusinessMode(plan.mode) ? shopDraft(answer, options, study) : answer;
  const written = Array.isArray(draft.sections) ? draft.sections : [];
  const numbers = photoNumbers(plan, options.photoOrder);
  const byWriter = isBusinessMode(plan.mode) ? placeByWriter(written, plan, numbers) : placeByGroups(written, plan, numbers, options.context?.place);
  const placed = options.keepOrder ? keepPhotoOrder(byWriter, options.photoOrder ?? []) : byWriter;
  const { article, introduction, conclusion } = await polishPhotoDraft({ introduction: sanitizePlainText(draft.introduction), conclusion: sanitizePlainText(draft.conclusion), article: placed }, plan, options, study, askPlainly(options));
  return { content: toStructuredContent({ ...draft, introduction, conclusion }, plan, article), sections: toPlanSections(article) };
}

/** Title and tags of a shop's post say where the job was and what a customer types (content/businessLocal). */
function shopDraft(answer: NarrativeJsonResponse, options: BuilderOptions, study: PhotoStudy | null): NarrativeJsonResponse {
  const place = photoJobPlace({ ...options, study });
  const title = answer.title ? placeTitle(withoutTrailingName(String(answer.title).trim(), options.businessInfo?.name), place) : answer.title;
  const given = sanitizeStringArray(answer.tags);
  const words = [study?.word, answer.seoKeyword].filter((word): word is string => typeof word === 'string' && word.trim().length > 0);
  return { ...answer, title, tags: tagsOf({ given, words, keyword: words[0], place, name: options.businessInfo?.name }) };
}

/** The article alone, for callers that keep their own photo places. */
export async function buildNarrativeContent(
  plan: NarrativePlan,
  options: BuilderOptions = {},
): Promise<StructuredContent> {
  return (await buildPlacedNarrative(plan, options)).content;
}
