/**
 * The published copy of the open boards as small files, so the app draws a list or a post without asking a server:
 * /data/board-list.json (every title), /data/posts/<id>.json (one post) and two small webp files of its first picture.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe } from './public-post-html.mjs';
import { inBatches } from './public-posts.mjs';

const WIDTHS = Object.freeze({ s: 480, m: 960 });
const QUALITY = 74;
const NEAR = 3;
/** Fields of a list row; the text of a post is never in the list. */
const ROW = ['id', 'board', 'title', 'nickname', 'isOperator', 'createdAt', 'notice', 'badge', 'noticeDate', 'attachments', 'commentable'];

async function shrink(source, target, width) {
    const { default: sharp } = await import('sharp');
    await sharp(source).resize({ width, withoutEnlargement: true }).webp({ quality: QUALITY }).toFile(target);
}

/** `Map(postId -> { s, m, w, h })`: the first picture of every post in two sizes. A picture that fails is left out. */
export async function writeSmallPictures(dist, posts, notes = []) {
    const jobs = posts.map((post) => ({ post, imageId: (post.imageIds ?? []).find((id) => post.pictures?.[id]?.src) })).filter((job) => job.imageId);
    const made = await inBatches(jobs, async ({ post, imageId }) => {
        const { src, width, height } = post.pictures[imageId];
        const base = src.replace(/\.jpg$/, '');
        try {
            const original = fs.readFileSync(path.join(dist, src));
            await Promise.all(Object.entries(WIDTHS).map(([name, size]) => shrink(original, path.join(dist, `${base}-${name}.webp`), size)));
            return [post.id, { s: `${base}-s.webp`, m: `${base}-m.webp`, w: width, h: height }];
        } catch (error) {
            notes.push(`${post.id}/${imageId} small: ${error.message}`);
            return null;
        }
    });
    return new Map(made.filter(Boolean));
}

/** One row of the list file. Only news rows carry a summary: the notice list shows none. */
export function listRow(post, picture = null) {
    const row = Object.fromEntries(ROW.filter((key) => post[key] !== undefined && post[key] !== '').map((key) => [key, post[key]]));
    return { ...row, ...(post.board === 'news' ? { excerpt: describe(post) } : {}), ...(picture ? { picture } : {}) };
}

export const listFile = (posts, pictures) => ({ v: 1, posts: posts.map((post) => listRow(post, pictures.get(post.id))) });

/** What to read next: the older posts of the same board; near the end the newest ones fill up. */
export function nearRows(posts, post, pictures) {
    const board = posts.filter((one) => one.board === post.board);
    const at = board.findIndex((one) => one.id === post.id);
    const next = [...board.slice(at + 1), ...board.slice(0, at)].slice(0, NEAR);
    return next.map((one) => {
        const { excerpt, attachments, ...row } = listRow(one, pictures.get(one.id));
        return row;
    });
}

/** The post as the app reads it: from its own file, or embedded in its page. */
export function postData(post, near = []) {
    const { mark, imageIds, ...rest } = post;
    return { ...rest, pictures: post.pictures ?? {}, near };
}

export function writePostFiles(dist, posts, pictures) {
    const folder = path.join(dist, 'data', 'posts');
    fs.mkdirSync(folder, { recursive: true });
    for (const post of posts) fs.writeFileSync(path.join(folder, `${post.id}.json`), JSON.stringify(postData(post, nearRows(posts, post, pictures))), 'utf8');
    fs.writeFileSync(path.join(dist, 'data', 'board-list.json'), JSON.stringify(listFile(posts, pictures)), 'utf8');
}
