// src/crawler/issueHarness/sources/youtubeSceneSource.ts
// "youtube-scene" photo source (2026-11-29 사장님: "유튜브나 공식 사이트 등에서 자동으로 캡처해 와야지").
// For one heading query: search YouTube → keep only broadcasters' own clips about the subject → open each moment
// in a headless page, screenshot the video frame (subtitles burned in, like a broadcast capture) → drop ads,
// blank frames and near-duplicates → candidates with the watch address (&t=) and "사진 : 방송사 프로그램".
// One source object lives for one collection run, so the capture budget covers the whole post.
//
// [2026-12-02] Measured on the owner's 대학로 post:
//   - One browser now serves the whole run (closed when the budget is spent and by dispose() at the end of the run).
//     A fresh browser per three moments lost 3 of 9 shots to ads; one kept browser lost 0 of 9.
//   - With the headings known and a subscription picture check, each clip's storyboard is shown once to pick the
//     moments where the heading's content is on screen (youtubeSceneMomentPick). Even-grid moments were 5 of 7 studio.

import { hammingDistance } from '../candidateFetcher.js';
import { saveSceneCapture, sceneWatchUrl, YOUTUBE_SCENE_SOURCE, pruneOldSceneCaptures } from '../sceneCaptureFiles.js';
import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';
import type { IssueVisionRoute } from '../visionRoute.js';
import { isBlankFrame, measureFrame, type MeasuredFrame } from './youtubeSceneFrame.js';
import { defaultMomentPickDeps, pickSceneMoments, type SceneHeading } from './youtubeSceneMomentPick.js';
import { buildSceneCredit } from './youtubeSceneOfficial.js';
import { pickSceneVideos } from './youtubeScenePick.js';
import { createShotPlanner, type PlannedShot } from './youtubeScenePlan.js';
import { searchYoutubeVideos, type YoutubeSearchVideo } from './youtubeSceneSearch.js';
import type { SceneBrowser } from './youtubeSceneCapture.js';

const LOG = '[IssueSource:youtube-scene]';
/** Whole post: at most 12 capture attempts and 3 minutes of capturing. */
const DEFAULT_MAX_SHOTS = 12;
const DEFAULT_MAX_MS = 180_000;
const VIDEOS_PER_HEADING = 2;
const SAME_SCENE_BITS = 8;
/** Whole post: at most two storyboard picture checks (each one subscription call). */
const MAX_PICK_CALLS = 2;

export interface SceneSourceDeps {
  search(query: string, signal?: AbortSignal): Promise<YoutubeSearchVideo[]>;
  openBrowser(): Promise<SceneBrowser>;
  measure(buffer: Buffer): Promise<MeasuredFrame>;
  /** Stores a capture and returns its address. */
  save(buffer: Buffer, videoId: string, second: number): Promise<string>;
  /** Diagnostic log (app log file), not the owner's progress log. */
  log(message: string): void;
  now(): number;
  /** Seconds to capture per heading (same order as the headings) from the clip's storyboard; null = keep the grid. */
  pickMoments(video: YoutubeSearchVideo, headings: readonly SceneHeading[], signal?: AbortSignal): Promise<number[][] | null>;
}

export interface SceneSourceOptions {
  mainSubject?: string;
  programName?: string;
  /** Every heading of the post with its search query: lets one storyboard check serve all headings. */
  headings?: readonly SceneHeading[];
  /** The owner's picture-check route. The storyboard check runs only on a subscription route (no API charge). */
  visionRoute?: IssueVisionRoute | null;
  signal?: AbortSignal;
  /** One short line per heading for the owner's progress log. */
  notify?: (message: string) => void;
  maxShots?: number;
  maxMs?: number;
  deps?: Partial<SceneSourceDeps>;
}

