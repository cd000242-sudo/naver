/**
 * [2027-01-01 live] A store product was read with no description, one photo and the brand "main" (a word of the address). The page had been
 * drawn, but the class names the crawler looks for had changed, so everything it looks up by class came back empty and nobody noticed.
 * The page that arrives first carries the same product as data (storeFirstPage.ts); until now it was used only when NAVER took the
 * product off the screen. Here it fills what the screen did not give. A value read from the screen always stays.
 */
import type { StoreFirstPageProduct } from './storeFirstPage.js';

export interface StoreRead {
  readonly name: string;
  readonly price: number;
  readonly mainImage: string | null;
  readonly galleryImages: string[];
  readonly description?: string;
  readonly reviewCount?: number;
  readonly rating?: string;
  readonly brand?: string;
}

const DESCRIPTION_MAX = 3000;
/** The page title ("name : store"), taken when the name itself was not found on the screen. */
const PAGE_TITLE = /\s:\s[^:]+$/;

const baseOf = (url: string): string => url.split('?')[0];

function mergeLines(read: string, first: string): string {
  const known = new Set(read.split('\n').map((line) => line.trim()));
  return [read, ...first.split('\n').filter((line) => !known.has(line.trim()))].filter(Boolean).join('\n').slice(0, DESCRIPTION_MAX);
}

/** The maker's own photos first, in the store's order; whatever else the screen gave stays behind them. */
function mergePhotos(first: readonly string[], read: readonly string[]): string[] {
  const own = new Set(first.map(baseOf));
  return [...first, ...read.filter((url) => !own.has(baseOf(url)))];
}

export function fillFromFirstPage<T extends StoreRead>(read: T, first: StoreFirstPageProduct | null): T {
  if (!first) return read;
  const galleryImages = mergePhotos(first.images, read.galleryImages);
  const description = mergeLines(read.description ?? '', first.description);
  console.log(`[AffiliateCrawler] 🧩 처음 온 페이지로 빈칸 채움: 설명 ${(read.description ?? '').length}→${description.length}자, 사진 ${read.galleryImages.length}→${galleryImages.length}장, 브랜드 ${read.brand || first.brand || '없음'}`);
  return {
    ...read,
    name: !read.name || PAGE_TITLE.test(read.name) ? first.name : read.name,
    price: read.price || first.price,
    mainImage: read.mainImage || galleryImages[0] || null,
    galleryImages,
    description,
    reviewCount: read.reviewCount || first.reviewCount,
    rating: read.rating || first.rating,
    brand: read.brand || first.brand,
  };
}
