// The browser, query cache, storyboard decisions and capture allowance belong to the whole post.

import { hammingDistance } from '../candidateFetcher.js';
import { saveSceneCapture, sceneWatchUrl, YOUTUBE_SCENE_SOURCE, pruneOldSceneCaptures } from '../sceneCaptureFiles.js';
import { announceScene, type SceneCaptureView } from '../sceneCaptureView.js';
import type { IssueCandidateImage, IssueSourceAdapter } from '../types.js';
import type { IssueVisionRoute } from '../visionRoute.js';
import { isBlankFrame, measureFrame, type MeasuredFrame } from './youtubeSceneFrame.js';
import { defaultMomentPickDeps, pickSceneMoments, type SceneHeading } from './youtubeSceneMomentPick.js';
import { timedSceneWindow } from './youtubeSceneDeadline.js';
import { createEpisodeSearch } from './youtubeSceneEpisode.js';
import { buildSceneCredit } from './youtubeSceneOfficial.js';
import { ownClipQuery } from './youtubeSceneOwnClip.js';
import { pickSceneVideos } from './youtubeScenePick.js';
import { createShotPlanner, shotAllowance, type PlannedShot } from './youtubeScenePlan.js';
import { searchYoutubeVideos, type YoutubeSearchVideo } from './youtubeSceneSearch.js';
import type { SceneBrowser } from './youtubeSceneCapture.js';

const LOG = '[IssueSource:youtube-scene]';
/** Whole post: at most 3 minutes of capturing (and shotAllowance attempts). */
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
  mainSubject?: string; programName?: string; entitySubject?: boolean; // [2026-12-17] entitySubject: the subject is not a person (stricter clip choice)
  allowTopical?: boolean; topicWords?: readonly string[]; postText?: string; // [2026-12-16] other channels' recent, widely watched clips matching the post (never for a private person)
  /** Every heading of the post with its search query: lets one storyboard check serve all headings. */
  headings?: readonly SceneHeading[];
  /** The owner's picture-check route. The storyboard check runs only on a subscription route (no API charge). */
  visionRoute?: IssueVisionRoute | null;
  signal?: AbortSignal;
  /** One short line per heading for the owner's progress log. */
  notify?: (message: string) => void;
  view?: SceneCaptureView; // [2026-12-16] what the owner watches: a visible capture window and every kept scene
  maxShots?: number;
  maxMs?: number;
  deps?: Partial<SceneSourceDeps>;
}

function defaultDeps(options: SceneSourceOptions): SceneSourceDeps {
  return {
    search: searchYoutubeVideos,
    async openBrowser() {
      const { openSceneBrowser } = await import('./youtubeSceneCapture.js');
      return openSceneBrowser({ notify: options.notify, ...options.view });
    },
    measure: measureFrame,
    save: (buffer, videoId, second) => saveSceneCapture(buffer, videoId, second),
    log: (message) => { void import('../../../main/utils/logger.js').then(({ Logger }) => Logger.info(message), () => undefined); },
    now: () => Date.now(),
    pickMoments: async (video, headings, signal) => (options.visionRoute
      ? pickSceneMoments({ video, headings, subject: options.mainSubject, programName: options.programName, signal },
        defaultMomentPickDeps(options.visionRoute))
      : null),
  };
}

interface Tally { tried: number; kept: number; ad: number; blank: number; duplicate: number; failed: number; picked: number }

interface YoutubeSceneSource extends IssueSourceAdapter { updateContext(options: SceneSourceOptions): void }
export interface YoutubeSceneSourceSession {
  get(options: SceneSourceOptions): IssueSourceAdapter;
  dispose(): Promise<void>;
}

/** Owned by the whole collection, including every repair pass. Harness calls only borrow it. */
export function createYoutubeSceneSourceSession(): YoutubeSceneSourceSession {
  let source: YoutubeSceneSource | undefined;
  let disposed = false;
  return {
    get(options) {
      if (disposed) throw new Error('YouTube scene collection session is closed.');
      if (source) source.updateContext(options); else source = createYoutubeSceneSource(options);
      return source;
    },
    async dispose() { if (!disposed) { disposed = true; await source?.dispose?.(); } },
  };
}

