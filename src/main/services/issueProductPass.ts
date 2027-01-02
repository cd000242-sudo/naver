// src/main/services/issueProductPass.ts
// [2027-01-02 owner "a fashion post has to say where to buy it and for how much, with the pictures found by itself"] The photo search looks for
// the person wearing the clothes and throws shop pictures away on purpose. A paragraph that says what a thing costs wants that thing's own
// picture as well, so it is added here, after the search and behind the photos the search placed.

import { shortOffer } from '../../content/outfitShopping/settleOutfitList.js';
import { saysPrice, squash } from '../../content/outfitShopping/outfitWords.js';
import { fetchAndValidateCandidate, toVisionJpegBase64, type FetchedCandidate } from '../../crawler/issueHarness/candidateFetcher.js';
import { isPerceptualDuplicate, registerPlacedPhotos, type PhashRegistry } from '../../crawler/issueHarness/funnel.js';
import { isCoverSlot } from '../../crawler/issueHarness/sectionPhotoQuality.js';
import type { IssueCandidateImage, IssueCollectPayload, IssueHarnessOptions } from '../../crawler/issueHarness/types.js';
import { judgeImagesWithRoute } from '../../crawler/issueHarness/visionJudges.js';
import type { IssueCollectResult } from './issueCollectWiden.js';
import type { KeptOffer } from './outfitOfferStore.js';

const PER_HEADING = 3;
const PRODUCTS_PER_HEADING = 2;
const MAX_PRODUCTS = 6;
/** The thing itself before one like it, even when only the other one's price is told. */
const SAME_FIRST = 1.5;

export interface ProductPassDeps {
  offers(): Promise<readonly KeptOffer[]>;
  load(candidate: IssueCandidateImage): Promise<FetchedCandidate | null>;
  /** Numbers (from 1) of the pictures that show the product and nothing pasted over it. */
  clean(photos: readonly FetchedCandidate[], route: IssueHarnessOptions['visionRoute']): Promise<readonly number[]>;
}

const CLEAN_PROMPT = `쇼핑몰 상품 사진들이다. 블로그 글에 그대로 넣을 수 있는 것만 고른다.
고를 것: 상품 하나만 있거나 사람이 입고 든 사진 한 장. 작은 상표 글자는 괜찮다.
뺄 것: 할인, 후기, 배송 같은 광고 글자나 딱지가 얹힌 사진, 여러 장을 이어 붙이거나 색을 늘어놓은 사진, 흐린 사진.
앞에서부터 1번이다. JSON 하나만 낸다: {"ok": [1, 3]}`;

export const readClean = (reply: string, count: number): readonly number[] => {
  const listed = /"ok"\s*:\s*\[([\d,\s]*)\]/u.exec(reply)?.[1] ?? '';
  return [...new Set(listed.split(',').map((one) => Number(one.trim())))].filter((at) => Number.isInteger(at) && at >= 1 && at <= count);
};

export const defaultProductPassDeps: ProductPassDeps = {
  offers: async () => (await import('./outfitOfferStore.js')).outfitOffers.recall(),
  load: (candidate) => fetchAndValidateCandidate(candidate),
  async clean(photos, route) {
    // Without an engine that can see, the shop's own first picture is taken as it is, like the other photos of such a run.
    if (!route) return photos.map((_, at) => at + 1);
    const images = await Promise.all(photos.map(async ({ buffer }) => ({ base64: await toVisionJpegBase64(buffer) })));
    return readClean(await judgeImagesWithRoute(images, CLEAN_PROMPT, route), photos.length);
  },
};

/** How plainly the paragraph speaks of this product: 0 when it does not. */
export function mentions(body: string, offer: KeptOffer): number {
  const text = squash(body);
  // "부츠도 프라다예요. 미드 카프 가죽 부츠라고": the post takes the full name apart.
  const called = offer.called.split(/\s+/u).map(squash).filter((word) => word.length >= 2);
  const words = shortOffer(offer.name).split(' ').map(squash).filter((word) => word.length >= 2);
  const said = words.filter((word) => text.includes(word)).length / Math.max(1, words.length);
  const named = (called.length >= 2 && called.every((word) => text.includes(word))) || said >= 0.8;
  const sold = squash(offer.place).length >= 2 && text.includes(squash(offer.place));
  const priced = saysPrice(body, offer.price) && (sold || said >= 0.25);
  return (named ? 2 : 0) + (priced ? 1 : 0) + (offer.same && (named || priced) ? SAME_FIRST : 0);
}

