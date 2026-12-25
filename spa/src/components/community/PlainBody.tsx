import { splitLinks } from '../../lib/plainLinks.mjs';

/** The body of a plain-text post, line breaks kept. `links` (operator notices only) turns the addresses in it into links. */
function PlainBody({ body, links = false }: { body: string; links?: boolean }) {
    if (!links) return <div className="cm-body">{body}</div>;
    return (
        <div className="cm-body">
            {splitLinks(body).map((part, at) => (part.href
                ? <a key={at} href={part.href} target="_blank" rel="noopener noreferrer">{part.x}</a>
                : part.x))}
        </div>
    );
}

export default PlainBody;
