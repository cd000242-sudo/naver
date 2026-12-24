// Toss and Brand Connect goods sit behind a member's login and may not be passed on (their terms).
// An older app can still write the list into the repository, so the built site never carries it either way.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const LANES = ['toss', 'brandconnect'];

export function withoutGoods(snapshot) {
  const sites = snapshot?.sites && typeof snapshot.sites === 'object' ? snapshot.sites : {};
  return {
    ...snapshot,
    sites: Object.fromEntries(Object.entries(sites).map(([lane, site]) => [lane, LANES.includes(lane)
      ? { label: site?.label, items: [], collectedAt: null, status: 'stopped' }
      : site])),
  };
}

const file = process.argv[2];
if (file && existsSync(file)) {
  const snapshot = JSON.parse(readFileSync(file, 'utf8'));
  const dropped = LANES.reduce((sum, lane) => sum + (snapshot.sites?.[lane]?.items?.length ?? 0), 0);
  writeFileSync(file, JSON.stringify(withoutGoods(snapshot)));
  console.log(`[affiliate] goods kept off the site: ${dropped}`);
}
