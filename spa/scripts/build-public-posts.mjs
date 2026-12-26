/**
 * Runs after generate-static-route-pages: writes one real page per post of the open boards (dist/news/<id>.html,
 * dist/notice/<id>.html) with its pictures, the lists that link them, sitemap.xml and rss.xml, and the small files the
 * app draws from (public-post-files.mjs). The site must deploy even when the community does not answer, so any failure
 * ends as a warning with the last published copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { collectPosts, edgeReader, inBatches } from './public-posts.mjs';
import { ORIGIN, postPage, rssFeed, withLists, withSitemap } from './public-post-html.mjs';
import { listFile, nearRows, postData, writePostFiles, writeSmallPictures } from './public-post-files.mjs';
import { pageAssets, readManifest, withAssets, withListScreens } from './community-page.mjs';
import { loadScreens } from './prerender.mjs';
import { publicPostPath } from '../src/lib/publicPosts.mjs';

const spa = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUDGET_MS = 120_000;
const MAX_WIDTH = 1280;

const pictureName = (postId, imageId) => `/post-img/${postId}-${imageId}.jpg`;
const mark = (post) => createHash('sha256').update(JSON.stringify([post.title, post.body, post.attachments ?? []])).digest('hex').slice(0, 16);

async function published(fetchImpl, address, kind) {
    try {
        const reply = await fetchImpl(`${ORIGIN}${address}`, { signal: AbortSignal.timeout(15_000) });
        const type = reply.headers.get('content-type') ?? '';
        if (!reply.ok || !type.includes(kind === 'json' ? 'json' : 'image/jpeg')) return null;
        return kind === 'json' ? await reply.json() : Buffer.from(await reply.arrayBuffer());
    } catch {
        return null;
    }
}

async function toJpeg(bytes) {
    const { default: sharp } = await import('sharp');
    const { data, info } = await sharp(bytes).rotate().resize({ width: MAX_WIDTH, withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
}

async function savePicture({ dist, reader, fetchImpl, had }, post, imageId) {
    const src = pictureName(post.id, imageId);
    const old = had.get(post.id)?.pictures?.[imageId];
    const file = path.join(dist, src);
    const again = old?.width ? await published(fetchImpl, src, 'image') : null;
    if (again) {
        fs.writeFileSync(file, again);
        return { src, width: old.width, height: old.height };
    }
    const reply = await reader.picture(post.id, imageId);
    if (reply?.ok !== true || typeof reply.data !== 'string') throw new Error(reply?.code ?? 'no picture');
    const jpeg = await toJpeg(Buffer.from(reply.data, 'base64'));
    fs.writeFileSync(file, jpeg.data);
    return { src, width: jpeg.width, height: jpeg.height };
}

async function withPictures(context, posts, notes) {
    fs.mkdirSync(path.join(context.dist, 'post-img'), { recursive: true });
    const jobs = posts.flatMap((post) => post.imageIds.map((imageId) => ({ post, imageId })));
    const made = await inBatches(jobs, async ({ post, imageId }) => {
        try {
            return { id: post.id, imageId, picture: await savePicture(context, post, imageId) };
        } catch (error) {
            notes.push(`${post.id}/${imageId}: ${error.message}`);
            return null;
        }
    });
    return posts.map((post) => ({ ...post, pictures: Object.fromEntries(made.filter((one) => one?.id === post.id).map((one) => [one.imageId, one.picture])) }));
}

const softly = (notes, what, work, otherwise) => {
    try { return work(); } catch (error) { notes.push(`${what}: ${error.message}`); return otherwise; }
};

/** The common page with the files of one lazily loaded screen asked for at once. */
const withFiles = (html, manifest, page, notes) => (manifest ? softly(notes, 'page files', () => withAssets(html, pageAssets(manifest, page)), html) : html);

