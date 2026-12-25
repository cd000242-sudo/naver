// src/main/services/issueCollectLive.ts
// [2026-12-16 사장님] "어느 부분을 캡처하고 이미지를 들고 오는지 보여줘야 신뢰가 간다."
// What the image tab's "AI 자동 수집" tells the progress window while it runs: the collector's own log lines, and
// one small picture with one short line for every scene captured and every photo placed under a heading.
// The event keeps its { percent, message } shape; a picture rides along as the optional `preview` field.

import type { FetchedCandidate } from '../../crawler/issueHarness/candidateFetcher.js';
import { sceneOriginLabel, type SceneScreen } from '../../crawler/issueHarness/sceneCaptureView.js';
import { isPageCaptureCandidate } from '../../crawler/issueHarness/pageCaptureFiles.js';
import type { IssueCandidateImage, IssueProgressInfo } from '../../crawler/issueHarness/types.js';
import { withPortraitSubstituteTail } from '../../crawler/issueHarness/sceneNeed.js';
import { createSiteNameResolver } from './collectPhotosSiteName.js';

const THUMB_WIDTH = 320;
const THUMB_QUALITY = 70;
const SETTLE_LIMIT_MS = 4000;

export interface IssueCollectPreview {
  /** The picture's address: the same picture sent again (captured, then placed) updates the one already shown. */
  readonly id: string;
  readonly kind: 'scene' | 'photo' | 'reference';
  /** One short Korean line: "방송 장면 · KBS News 「영상 제목」 2분 13초" / "기사 사진 · 연합뉴스". */
  readonly label: string;
  /** JPEG data URL, 320 px wide at most. Missing when the bytes could not be read. */
  readonly thumb?: string;
  /** The clip at that moment, or the page the photo is on. */
  readonly sourceUrl?: string;
  readonly heading?: string;
  /** True once the picture is placed under a heading. */
  readonly placed?: boolean;
}

export type IssueCollectLiveInfo = IssueProgressInfo & { preview?: IssueCollectPreview };

export interface IssueCollectLiveDeps {
  thumbnail(buffer: Buffer): Promise<string | undefined>;
  siteName(pageUrl: string | undefined): Promise<string | undefined>;
}

export interface IssueCollectLive {
  onProgress(info: IssueProgressInfo): void;
  /** A collector log line, shown at the last percent. */
  log(message: string): void;
  onScene(candidate: IssueCandidateImage, buffer: Buffer): void;
  onPhotosPlaced(heading: string, photos: readonly FetchedCandidate[]): void;
  /** [2026-12-16] Another blog's cover that the cover step looked at: shown as a reference, never placed under a heading. */
  onReference(ref: import('../../crawler/issueHarness/coverReference.js').CoverReference, buffer: Buffer): void;
  /** Resolves when every picture queued so far has been sent (bounded: display must not hold the result back). */
  settle(): Promise<void>;
  percent(): number;
}

