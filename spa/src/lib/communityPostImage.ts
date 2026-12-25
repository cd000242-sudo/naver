/**
 * One picture of a post, fetched when it comes into view (forum contract 1114 §3). The answer is a base64 JPEG that
 * becomes a data address for <img>; anything that is not a JPEG shows nothing. Pictures are kept in memory for this
 * visit only (a few at a time), never in storage. The first request carries no token: the address says which picture,
 * and a hidden or deleted post answers NOT_FOUND. So does a private post, and a member then asks once more with the
 * login, which only the writer and the operator get an answer to.
 */
import { COMMUNITY_ACTIONS } from './communityContract.mjs';
import { toJpegDataUrl } from './communityImage.mjs';
import { loadCommunitySession } from './communitySession';
import { askPicture, askRoutes, memberReadRoutes } from './communityTransport';

export type PostImageResult = { ok: true; src: string } | { ok: false; message: string };

const KEEP = 24;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const remembered = new Map<string, string>();
const failed = (message = '사진을 불러오지 못했어요.'): PostImageResult => ({ ok: false, message });

export function clearPostImageCache(): void {
    remembered.clear();
}

/** The same picture asked for with the login (a private post); null for a visitor. */
async function askWithLogin(postId: string, imageId: string): Promise<Record<string, unknown> | null> {
    const token = loadCommunitySession()?.communityToken;
    if (!token) return null;
    return (await askRoutes(memberReadRoutes({ action: COMMUNITY_ACTIONS.postImage, postId, imageId, communityToken: token }))).payload;
}

/** The picture `imageId` of post `postId` as an address an <img> can show. Never throws. */
export async function fetchPostImage(postId: string, imageId: string): Promise<PostImageResult> {
    if (!ID.test(postId) || !ID.test(imageId)) return failed();
    const key = `${postId}:${imageId}`;
    const known = remembered.get(key);
    if (known) return { ok: true, src: known };
    const open = (await askPicture(COMMUNITY_ACTIONS.postImage, postId, imageId)).payload;
    const payload = open?.ok === false && open.code === 'NOT_FOUND' ? await askWithLogin(postId, imageId) : open;
    const src = payload?.ok === true ? toJpegDataUrl(payload.mime, payload.data) : '';
    if (!src) return failed();
    remembered.set(key, src);
    if (remembered.size > KEEP) remembered.delete(remembered.keys().next().value as string);
    return { ok: true, src };
}
