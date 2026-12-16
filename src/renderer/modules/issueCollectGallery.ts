// src/renderer/modules/issueCollectGallery.ts
// [2026-12-16 사장님] "어느 부분을 캡처하고 이미지를 들고 오는지 보여줘야 신뢰가 간다."
// The progress window's "가져온 사진" row while the image tab's "AI 자동 수집" runs: a few small thumbnails that
// pile up, and one short line under them saying where the picture came from. Only a data-URL thumbnail and
// plain text are drawn — nothing is loaded from an address and no text is read as HTML.
// Inline bundle = single scope → every top-level identifier is prefixed issueCollectGallery* / ISSUE_COLLECT_GALLERY*.

export interface IssueCollectGalleryItem {
  readonly id: string;
  readonly label: string;
  readonly thumb?: string;
  readonly sourceUrl?: string;
  readonly placed?: boolean;
  /** [2026-12-16] Another blog's cover that was only looked at: drawn on its own line and never counted as a collected photo. */
  readonly reference?: boolean;
}

export const ISSUE_COLLECT_GALLERY_MAX = 6;
const ISSUE_COLLECT_GALLERY_ID = 'ai-progress-photos';
const ISSUE_COLLECT_GALLERY_THUMB_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const ISSUE_COLLECT_GALLERY_THUMB_MAX_CHARS = 200_000;

let issueCollectGalleryItems: IssueCollectGalleryItem[] = [];
let issueCollectGallerySeen = new Set<string>();

/** Reads one preview of a progress event; null when it is not something this row may draw. */
export function issueCollectGalleryAccept(preview: unknown): IssueCollectGalleryItem | null {
  if (!preview || typeof preview !== 'object') return null;
  const raw = preview as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  if (!id || !label) return null;
  const thumb = typeof raw.thumb === 'string' && raw.thumb.length <= ISSUE_COLLECT_GALLERY_THUMB_MAX_CHARS && ISSUE_COLLECT_GALLERY_THUMB_RE.test(raw.thumb) ? raw.thumb : undefined;
  const sourceUrl = typeof raw.sourceUrl === 'string' && /^https?:\/\//i.test(raw.sourceUrl) ? raw.sourceUrl : undefined;
  return { id, label, ...(thumb ? { thumb } : {}), ...(sourceUrl ? { sourceUrl } : {}), ...(raw.placed === true ? { placed: true } : {}),
    ...(raw.kind === 'reference' ? { reference: true } : {}) };
}

/** New pictures go to the end, a picture already shown is updated in its place, and only the most recent few stay. */
export function issueCollectGalleryNext(
  items: readonly IssueCollectGalleryItem[], incoming: IssueCollectGalleryItem, max: number = ISSUE_COLLECT_GALLERY_MAX,
): IssueCollectGalleryItem[] {
  const known = items.some(item => item.id === incoming.id);
  const merged = known ? items.map(item => (item.id === incoming.id ? { ...item, ...incoming } : item)) : [...items, incoming];
  return merged.slice(Math.max(0, merged.length - Math.max(1, max)));
}

/** Empties the row (a new collection starts with none). */
export function issueCollectGalleryReset(): void {
  issueCollectGalleryItems = [];
  issueCollectGallerySeen = new Set<string>();
  issueCollectGalleryReferences = [];
  if (typeof document !== 'undefined') document.getElementById(ISSUE_COLLECT_GALLERY_ID)?.remove();
}

let issueCollectGalleryReferences: IssueCollectGalleryItem[] = [];

/** The reference covers' own short line under the row: how many were looked at, with a tiny picture of each. */
function issueCollectGalleryRenderReferences(): boolean {
  const root = issueCollectGalleryEnsure();
  if (!root) return false;
  const line = root.querySelector<HTMLElement>('[data-role="references"]') ?? document.createElement('div');
  line.setAttribute('data-role', 'references');
  line.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:0.74rem;opacity:0.85;margin-top:2px;';
  const text = document.createElement('span');
  text.setAttribute('data-role', 'reference-count');
  text.textContent = `참고한 표지 ${issueCollectGalleryReferences.length}개 (가져오지 않음)`;
  const pictures = issueCollectGalleryReferences.flatMap((item) => {
    if (!item.thumb) return [];
    const image = document.createElement('img');
    image.src = item.thumb;
    image.alt = '';
    image.title = item.label;
    image.setAttribute('data-reference-id', item.id);
    image.style.cssText = 'flex:0 0 auto;width:40px;height:23px;object-fit:cover;border-radius:3px;';
    return [image];
  });
  line.replaceChildren(text, ...pictures);
  if (line.parentElement !== root) root.appendChild(line);
  return true;
}

