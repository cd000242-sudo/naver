import type { MenuNews } from '../lib/useCommunityNews';
import NewBadge from './NewBadge';
import NewMark from './NewMark';

/** Next to 커뮤니티 in the menu: how many posts and comments are new, or NEW! for someone who has never opened it. */
function CommunityNewsMark({ news }: { news: MenuNews }) {
    if (news.count > 0) return <NewBadge count={news.count} max={99} size="md" title={news.title} />;
    return news.fresh ? <NewMark /> : null;
}

export default CommunityNewsMark;
