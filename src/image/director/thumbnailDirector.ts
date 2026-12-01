/**
 * SPEC-NAVER-IMAGE-2026 — thumbnail director (NAVER IMAGE PIPELINE V1 §4, §8–§10).
 *
 *   composable real photos → compose them (no AI call at all)
 *   none                   → one AI cover driven by the title + card promise
 *   standard mode (default)→ exactly one thumbnail, no judge call (V1 §10, §15, §27)
 *   high mode (opt-in)     → 2–3 free variants of that one image + one vision judge call
 *
 * App-made text is never the whole title (V1 §9): a short phrase, baked only where the no-overlay flag
 * survives to publish. An engine that draws Korean itself lays out the whole title as a poster. Every side effect is injected. Optional steps never destroy a result: a failed variant,
 * card or judge keeps the plain first image — the same image the app produced before this module.
 */
import type { GeneratedImage, ImageRequestItem } from '../types.js';
import type { ComposeResult } from './thumbnailComposer.js';
import type { ThumbnailJudgeCandidate, ThumbnailJudgeContext, ThumbnailJudgeVerdict } from './thumbnailJudge.js';
import type { ArticleVisualKind } from './sectionRolePlanner.js';
import { allowsReactionCut, chooseThumbnailDirection, coverDirectionLines, posterCoverLines, stockCoverLines, type ThumbnailDirection } from './thumbnailStrategy.js';
import { decidePosterTitleText, decideThumbnailText, type ThumbnailTextDecision, type ThumbnailTextMode } from './thumbnailText.js';

export type CandidateKind =
  | 'ai-full' | 'ai-tight' | 'ai-hook'
  | 'real-square' | 'real-tight' | 'real-hook' | 'real-pair' | 'real-pair-hook';

export interface CandidateFile {
  readonly kind: CandidateKind;
  readonly filePath: string;
  readonly label: string;
  readonly bakedText: boolean;
  readonly real: boolean;
}

export interface ThumbnailDirectorInput {
  readonly title: string;
  readonly cardPromise: string;
  /** The thumbnail item exactly as the caller sent it. */
  readonly item: ImageRequestItem;
  readonly textMode: ThumbnailTextMode;
  readonly qualityMode: 'standard' | 'high';
  readonly kind: ArticleVisualKind;
  /** Short text may be baked in (only where the no-overlay flag survives to publish). */
  readonly allowBakedText: boolean;
  /** The caller's prompt is the user's own (regeneration or saved manual prompt): keep it. */
  readonly keepPrompt?: boolean;
  /** The engine draws Korean copy itself (koreanTextEngines: nano-banana-2/pro, flow, GPT Image, dropshot). */
  readonly engineDrawsText: boolean;
  /** Composable real photos (realAssetResolver), existing local files. */
  readonly realImages: readonly string[];
  /** Directory for real-photo composites (AI variants go next to the AI base file). */
  readonly realWorkDir: string;
  /** [2026-10-20] 'stock' = Orbit cover lines (default from config); 'editorial' / undefined = 9~10월 cover lines. */
  readonly imageLook?: 'stock' | 'editorial';
}

export interface ThumbnailDirectorDeps {
  generateBase(item: ImageRequestItem): Promise<GeneratedImage | null>;
  composeSquare(input: string, output: string): Promise<ComposeResult>;
  composeTight(input: string, output: string): Promise<ComposeResult>;
  composeHook(input: string, output: string, hook: { main: string }): Promise<ComposeResult>;
  /** Two photos side by side; with `hook`, the copy sits in its own band below the photos. */
  composePair(left: string, right: string, output: string, hook?: { main: string }): Promise<ComposeResult>;
  toJudgeImage(filePath: string): Promise<{ base64: string }>;
  judge(
    images: ReadonlyArray<{ base64: string }>,
    ctx: ThumbnailJudgeContext,
    candidates: readonly ThumbnailJudgeCandidate[],
  ): Promise<ThumbnailJudgeVerdict>;
  isLocalFile(filePath: string | undefined): boolean;
  log(message: string): void;
  isCancelled?(): boolean;
  /** Removes composed candidate files that were not chosen (never the AI base image). */
  discard?(filePaths: readonly string[]): Promise<void>;
}

