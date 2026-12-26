import { Fragment, useMemo, type CSSProperties } from 'react';
import { plainBlocks, type PlainBlock } from '../../lib/plainBlocks.mjs';
import { splitLinks } from '../../lib/plainLinks.mjs';

/** Words with their addresses as links (operator notices only). */
function Words({ text }: { text: string }) {
    return (
        <>
            {splitLinks(text).map((part, at) => (part.href
                ? <a key={at} href={part.href} target="_blank" rel="noopener noreferrer">{part.x}</a>
                : <Fragment key={at}>{part.x}</Fragment>))}
        </>
    );
}

function Block({ block }: { block: PlainBlock }) {
    switch (block.t) {
        case 'h': return <h2><Words text={block.x} /></h2>;
        case 'ul': return <ul>{block.items.map((item, at) => <li key={at}><Words text={item} /></li>)}</ul>;
        // A list that goes on after an empty line keeps its number (the circles are drawn from --from).
        case 'ol': return <ol start={block.start} style={{ '--from': block.start - 1 } as CSSProperties}>{block.items.map((item, at) => <li key={at}><Words text={item} /></li>)}</ol>;
        default: return <p>{block.lines.map((line, at) => <Fragment key={at}>{at ? <br /> : null}<Words text={line} /></Fragment>)}</p>;
    }
}

/** The body of a plain-text post, line breaks kept. `links` (operator notices only): headings, lists and addresses are drawn as such. */
function PlainBody({ body, links = false }: { body: string; links?: boolean }) {
    const blocks = useMemo(() => (links ? plainBlocks(body) : []), [body, links]);
    if (!links) return <div className="cm-body">{body}</div>;
    return <div className="cm-body cm-rich-body">{blocks.map((block, at) => <Block key={at} block={block} />)}</div>;
}

export default PlainBody;
