import { useLocation } from 'react-router-dom';
import RequireLogin from '../components/auth/RequireLogin';
import { useCommunityVisit } from '../lib/useCommunityNews';
import { useSiteSession } from '../lib/useSiteSession';
import CommunityPage from './CommunityPage';
import GuestCommunityPage from './GuestCommunityPage';
import { loadArchive } from '../lib/useBoardArchive';
import { loadCommunityFeed, peekCommunityFeed } from '../lib/communityFeed';
import { loadCommunitySession } from '../lib/communitySession';

/** The member feed brings every permitted first page. No board is marked read by opening the menu. */
export function prepareBoards() {
    void loadArchive();
    const view = { board: 'news', page: 1, sort: 'latest' } as const;
    if (loadCommunitySession() && !peekCommunityFeed(view)) void loadCommunityFeed(view);
}

/** /community: a member gets the community exactly as before; a visitor without a login reads the open boards. */
function CommunityEntry() {
    const location = useLocation();
    const site = useSiteSession(location.pathname);
    useCommunityVisit(); // either screen counts as looking at the community: the number in the top menu starts over
    if (site.community) return <RequireLogin area="community"><CommunityPage key={site.community.userId} /></RequireLogin>;
    return <GuestCommunityPage legacy={Boolean(site.leword)} />;
}

export default CommunityEntry;
