// src/main/services/homefeedPictureFinder.ts
// [2026-12-28] The picture of one 「오늘의 홈판」 topic: news search -> the article about it -> that article's own main photo, made
// small. Only for looking at in the app: it is never put into a post. Found pictures are kept on disk for as long as a topic
// lives, so opening the app again asks nobody. A topic without a fitting photo simply has none.
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { HomefeedTodayStory } from '../../analytics/homefeedToday.js';
import { newsSearchUrl, parseNewsHits, pickNewsForStory, SURE_SCORE, type PickedNews } from '../../analytics/homefeedPictures.js';

export interface HomefeedPicture {
  /** Small JPEG as a data URL. */
  readonly image: string;
  /** Who published the article the photo is from. */
  readonly source: string;
}

export interface HomefeedPictureSource {
  readonly fetchText: (url: string) => Promise<string>;
  /** Address of the article's main photo. */
  readonly articlePhoto: (page: string) => Promise<string | undefined>;
  readonly fetchImage: (url: string) => Promise<Buffer>;
  /** undefined when the bytes are no picture, or one too small to show. */
  readonly shrink: (buffer: Buffer) => Promise<string | undefined>;
  readonly read: (id: string) => Promise<HomefeedPicture | null | undefined>;
  readonly write: (id: string, picture: HomefeedPicture | null) => Promise<void>;
}

const AT_ONCE = 4;
const ARTICLES_TRIED = 3;

/** One topic is looked up once, however often the screen asks; at most four at a time. */
export function createHomefeedPictureFinder(source: HomefeedPictureSource): (story: HomefeedTodayStory) => Promise<HomefeedPicture | null> {
  const known = new Map<string, Promise<HomefeedPicture | null>>();
  const waiting: Array<() => void> = [];
  let running = 0;
  const turn = async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= AT_ONCE) await new Promise<void>((resolve) => { waiting.push(resolve); });
    else running += 1;
    try { return await work(); } finally {
      const next = waiting.shift();
      if (next) next(); else running -= 1;
    }
  };

  const articles = async (story: HomefeedTodayStory): Promise<PickedNews[]> => {
    const found: PickedNews[] = [];
    for (const keyword of [...new Set(story.angles.map((angle) => angle.keyword))]) {
      found.push(...pickNewsForStory(story, keyword, parseNewsHits(await source.fetchText(newsSearchUrl(keyword)))));
      if (found.some((hit) => hit.score >= SURE_SCORE)) break;
    }
    return found.sort((a, b) => b.score - a.score).filter((hit, index, all) => all.findIndex((other) => other.page === hit.page) === index);
  };
  const photo = async (url: string | undefined): Promise<string | undefined> => (url ? source.shrink(await source.fetchImage(url)) : undefined);

  const search = async (story: HomefeedTodayStory): Promise<HomefeedPicture | null> => {
    const list = await articles(story);
    for (const hit of list.slice(0, ARTICLES_TRIED)) {
      const image = await source.articlePhoto(hit.page).then(photo).catch(() => undefined);
      if (image) return { image, source: hit.press };
    }
    return null;
  };

  return (story) => {
    const before = known.get(story.id);
    if (before) return before;
    const work = (async () => {
      const saved = await source.read(story.id).catch(() => undefined);
      if (saved !== undefined) return saved;
      const picture = await turn(() => search(story));
      await source.write(story.id, picture).catch((error) => console.warn('[HomefeedPicture] 사진을 저장하지 못했습니다:', (error as Error)?.message));
      return picture;
    })();
    // A failed connection is not an answer: the next look at the screen may try again.
    const answer = work.catch((error) => {
      known.delete(story.id);
      console.warn('[HomefeedPicture] 사진을 찾지 못했습니다:', (error as Error)?.message);
      return null;
    });
    known.set(story.id, answer);
    return answer;
  };
}

const KEEP_MS = 3 * 24 * 60 * 60 * 1000;
/** "No photo" is asked again sooner: the news of a fresh topic may still be coming. */
const KEEP_NONE_MS = 3 * 60 * 60 * 1000;

/** Pictures on disk, one small file per topic. Files of topics that are gone are cleared once per start. */
export function createPictureStore(folder: () => string, now: () => number = Date.now): Pick<HomefeedPictureSource, 'read' | 'write'> {
  const file = (id: string): string => path.join(folder(), `${createHash('sha1').update(id).digest('hex')}.json`);
  let cleared: Promise<void> | null = null;
  const clear = async (): Promise<void> => {
    const names = (await fs.readdir(folder()).catch(() => [] as string[])).filter((name) => /^[0-9a-f]{40}\.json$/.test(name));
    await Promise.all(names.map(async (name) => {
      const target = path.join(folder(), name);
      if (now() - (await fs.stat(target)).mtimeMs > KEEP_MS) await fs.unlink(target);
    }).map((job) => job.catch(() => undefined)));
  };
  return {
    async read(id) {
      cleared ??= clear();
      const raw = await fs.readFile(file(id), 'utf8').catch(() => '');
      if (!raw) return undefined;
      const saved = JSON.parse(raw) as { at?: unknown; picture?: { image?: unknown; source?: unknown } | null };
      const age = now() - Number(saved.at);
      if (!(age >= 0 && age < (saved.picture ? KEEP_MS : KEEP_NONE_MS))) return undefined;
      const { image, source } = saved.picture ?? {};
      if (!saved.picture) return null;
      return typeof image === 'string' && /^data:image\/jpeg;base64,/.test(image) ? { image, source: typeof source === 'string' ? source : '' } : undefined;
    },
    async write(id, picture) {
      await fs.mkdir(folder(), { recursive: true });
      await fs.writeFile(file(id), JSON.stringify({ at: now(), picture }), 'utf8');
    },
  };
}
