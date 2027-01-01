/**
 * The order of the photos and the cover, when the person decides them on the upload screen (2027-01-01, owner: "let me set the order of the
 * thumbnail and the heading photos here").
 *
 * Left alone, the photos go by the time they were taken and a shop's writer places them freely. Once somebody has moved a photo, the order of
 * the screen is the order of the article: the plan follows it, and the written article is put back into it when the writer strayed.
 */
import { buildNarrativeSections } from './inferenceAggregator/sectionBuilder.js';
import type { PhotoParagraph, PlacedArticle, PlacedSection } from './narrativeBuilder/photoPlacement.js';
import type { NarrativePlan } from './types.js';

export interface PhotoArrange {
  /** The order of the screen is the person's own. */
  readonly keepOrder?: boolean;
  /** The photo picked as the thumbnail. */
  readonly coverId?: string;
}

/** Only what the screen may send: a flag, and a photo that is really there. */
export function normalizePhotoArrange(value: unknown, ids: readonly string[]): PhotoArrange | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { keepOrder, coverId } = value as Record<string, unknown>;
  const cover = typeof coverId === 'string' ? ids.find((id) => id === coverId.trim().slice(0, 240)) : undefined;
  const arrange: PhotoArrange = { ...(keepOrder === true ? { keepOrder } : {}), ...(cover ? { coverId: cover } : {}) };
  return Object.keys(arrange).length > 0 ? arrange : undefined;
}

const ranksOf = (ids: readonly string[]): ReadonlyMap<string, number> => new Map(ids.map((id, index) => [id, index]));

/** The plan in the order of the screen, its groups built anew from that order. */
export function arrangePlan(plan: NarrativePlan, ids: readonly string[]): NarrativePlan {
  const ranks = ranksOf(ids);
  const rank = (id: string): number => ranks.get(id) ?? ids.length;
  const orderedResults = [...plan.orderedResults].sort((a, b) => rank(a.imageId) - rank(b.imageId));
  const moved = orderedResults.some((item, index) => item !== plan.orderedResults[index]);
  return moved ? { ...plan, orderedResults, sections: buildNarrativeSections(orderedResults) } : plan;
}

/** The longest run of photos that can stay under the heading they were written for, as positions in `places`. */
function staying(places: readonly number[]): ReadonlySet<number> {
  const best = places.map(() => 1);
  const from = places.map(() => -1);
  places.forEach((place, i) => {
    for (let k = 0; k < i; k += 1) if (places[k]! <= place && best[k]! + 1 > best[i]!) { best[i] = best[k]! + 1; from[i] = k; }
  });
  const kept = new Set<number>();
  for (let at = best.indexOf(Math.max(...best)); at >= 0; at = from[at]!) kept.add(at);
  return kept;
}

const hasPhoto = (section: PlacedSection): boolean => section.paragraphs.some(({ imageRef }) => imageRef);

/**
 * The finished article with its photos in the given order. Words belong to their photo and move with it; as many photos as possible stay
 * under their heading. A section without photos stays behind the one it followed.
 */
export function keepPhotoOrder(article: PlacedArticle, ids: readonly string[]): PlacedArticle {
  const ranks = ranksOf(ids);
  const rank = ({ imageRef }: PhotoParagraph): number => (imageRef ? ranks.get(imageRef) ?? ids.length : ids.length);
  const all = article.sections.flatMap(({ paragraphs }) => paragraphs.filter(({ imageRef }) => imageRef));
  if (all.every((photo, index) => index === 0 || rank(all[index - 1]!) <= rank(photo))) return article;

  const middle = (section: PlacedSection): number => {
    const own = section.paragraphs.filter(({ imageRef }) => imageRef).map(rank);
    return own.reduce((sum, value) => sum + value, 0) / own.length;
  };
  const lead = article.sections.slice(0, article.sections.findIndex(hasPhoto));
  const hosts = article.sections.flatMap((section, index) => {
    if (!hasPhoto(section)) return [];
    const next = article.sections.findIndex((other, at) => at > index && hasPhoto(other));
    return [{ section, tail: article.sections.slice(index + 1, next < 0 ? undefined : next) }];
  }).sort((a, b) => middle(a.section) - middle(b.section));

  const photos = hosts.flatMap(({ section }, host) => section.paragraphs.filter(({ imageRef }) => imageRef).map((paragraph) => ({ paragraph, host })))
    .sort((a, b) => rank(a.paragraph) - rank(b.paragraph));
  const kept = staying(photos.map(({ host }) => host));
  const firstKept = photos.find((_photo, index) => kept.has(index))!.host;
  const places = photos.reduce<number[]>((done, { host }, index) => [...done, kept.has(index) ? host : done[index - 1] ?? firstKept], []);
  const sections = hosts.flatMap(({ section, tail }, host): PlacedSection[] => {
    const paragraphs = photos.filter((_photo, index) => places[index] === host).map(({ paragraph }) => paragraph);
    return [...(paragraphs.length > 0 ? [{ ...section, paragraphs }] : []), ...tail];
  });
  return { ...article, sections: [...lead, ...sections] };
}
