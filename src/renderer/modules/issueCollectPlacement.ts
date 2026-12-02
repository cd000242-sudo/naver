// src/renderer/modules/issueCollectPlacement.ts
// What the issue collector does with a slot that already holds a picture, and how the run is summed up.
// [v2.11.421] Owner 2026-12-02 "왜 하나도 배치가 안 됐지": four slots had clean photos, each already held a picture,
//   and the run ended with "0개 배치".
// [v2.11.422] Owner 2026-12-02 "기존 이미지가 있는 상태에서 수집하거나 생성하면 기존 이미지를 바꾼다는 개념으로":
//   a slot for which photos were found takes them whatever it held (no guessing where the old picture came from —
//   pictures made with "프롬프트대로 이미지 생성하기" carry no engine name). A slot with no clean photo keeps what it has.
// Pure, no imports. Inline bundle = single scope → every top-level identifier is prefixed issueCollect*.

export type IssueCollectSlotAction = 'place' | 'replace';

/** 'replace' when the slot already holds any picture, else 'place'. */
export function issueCollectSlotAction(existing: readonly unknown[] | undefined | null): IssueCollectSlotAction {
  return existing && existing.length > 0 ? 'replace' : 'place';
}

export function issueCollectReplacedLine(heading: string): string {
  return `🔁 "${heading}" 기존 이미지를 찾은 사진으로 바꿨습니다`;
}

export interface IssueCollectCounts {
  /** Slots that were empty and now hold photos. */
  readonly placed: number;
  /** Slots whose pictures were replaced by the photos found. */
  readonly replaced: number;
  /** Slots for which no clean photo was found (whatever they held stays). */
  readonly empty: number;
  readonly savedToDisk: number;
}

/** One closing line that never reads as a bare "0": it says what happened to every slot. */
export function issueCollectSummaryLine(counts: IssueCollectCounts): string {
  const parts = [
    `${counts.placed + counts.replaced}칸 배치`,
    counts.replaced > 0 ? `그중 ${counts.replaced}칸은 기존 이미지를 바꿈` : '',
    counts.empty > 0 ? `맞는 사진을 못 찾은 칸 ${counts.empty}(그대로 둠)` : '',
    `${counts.savedToDisk}장 저장`,
  ].filter(Boolean);
  return `✅ 이슈 끝판왕 수집 완료: ${parts.join(' · ')}`;
}