function defaultDeps(options: SceneSourceOptions): SceneSourceDeps {
  return {
    search: searchYoutubeVideos,
    async openBrowser() {
      const { openSceneBrowser } = await import('./youtubeSceneCapture.js');
      return openSceneBrowser();
    },
    measure: measureFrame,
    save: (buffer, videoId, second) => saveSceneCapture(buffer, videoId, second),
    log: (message) => {
      void import('../../../main/utils/logger.js').then(({ Logger }) => Logger.info(message), () => undefined);
    },
    now: () => Date.now(),
    pickMoments: async (video, headings, signal) => (options.visionRoute
      ? pickSceneMoments({ video, headings, subject: options.mainSubject, programName: options.programName, signal },
        defaultMomentPickDeps(options.visionRoute))
      : null),
  };
}

interface Tally { tried: number; kept: number; ad: number; blank: number; duplicate: number; failed: number; picked: number }

export function createYoutubeSceneSource(options: SceneSourceOptions = {}): IssueSourceAdapter {
  const deps: SceneSourceDeps = { ...defaultDeps(options), ...(options.deps || {}) };
  const maxShots = options.maxShots ?? DEFAULT_MAX_SHOTS;
  const maxMs = options.maxMs ?? DEFAULT_MAX_MS;
  const headings = options.headings ?? [];
  const canPick = headings.length > 0 && options.visionRoute?.free === true;
  const planner = createShotPlanner();
  const picks = new Map<string, Promise<number[][] | null>>();
  const keptHashes: bigint[] = [];
  let shotsTaken = 0;
  let startedAt: number | null = null;
  let pruned = false;
  let programClips: YoutubeSearchVideo[] | null = null;
  let browser: SceneBrowser | null = null;

  const aborted = (): boolean => options.signal?.aborted === true;
  const budgetLeft = (): boolean => shotsTaken < maxShots && (startedAt === null || deps.now() - startedAt < maxMs);

  async function closeBrowser(): Promise<void> {
    const open = browser;
    browser = null;
    if (open) await open.close().catch(() => undefined);
  }

  /**
   * [2026-12-02 v2.11.423] One extra search per post: "subject + program name". A heading's own long query rarely
   * brings up the episode (measured on the owner's 당신이 혹하는 사이 post: 0 of 6 headings), this one does.
   * A failed search means "no extra clips", never a failed heading.
   */
  async function searchProgramClips(): Promise<YoutubeSearchVideo[]> {
    if (programClips) return programClips;
    const subject = String(options.mainSubject || '').trim();
    const program = String(options.programName || '').trim();
    if (!subject || !program) return (programClips = []);
    try {
      programClips = await deps.search(`${subject} ${program}`, options.signal);
    } catch (error) {
      deps.log(`${LOG} 프로그램 검색 실패 "${subject} ${program}": ${(error as Error).message}`);
      programClips = [];
    }
    return programClips;
  }

  /** One storyboard check per clip (at most MAX_PICK_CALLS per post); a failure is "no picks", never an error. */
  async function picksFor(videos: readonly YoutubeSearchVideo[], headingIndex: number): Promise<Map<string, number[]>> {
    const found = new Map<string, number[]>();
    if (!canPick || headingIndex < 0) return found;
    for (const video of videos) {
      if (!picks.has(video.videoId) && picks.size < MAX_PICK_CALLS) {
        const started = deps.now();
        picks.set(video.videoId, deps.pickMoments(video, headings, options.signal).then((result) => {
          const named = result ? result.filter((list) => list.length > 0).length : 0;
          deps.log(`${LOG} 미리보기 장면 고르기 ${video.videoId}: ${result ? `소제목 ${named}/${headings.length}개에 장면 지정` : '실패 → 일정 간격'}`
            + ` (${Math.round((deps.now() - started) / 1000)}초)`);
          return result;
        }, () => null));
      }
      const result = await picks.get(video.videoId);
      if (result?.[headingIndex]) found.set(video.videoId, result[headingIndex]);
    }
    return found;
  }

  async function shoot(open: SceneBrowser, shot: PlannedShot, query: string, tally: Tally): Promise<IssueCandidateImage | null> {
    startedAt ??= deps.now();
    shotsTaken += 1;
    tally.tried += 1;
    const result = await open.capture(shot.video.videoId, shot.second, shot.video.durationSec, options.signal);
    if (result.status === 'ad') { tally.ad += 1; return null; }
    if (result.status !== 'ok' || !result.buffer) { tally.failed += 1; return null; }
    const measured = await deps.measure(result.buffer);
    if (isBlankFrame(measured)) { tally.blank += 1; return null; }
    if (keptHashes.some((hash) => hammingDistance(hash, measured.dhash) <= SAME_SCENE_BITS)) { tally.duplicate += 1; return null; }
    const url = await deps.save(result.buffer, shot.video.videoId, shot.second);
    keptHashes.push(measured.dhash);
    tally.kept += 1;
    if (shot.picked) tally.picked += 1;
    return {
      url,
      sourceName: YOUTUBE_SCENE_SOURCE,
      query,
      width: measured.width,
      height: measured.height,
      caption: `${shot.video.title} · ${shot.video.channelName}`,
      pageUrl: sceneWatchUrl(shot.video.videoId, shot.second),
      credit: buildSceneCredit(shot.video, options.programName),
    };
  }

  async function capturePlan(plan: readonly PlannedShot[], query: string, tally: Tally): Promise<IssueCandidateImage[]> {
    const found: IssueCandidateImage[] = [];
    for (const shot of plan) {
      if (aborted() || !budgetLeft()) break;
      try {
        browser ??= await deps.openBrowser();
        const candidate = await shoot(browser, shot, query, tally);
        if (candidate) found.push(candidate);
      } catch (error) {
        // A browser that cannot start or has died: give up this heading; the next heading starts a new one.
        tally.failed += 1;
        deps.log(`${LOG} 캡처 실패 ${shot.video.videoId}@${shot.second}s: ${(error as Error).message}`);
        await closeBrowser();
        break;
      }
    }
    if (aborted() || !budgetLeft()) await closeBrowser();
    return found;
  }

  async function search(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    const trimmed = String(query || '').trim();
    if (!trimmed || maxImages <= 0 || aborted() || !budgetLeft()) return [];
    let videos: YoutubeSearchVideo[];
    try {
      const own = await deps.search(trimmed, options.signal);
      const seen = new Set(own.map((video) => video.videoId));
      const extra = (await searchProgramClips()).filter((video) => !seen.has(video.videoId));
      videos = pickSceneVideos([...own, ...extra], { subject: options.mainSubject, query: trimmed, limit: VIDEOS_PER_HEADING });
    } catch (error) {
      deps.log(`${LOG} 검색 실패 "${trimmed}": ${(error as Error).message}`);
      return [];
    }
    const picked = await picksFor(videos, headings.findIndex((h) => h.query.trim() === trimmed));
    const plan = planner.plan(videos, maxImages, (video) => picked.get(video.videoId));
    if (plan.length === 0) {
      deps.log(videos.length === 0
        ? `${LOG} "${trimmed}" — 방송사 공식 영상 없음, 캡처 안 함`
        : `${LOG} "${trimmed}" — 영상 ${videos.length}개의 뜰 순간을 다 썼음, 캡처 안 함`);
      return [];
    }
    if (!pruned && !options.deps?.save) {
      pruned = true;
      await pruneOldSceneCaptures().catch(() => 0);
    }
    const tally: Tally = { tried: 0, kept: 0, ad: 0, blank: 0, duplicate: 0, failed: 0, picked: 0 };
    const found = await capturePlan(plan, trimmed, tally);
    if (aborted()) return [];
    const line = `🎬 방송 장면 캡처 "${trimmed}": ${tally.tried}장 시도 → ${tally.kept}장 사용`
      + `${tally.picked > 0 ? `(미리보기로 고른 장면 ${tally.picked})` : ''}`
      + ` (광고 ${tally.ad} · 빈 화면 ${tally.blank} · 중복 ${tally.duplicate} · 실패 ${tally.failed})`;
    deps.log(`${LOG} ${line}`);
    try { options.notify?.(line); } catch { /* display only */ }
    return found;
  }

  return { name: YOUTUBE_SCENE_SOURCE, search, dispose: closeBrowser };
}