/** A small JPEG data URL of the picture; undefined when the bytes are not a readable image. */
export async function makePreviewThumb(buffer: Buffer): Promise<string | undefined> {
  try {
    const { default: sharp } = await import('sharp');
    const jpeg = await sharp(buffer).rotate().resize({ width: THUMB_WIDTH, withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality: THUMB_QUALITY }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  } catch {
    return undefined;
  }
}

function hostOf(url: string | undefined): string {
  try { return new URL(String(url)).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const webAddress = (url: string | undefined): string | undefined => (url && /^https?:\/\//i.test(url) ? url : undefined);

/** Where a picture came from, in a few words. */
export function photoSourceLabel(candidate: IssueCandidateImage, siteName?: string): string {
  if (candidate.sceneOrigin) return sceneOriginLabel(candidate.sceneOrigin);
  if (candidate.sourceName === 'instagram') return '인스타그램 사진';
  if (candidate.sourceName === 'youtube') return '유튜브 썸네일';
  const kind = isPageCaptureCandidate(candidate) ? '화면 캡처' : candidate.sourceName === 'news-og' ? '기사 사진' : '사진';
  const name = String(siteName || '').trim() || hostOf(candidate.pageUrl);
  return name ? `${kind} · ${name}` : kind;
}

export function createIssueCollectLive(send: (info: IssueCollectLiveInfo) => void, deps: Partial<IssueCollectLiveDeps> = {}): IssueCollectLive {
  const thumbnail = deps.thumbnail ?? makePreviewThumb;
  const siteName = deps.siteName ?? createSiteNameResolver();
  let lastPercent = 1;
  let queue: Promise<void> = Promise.resolve();

  const emit = (info: IssueCollectLiveInfo): void => {
    try { send(info); } catch { /* the progress window may be gone */ }
  };
  /** Pictures are sent in the order they arrived; making a thumbnail never holds the collection back. */
  const enqueue = (work: () => Promise<void>): void => {
    queue = queue.then(work).catch(() => undefined);
  };
  const thumbOf = async (buffer: Buffer): Promise<string | undefined> => {
    try { return (await thumbnail(buffer)) || undefined; } catch { return undefined; }
  };
  const preview = (candidate: IssueCandidateImage, label: string, thumb: string | undefined, placedUnder?: string): IssueCollectPreview => {
    const sourceUrl = webAddress(candidate.sceneOrigin?.videoUrl) ?? webAddress(candidate.pageUrl);
    return {
      id: candidate.url, kind: candidate.sceneOrigin ? 'scene' : 'photo', label,
      ...(thumb ? { thumb } : {}), ...(sourceUrl ? { sourceUrl } : {}),
      ...(placedUnder !== undefined ? { heading: placedUnder, placed: true } : {}),
    };
  };

  return {
    onProgress(info) {
      if (typeof info?.percent === 'number' && Number.isFinite(info.percent)) lastPercent = info.percent;
      emit(info);
    },
    log(message) {
      const line = String(message || '').trim();
      if (line) emit({ percent: lastPercent, message: line });
    },
    onScene(candidate, buffer) {
      enqueue(async () => {
        const label = photoSourceLabel(candidate);
        const thumb = await thumbOf(buffer);
        emit({ percent: lastPercent, message: `🎬 ${label.replace(/^방송 장면/, '장면 캡처')}`, preview: preview(candidate, label, thumb) });
      });
    },
    onPhotosPlaced(heading, photos) {
      for (const photo of photos || []) {
        enqueue(async () => {
          const candidate = photo.candidate;
          const name = candidate.sceneOrigin ? undefined : await siteName(candidate.pageUrl).catch(() => undefined);
          const label = withPortraitSubstituteTail(photoSourceLabel(candidate, name), candidate); // [2026-12-16] "(장면 대신 인물 사진)" when a portrait stands in for the scene
          const thumb = await thumbOf(photo.buffer);
          emit({ percent: lastPercent, message: `📌 "${heading}" ← ${label}`, preview: preview(candidate, label, thumb, heading) });
        });
      }
    },
    onReference(ref, buffer) {
      enqueue(async () => {
        const label = `참고 표지 · ${String(ref.blogName || '').trim() || '네이버 블로그'}`;
        const thumb = await thumbOf(buffer);
        const sourceUrl = webAddress(ref.postUrl);
        emit({ percent: lastPercent, message: `👀 ${label}`,
          preview: { id: ref.imageUrl, kind: 'reference', label, ...(thumb ? { thumb } : {}), ...(sourceUrl ? { sourceUrl } : {}) } });
      });
    },
    async settle() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<void>((resolve) => { timer = setTimeout(resolve, SETTLE_LIMIT_MS); });
      try { await Promise.race([queue, limit]); } finally { if (timer) clearTimeout(timer); }
    },
    percent: () => lastPercent,
  };
}

/** The owner's primary screen work area, so the capture window can sit at its right edge; undefined outside Electron. */
export async function readSceneScreen(): Promise<SceneScreen | undefined> {
  try {
    const { screen } = await import('electron');
    const display = screen.getPrimaryDisplay();
    const area = display.workArea;
    return { x: area.x, y: area.y, width: area.width, height: area.height, scaleFactor: display.scaleFactor };
  } catch {
    return undefined;
  }
}
