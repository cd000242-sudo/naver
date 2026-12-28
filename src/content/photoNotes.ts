/**
 * "[사진: which scene, where to find it]" lines (2026-12-28, owner approved).
 *
 * The LEWORD writing guide asks the writer to mark every photo spot this way. Pasted into the personal prompt box the marks
 * came back inside the article and would have been published as text. They are taken out of the text here and kept on their
 * heading (photoHint), where the real-photo search reads them; a mark in the opening belongs to the cover (coverPhotoHint).
 *
 * Pure functions, no imports: the generator, the publish step and the photo collector share them.
 */
const LABEL = '(?:(?:첫|대표|표지|썸네일|본문)\\s*)?(?:사진|이미지|캡처)\\s*\\d{0,2}\\s*[:：]';
/** One level of inner brackets is allowed: "[사진: 방송 [SBS] 화면]". */
const NOTE = new RegExp(`[\\[【]\\s*${LABEL}\\s*((?:[^\\[\\]【】]|\\[[^\\[\\]]*\\]){1,300})[\\]】]`, 'gu');
/** A mark whose closing bracket never came: the rest of its line goes with it. */
const OPEN_NOTE = new RegExp(`^[^\\S\\n]*[\\[【]\\s*${LABEL}[^\\n]*$`, 'gmu');
const HINT_LIMIT = 160;
/** Opens the line the photo search reads before a paragraph. */
export const PHOTO_HINT_LABEL = '넣을 사진:';

export function photoNotesIn(text: unknown): string[] {
  return [...String(text ?? '').matchAll(NOTE)].map((match) => match[1].replace(/\s+/gu, ' ').trim()).filter(Boolean);
}

export function stripPhotoNotes(text: string): string {
  const kept = text.replace(NOTE, '').replace(OPEN_NOTE, '');
  if (kept === text) return text;
  return kept.replace(/[^\S\n]+$/gmu, '').replace(/\n{3,}/gu, '\n\n').trim();
}

type Fields = Record<string, any>;
const TEXT_FIELDS = ['bodyPlain', 'bodyHtml', 'content', 'introduction', 'conclusion'];
const HEADING_FIELDS = ['title', 'content', 'body', 'summary'];

function cleaned(target: Fields, fields: readonly string[]): Fields {
  const changes = fields.flatMap((field) => {
    if (typeof target[field] !== 'string') return [];
    const next = stripPhotoNotes(target[field]);
    return next === target[field] ? [] : [[field, next]];
  });
  return changes.length === 0 ? target : { ...target, ...Object.fromEntries(changes) };
}

const hintOf = (kept: unknown, ...texts: unknown[]): string => {
  const known = typeof kept === 'string' ? kept.trim() : '';
  return known || texts.flatMap(photoNotesIn).join(' / ').slice(0, HINT_LIMIT);
};

/** The article without the marks. The same object comes back when there was nothing to take out. */
export function takePhotoNotes<T extends object | undefined | null>(content: T): T {
  if (!content) return content;
  const source = content as Fields;
  const headings = Array.isArray(source.headings) ? source.headings.map((heading: any) => {
    if (!heading || typeof heading !== 'object') return heading;
    const next = cleaned(heading, HEADING_FIELDS);
    if (next === heading) return heading;
    const hint = hintOf(heading.photoHint, heading.title, heading.content || heading.body);
    // A heading that was nothing but a mark keeps its words, so no empty heading is published.
    const title = typeof heading.title === 'string' && heading.title.trim() && !next.title ? { title: photoNotesIn(heading.title)[0] || heading.title } : {};
    return { ...next, ...title, ...(hint ? { photoHint: hint } : {}) };
  }) : undefined;
  const next = cleaned(source, TEXT_FIELDS);
  const headingsChanged = Boolean(headings?.some((heading: unknown, index: number) => heading !== source.headings[index]));
  if (next === source && !headingsChanged) return content;
  const cover = hintOf(source.coverPhotoHint, source.introduction);
  return { ...next, ...(headingsChanged ? { headings } : {}), ...(cover ? { coverPhotoHint: cover } : {}) } as T;
}

/** A paragraph as the photo search reads it. The scene comes first: long paragraphs are cut at the end before the plan reads them. */
export function withPhotoHint(text: unknown, hint: unknown): string {
  const body = String(text ?? '').trim();
  const scene = typeof hint === 'string' ? hint.trim() : '';
  return scene ? `[${PHOTO_HINT_LABEL} ${scene}]\n${body}`.trim() : body;
}