export interface ThumbnailDirectorResult {
  /** The AI base image, or null when real photos were used. */
  readonly base: GeneratedImage | null;
  readonly winner: CandidateFile;
  readonly candidates: readonly CandidateFile[];
  readonly verdict: ThumbnailJudgeVerdict | null;
  readonly direction: ThumbnailDirection;
  readonly text: ThumbnailTextDecision;
  /** The engine drew the decided copy itself (koreanTextEngines): the app adds no card and no overlay. */
  readonly engineDrewText: boolean;
}

const LOG = '[ThumbnailDirector]';

function isSlotName(heading: string): boolean {
  return /썸네일|thumbnail/iu.test(heading);
}

/** The cover item: title and card promise drive the brief instead of the slot name "🖼️ 썸네일". */
export function buildCoverItem(
  input: ThumbnailDirectorInput,
  direction: ThumbnailDirection,
  titleBandPlanned = false,
  poster = false,
): ImageRequestItem {
  const heading = String(input.item.heading || '');
  const slot = isSlotName(heading) || !heading.trim();
  // The slot-name translation ("🖼️ 썸네일" → prompt) carries no meaning; the brief anchors do. A prompt
  // the user wrote or regenerated with is theirs and always wins (V1 §16).
  const replacePrompt = slot && input.keepPrompt !== true;
  return {
    ...input.item,
    heading: slot ? input.title : heading,
    prompt: replacePrompt ? input.title : input.item.prompt,
    englishPrompt: replacePrompt ? '' : input.item.englishPrompt,
    isThumbnail: true,
    sectionContent: [input.cardPromise, input.item.sectionContent]
      .map((part) => String(part || '').trim())
      .filter(Boolean)
      .join(' / ')
      .slice(0, 900) || undefined,
    coverDirection: input.imageLook === 'stock'
      ? stockCoverLines({ cardPromise: input.cardPromise, reaction: allowsReactionCut(input.title, input.cardPromise) })
      : poster
        ? posterCoverLines(direction, { cardPromise: input.cardPromise })
        : coverDirectionLines(direction, { titleBandPlanned, cardPromise: input.cardPromise, reaction: allowsReactionCut(input.title, input.cardPromise) }),
    ...(input.imageLook ? { imageLook: input.imageLook } : {}),
  };
}

function variantPath(baseFile: string, suffix: string): string {
  const slash = Math.max(baseFile.lastIndexOf('/'), baseFile.lastIndexOf('\\'));
  const dir = slash >= 0 ? baseFile.slice(0, slash) : '.';
  const name = (slash >= 0 ? baseFile.slice(slash + 1) : baseFile).replace(/\.[a-z0-9]+$/iu, '');
  return `${dir}/thumb-candidates/${name}-${suffix}.png`;
}

async function tryCompose(deps: ThumbnailDirectorDeps, label: string, run: () => Promise<ComposeResult>): Promise<string | null> {
  try {
    return (await run()).filePath;
  } catch (error) {
    deps.log(`${LOG} ⚠️ '${label}' 합성 실패 — 건너뜀: ${(error as Error)?.message || error}`);
    return null;
  }
}

type Maker = () => Promise<CandidateFile | null>;

async function collect(makers: readonly Maker[], made: string[]): Promise<CandidateFile[]> {
  const out: CandidateFile[] = [];
  for (const make of makers) {
    const file = await make();
    if (file) { out.push(file); made.push(file.filePath); }
  }
  return out.slice(0, 3);
}

/**
 * [2026-10-08 사장님 "왜 자꾸 마음대로 다운로드되는건데?"] Every composed candidate used to stay in the save folder
 * (all makers run, three are kept, one is chosen). Only the winner — and the AI base image — remain.
 */
async function discardUnchosen(deps: ThumbnailDirectorDeps, made: readonly string[], keep: readonly string[]): Promise<void> {
  const losers = [...new Set(made)].filter((file) => file && !keep.includes(file));
  if (!losers.length || !deps.discard) return;
  try { await deps.discard(losers); } catch (error) { deps.log(`${LOG} ⚠️ 쓰지 않은 후보 정리 실패(무시): ${(error as Error)?.message || error}`); }
}

/**
 * Two photos side by side when the story is about a pair (issue/celebrity: the person + the
 * counterpart, V1 §6) or the title compares two things. Otherwise one photo reads better small.
 */
