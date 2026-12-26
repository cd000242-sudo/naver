/**
 * Runs in the build only (scripts/prerender.mjs), never in the browser: draws the first screen of the open boards with
 * the very components the app uses, so the page a reader receives already looks like the app.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import Navbar from './components/Navbar';
import PostPreview from './components/community/PostPreview';
import ReadingShell from './components/community/reading/ReadingShell';
import { boardList, communityPath, parseCommunityQuery } from './lib/communityModel.mjs';
import { seedPublished } from './lib/publishedPost';
import { seedArchive } from './lib/useBoardArchive';
import { normalizePost } from './lib/communityData';
import { GuestReader } from './pages/GuestCommunityPage';

type Raw = Record<string, unknown> & { id: string; board: string };

const draw = (address: string, screen: JSX.Element) => renderToStaticMarkup(<StaticRouter location={address}>{screen}</StaticRouter>);
const reader = (target: string, raw: Raw | null = null) => (
    <GuestReader view={parseCommunityQuery(target.slice(target.indexOf('?')))} next={target} legacy={false} first={raw ? normalizePost(raw) : null} />
);

export { seedArchive };

/** `{ nav, news, notice, post }`: the menu, the two lists, and the quiet page shown while a post is fetched. */
export function drawLists(): Record<string, string> {
    const list = (board: string) => draw(communityPath({ board }), reader(communityPath({ board })));
    return {
        nav: draw(communityPath({ board: 'news' }), <Navbar />),
        news: list('news'),
        notice: list('notice'),
        post: draw(communityPath({ board: 'news' }), <ReadingShell post><PostPreview post={null} boards={boardList(null)} boardId="news" /></ReadingShell>),
    };
}

/** The whole page of one post: menu and text, as the app draws them for a visitor. */
export function drawPost(raw: Raw): string {
    seedPublished(raw);
    const address = `/${raw.board}/${raw.id}`;
    const screen = draw(address, reader(communityPath({ board: raw.board, post: raw.id }), raw));
    return `${draw(address, <Navbar />)}<main style="min-height:100vh;padding-top:0">${screen}</main>`;
}
