// src/image/fullAuto/collectPhotosJob.ts
// [2026-12-28 owner "this has to work by itself"] 관련 사진 찾기 in unattended runs: the whole article is ONE request.
// Asked slot by slot, the collector never saw the article, searched the same story again for every heading, tried each
// empty slot three times and held the post for one heading without a photo. Here it gets every slot at once (the same
// job as the image tab's "AI 자동 수집"), and a heading without a fitting photo is a normal result.
// Inlined into the renderer bundle: pure, and every top-level name carries the collectJob prefix.
import { gsPrefetchMatchImages } from './gensparkBodyPrefetch.js';

/** Plan and cover look (~1 min) + photo search (at most 5.75 min) + last fill and downloads, with room for a slow PC. */
export const COLLECT_JOB_TIMEOUT_MS = 12 * 60 * 1000;
/** A heading can have more than one photo (as in the image tab): the rest travel with the first one. */
const COLLECT_JOB_MORE = 'morePhotos';
const COLLECT_JOB_PER_HEADING = 3;
const COLLECT_JOB_NO_PHOTO = '맞는 사진을 찾지 못했습니다';

export interface CollectJobItem {
  readonly heading?: unknown;
  readonly isThumbnail?: unknown;
  readonly originalIndex?: unknown;
}

export interface CollectJobSlotResult {
  readonly state: 'SUCCESS' | 'FAILED' | 'NO_PHOTO';
  readonly reason?: string;
  readonly image?: any;
}

export interface CollectJobInput<T extends CollectJobItem> {
  readonly items: readonly T[];
  /** Photos found before a stop; they are used as they are. */
  readonly ledger?: { get(key: string): any; set(key: string, image: any): unknown };
  readonly ledgerKey: (item: T) => string;
  readonly request: (items: readonly T[]) => Promise<{ success?: boolean; message?: string; images?: unknown[] } | null | undefined>;
  readonly stopCheck?: () => boolean;
  readonly onProgress?: (message: string) => void;
  readonly onSlot?: (index: number, result: CollectJobSlotResult) => void;
}

export function collectJobApplies(provider: unknown, isShoppingConnect: boolean): boolean {
  return String(provider || '').trim() === 'collect-photos' && !isShoppingConnect;
}

/** The article's slots, cover first. The cover carries the intro, which tells the search what the post is about. */
export function collectJobSlots(title: string, intro: string, headings: readonly any[]): any[] {
  if (headings.some((heading) => heading?.isThumbnail === true)) return [...headings];
  return [{ title: title || '🖼️ 썸네일', content: intro, isThumbnail: true }, ...headings];
}

const COLLECT_JOB_STOP_POLL_MS = 300;

/** The answer, or undefined as soon as the owner stops: the search itself is ended by the stop button's own request. */
function collectJobUntilStopped<R>(work: Promise<R>, stopCheck: () => boolean): Promise<R | undefined> {
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => { if (stopCheck()) { clearInterval(timer); resolve(undefined); } }, COLLECT_JOB_STOP_POLL_MS);
    work.then((value) => { clearInterval(timer); resolve(value); }, (error) => {
      clearInterval(timer);
      if (stopCheck()) resolve(undefined); else reject(error);
    });
  });
}

const collectJobPhotoKey = (image: any): string => String(image?.filePath || image?.url || image?.previewDataUrl || '');

/** Every photo of one slot, the first one leading. */
function collectJobAll(image: any): any[] {
  const { [COLLECT_JOB_MORE]: more, ...first } = image;
  return [first, ...(Array.isArray(more) ? more.map((photo: any) => ({ ...photo, heading: first.heading, isThumbnail: false, originalIndex: first.originalIndex })) : [])];
}

function collectJobCover(images: readonly any[]): any {
  return images.find((image) => image?.isThumbnail === true && Boolean(image.filePath || image.previewDataUrl || image.url));
}

/** Photos in slot order. Throws only when the search itself could not run (engine limit, login, consent). */
export async function collectJobRun<T extends CollectJobItem>(input: CollectJobInput<T>): Promise<any[]> {
  const { items, ledger, ledgerKey } = input;
  if (input.stopCheck?.()) return [];
  const found = new Map<number, any>();
  items.forEach((item, index) => { const done = ledger?.get(ledgerKey(item)); if (done) found.set(index, done); });
  const open = items.map((_item, index) => index).filter((index) => !found.has(index));
  if (open.length > 0) {
    input.onProgress?.(`📷 글 전체를 읽고 ${open.length}칸의 사진을 한 번에 찾습니다 (몇 분 걸립니다).`);
    const stopped = () => input.stopCheck?.() === true;
    const result = await collectJobUntilStopped(input.request(open.map((index) => items[index])), stopped);
    if (stopped()) return [];
    if (result?.success === false) throw new Error(result.message || '관련 사진 찾기에 실패했습니다.');
    const images = Array.isArray(result?.images) ? result.images as any[] : [];
    const body = open.filter((index) => items[index].isThumbnail !== true);
    let left = images.filter((image) => image?.isThumbnail !== true);
    for (let round = 0; round < COLLECT_JOB_PER_HEADING && left.length > 0; round += 1) {
      gsPrefetchMatchImages(items, round === 0 ? body : body.filter((index) => found.has(index)), left).forEach((image, index) => {
        left = left.filter((photo) => collectJobPhotoKey(photo) !== collectJobPhotoKey(image));
        const have = found.get(index);
        found.set(index, have ? { ...have, [COLLECT_JOB_MORE]: [...collectJobAll(have).slice(1), image] } : image);
      });
    }
    const cover = open.find((index) => items[index].isThumbnail === true);
    if (cover !== undefined) {
      // The cover decides whether the post is opened: without its own photo it takes the first one of the body.
      const first = body.find((index) => found.has(index));
      const own = collectJobCover(images);
      const [lent, ...rest] = !own && first !== undefined ? collectJobAll(found.get(first)) : [];
      const image = own ?? lent;
      if (lent && first !== undefined) {
        if (rest.length > 0) found.set(first, { ...rest[0], [COLLECT_JOB_MORE]: rest.slice(1) });
        else found.delete(first);
      }
      if (image) found.set(cover, { ...image, heading: items[cover].heading, isThumbnail: true, originalIndex: items[cover].originalIndex });
    }
  }
  const missing: string[] = [];
  items.forEach((item, index) => {
    const image = found.get(index);
    if (image) {
      ledger?.set(ledgerKey(item), image);
      input.onSlot?.(index, { state: 'SUCCESS', image: collectJobAll(image)[0] });
      return;
    }
    missing.push(item.isThumbnail === true ? '썸네일' : String(item.heading || ''));
    input.onSlot?.(index, { state: item.isThumbnail === true ? 'FAILED' : 'NO_PHOTO', reason: COLLECT_JOB_NO_PHOTO });
  });
  input.onProgress?.(`📷 사진 ${found.size}/${items.length}칸을 채웠습니다${missing.length > 0 ? ` — 맞는 사진이 없어 비워 둔 칸: ${missing.join(', ')}` : ''}`);
  return [...found.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, image]) => collectJobAll(image));
}
