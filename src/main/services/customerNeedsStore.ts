/**
 * The topics found last, kept between runs (2027-01-01): finding them takes a minute and a half of the writing engine, so closing the
 * window must not cost that again. What was shown before is kept as well, for the next search to look elsewhere.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { NeedsCard } from '../../content/customerNeeds/customerNeeds.js';

const FILE_NAME = 'customer-needs-v1.json';
/** Three searches back. */
const SHOWN = 24;

export interface KeptNeeds {
  readonly jobs: string;
  readonly region: string;
  readonly foundAt: string;
  readonly words: number;
  readonly questions: number;
  readonly cards: readonly NeedsCard[];
  readonly shown: readonly string[];
}

function readKept(value: unknown): KeptNeeds | null {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<KeptNeeds>;
  const cards = (Array.isArray(raw.cards) ? raw.cards : []).filter((card) => typeof card?.title === 'string' && typeof card.keyword === 'string' && typeof card.request === 'string' && Array.isArray(card.typed) && Array.isArray(card.tips) && Array.isArray(card.quotes));
  return typeof raw.jobs === 'string' && cards.length > 0
    ? { jobs: raw.jobs, region: String(raw.region ?? ''), foundAt: String(raw.foundAt ?? ''), words: Number(raw.words) || 0, questions: Number(raw.questions) || 0, cards, shown: (Array.isArray(raw.shown) ? raw.shown : []).map(String) }
    : null;
}

export interface CustomerNeedsStore {
  readonly load: () => Promise<KeptNeeds | null>;
  readonly save: (found: Omit<KeptNeeds, 'shown'>) => Promise<KeptNeeds>;
}

export function createCustomerNeedsStore(folder: () => string): CustomerNeedsStore {
  const file = (): string => path.join(folder(), FILE_NAME);
  const load = async (): Promise<KeptNeeds | null> => {
    try { return readKept(JSON.parse(await fs.readFile(file(), 'utf8'))); } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[손님이 찾는 글감] 저장해 둔 것을 읽지 못했습니다:', (error as Error).message);
      return null;
    }
  };
  return {
    load,
    save: async (found) => {
      const before = await load();
      const earlier = before && before.jobs === found.jobs ? before.shown : [];
      const kept: KeptNeeds = { ...found, shown: [...found.cards.map(({ trouble }) => trouble), ...earlier].slice(0, SHOWN) };
      await fs.mkdir(folder(), { recursive: true });
      // Written beside the old file first: a computer that goes off in between must not leave half a file.
      await fs.writeFile(`${file()}.new`, JSON.stringify(kept, null, 1), 'utf8');
      await fs.rename(`${file()}.new`, file());
      return kept;
    },
  };
}
