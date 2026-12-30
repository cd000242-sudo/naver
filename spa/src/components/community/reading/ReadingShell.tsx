import type { ReactNode } from 'react';
import '../../../styles/light-page.css';
import '../community.css';
import '../community-detail.css';
import '../community-speed.css';
import '../community-forum.css';
import './reading.css';
import '../community-lists.css';

type Props = {
    /** The row of boards above a list; a post page has none (its first line is the way back). */
    tabs?: ReactNode;
    /** A post is read in one narrow column; a list uses the whole width. */
    post?: boolean;
    children: ReactNode;
};

/** The white one-column page of the open boards and of every post: no side menu, nothing above the title. */
function ReadingShell({ tabs = null, post = false, children }: Props) {
    return (
        <div className="lp cm cm-read">
            <div className={post ? 'rd-column' : 'rd-wide'}>
                {tabs}
                {children}
            </div>
        </div>
    );
}

export default ReadingShell;