function prefersPair(input: ThumbnailDirectorInput, direction: ThumbnailDirection): boolean {
  return input.realImages.length >= 2 && (input.kind === 'issue' || direction === 'comparison');
}

function realMakers(
  input: ThumbnailDirectorInput,
  bake: { main: string } | null,
  deps: ThumbnailDirectorDeps,
  direction: ThumbnailDirection,
): Maker[] {
  const [first, second] = input.realImages;
  const stamp = `${Date.now()}`;
  const at = (suffix: string) => `${input.realWorkDir}/real-${stamp}-${suffix}.png`;
  const make = (kind: CandidateKind, label: string, bakedText: boolean, run: () => Promise<ComposeResult>): Maker =>
    async () => {
      const filePath = await tryCompose(deps, label, run);
      return filePath ? { kind, filePath, label, bakedText, real: true } : null;
    };
  const pairFirst = prefersPair(input, direction);
  const pair = pairFirst ? make('real-pair', '실제 사진 2장', false, () => deps.composePair(first, second, at('pair'))) : null;
  const pairCard = pairFirst && bake
    ? make('real-pair-hook', '실제 사진 2장 + 짧은 문구', true, () => deps.composePair(first, second, at('pair-text'), bake))
    : null;
  const card = bake ? make('real-hook', '실제 사진 + 짧은 문구', true, () => deps.composeHook(first, at('text'), bake)) : null;
  const square = make('real-square', '실제 사진', false, () => deps.composeSquare(first, at('square')));
  // When the first photo cannot be used, the second one still makes a real-photo thumbnail.
  const secondCard = second && bake
    ? make('real-hook', '다른 실제 사진 + 짧은 문구', true, () => deps.composeHook(second, at('text2'), bake))
    : null;
  const other = second ? make('real-square', '다른 실제 사진', false, () => deps.composeSquare(second, at('square2'))) : null;
  if (input.qualityMode !== 'high') {
    // Standard mode uses the first that succeeds; the single-photo makers are the fallback.
    return [pairCard ?? pair, card, square, secondCard, other].filter(Boolean) as Maker[];
  }
  const tight = make('real-tight', '실제 사진(가까이)', false, () => deps.composeTight(first, at('tight')));
  if (pairFirst) return [pairCard ?? pair, square, card ?? tight, other].filter(Boolean) as Maker[];
  return [square, card ?? tight, other, secondCard].filter(Boolean) as Maker[];
}

async function pick(
  candidates: readonly CandidateFile[],
  input: ThumbnailDirectorInput,
  titleBandPlanned: boolean,
  deps: ThumbnailDirectorDeps,
): Promise<{ winner: CandidateFile; verdict: ThumbnailJudgeVerdict | null }> {
  if (input.qualityMode !== 'high' || candidates.length < 2 || deps.isCancelled?.()) {
    return { winner: candidates[0], verdict: null };
  }
  try {
    const images = await Promise.all(candidates.map((c) => deps.toJudgeImage(c.filePath)));
    const verdict = await deps.judge(
      images,
      { title: input.title, cardPromise: input.cardPromise || input.title, titleBandPlanned },
      candidates.map((c) => ({ label: c.label, hasBakedText: c.bakedText })),
    );
    return { winner: candidates[verdict.pickIndex] ?? candidates[0], verdict };
  } catch (error) {
    deps.log(`${LOG} ⚠️ 심사 준비 실패 — 1번 유지: ${(error as Error)?.message || error}`);
    return { winner: candidates[0], verdict: null };
  }
}

/**
 * Returns null only when the AI base itself could not be produced — the caller then reports the
 * failure exactly as before. Every later step degrades to "keep the plain image".
 */
