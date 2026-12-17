// src/crawler/issueHarness/sources/youtubeSceneMomentPick.ts
// Which moments of a clip show each heading's content. A person scrubs the timeline previews for the material
// scenes; here the clip's storyboard goes to the owner's picture-check subscription once, as numbered contact
// sheets, and comes back as storyboard cells per heading.
//
// 2026-12-02 실측 on the owner's 대학로 post: capturing at even intervals gave 7 scenes, 5 of them studio talk that
// the picture check rejected as unrelated. Shown the 112-cell storyboard of the same clip once (9 s), the
// subscription named material scenes for 6 of 6 headings. Any failure returns null and the caller keeps the grid.

import { buildContactSheets } from './youtubeSceneContact.js';
import type { YoutubeSearchVideo } from './youtubeSceneSearch.js';
import { fetchStoryboardCells, type StoryCell } from './youtubeSceneStoryboard.js';
import type { IssueVisionRoute } from '../visionRoute.js';

export type { StoryCell } from './youtubeSceneStoryboard.js';

/** One heading of the post and the query the collector searches it with. */
export interface SceneHeading {
  readonly heading: string;
  readonly query: string;
  readonly body?: string;
  /** [2026-12-16] The one scene this heading's paragraph needs (plan); absent → the prompt is the one asked before. */
  readonly sceneNeed?: string;
  /** [2026-12-17] This heading's own subject when it is about another one than the post's (plan sectionSubject); absent → the post's subject. */
  readonly subject?: string;
}

export interface MomentPickInput {
  readonly video: YoutubeSearchVideo;
  readonly headings: readonly SceneHeading[];
  readonly subject?: string;
  readonly programName?: string;
  readonly signal?: AbortSignal;
}

export interface MomentPickDeps {
  fetchCells(videoId: string, durationSec: number | null, signal?: AbortSignal): Promise<StoryCell[] | null>;
  /** One picture-check call: the contact sheets (JPEG base64) and the prompt → the model's raw answer. */
  judge(images: ReadonlyArray<{ base64: string }>, prompt: string): Promise<string>;
}

/** Three contact sheets at most; a longer storyboard is thinned evenly. */
const MAX_SHOWN_CELLS = 168;
const PICKS_PER_HEADING = 3;
/** The subscription answered in 9 s when measured; a stuck call must not hold the collection. */
const DEFAULT_TIMEOUT_MS = 120_000;
const HEAD_SKIP_SEC = 5;
const TAIL_SKIP_SEC = 10;
const BODY_CHARS = 120;

export function buildMomentPickPrompt(input: Omit<MomentPickInput, 'signal'>): string {
  const about = [input.subject && `주제: ${input.subject}`, input.programName && `프로그램: ${input.programName}`].filter(Boolean).join(' · ');
  const list = input.headings.map((h, i) => {
    const body = String(h.body || '').replace(/\s+/g, ' ').trim().slice(0, BODY_CHARS);
    const scene = String(h.sceneNeed || '').replace(/\s+/g, ' ').trim();
    return `${i + 1}. ${h.heading}${body ? ` — ${body}` : ''}${scene ? ` (찾는 장면: ${scene})` : ''}`;
  }).join('\n') + (input.headings.some((h) => String(h.sceneNeed || '').trim())
    ? '\n괄호 안에 「찾는 장면」이 적힌 소제목은 그 장면이 실제로 보이는 칸을 가장 먼저 고르고, 그런 칸이 없으면 위 기준대로 고르세요.' : '');
  return `아래 그림은 방송 영상 한 편("${input.video.title}")을 시간 순서대로 찍은 작은 장면들입니다.
각 칸 왼쪽 위 노란 숫자가 장면 번호입니다.${about ? `\n${about}` : ''}
블로그 글의 소제목마다, 그 소제목 내용이 화면에 직접 보이는 장면 번호를 최대 ${PICKS_PER_HEADING}개 고르세요.
- 고를 것: 그 소제목이 말하는 사람 · 현장 · 자료 화면 · 문서 · 그래픽 · 재현 장면이 직접 보이는 장면
- 고르지 말 것: 진행자나 출연자가 스튜디오에서 이야기만 하는 장면(그 사람이 소제목의 주인공일 때는 골라도 됨),
  검은 화면, 광고, 다른 사건 장면
- 맞는 장면이 없으면 빈 배열
소제목:
${list}

JSON 만 출력: {"1":[번호,...],"2":[...]}`;
}

/** Pure: storyboard cell numbers (1-based) per heading, at most three each; null when the answer holds no JSON object. */
export function parseMomentPicks(text: string, headingCount: number, cellCount: number): number[][] | null {
  const cleaned = String(text || '').replace(/```(?:json)?/gi, '');
  const match = /\{[\s\S]*\}/.exec(cleaned);
  if (!match) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  return Array.from({ length: headingCount }, (_, i) => {
    const raw = record[String(i + 1)];
    if (!Array.isArray(raw)) return [];
    const numbers = raw.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= cellCount);
    return [...new Set(numbers)].slice(0, PICKS_PER_HEADING);
  });
}

function spreadEvenly(cells: readonly StoryCell[], max: number): StoryCell[] {
  if (cells.length <= max) return [...cells];
  return Array.from({ length: max }, (_, i) => cells[Math.floor((i * cells.length) / max)]);
}

/** Resolves null when the work is slower than the limit or the run is cancelled. */
function within<T>(work: Promise<T>, ms: number, signal?: AbortSignal): Promise<T | null> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { resolve(null); return; }
    const finish = (value: T | null): void => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve(value); };
    const onAbort = (): void => finish(null);
    const timer = setTimeout(() => finish(null), ms);
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then(finish, (error) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); reject(error); });
  });
}

/** Seconds to capture per heading (in the model's order), or null when nothing could be asked or read. Never throws. */
export async function pickSceneMoments(
  input: MomentPickInput, deps: MomentPickDeps, timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<number[][] | null> {
  if (input.headings.length === 0) return null;
  try {
    const all = await deps.fetchCells(input.video.videoId, input.video.durationSec, input.signal);
    if (!all || all.length === 0 || input.signal?.aborted) return null;
    const shown = spreadEvenly(all, MAX_SHOWN_CELLS);
    const sheets = await buildContactSheets(shown.map((cell) => cell.buffer));
    const images = sheets.map((sheet) => ({ base64: sheet.toString('base64') }));
    const answer = await within(deps.judge(images, buildMomentPickPrompt(input)), timeoutMs, input.signal);
    if (answer === null) return null;
    const picks = parseMomentPicks(answer, input.headings.length, shown.length);
    if (!picks) return null;
    const last = input.video.durationSec ? input.video.durationSec - TAIL_SKIP_SEC : Number.POSITIVE_INFINITY;
    return picks.map((numbers) => numbers
      .map((n) => shown[n - 1].second)
      .filter((second) => second >= HEAD_SKIP_SEC && second <= last));
  } catch {
    return null;
  }
}

/** The real storyboard reader and the owner's picture-check route (the caller only passes a subscription route). */
export function defaultMomentPickDeps(route: IssueVisionRoute): MomentPickDeps {
  return {
    fetchCells: (videoId, durationSec, signal) => fetchStoryboardCells(videoId, durationSec, signal),
    async judge(images, prompt) {
      const { judgeImagesWithRoute } = await import('../visionJudges.js');
      return judgeImagesWithRoute(images, prompt, route);
    },
  };
}
