/**
 * The products a fashion post named, kept for the picture step that comes later (2027-01-02). The post goes through the window and the saved
 * list in between, and those carry only the fields they know; the pictures are looked up here by what the text says instead. Written to a
 * file as well, because photos are often collected after the program was closed and opened again.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Offer, OutfitFinds } from '../../content/outfitShopping/outfitTypes.js';

const FILE_NAME = 'outfit-offers-v1.json';
/** About ten posts. */
const KEPT = 160;

/** What the picture step needs: the offer, and what the post calls the thing when it is the very product. */
export interface KeptOffer extends Offer {
  readonly called: string;
  /** The very product, not something like it. */
  readonly same: boolean;
}

export const offersOf = (finds: OutfitFinds): readonly KeptOffer[] => finds.pieces.flatMap((piece) => [
  ...piece.same.map((offer) => ({ ...offer, called: [piece.brand, piece.name].filter(Boolean).join(' '), same: true })),
  ...piece.alike.map((offer) => ({ ...offer, called: '', same: false })),
]).filter(({ image }) => /^https:\/\//u.test(image));

const isKept = (value: unknown): value is KeptOffer => {
  const offer = value as Partial<KeptOffer> | null;
  return typeof offer?.name === 'string' && typeof offer.price === 'number' && typeof offer.image === 'string' && typeof offer.place === 'string' && typeof offer.called === 'string';
};

export interface OutfitOfferStore {
  readonly remember: (finds: OutfitFinds) => Promise<void>;
  readonly recall: () => Promise<readonly KeptOffer[]>;
}

/** `folder` answers null where there is no program folder (tests, scripts); the memory of this run still works then. */
export function createOutfitOfferStore(folder: () => Promise<string | null>): OutfitOfferStore {
  let inMemory: readonly KeptOffer[] = [];
  const read = async (): Promise<readonly KeptOffer[]> => {
    const at = await folder();
    if (!at) return [];
    try {
      const kept: unknown = JSON.parse(await fs.readFile(path.join(at, FILE_NAME), 'utf8'));
      return Array.isArray(kept) ? kept.filter(isKept) : [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[옷 정보] 저장해 둔 상품을 읽지 못했습니다:', (error as Error).message);
      return [];
    }
  };
  const recall = async (): Promise<readonly KeptOffer[]> => (inMemory.length > 0 ? inMemory : read());
  return {
    recall,
    remember: async (finds) => {
      const fresh = offersOf(finds);
      if (fresh.length === 0) return;
      const seen = new Set(fresh.map(({ image }) => image));
      inMemory = [...fresh, ...(await recall()).filter(({ image }) => !seen.has(image))].slice(0, KEPT);
      const at = await folder();
      if (!at) return;
      try {
        // Written beside the old file first: a computer that goes off in between must not leave half a file.
        await fs.writeFile(path.join(at, `${FILE_NAME}.new`), JSON.stringify(inMemory), 'utf8');
        await fs.rename(path.join(at, `${FILE_NAME}.new`), path.join(at, FILE_NAME));
      } catch (error) {
        console.warn('[옷 정보] 찾은 상품을 저장하지 못했습니다:', (error as Error).message);
      }
    },
  };
}

async function programFolder(): Promise<string | null> {
  try {
    const { app } = await import('electron');
    return app && typeof app.getPath === 'function' ? app.getPath('userData') : null;
  } catch {
    return null;
  }
}

export const outfitOffers: OutfitOfferStore = createOutfitOfferStore(programFolder);
