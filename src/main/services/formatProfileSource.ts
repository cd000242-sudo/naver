/**
 * [v2.11.416] Downloads the daily "추천 서식" file and hands it to the editor (automation/formatProfileRemote.ts).
 * Network first, the last good download as the fallback, the built-in profile when neither exists. Nothing here can
 * stop a post: every failure ends in "keep what the app already has".
 */
import axios from 'axios';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { renameWithRetry } from '../../automation/safeStateRename.js';
import {
  HOMEFEED_FORMAT_URL, currentRemoteFormatProfile, describeRemoteFormatProfile, parseRemoteFormatProfile, setRemoteFormatProfile,
  type RemoteFormatSwitches,
} from '../../automation/formatProfileRemote.js';
import { RECOMMENDED_FORMAT_PROFILE } from '../../automation/recommendedFormatProfile.js';

const CACHE_FILE = 'homefeed-format-cache.json';
/** The file changes once a day; the app asks again a few times a day so a long-running app follows it. */
export const FORMAT_PROFILE_REFRESH_MS = 6 * 60 * 60_000;

export interface FormatProfileSourceDeps {
  fetchJson(url: string): Promise<unknown>;
  readCache(): Promise<string | null>;
  writeCache(text: string): Promise<void>;
  log(message: string): void;
}
export interface FormatProfileRefresh { readonly source: 'network' | 'cache' | 'none'; readonly profile: RemoteFormatSwitches | null }

const same = (a: RemoteFormatSwitches | null, b: RemoteFormatSwitches | null): boolean =>
  Boolean(a && b) && a!.measuredOn === b!.measuredOn && a!.posts === b!.posts
  && a!.subheading === b!.subheading && a!.emphasis === b!.emphasis && a!.divider === b!.divider;

export function createFormatProfileSource(deps: FormatProfileSourceDeps) {
  const apply = (profile: RemoteFormatSwitches): void => {
    const unchanged = same(currentRemoteFormatProfile(), profile);
    setRemoteFormatProfile(profile);
    if (!unchanged) deps.log(describeRemoteFormatProfile(RECOMMENDED_FORMAT_PROFILE, profile));
  };
  return {
    async refresh(): Promise<FormatProfileRefresh> {
      try {
        const raw = await deps.fetchJson(HOMEFEED_FORMAT_URL);
        const profile = parseRemoteFormatProfile(raw);
        if (profile) {
          apply(profile);
          await deps.writeCache(JSON.stringify(raw)).catch(() => undefined);
          return { source: 'network', profile };
        }
      } catch { /* site outage: the last good download below */ }
      try {
        const cached = await deps.readCache();
        const profile = cached ? parseRemoteFormatProfile(JSON.parse(cached)) : null;
        if (profile) { apply(profile); return { source: 'cache', profile }; }
      } catch { /* unreadable cache: built-in profile */ }
      return { source: 'none', profile: currentRemoteFormatProfile() };
    },
  };
}

async function fetchPublicJson(url: string): Promise<unknown> {
  const response = await axios.get(url, { timeout: 15_000, maxRedirects: 3, maxContentLength: 200_000,
    headers: { Accept: 'application/json' }, validateStatus: status => status === 200 });
  return response.data;
}

/** Real wiring: the cache lives in the app's user-data folder. */
export function createUserDataFormatProfileSource(userData: () => string, log: (message: string) => void = message => console.log(message)) {
  const cacheFile = () => path.join(userData(), CACHE_FILE);
  return createFormatProfileSource({
    fetchJson: fetchPublicJson,
    readCache: () => readFile(cacheFile(), 'utf8').catch(() => null),
    writeCache: async text => {
      await mkdir(userData(), { recursive: true });
      const temporary = `${cacheFile()}.tmp`;
      await writeFile(temporary, text, 'utf8');
      renameWithRetry(temporary, cacheFile());
    },
    log,
  });
}
