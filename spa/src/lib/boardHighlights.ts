import type { PostItem } from './communityData';
import { normalizePlatform, promoPlatformOf } from './communityPlatform.mjs';

/** The weekly list is site-wide. Keep its ranking without filling gaps with unrelated posts. */
export function boardHighlights(weekly: PostItem[], board: string, platform?: string): PostItem[] {
    return weekly.filter((post) =>
        post.likes > 0 && !post.hidden && !post.locked && !post.isPrivate &&
        (board === 'all' || post.board === board) &&
        (board !== 'promo' || promoPlatformOf(post) === normalizePlatform(platform))
    ).slice(0, board === 'all' ? 10 : 4);
}
