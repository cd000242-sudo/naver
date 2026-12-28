// Today's home-feed topics for the Better Life Naver app: dist/data/homefeed-app.json (see src/lib/homeAppFeed.ts).
// The rules live in the site's TypeScript, so they are bundled here instead of being written a second time.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const script = fileURLToPath(import.meta.url);
const spa = resolve(dirname(script), '..');

export async function loadFeedRules() {
  const bundle = await build({ entryPoints: [join(spa, 'src/lib/homeAppFeed.ts')], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent' });
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
}

export async function writeAppFeed({ board, packs, out, now = Date.now() }) {
  const { buildAppFeed } = await loadFeedRules();
  const feed = buildAppFeed(JSON.parse(readFileSync(board, 'utf8')), JSON.parse(readFileSync(packs, 'utf8')), now);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(feed)}\n`);
  return feed;
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  const arg = (name, fallback) => process.argv.find((item) => item.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  try {
    const feed = await writeAppFeed({
      board: arg('board', join(spa, 'public/data/homefeed-benchmarks.json')),
      packs: arg('packs', join(spa, 'public/data/homefeed-benchmark-angles.json')),
      out: arg('out', join(spa, 'dist/data/homefeed-app.json')),
    });
    console.log(`앱 첫 화면 글감 ${feed.stories.length}개 · 각도 ${feed.stories.reduce((sum, story) => sum + story.angles.length, 0)}개`);
  } catch (error) {
    // The site goes out without the file; the app keeps showing the last one it received.
    console.warn(`::warning::앱 첫 화면 글감을 만들지 못했습니다: ${error instanceof Error ? error.message : error}`);
  }
}