function writePages({ dist, screens, manifest, notes }, posts, small) {
    const template = withFiles(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), manifest, 'src/pages/PublicPostPage.tsx', notes);
    for (const board of ['news', 'notice']) {
        const list = posts.filter((post) => post.board === board);
        fs.mkdirSync(path.join(dist, board), { recursive: true });
        list.forEach((post, at) => {
            const near = [...list.slice(Math.max(0, at - 3), at), ...list.slice(at + 1, at + 6)].slice(0, 6);
            const data = postData(post, nearRows(posts, post, small));
            const drawn = screens ? softly(notes, `${post.id} screen`, () => screens.drawPost(data), '') : '';
            fs.writeFileSync(path.join(dist, `${publicPostPath(post)}.html`), postPage(template, post, near, { data, drawn }), 'utf8');
        });
    }
}

function writeLists({ dist, screens, manifest, notes }, posts, small) {
    const list = listFile(posts, small);
    const drawn = screens ? softly(notes, 'list screens', () => { screens.seedArchive(list); return screens.drawLists(); }, null) : null;
    for (const [route, boards] of [['community', ['news', 'notice']], ['news', ['news']], ['notice', ['notice']]]) {
        const file = path.join(dist, route, 'index.html');
        if (!fs.existsSync(file)) { console.warn(`::warning::[public-posts] no page for /${route}`); continue; }
        const page = withLists(withFiles(fs.readFileSync(file, 'utf8'), manifest, 'src/pages/CommunityEntry.tsx', notes), posts, boards);
        fs.writeFileSync(file, posts.length ? withListScreens(page, list, drawn) : page, 'utf8');
    }
}

/** Everything in one go; returns what changed since the published copy (addresses to tell the search engines about). */
export async function buildPublicPosts({ dist, sitemapSource, fetchImpl = fetch, stopAt = Date.now() + BUDGET_MS, screens = null }) {
    const before = (await published(fetchImpl, '/data/public-posts.json', 'json'))?.posts ?? [];
    const had = new Map(before.filter((post) => post && typeof post.id === 'string').map((post) => [post.id, post]));
    const reader = edgeReader({ fetchImpl, stopAt });
    const { posts: found, notes } = await collectPosts({ ask: reader.ask, previous: [...had.values()] });
    const posts = (await withPictures({ dist, reader, fetchImpl, had }, found, notes)).map((post) => ({ ...post, mark: mark(post) }));
    const small = await writeSmallPictures(dist, posts, notes);
    const context = { dist, screens, manifest: readManifest(dist), notes };
    writeLists(context, posts, small);
    writePages(context, posts, small);
    writePostFiles(dist, posts, small);
    fs.mkdirSync(path.join(dist, 'data'), { recursive: true });
    fs.writeFileSync(path.join(dist, 'data', 'public-posts.json'), JSON.stringify({ v: 1, posts }), 'utf8');
    fs.writeFileSync(path.join(dist, 'sitemap.xml'), withSitemap(fs.readFileSync(sitemapSource, 'utf8'), posts), 'utf8');
    if (posts.length) fs.writeFileSync(path.join(dist, 'rss.xml'), rssFeed(posts), 'utf8');
    const changed = posts.filter((post) => had.get(post.id)?.mark !== post.mark);
    const urls = changed.map((post) => ORIGIN + publicPostPath(post));
    return { posts, notes, urls: urls.length ? [...urls, ...new Set(changed.map((post) => `${ORIGIN}/${post.board}`))] : [] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const screens = await loadScreens(spa).catch((error) => { console.warn(`::warning::[public-posts] screens are not drawn ahead: ${error.message}`); return null; });
        const { posts, notes, urls } = await buildPublicPosts({ dist: path.join(spa, 'dist'), sitemapSource: path.join(spa, '..', 'payment-page', 'sitemap.xml'), screens });
        notes.slice(0, 10).forEach((note) => console.warn(`::warning::[public-posts] ${note}`));
        if (process.env.RUNNER_TEMP) fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'search-urls.json'), JSON.stringify(urls), 'utf8');
        console.log(`[public-posts] ${posts.length} posts, ${posts.reduce((sum, post) => sum + Object.keys(post.pictures).length, 0)} pictures, ${urls.length} addresses to announce`);
    } catch (error) {
        console.warn(`::warning::[public-posts] skipped: ${error.message}`);
    }
}
