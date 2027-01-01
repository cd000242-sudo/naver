/**
 * The shop form, kept between runs (2026-12-30, owner: "once all of my shop's information is in, it has to be remembered after an update").
 *
 * It lived in one variable of the window and was gone when the app closed. The file sits in userData, which the installer never touches.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';

const FILE_NAME = 'business-profile-v1.json';
const TEXT_FIELDS = ['name', 'phone', 'kakao', 'address', 'hours', 'region', 'extra', 'researchUrl', 'industry', 'faq', 'price', 'noCall', 'checkFirst', 'aftercare', 'manager', 'email', 'fax'] as const;
/** Longer than any field of the form lets a person type. */
const MAX_CHARS = 6_000;

export interface BusinessProfile extends Partial<Record<(typeof TEXT_FIELDS)[number], string>> {
  readonly name: string;
  readonly serviceArea: 'nationwide' | 'regional';
  readonly promoTarget: 'business' | 'product';
  readonly blogOwner: 'owner' | 'agency';
  /** Where the card stands in an article (image/businessCard.ts). */
  readonly cardPlaces: 'both' | 'end';
}

/** null when there is no shop in it. */
export function readBusinessProfile(value: unknown): BusinessProfile | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Record<string, unknown>;
  const texts = Object.fromEntries(TEXT_FIELDS.flatMap((key) => {
    const text = typeof raw[key] === 'string' ? (raw[key] as string).trim().slice(0, MAX_CHARS) : '';
    return text ? [[key, text]] : [];
  })) as Partial<Record<(typeof TEXT_FIELDS)[number], string>>;
  if (!texts.name) return null;
  return {
    ...texts,
    name: texts.name,
    serviceArea: raw.serviceArea === 'nationwide' ? 'nationwide' : 'regional',
    promoTarget: raw.promoTarget === 'product' ? 'product' : 'business',
    blogOwner: raw.blogOwner === 'agency' ? 'agency' : 'owner',
    cardPlaces: raw.cardPlaces === 'end' ? 'end' : 'both',
  };
}

export interface BusinessProfileStore {
  readonly load: () => Promise<BusinessProfile | null>;
  readonly save: (value: unknown) => Promise<BusinessProfile>;
}

export function createBusinessProfileStore(folder: () => string): BusinessProfileStore {
  const file = (): string => path.join(folder(), FILE_NAME);
  return {
    load: async () => {
      let text: string;
      try { text = await fs.readFile(file(), 'utf8'); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[업체 정보] 저장해 둔 것을 읽지 못했습니다:', (error as Error).message);
        return null;
      }
      try { return readBusinessProfile(JSON.parse(text)); } catch (error) {
        console.warn('[업체 정보] 저장 파일이 깨져 있습니다:', (error as Error).message);
        return null;
      }
    },
    save: async (value) => {
      const profile = readBusinessProfile(value);
      if (!profile) throw new Error('업체명이 비어 있습니다.');
      await fs.mkdir(folder(), { recursive: true });
      // Written beside the old file first: a computer that goes off in between must not leave half a form.
      const fresh = `${file()}.new`;
      await fs.writeFile(fresh, JSON.stringify(profile, null, 2), 'utf8');
      await fs.rename(fresh, file());
      return profile;
    },
  };
}
