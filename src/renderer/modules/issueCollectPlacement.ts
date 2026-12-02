// src/renderer/modules/issueCollectPlacement.ts
// [v2.11.421] What the issue collector does with a slot that already holds a picture, and how the run is summed up.
// Owner 2026-12-02 "왜 하나도 배치가 안 됐지": four slots had clean photos, each already held a picture, and the run
// ended with "0개 배치". Owner rule (2026-11-29 · 12-01): real photos come before AI pictures.
//   · empty slot                               → place
//   · the slot's first picture came from an image engine → the real photo replaces it (the file stays on disk)
//   · anything else (a real photo, the owner's own file, a table/banner, an unknown origin) → left alone
// Pure, no imports. Inline bundle = single scope → every top-level identifier is prefixed issueCollect*.

export type IssueCollectSlotAction = 'place' | 'replace-ai' | 'keep-existing';

/** Providers that are not an image engine: collected or searched photos and the owner's own files. */
const ISSUE_COLLECT_REAL_PROVIDER = /^(?:collected|collected-image|collected-image-with-text|local|local-folder|narrative|user|manual|saved|naver|google|search|crawled|auto-search|skip|none)$/u;
/** Runs the owner started to bring real pictures in. */
const ISSUE_COLLECT_REAL_SOURCE = /^(?:issue-endgame|url-only-collect|url-only|doc-capture|official-doc|local|user|manual)$/u;
const ISSUE_COLLECT_GRAPHIC = /table|comparison|infographic|cta-banner|chart/u;

/** True only for a picture positively made by an image engine. An unknown origin is never treated as AI. */
function issueCollectIsEngineImage(image: unknown): boolean {
  const entry = image !== null && typeof image === 'object' ? image as Record<string, unknown> : {};
  if (entry.isCollected === true) return false;
  const provider = String(entry.provider ?? '').trim().toLowerCase();
  const source = String(entry.source ?? '').trim().toLowerCase();
  if (!provider) return false;
  if (ISSUE_COLLECT_REAL_PROVIDER.test(provider) || ISSUE_COLLECT_REAL_SOURCE.test(source)) return false;
  return !(ISSUE_COLLECT_GRAPHIC.test(provider) || ISSUE_COLLECT_GRAPHIC.test(source));
}

/** Decided by the slot's first (primary) picture — the one that is published for the heading. */
export function issueCollectSlotAction(existing: readonly unknown[] | undefined | null): IssueCollectSlotAction {
  if (!existing || existing.length === 0) return 'place';
  return issueCollectIsEngineImage(existing[0]) ? 'replace-ai' : 'keep-existing';
}

export function issueCollectReplacedLine(heading: string): string {
  return `🔁 "${heading}" AI 이미지를 실제 사진으로 바꿨습니다`;
}

export function issueCollectKeptLine(heading: string): string {
  return `ℹ️ "${heading}" 이미 실제 사진(또는 직접 넣은 사진)이 있어 그대로 둡니다 — 찾은 사진은 폴더에 저장했습니다`;
}

export interface IssueCollectCounts {
  /** Photos put into empty slots. */
  readonly placed: number;
  /** Slots whose AI picture was replaced. */
  readonly replaced: number;
  /** Slots left alone because they already held a real picture. */
  readonly kept: number;
  /** Slots for which no clean photo was found. */
  readonly empty: number;
  readonly savedToDisk: number;
}

/** One closing line that never reads as a bare "0": it says what happened to every slot. */
export function issueCollectSummaryLine(counts: IssueCollectCounts): string {
  const parts = [
    `${counts.placed + counts.replaced}칸 배치`,
    counts.replaced > 0 ? `AI 이미지 ${counts.replaced}칸을 실제 사진으로 바꿈` : '',
    counts.kept > 0 ? `이미 실제 사진이 있어 그대로 둔 칸 ${counts.kept}` : '',
    counts.empty > 0 ? `맞는 사진을 못 찾은 칸 ${counts.empty}` : '',
    `${counts.savedToDisk}장 저장`,
  ].filter(Boolean);
  return `✅ 이슈 끝판왕 수집 완료: ${parts.join(' · ')}`;
}
