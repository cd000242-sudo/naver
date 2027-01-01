import { Link } from 'react-router-dom';
import { ALL_BOARD, boardLabel, communityPath, type BoardConfig } from '../../lib/communityModel.mjs';

/** The first line of a post: back to the list it was opened from, named. */
function BackLink({ boardId, boards, platform }: { boardId: string; platform?: string; boards: readonly BoardConfig[] }) {
    const name = boardId === ALL_BOARD ? '전체글' : boardLabel(boardId, boards);
    return <Link className="cm-back" to={communityPath({ board: boardId, platform })} aria-label={`${name} 목록으로`}><span aria-hidden="true">‹</span> {name}</Link>;
}

export default BackLink;