export function createYoutubeSceneSource(options: SceneSourceOptions = {}): YoutubeSceneSource {
  const deps: SceneSourceDeps = { ...defaultDeps(options), ...(options.deps || {}) };
  const episode = createEpisodeSearch(options);
  const allowance = shotAllowance(episode.cohort ? 0 : options.headings?.length ?? 0); // a cohort programme already shares its 12 evenly
  const maxShots = Math.max(0, Math.min(options.maxShots ?? allowance, allowance));
  const maxMs = Math.max(0, Math.min(options.maxMs ?? DEFAULT_MAX_MS, DEFAULT_MAX_MS));
  let headings: SceneHeading[] = [];
  const headingsByQuery = new Map<string, Set<number>>();
  const queryResults = new Map<string, Promise<YoutubeSearchVideo[]>>();
  const queryKey = (query: string) => String(query || '').trim().replace(/\s+/g, ' ');
  const searchedQueries = new Set<string>();
  const controller = new AbortController();
  const signalCleanup = new Map<AbortSignal, () => void>();
  let disposed = false;
  let searchQueue = Promise.resolve();
  const planner = createShotPlanner();
  const picks = new Map<string, Promise<number[][] | null>>();
  const keptHashes: bigint[] = [];
  let shotsTaken = 0;
  let activeMs = 0;
  let activeStartedAt: number | null = null;
  let pruned = false;
  let programClips: YoutubeSearchVideo[] | null = null;
  let browser: SceneBrowser | null = null;

  const aborted = (): boolean => disposed || controller.signal.aborted;
  const remainingMs = (): number => maxMs - activeMs - (activeStartedAt === null ? 0 : Math.max(0, deps.now() - activeStartedAt));
  const budgetLeft = (): boolean => shotsTaken < maxShots && remainingMs() > 0;

  function updateContext(next: SceneSourceOptions): void {
    if (next.signal && !signalCleanup.has(next.signal)) {
      const signal = next.signal; const cancel = () => { controller.abort(); void closeBrowser(); }; // a cancelled run closes its capture window at once
      signal.addEventListener('abort', cancel, { once: true });
      signalCleanup.set(signal, () => signal.removeEventListener('abort', cancel));
      if (signal.aborted) cancel();
    }
    for (const heading of next.headings || []) {
      let index = headings.findIndex(item => item.heading.trim() === heading.heading.trim());
      if (index < 0) { index = headings.length; headings = [...headings, { ...heading }]; }
      const key = queryKey(heading.query);
      headingsByQuery.set(key, new Set([...(headingsByQuery.get(key) || []), index]));
    }
  }
  updateContext(options);

  function searchVideos(query: string): Promise<YoutubeSearchVideo[]> {
    const key = queryKey(query);
    let result = queryResults.get(key);
    if (!result) { result = deps.search(key, controller.signal); queryResults.set(key, result); }
    return result;
  }

  async function closeBrowser(): Promise<void> {
    const open = browser;
    browser = null;
    if (open) await open.close();
  }

  /** Searches shared by all headings: the subject's own channel when the post tells of it, and the broader programme. */
  async function searchProgramClips(): Promise<YoutubeSearchVideo[]> {
    if (programClips) return programClips;
    const subject = String(options.mainSubject || '').trim();
    const program = String(options.programName || '').trim();
    const queries = [ownClipQuery(subject, options.postText), subject && program ? episode.query(`${subject} ${program}`) : ''].filter(Boolean);
    if (queries.length > 0 && (aborted() || !budgetLeft())) return [];
    const found = await Promise.all(queries.map((query) => searchVideos(query).catch((error) => {
      deps.log(`${LOG} 프로그램 검색 실패 "${query}": ${(error as Error).message}`);
      return [];
    })));
    programClips = [...new Map(found.flat().map((video) => [video.videoId, video])).values()];
    return programClips;
  }

  /** One storyboard check per clip (at most MAX_PICK_CALLS per post); a failure is "no picks", never an error. */
  async function picksFor(videos: readonly YoutubeSearchVideo[], headingIndex: number): Promise<Map<string, number[]>> {
    const found = new Map<string, number[]>();
    if (!headings.length || options.visionRoute?.free !== true || headingIndex < 0) return found;
    for (const video of videos) {
      if (aborted() || !budgetLeft()) break;
      if (!picks.has(video.videoId) && picks.size < MAX_PICK_CALLS) {
        const started = deps.now();
        picks.set(video.videoId, deps.pickMoments(video, headings, controller.signal).then((result) => {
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
    shotsTaken += 1;
    tally.tried += 1;
    const result = await open.capture(shot.video.videoId, shot.second, shot.video.durationSec, controller.signal);
    if (aborted()) return null;
    if (result.status === 'ad') { tally.ad += 1; return null; }
    if (result.status !== 'ok' || !result.buffer) { tally.failed += 1; return null; }
    const measured = await deps.measure(result.buffer);
    if (aborted()) return null;
    if (isBlankFrame(measured)) { tally.blank += 1; return null; }
    if (keptHashes.some((hash) => hammingDistance(hash, measured.dhash) <= SAME_SCENE_BITS)) { tally.duplicate += 1; return null; }
    const url = await deps.save(result.buffer, shot.video.videoId, shot.second);
    keptHashes.push(measured.dhash);
    tally.kept += 1;
    if (shot.picked) tally.picked += 1;
    return announceScene(options.view, result.buffer, {
      url,
      sourceName: YOUTUBE_SCENE_SOURCE,
      query,
      width: measured.width,
      height: measured.height,
      caption: `${shot.video.title} · ${shot.video.channelName}` + episode.evidence(shot.video),
      pageUrl: sceneWatchUrl(shot.video.videoId, shot.second),
      credit: buildSceneCredit(shot.video, options.programName),
      sceneOrigin: { videoId: shot.video.videoId, videoUrl: sceneWatchUrl(shot.video.videoId, shot.second),
        second: shot.second, channelName: shot.video.channelName, videoTitle: shot.video.title },
    });
  }

  async function capturePlan(plan: readonly PlannedShot[], query: string, tally: Tally): Promise<IssueCandidateImage[]> {
    const found: IssueCandidateImage[] = [];
    for (const shot of plan) {
      if (aborted() || !budgetLeft()) break;
      try {
        browser ??= await timedSceneWindow(() => deps.openBrowser(), remainingMs, controller.signal, deps.log);
        if (aborted() || !budgetLeft()) break;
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

  async function search(query: string, maxImages: number, context?: { heading?: string }): Promise<IssueCandidateImage[]> {
    const trimmed = queryKey(query);
    if (!trimmed || maxImages <= 0 || aborted() || !budgetLeft()) return [];
    const explicitHeading = queryKey(context?.heading || '');
    const queryMatches = [...(headingsByQuery.get(trimmed) || [])];
    if (!explicitHeading && queryMatches.length > 1) return [];
    const headingIndex = explicitHeading ? headings.findIndex(item => queryKey(item.heading) === explicitHeading) : queryMatches[0] ?? -1;
    if (explicitHeading && headingIndex < 0) return [];
    const attemptKey = JSON.stringify([explicitHeading || (headingIndex >= 0 ? queryKey(headings[headingIndex].heading) : ''), trimmed]);
    if (searchedQueries.has(attemptKey)) return [];
    searchedQueries.add(attemptKey);
    let videos: YoutubeSearchVideo[];
    try {
      const direct = await searchVideos(episode.query(trimmed));
      const seen = new Set(direct.map((video) => video.videoId));
      const shared = (await searchProgramClips()).filter((video) => !seen.has(video.videoId));
      const own = episode.pool(direct);
      const extra = episode.cohort ? episode.pool(shared).filter(v => !own.includes(v)) : shared;
      videos = pickSceneVideos([...own, ...extra], { subject: headings[headingIndex]?.subject || options.mainSubject, query: trimmed, limit: episode.cohort ? 12 : VIDEOS_PER_HEADING, allowTopical: options.allowTopical === true, topicWords: options.topicWords, postText: options.postText, entitySubject: options.entitySubject === true });
    } catch (error) {
      deps.log(`${LOG} 검색 실패 "${trimmed}": ${(error as Error).message}`);
      return [];
    }
    videos = episode.rank(videos, headings[headingIndex], headings[headingIndex]?.subject || options.mainSubject);
    const picked = await picksFor(videos, headingIndex);
    const want = episode.share(maxImages, maxShots - shotsTaken, headingIndex, headings.length);
    const plan = planner.plan(videos, want, (video) => picked.get(video.videoId));
    if (plan.length === 0) {
      const explicitlyRejected = videos.length > 0 && videos.every(video => picked.get(video.videoId)?.length === 0);
      deps.log(videos.length === 0
        ? `${LOG} "${trimmed}" — 방송사 공식 영상 없음, 캡처 안 함`
        : explicitlyRejected ? `${LOG} "${trimmed}" — 소제목에 맞는 미리보기 장면 없음, 캡처 안 함`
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

  return {
    name: YOUTUBE_SCENE_SOURCE, updateContext,
    canPrepareNext: () => !!browser && picks.size >= MAX_PICK_CALLS && !aborted() && budgetLeft(),
    search(query, maxImages, context) {
      const pending = searchQueue.then(async () => {
        // Login/model/other-source waits between repair calls do not spend this source's allowance.
        activeStartedAt = deps.now();
        try { return await search(query, maxImages, context); }
        finally { activeMs += Math.max(0, deps.now() - activeStartedAt); activeStartedAt = null; }
      });
      searchQueue = pending.then(() => undefined, () => undefined);
      return pending;
    },
    async dispose() {
      disposed = true; controller.abort();
      await searchQueue;
      await closeBrowser();
      signalCleanup.forEach(cleanup => cleanup()); signalCleanup.clear();
    },
  };
}
