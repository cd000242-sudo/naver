/**
 * Which photo stands where, and which words stand under it (2026-12-30).
 *
 * A personal post keeps the groups it was given (one place, one heading - the owner's rule). A shop's post does not: the photos of a job
 * arrive as twenty pictures of three rooms, so the writer who tells the story also decides where each photo goes. Either way code makes
 * sure of the rest: every photo stands exactly once, one block of text per photo (the editor pairs them by count, imageTextInterleavePlan),
 * and a photo the writer forgot goes next to its neighbour with its own description until the repair call writes the line.
 */
import type { InferenceResponse, NarrativePlan, NarrativeSection } from '../types.js';

export interface PhotoParagraph { readonly imageRef?: string; readonly text: string }
export interface PlacedSection { readonly heading: string; readonly paragraphs: readonly PhotoParagraph[] }
export interface PlacedArticle {
  readonly sections: readonly PlacedSection[];
  /** Photos whose text is still what the camera saw, because the writer left them out. */
  readonly borrowed: readonly string[];
}

export interface DraftSection {
  readonly heading?: unknown;
  readonly content?: unknown;
  readonly paragraphs?: unknown;
}

/** The number the person sees on the thumbnail; the notes speak in these numbers. */
export function photoNumbers(plan: NarrativePlan, screenOrder: readonly string[] = []): ReadonlyMap<string, number> {
  const ids = [...screenOrder, ...plan.orderedResults.map((item) => item.imageId), ...plan.sections.flatMap((section) => [...section.imageRefs])];
  return new Map([...new Set(ids)].map((id, index) => [id, index + 1]));
}