export async function runThumbnailDirector(
  input: ThumbnailDirectorInput,
  deps: ThumbnailDirectorDeps,
): Promise<ThumbnailDirectorResult | null> {
  const direction = chooseThumbnailDirection(input.title, input.cardPromise);
  const realFirst = input.realImages.length > 0;
  const text = decideThumbnailText({
    mode: input.textMode, title: input.title, cardPromise: input.cardPromise, realPhotoCover: realFirst, kind: input.kind,
  });
  // A real photo gets its copy from the app (no engine is involved): the short phrase.
  const bake = input.allowBakedText && text.include && text.text ? { main: text.text } : null;
  // [2026-09-23 사장님] An engine that draws Korean well draws the copy itself on the AI cover: no app card,
  //   no app overlay on top (image/director/koreanTextEngines).
  // [2026-10-08 사장님] …and it draws the whole title as a poster, not the 16-character cut.
  const poster = input.engineDrawsText
    ? decidePosterTitleText({ mode: input.textMode, title: input.title, cardPromise: input.cardPromise, kind: input.kind })
    : null;
  const engineDrew = Boolean(poster?.include && poster.text);
  const aiText = engineDrew && poster ? poster : text;
  const aiBake = engineDrew ? null : bake;
  // Where text cannot be baked, the legacy overlays add it later (short text) — tell the brief/judge.
  const titleBandPlanned = !engineDrew && !input.allowBakedText && text.include;
  deps.log(`${LOG} 🧭 방향=${direction} · 모드=${input.qualityMode} · 문구=${aiText.include ? `"${aiText.text}"` : '없음'}(${aiText.reason})${engineDrew ? (realFirst ? ' · AI로 갈 때만 제목 포스터(실제 사진 합성은 짧은 문구)' : ' · 엔진이 제목 전체를 포스터로 그림') : ''} · 실제 사진 ${input.realImages.length}장${prefersPair(input, direction) ? '(두 장 나란히)' : ''}`);

  const made: string[] = [];
  if (realFirst) {
    const real = await collect(realMakers(input, bake, deps, direction), made);
    if (real.length > 0) {
      const { winner, verdict } = await pick(real, input, titleBandPlanned, deps);
      await discardUnchosen(deps, made, [winner.filePath]);
      return { base: null, winner, candidates: real, verdict, direction, text, engineDrewText: false };
    }
    deps.log(`${LOG} ⚠️ 실제 사진 합성이 모두 실패 — AI 썸네일로 진행`);
  }

  const cover = buildCoverItem(input, direction, titleBandPlanned, engineDrew);
  // A text-drawing engine gets the whole title as a poster or, with no copy, a text-free brief;
  // `allowText` follows the director's decision, not the caller's checkbox (V1 §9).
  const drawn: ImageRequestItem = input.engineDrawsText
    ? { ...cover, allowText: engineDrew, thumbnailText: engineDrew ? String(aiText.text) : undefined, coverStyle: engineDrew ? 'poster' : 'photo' }
    : { ...cover, coverStyle: 'photo' };
  const base = await deps.generateBase(drawn);
  if (!base) return null;
  const full: CandidateFile = { kind: 'ai-full', filePath: String(base.filePath || ''), label: 'AI 장면', bakedText: false, real: false };
  // An engine that drew its own text must not be cropped or overprinted.
  if (!deps.isLocalFile(base.filePath) || engineDrew || deps.isCancelled?.()) {
    return { base, winner: full, candidates: [full], verdict: null, direction, text: aiText, engineDrewText: engineDrew };
  }
  const cardMaker: Maker | null = aiBake
    ? async () => {
      const filePath = await tryCompose(deps, '짧은 문구 카드', () => deps.composeHook(full.filePath, variantPath(full.filePath, 'text'), aiBake));
      return filePath ? { kind: 'ai-hook', filePath, label: '짧은 문구 카드', bakedText: true, real: false } : null;
    }
    : null;
  const tightMaker: Maker = async () => {
    const filePath = await tryCompose(deps, 'AI 장면(가까이)', () => deps.composeTight(full.filePath, variantPath(full.filePath, 'tight')));
    return filePath ? { kind: 'ai-tight', filePath, label: 'AI 장면(가까이)', bakedText: false, real: false } : null;
  };
  const makers: Maker[] = input.qualityMode === 'high'
    ? [async () => full, ...(cardMaker ? [cardMaker] : []), tightMaker]
    : [...(cardMaker ? [cardMaker] : []), async () => full];
  const candidates = await collect(makers, made);
  const { winner, verdict } = await pick(candidates, input, titleBandPlanned, deps);
  await discardUnchosen(deps, made, [winner.filePath, full.filePath]);
  return { base, winner, candidates, verdict, direction, text, engineDrewText: false };
}