const credit = (offer: KeptOffer): string => `사진 : ${offer.place.replace(/\s*가격 비교$/u, '') || '네이버 쇼핑'} 상품 사진`;
const pageOf = (offer: KeptOffer): string => offer.page || `https://search.shopping.naver.com/search/all?query=${encodeURIComponent(shortOffer(offer.name))}`;

function toCandidate(offer: KeptOffer): IssueCandidateImage {
  return { url: offer.image, sourceName: 'shopping-product', query: shortOffer(offer.name), caption: offer.name, photoCaption: offer.name, pageUrl: pageOf(offer), credit: credit(offer), relevanceScore: 80, qualityScore: 75, evidenceLevel: 'context' };
}

interface Wanted { readonly heading: string; readonly offer: KeptOffer; readonly plainly: number }

/** Each product once, under the paragraph that speaks of it most plainly (the first one of equals); the very product before one like it. */
export function productsByHeading(payload: Pick<IssueCollectPayload, 'headings'>, offers: readonly KeptOffer[]): readonly Wanted[] {
  const sections = payload.headings.filter((heading) => !isCoverSlot(heading.title) && heading.body?.trim());
  const wanted = offers.flatMap((offer): Wanted[] => {
    const best = sections.map((heading) => ({ heading: heading.title, offer, plainly: mentions(`${heading.title}\n${heading.body}`, offer) }))
      .reduce<Wanted | null>((top, one) => (one.plainly > (top?.plainly ?? 0) ? one : top), null);
    return best ? [best] : [];
  }).sort((a, b) => b.plainly - a.plainly);
  return wanted.filter((one, at) => wanted.slice(0, at).filter((other) => other.heading === one.heading).length < PER_HEADING).slice(0, MAX_PRODUCTS * 2);
}

/** Any failure keeps the result as it is. */
export async function addProductPhotos<T extends IssueCollectResult>(payload: IssueCollectPayload, result: T, registry: PhashRegistry,
  options: Pick<IssueHarnessOptions, 'signal' | 'log' | 'visionRoute' | 'onPhotosPlaced'>, deps: ProductPassDeps = defaultProductPassDeps): Promise<T> {
  try {
    const wanted = productsByHeading(payload, await deps.offers());
    if (wanted.length === 0 || options.signal?.aborted) return result;
    const loaded = (await Promise.all(wanted.map(async (one) => ({ ...one, photo: await deps.load(toCandidate(one.offer)).catch(() => null) }))))
      .filter((one): one is Wanted & { photo: FetchedCandidate } => one.photo !== null);
    if (loaded.length === 0) return result;
    const clean = new Set(await deps.clean(loaded.map(({ photo }) => photo), options.visionRoute));
    if (options.signal?.aborted) return result;
    const placed = loaded.filter((_, at) => clean.has(at + 1)).reduce<ReadonlyArray<Wanted & { photo: FetchedCandidate }>>((kept, one) => {
      const here = kept.filter((other) => other.heading === one.heading).length;
      const room = PER_HEADING - (result.images[one.heading]?.length ?? 0);
      // Two shops with the same bag are one picture.
      const shown = one.offer.called !== '' && kept.some((other) => other.offer.called === one.offer.called);
      if (shown || kept.length >= MAX_PRODUCTS || here >= Math.min(PRODUCTS_PER_HEADING, room) || isPerceptualDuplicate(registry, one.photo.dhash)) return kept;
      registerPlacedPhotos(registry, [one.photo]);
      return [...kept, one];
    }, []);
    if (placed.length === 0) return result;
    const headings = [...new Set(placed.map(({ heading }) => heading))];
    const photosOf = (heading: string): readonly FetchedCandidate[] => placed.filter((one) => one.heading === heading).map(({ photo }) => photo);
    for (const heading of headings) options.onPhotosPlaced?.(heading, [...photosOf(heading)]);
    options.log?.(`🛍️ 글에서 값을 알려 준 옷의 상품 사진 ${placed.length}장을 넣었습니다`);
    const added = (heading: string): readonly IssueCandidateImage[] => photosOf(heading).map(({ candidate }) => candidate);
    return {
      ...result,
      images: { ...result.images, ...Object.fromEntries(headings.map((heading) => [heading, [...(result.images[heading] ?? []), ...added(heading).map(({ url }) => url)]])) },
      candidates: { ...result.candidates, ...Object.fromEntries(headings.map((heading) => [heading, [...(result.candidates[heading] ?? []), ...added(heading)]])) },
      stats: { ...result.stats, perSource: { ...result.stats.perSource, 'shopping-product': placed.length } },
    };
  } catch (error) {
    console.warn('[IssueProductPass] 상품 사진 단계를 건너뜁니다:', error instanceof Error ? error.message : String(error));
    return result;
  }
}
