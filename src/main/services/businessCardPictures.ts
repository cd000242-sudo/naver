/**
 * The face and the logo on a shop's card (2027-01-01). Kept by the name of the shop, so a queued article about another shop never goes out
 * with this one's face, and nothing has to travel with the article.
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { BusinessCardPictures } from '../../image/businessCard.js';

const KINDS = ['face', 'logo'] as const;
type Kind = (typeof KINDS)[number];
/** The window sends pictures it has already made small. */
const MAX_CHARS = 2_000_000;
const SHAPE = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/u;

export interface BusinessCardPictureStore {
  readonly load: (shop: string) => Promise<BusinessCardPictures>;
  /** A kind that is not given stays as it is; '' takes it away. */
  readonly save: (shop: string, pictures: BusinessCardPictures) => Promise<void>;
}

export function createBusinessCardPictures(folder: () => string): BusinessCardPictureStore {
  const base = (shop: string, kind: Kind): string => path.join(folder(), 'business-card', `${createHash('sha256').update(shop.trim()).digest('hex').slice(0, 24)}-${kind}`);
  const read = async (shop: string, kind: Kind): Promise<string> => {
    for (const type of ['png', 'jpeg']) {
      const bytes = await fs.readFile(`${base(shop, kind)}.${type}`).catch(() => null);
      if (bytes) return `data:image/${type};base64,${bytes.toString('base64')}`;
    }
    return '';
  };
  return {
    load: async (shop) => {
      if (!shop.trim()) return {};
      const [face, logo] = await Promise.all(KINDS.map((kind) => read(shop, kind)));
      return { ...(face ? { face } : {}), ...(logo ? { logo } : {}) };
    },
    save: async (shop, pictures) => {
      if (!shop.trim()) throw new Error('업체명이 비어 있습니다.');
      for (const kind of KINDS) {
        const given = pictures[kind];
        if (typeof given !== 'string') continue;
        const found = SHAPE.exec(given);
        if (given && (!found || given.length > MAX_CHARS)) throw new Error('쓸 수 없는 사진입니다. 다른 사진을 골라 주세요.');
        await Promise.all(['png', 'jpeg'].map((type) => fs.rm(`${base(shop, kind)}.${type}`, { force: true })));
        if (!found) continue;
        await fs.mkdir(path.dirname(base(shop, kind)), { recursive: true });
        await fs.writeFile(`${base(shop, kind)}.${found[1]}`, Buffer.from(found[2]!, 'base64'));
      }
    },
  };
}
