import { useMemo } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { PublishedPictures } from '../components/community/publishedPictures';
import { normalizePost } from '../lib/communityData';
import { communityPath, parseCommunityQuery } from '../lib/communityModel.mjs';
import { embeddedPictures, readEmbeddedPost } from '../lib/publicPosts.mjs';
import { useCommunityVisit } from '../lib/useCommunityNews';
import { useSiteSession } from '../lib/useSiteSession';
import { GuestReader } from './GuestCommunityPage';

/**
 * /news/<id> and /notice/<id>: the public address of a post of an open board (what a search result or a shared link
 * opens). A visitor reads it here at once, from the copy built into the page; a member goes to the community itself.
 */
function PublicPostPage({ board }: { board: 'news' | 'notice' }) {
    const { postId = '' } = useParams();
    const location = useLocation();
    const site = useSiteSession(location.pathname);
    useCommunityVisit();
    const target = communityPath({ board, post: postId });
    const view = useMemo(() => parseCommunityQuery(target.slice(target.indexOf('?'))), [target]);
    const raw = useMemo(() => readEmbeddedPost(postId), [postId]);
    const first = useMemo(() => (raw ? normalizePost(raw) : null), [raw]);
    const pictures = useMemo(() => embeddedPictures(raw), [raw]);
    if (site.community || !view.post) return <Navigate to={view.post ? target : communityPath({ board })} replace />;
    return (
        <PublishedPictures.Provider value={pictures}>
            <GuestReader view={view} next={target} legacy={Boolean(site.leword)} first={first} />
        </PublishedPictures.Provider>
    );
}

export default PublicPostPage;
