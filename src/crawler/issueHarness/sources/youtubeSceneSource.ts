// src/crawler/issueHarness/sources/youtubeSceneSource.ts
// "youtube-scene" photo source (2026-11-29 사장님: "유튜브나 공식 사이트 등에서 자동으로 캡처해 와야지").
// For one heading query: search YouTube → keep only broadcasters' own clips about the subject → open each moment
// in a fresh headless page, screenshot the video frame (subtitles burned in, like a broadcast capture) → drop ads,
// blank frames and near-duplicates → candidates with the watch address (&t=) and "사진 : 방송사 프로그램".
// One source object lives for one collection run, so the capture budget covers the whole post.

import { hammingDistance } from '../candidateFetcher.js';
import { saveSceneCapture, sceneWatchUrl, YOUTUBE_SCENE_SOURCE, pruneOldSceneCaptures } from '../sceneCaptureFiles.js';
import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';
import { isBlankFrame, measureFrame, type MeasuredFrame } from './youtubeSceneFrame.js';
import { buildSceneCredit } from './youtubeSceneOfficial.js';
import { pickSceneVideos, sceneMomentsAt } from './youtubeScenePick.js';
import { searchYoutubeVideos, type YoutubeSearchVideo } from './youtubeSceneSearch.js';
import type { SceneBrowser } from './youtubeSceneCapture.js';

const LOG = '[IssueSource:youtube-scene]';
/** Whole post: at most 12 capture attempts and 3 minutes of capturing. */
const DEFAULT_MAX_SHOTS = 12;
const DEFAULT_MAX_MS = 180_000;
const VIDEOS_PER_HEADING = 2;
const SAME_SCENE_BITS = 8;

export interface SceneSourceDeps {
  search(query: string, signal?: AbortSignal): Promise<YoutubeSearchVideo[]>;
  openBrowser(): Promise<SceneBrowser>;
  measure(buffer: Buffer): Promise<MeasuredFrame>;
  /** Stores a capture and returns its address. */
  save(buffer: Buffer, videoId: string, second: number): Promise<string>;
  /** Diagnostic log (app log file), not the owner's progress log. */
  log(message: string): void;
  now(): number;
}

export interface SceneSourceOptions {
  mainSubject?: string;
  programName?: string;
  signal?: AbortSignal;
  /** One short line per heading for the owner's progress log. */
  notify?: (message: string) => void;
  maxShots?: number;
  maxMs?: number;
  deps?: Partial<SceneSourceDeps>;
}

function defaultDeps(): SceneSourceDeps {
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
  };
}

interface PlannedShot { video: YoutubeSearchVideo; second: number }
interface Tally { tried: number; kept: number; ad: number; blank: number; duplicate: number; failed: number }

export function createYoutubeSceneSource(options: SceneSourceOptions = {}): IssueSourceAdapter {
  const deps: SceneSourceDeps = { ...defaultDeps(), ...(options.deps || {}) };
  const maxShots = options.maxShots ?? DEFAULT_MAX_SHOTS;
  const maxMs = options.maxMs ?? DEFAULT_MAX_MS;
  const gridNext = new Map<string, number>();
  const keptHashes: bigint[] = [];
  let shotsTaken = 0;
  let startedAt: number | null = null;
  let pruned = false;
  let programClips: YoutubeSearchVideo[] | null = null;

  const aborted = (): boolean => options.signal?.aborted === true;
  const budgetLeft = (): boolean => shotsTaken < maxShots && (startedAt === null || deps.now() - startedAt < maxMs);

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

  /** Round-robin over the picked clips, each continuing its own moment grid (no moment is used twice). */
  function planShots(videos: YoutubeSearchVideo[], want: number): PlannedShot[] {
    const plan: PlannedShot[] = [];
    let open = [...videos];
    while (plan.length < want && open.length > 0) {
      const next: YoutubeSearchVideo[] = [];
      for (const video of open) {
        if (plan.length >= want) break;
        const index = gridNext.get(video.videoId) ?? 0;
        const [second] = sceneMomentsAt(video.durationSec ?? 0, index, 1);
        if (second === undefined) continue;
        gridNext.set(video.videoId, index + 1);
        plan.push({ video, second });
        next.push(video);
      }
      open = next;
    }
    return plan;
  }

  async function shoot(browser: SceneBrowser, shot: PlannedShot, query: string, tally: Tally): Promise<IssueCandidateImage | null> {
    startedAt ??= deps.now();
    shotsTaken += 1;
    tally.tried += 1;
    const result = await browser.capture(shot.video.videoId, shot.second, shot.video.durationSec, options.signal);
    if (result.status === 'ad') { tally.ad += 1; return null; }
    if (result.status !== 'ok' || !result.buffer) { tally.failed += 1; return null; }
    const measured = await deps.measure(result.buffer);
    if (isBlankFrame(measured)) { tally.blank += 1; return null; }
    if (keptHashes.some((hash) => hammingDistance(hash, measured.dhash) <= SAME_SCENE_BITS)) { tally.duplicate += 1; return null; }
    const url = await deps.save(result.buffer, shot.video.videoId, shot.second);
    keptHashes.push(measured.dhash);
    tally.kept += 1;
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

  async function search(query: string, maxImages: number): Promise<IssueCandidateImage[]> {
    const trimmed = String(query || '').trim();
    if (!trimmed || maxImages <= 0 || aborted() || !budgetLeft()) return [];
    let videos: YoutubeSearchVideo[];
    try {
      const own = await deps.search(trimmed, options.signal);
      const seen = new Set(own.map((video) => video.videoId));
      const extra = (await searchProgramClips()).filter((video) => !seen.has(video.videoId));
      videos = pickSceneVideos([...own, ...extra], {
        subject: options.mainSubject, query: trimmed, limit: VIDEOS_PER_HEADING,
      });
    } catch (error) {
      deps.log(`${LOG} 검색 실패 "${trimmed}": ${(error as Error).message}`);
      return [];
    }
    const plan = planShots(videos, maxImages);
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
    let browser: SceneBrowser;
    try {
      browser = await deps.openBrowser();
    } catch (error) {
      deps.log(`${LOG} 브라우저 시작 실패: ${(error as Error).message}`);
      return [];
    }
    const tally: Tally = { tried: 0, kept: 0, ad: 0, blank: 0, duplicate: 0, failed: 0 };
    const found: IssueCandidateImage[] = [];
    try {
      for (const shot of plan) {
        if (aborted() || !budgetLeft()) break;
        const candidate = await shoot(browser, shot, trimmed, tally).catch((error: Error) => {
          tally.failed += 1;
          deps.log(`${LOG} 캡처 실패 ${shot.video.videoId}@${shot.second}s: ${error.message}`);
          return null;
        });
        if (candidate) found.push(candidate);
      }
    } finally {
      await browser.close().catch(() => undefined);
    }
    if (aborted()) return [];
    const line = `🎬 방송 장면 캡처 "${trimmed}": ${tally.tried}장 시도 → ${tally.kept}장 사용`
      + ` (광고 ${tally.ad} · 빈 화면 ${tally.blank} · 중복 ${tally.duplicate} · 실패 ${tally.failed})`;
    deps.log(`${LOG} ${line}`);
    try { options.notify?.(line); } catch { /* display only */ }
    return found;
  }

  return { name: YOUTUBE_SCENE_SOURCE, search };
}