/** "사진 3", "3번", 3 or the id itself. */
export function readPhotoRef(value: unknown, numbers: ReadonlyMap<string, number>): string | undefined {
  const text = String(value ?? '').trim();
  if (!text) return undefined;
  if (numbers.has(text)) return text;
  const spoken = /^\[?(?:사진|photo|image|img)?\s*#?\s*(\d{1,2})\s*(?:번|번째)?\s*(?:사진)?\]?$/iu.exec(text);
  return spoken ? [...numbers].find(([, number]) => number === Number(spoken[1]))?.[0] : undefined;
}

const clean = (value: unknown): string => String(value ?? '').replace(/\u0000/gu, '').replace(/<script[\s\S]*?<\/script>/giu, '').replace(/<style[\s\S]*?<\/style>/giu, '').replace(/<[^>]*>/gu, '').trim();
/** One photo, one block: an empty line inside would count as a second one and push every later photo one place down. */
const oneBlock = (value: unknown): string => clean(value).replace(/\n\s*\n+/gu, '\n');
const descriptionOf = (plan: NarrativePlan, id: string): string => clean(plan.orderedResults.find((item) => item.imageId === id)?.result.description_ko);

function draftParagraphs(section: DraftSection, numbers: ReadonlyMap<string, number>): PhotoParagraph[] {
  const list = Array.isArray(section.paragraphs) ? section.paragraphs : [];
  return list.flatMap((entry: unknown) => {
    const raw = (entry ?? {}) as { imageRef?: unknown; text?: unknown };
    const text = oneBlock(raw.text);
    const imageRef = readPhotoRef(raw.imageRef, numbers);
    return text ? [{ text, ...(imageRef ? { imageRef } : {}) }] : [];
  });
}

const blocksOf = (content: unknown): PhotoParagraph[] => clean(content).split(/\n\s*\n+/u).map((text) => text.trim()).filter(Boolean).map((text) => ({ text }));

/** Two sections with one name would share one drawer in the image manager. */
function withUniqueHeadings(sections: readonly PlacedSection[]): PlacedSection[] {
  const seen = new Map<string, number>();
  return sections.map((section) => {
    const count = (seen.get(section.heading) ?? 0) + 1;
    seen.set(section.heading, count);
    return count === 1 ? section : { ...section, heading: `${section.heading} ${count}` };
  });
}

/**
 * Nothing says where these photos were taken, so one group may hold a beach, a spring and a waterfall. A name that only repeats the
 * region the person wrote ("일본 간사이" on every photo of the trip) says nothing either.
 */
export function isUnknownPlace(plan: NarrativePlan, refs: readonly string[], place = ''): boolean {
  const wide = place.replace(/\s+/gu, '');
  return refs.length > 1 && refs.every((id) => {
    const hint = plan.orderedResults.find((item) => item.imageId === id)?.result.location_hint.replace(/\s+/gu, '') ?? '';
    return !hint || wide.includes(hint);
  });
}

/** A group of unknown place may be cut where the writer saw the place change; the order of the photos never moves. */
function cutUnknownGroups(plan: NarrativePlan, written: ReadonlyArray<readonly PhotoParagraph[]>, place: string): readonly NarrativeSection[] {
  return plan.sections.flatMap((group) => {
    if (!isUnknownPlace(plan, group.imageRefs, place)) return [group];
    const cuts = written.map((paragraphs) => paragraphs.flatMap(({ imageRef }) => (imageRef && group.imageRefs.includes(imageRef) ? [imageRef] : []))).filter((refs) => refs.length > 0);
    if (cuts.length < 2 || cuts.flat().join('\n') !== group.imageRefs.join('\n')) return [group];
    return cuts.map((imageRefs) => ({ ...group, imageRefs, beats: imageRefs.map((id) => group.beats[group.imageRefs.indexOf(id)] ?? '') }));
  });
}

/** Personal posts: the groups and their order are given, only the words are the writer's. */
export function placeByGroups(draft: readonly DraftSection[], plan: NarrativePlan, numbers: ReadonlyMap<string, number>, place = ''): PlacedArticle {
  const written = draft.map((section) => draftParagraphs(section, numbers));
  const textOf = new Map<string, string>();
  written.flat().forEach(({ imageRef, text }) => { if (imageRef && !textOf.has(imageRef)) textOf.set(imageRef, text); });
  const borrowed: string[] = [];
  const groups = cutUnknownGroups(plan, written, place);
  /** The writer's section that speaks of these photos; its place in the list when it names none. */
  const draftOf = (refs: readonly string[], index: number): DraftSection | undefined => {
    const shared = written.map((paragraphs) => paragraphs.filter(({ imageRef }) => imageRef && refs.includes(imageRef)).length);
    const most = Math.max(0, ...shared);
    return draft[most > 0 ? shared.indexOf(most) : index];
  };
  const sections = groups.map((group, index): PlacedSection => {
    const heading = clean(draftOf(group.imageRefs, index)?.heading) || clean(group.heading) || `Section ${index + 1}`;
    const refs = group.imageRefs;
    if (!refs.some((id) => textOf.has(id))) {
      const blocks = blocksOf(draft[index]?.content);
      if (blocks.length > 0) return { heading, paragraphs: refs.length === blocks.length ? blocks.map(({ text }, k) => ({ text, imageRef: refs[k] as string })) : blocks };
    }
    const paragraphs = refs.map((imageRef, k): PhotoParagraph => {
      const text = textOf.get(imageRef);
      if (text) return { imageRef, text };
      borrowed.push(imageRef);
      return { imageRef, text: descriptionOf(plan, imageRef) || clean(group.beats[k]) || '사진 순서에 맞춰 장면을 정리했습니다.' };
    });
    return { heading, paragraphs };
  });
  // Something the writer added without a photo (a word about parking, say) is kept where it was said: at the end.
  const extra = draft.slice(groups.length).flatMap((section, index): PlacedSection[] => {
    const own = (written[groups.length + index] ?? []).filter(({ imageRef }) => !imageRef);
    const paragraphs = own.length > 0 ? own : written[groups.length + index]?.length ? [] : blocksOf(section.content);
    const heading = clean(section.heading);
    return heading && paragraphs.length > 0 ? [{ heading, paragraphs }] : [];
  });
  return { sections: withUniqueHeadings([...sections, ...extra]), borrowed };
}

/** Words without a photo inside a section that has photos join the block before them, so that blocks and photos stay equal in number. */
function joinLoose(paragraphs: readonly PhotoParagraph[]): PhotoParagraph[] {
  if (!paragraphs.some(({ imageRef }) => imageRef)) return [...paragraphs];
  const joined: PhotoParagraph[] = [];
  let waiting = '';
  for (const paragraph of paragraphs) {
    const last = joined[joined.length - 1];
    if (paragraph.imageRef) {
      joined.push(waiting ? { ...paragraph, text: `${waiting}\n${paragraph.text}` } : paragraph);
      waiting = '';
    } else if (last) joined[joined.length - 1] = { ...last, text: `${last.text}\n${paragraph.text}` };
    else waiting = waiting ? `${waiting}\n${paragraph.text}` : paragraph.text;
  }
  return joined;
}

/** Where a forgotten photo belongs: right after the last earlier photo of the same spot, right before the next later one, else after whatever came before it. */
function neighbourOf(id: string, order: readonly InferenceResponse[], placed: ReadonlySet<string>): { readonly id: string; readonly after: boolean } | undefined {
  const at = order.findIndex((item) => item.imageId === id);
  const part = order[at]?.result.work_part;
  const earlier = [...order.slice(0, Math.max(0, at))].reverse().filter((item) => placed.has(item.imageId));
  const later = order.slice(at + 1).filter((item) => placed.has(item.imageId));
  const sameSpot = (item: InferenceResponse): boolean => Boolean(part) && item.result.work_part === part;
  const before = earlier.find(sameSpot);
  const next = later.find(sameSpot);
  if (!before && next) return { id: next.imageId, after: false };
  const found = before ?? earlier[0];
  return found ? { id: found.imageId, after: true } : later[0] && { id: later[0].imageId, after: false };
}

/** Shop posts: the writer chose headings and places. */
export function placeByWriter(draft: readonly DraftSection[], plan: NarrativePlan, numbers: ReadonlyMap<string, number>): PlacedArticle {
  const known = new Set(plan.orderedResults.map((item) => item.imageId));
  const placed = new Set<string>();
  const sections = draft.flatMap((section, index): PlacedSection[] => {
    const paragraphs = draftParagraphs(section, numbers).map((paragraph): PhotoParagraph => {
      const { imageRef, text } = paragraph;
      if (!imageRef || !known.has(imageRef) || placed.has(imageRef)) return { text };
      placed.add(imageRef);
      return paragraph;
    });
    const body = paragraphs.length > 0 ? joinLoose(paragraphs) : blocksOf(section.content);
    return body.length > 0 ? [{ heading: clean(section.heading) || `Section ${index + 1}`, paragraphs: body }] : [];
  });
  if (placed.size === 0) return placeByGroups(draft, plan, numbers);
  const borrowed = plan.orderedResults.map((item) => item.imageId).filter((id) => !placed.has(id));
  const complete = borrowed.reduce<PlacedSection[]>((current, id) => {
    const neighbour = neighbourOf(id, plan.orderedResults, placed);
    const target = Math.max(0, current.findIndex((section) => section.paragraphs.some(({ imageRef }) => imageRef === neighbour?.id)));
    placed.add(id);
    return current.map((section, index) => {
      if (index !== target) return section;
      const at = section.paragraphs.findIndex(({ imageRef }) => imageRef === neighbour?.id) + (neighbour?.after ? 1 : 0);
      const own: PhotoParagraph = { imageRef: id, text: descriptionOf(plan, id) || '작업 사진입니다.' };
      return { ...section, paragraphs: joinLoose([...section.paragraphs.slice(0, at), own, ...section.paragraphs.slice(at)]) };
    });
  }, sections);
  return { sections: withUniqueHeadings(complete), borrowed };
}

/** The same places as a plan, so that the image manager puts every photo where the article speaks of it. */
export const toPlanSections = (article: PlacedArticle): NarrativeSection[] => article.sections.map((section) => ({
  heading: section.heading,
  imageRefs: section.paragraphs.flatMap(({ imageRef }) => (imageRef ? [imageRef] : [])),
  beats: section.paragraphs.map(({ text }) => text),
}));
