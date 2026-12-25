import { useState } from 'react';
import { loadAudit } from '../../../lib/rankAudit';

const POSTS_SHOWN = 6;

/** Before the first search: the reader's own newest posts to press, when the rank tab has seen the blog. */
export default function RadarStart({ onPick }: { onPick: (url: string) => void }) {
    const [posts] = useState(() => (loadAudit()?.rows ?? []).slice(0, POSTS_SHOWN));
    return (
        <div className="nw-card an-start is-wide">
            <div className="nw-card-copy">
                <h2>내 글이 답인 질문을 찾아 드립니다</h2>
                <p className="nw-proof">글 주소를 넣으면 지식인과 카페에서 같은 것을 묻는 글을 찾아, 지금 많이 읽히는 순서로 보여 드립니다. 그 자리에 답을 남기면 읽던 사람을 내 글로 부를 수 있습니다.</p>
                {posts.length > 0 ? (
                    <div className="an-today">
                        <h3>내 최근 글로 바로 찾기</h3>
                        <ul>{posts.map((post) => <li key={post.link}><button type="button" onClick={() => onPick(post.link)}><strong>{post.title}</strong><small>{post.publishedAt}</small></button></li>)}</ul>
                    </div>
                ) : <p className="rk-when">주소 대신 주제를 넣어도 됩니다. 예: 엔진오일 교체주기</p>}
            </div>
        </div>
    );
}