function issueCollectGalleryEnsure(): HTMLElement | null {
  const existing = document.getElementById(ISSUE_COLLECT_GALLERY_ID);
  if (existing) return existing;
  const log = document.getElementById('ai-progress-log');
  if (!log?.parentElement) return null;
  const root = document.createElement('div');
  root.id = ISSUE_COLLECT_GALLERY_ID;
  root.style.cssText = 'text-align:left;margin-bottom:0.75rem;';
  const count = document.createElement('div');
  count.setAttribute('data-role', 'count');
  count.style.cssText = 'font-size:0.78rem;font-weight:700;margin-bottom:4px;';
  const row = document.createElement('div');
  row.setAttribute('data-role', 'row');
  row.style.cssText = 'display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;';
  const caption = document.createElement('div');
  caption.setAttribute('data-role', 'caption');
  caption.style.cssText = 'font-size:0.78rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
  root.append(count, row, caption);
  log.parentElement.insertBefore(root, log);
  return root;
}

function issueCollectGalleryThumb(item: IssueCollectGalleryItem, caption: HTMLElement): HTMLElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-photo-id', item.id);
  if (item.placed) button.setAttribute('data-placed', 'true');
  button.title = item.label;
  button.style.cssText = `flex:0 0 auto;width:96px;height:54px;padding:0;border-radius:6px;overflow:hidden;cursor:pointer;background:#1f2937;border:2px solid ${item.placed ? '#22c55e' : 'transparent'};`;
  if (item.thumb) {
    const image = document.createElement('img');
    image.src = item.thumb;
    image.alt = '';
    image.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
    button.appendChild(image);
  } else {
    button.textContent = '🖼️';
  }
  button.addEventListener('click', () => { caption.textContent = item.label; caption.title = item.label; });
  return button;
}

function issueCollectGalleryRender(latest: IssueCollectGalleryItem): boolean {
  const root = issueCollectGalleryEnsure();
  const count = root?.querySelector<HTMLElement>('[data-role="count"]');
  const row = root?.querySelector<HTMLElement>('[data-role="row"]');
  const caption = root?.querySelector<HTMLElement>('[data-role="caption"]');
  if (!count || !row || !caption) return false;
  count.textContent = `가져온 사진 ${issueCollectGallerySeen.size}장`;
  row.replaceChildren(...issueCollectGalleryItems.map(item => issueCollectGalleryThumb(item, caption)));
  caption.textContent = latest.label;
  caption.title = latest.label;
  row.scrollLeft = row.scrollWidth;
  return true;
}

/** Adds (or updates) one picture of a progress event. Returns false when there was nothing to draw or nowhere to draw it. */
export function issueCollectGalleryShow(preview: unknown): boolean {
  const item = issueCollectGalleryAccept(preview);
  if (!item || typeof document === 'undefined') return false;
  if (item.reference) {
    if (!document.getElementById('ai-progress-log')) return false;
    issueCollectGalleryReferences = issueCollectGalleryNext(issueCollectGalleryReferences, item);
    try { return issueCollectGalleryRenderReferences(); } catch { return false; }
  }
  const nextItems = issueCollectGalleryNext(issueCollectGalleryItems, item);
  const shown = nextItems.find(entry => entry.id === item.id) ?? item;
  if (!document.getElementById('ai-progress-log')) return false;
  issueCollectGalleryItems = nextItems;
  issueCollectGallerySeen = new Set([...issueCollectGallerySeen, item.id]);
  try { return issueCollectGalleryRender(shown); } catch { return false; }
}
