import { useState } from 'react';
import type { PostItem } from '../../../lib/communityData';
import { pickRowThumb } from '../../../lib/communityThumb.mjs';
import { publishedPicture } from '../../../lib/useBoardArchive';
import PostThumb from '../PostThumb';

type Props = {
    post: PostItem;
    /** How wide the picture is drawn (the `sizes` of the picture files). */
    sizes: string;
    /** On the first screen: fetched at once, before the rest of the page. */
    eager?: boolean;
};

/**
 * The picture of a post in a list: the small published file when there is one, the server's own thumbnail for a post
 * newer than the last publication, a quiet tile for a post without a picture. The box has its shape from the start.
 */
function PostPicture({ post, sizes, eager = false }: Props) {
    const [lost, setLost] = useState(false);
    const file = lost ? null : publishedPicture(post.id);
    const thumb = pickRowThumb(post);
    if (file) {
        return (
            <span className="rd-pic">
                <img src={file.s} srcSet={`${file.s} 480w, ${file.m} 960w`} sizes={sizes} alt="" width={file.w || undefined} height={file.h || undefined}
                    loading={eager ? 'eager' : 'lazy'} decoding={eager ? 'sync' : 'async'} onError={() => setLost(true)} />
            </span>
        );
    }
    return (
        <span className={`rd-pic${thumb.has ? '' : ' is-none'}`} aria-hidden="true">
            {thumb.has ? <PostThumb postId={post.id} thumbId={thumb.id} thumbUrl={thumb.url} /> : <img src="/favicon-192x192.png" alt="" width={56} height={56} />}
        </span>
    );
}

export default PostPicture;
