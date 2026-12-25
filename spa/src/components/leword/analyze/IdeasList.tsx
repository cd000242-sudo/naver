import type { KinPostIdea } from '../../../lib/keywordApi';
import CopyButton from '../now/CopyButton';
import KeywordGraph from '../shared/KeywordGraph';

/** Titles made by the reader's own AI subscription. Each title is copied with one press. */
export default function IdeasList({ ideas }: { ideas: KinPostIdea[] }) {
    return (
        <section className="an-ideas" aria-label="내 AI가 만든 글감">
            <h2>내 AI가 만든 글감 <b>{ideas.length}</b></h2>
            <ul>
                {ideas.map((idea) => (
                    <li key={idea.keyword}>
                        <strong>{idea.keyword}</strong> <KeywordGraph keyword={idea.keyword} />
                        {(idea.clickWhy || idea.why) && <p>{idea.clickWhy || idea.why}</p>}
                        {([['검색용', idea.seo], ['홈판용', idea.home]] as const).filter(([, title]) => title).map(([label, title]) => (
                            <div key={label}><span>{label}</span><em>{title}</em><CopyButton className="pb-copy" text={() => title}>복사</CopyButton></div>
                        ))}
                    </li>
                ))}
            </ul>
        </section>
    );
}
