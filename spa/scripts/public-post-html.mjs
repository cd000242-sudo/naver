// Pure pieces of the public post pages: text -> HTML, page head, sitemap and RSS. No network, no files.
import { parseRichBody } from '../src/lib/communityRich.mjs';
import { splitLinks } from '../src/lib/plainLinks.mjs';
import { EMBED_ID, publicPostPath } from '../src/lib/publicPosts.mjs';

export const ORIGIN = 'https://leaderspro.kr';
const SITE = '리더스프로';
const BOARD_NAME = { notice: '공지사항', news: '최근 소식' };
const GREETING = /^안녕하세요[.!]?\s*리더남입니다[.!]?\s*(?:\p{Extended_Pictographic}\uFE0F?\s*)*/u;

export const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const own = (href) => href.startsWith(`${ORIGIN}/`) || href === ORIGIN;
const link = (href, inner) => `<a href="${esc(href)}"${own(href) ? '' : ' rel="noopener nofollow"'}>${inner}</a>`;
const inline = (text) => splitLinks(text).map((part) => (part.href ? link(part.href, esc(part.x)) : esc(part.x))).join('');
const runs = (list) => list.map((run) => {
    let html = esc(run.x);
    if (run.i) html = `<em>${html}</em>`;
    if (run.b) html = `<strong>${html}</strong>`;
    return run.href ? link(run.href, html) : html;
}).join('');

/** A plain notice: "■" lines are headings, "•" and "1." lines are lists, the rest are paragraphs. */
export function plainHtml(body) {
    const out = [];
    let open = '';
    const close = () => { if (open) out.push(`</${open}>`); open = ''; };
    const item = (tag, text) => { if (open !== tag) { close(); out.push(`<${tag}>`); open = tag; } out.push(`<li>${inline(text)}</li>`); };
    for (const raw of String(body ?? '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) { close(); continue; }
        const bullet = /^[•\-]\s+(.+)$/.exec(line);
        const step = /^\d{1,2}\.\s+(.+)$/.exec(line);
        if (bullet) item('ul', bullet[1]);
        else if (step) item('ol', step[1]);
        else { close(); out.push(line.startsWith('■') ? `<h2>${inline(line.slice(1).trim())}</h2>` : `<p>${inline(line)}</p>`); }
    }
    close();
    return out.join('');
}

function blockHtml(block, pictures) {
    switch (block.t) {
        case 'p': return `<p>${runs(block.c)}</p>`;
        case 'h': return block.l === 3 ? `<h3>${runs(block.c)}</h3>` : `<h2>${runs(block.c)}</h2>`;
        case 'quote': return `<blockquote><p>${runs(block.c)}</p></blockquote>`;
        case 'ul': case 'ol': return `<${block.t}>${block.items.map((one) => `<li>${runs(one)}</li>`).join('')}</${block.t}>`;
        case 'img': {
            const pic = pictures?.[block.id];
            if (!pic) return '';
            const size = pic.width && pic.height ? ` width="${pic.width}" height="${pic.height}"` : '';
            return `<figure><img src="${esc(pic.src)}" alt="${esc(block.alt)}"${size} loading="lazy" /></figure>`;
        }
        default: return '<hr />';
    }
}

export function bodyHtml(post) {
    const rich = post.format === 'rich' ? parseRichBody(post.body) : { ok: false };
    return rich.ok ? rich.blocks.map((block) => blockHtml(block, post.pictures)).join('') : plainHtml(post.body);
}

/** Up to 150 characters for search results: the opening words without the greeting. */
export function describe(post) {
    const words = bodyHtml(post).replace(/<\/(p|li|h2|h3)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().replace(GREETING, '');
    const letters = [...words];
    return letters.length > 150 ? `${letters.slice(0, 149).join('').trimEnd()}…` : words;
}

/** The page is readable for the moment before the app draws over it. */
const CALM = 'max-width:860px;margin:0 auto;padding:96px 20px 60px;line-height:1.8';
const pictureList = (post) => (post.imageIds ?? []).map((id) => post.pictures?.[id]?.src).filter(Boolean).map((src) => `${ORIGIN}${src}`);
const day = (iso) => (Number.isFinite(Date.parse(iso)) ? new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 10) : '');

function articleHtml(post, siblings) {
    const files = (post.attachments ?? []).map((file) => `<li>${esc(file.name)}</li>`).join('');
    const more = siblings.map((one) => `<li><a href="${publicPostPath(one)}">${esc(one.title)}</a></li>`).join('');
    return `<main style="${CALM}"><article><p><a href="/community">커뮤니티</a> › <a href="/${post.board}">${BOARD_NAME[post.board]}</a></p>`
        + `<h1>${esc(post.title)}</h1><p><time datetime="${esc(post.createdAt)}">${day(post.createdAt)}</time> · 리더남</p>${bodyHtml(post)}`
        + (files ? `<h2>첨부파일</h2><ul>${files}</ul>` : '')
        + `</article>${more ? `<nav><h2>다른 글</h2><ul>${more}</ul></nav>` : ''}</main>`;
}

function structured(post) {
    const url = ORIGIN + publicPostPath(post);
    const images = pictureList(post);
    return JSON.stringify({ '@context': 'https://schema.org', '@graph': [
        { '@type': 'Article', '@id': `${url}#article`, headline: post.title, description: describe(post), inLanguage: 'ko-KR',
            datePublished: post.createdAt, dateModified: post.updatedAt || post.createdAt, mainEntityOfPage: url,
            image: images.length ? images : [`${ORIGIN}/og/${post.board === 'news' ? 'community' : 'notice'}.jpg`],
            author: { '@type': 'Person', name: '리더남', url: `${ORIGIN}/` }, publisher: { '@id': `${ORIGIN}/#organization` } },
        { '@type': 'BreadcrumbList', itemListElement: [
            { '@type': 'ListItem', position: 1, name: '커뮤니티', item: `${ORIGIN}/community` },
            { '@type': 'ListItem', position: 2, name: BOARD_NAME[post.board], item: `${ORIGIN}/${post.board}` },
            { '@type': 'ListItem', position: 3, name: post.title, item: url }] },
    ] }).replace(/</g, '\\u003c');
}

const attr = (html, find, value) => {
    const next = html.replace(find, (whole, before) => `${before}${esc(value)}"`);
    if (!find.test(html)) throw new Error(`page head is missing ${find}`);
    return next;
};

/** Title, description, canonical and link-card tags of one page. */
export function withHead(template, { title, description, url, image }) {
    let html = template.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`);
    for (const [find, value] of [
        [/(<meta name="description" content=")[^"]*"/, description], [/(<link rel="canonical" href=")[^"]*"/, url],
        [/(<meta property="og:title" content=")[^"]*"/, title], [/(<meta property="og:description" content=")[^"]*"/, description],
        [/(<meta property="og:url" content=")[^"]*"/, url], [/(<meta name="twitter:title" content=")[^"]*"/, title],
        [/(<meta name="twitter:description" content=")[^"]*"/, description],
        ...(image ? [[/(<meta property="og:image" content=")[^"]*"/, image], [/(<meta name="twitter:image" content=")[^"]*"/, image]] : []),
    ]) html = attr(html, find, value);
    return html;
}

const intoRoot = (html, inner) => {
    if (!html.includes('<div id="root">')) throw new Error('page has no #root');
    return html.replace('<div id="root">', () => `<div id="root">${inner}`);
};

export function postPage(template, post, siblings = []) {
    const [image] = pictureList(post);
    const card = image ?? `${ORIGIN}/og/${post.board === 'notice' ? 'updates' : 'community'}.jpg`;
    // The site-wide <noscript> text has a heading of its own; this page already carries its whole text.
    let html = withHead(template.replace(/<noscript>(?:(?!<\/noscript>)[\s\S])*<h1[\s\S]*?<\/noscript>/g, ''), { title: `${post.title} | ${SITE}`, description: describe(post), url: ORIGIN + publicPostPath(post), image: card });
    html = attr(html, /(<meta property="og:type" content=")[^"]*"/, 'article');
    html = html.replace('</head>', () => `<script type="application/ld+json">${structured(post)}</script>\n</head>`);
    html = intoRoot(html, articleHtml(post, siblings));
    const { pictures, ...rest } = post;
    const data = JSON.stringify({ ...rest, pictures: pictures ?? {} }).replace(/</g, '\\u003c');
    return html.replace('</body>', () => `<script type="application/json" id="${EMBED_ID}">${data}</script>\n</body>`);
}

const listHtml = (name, posts) => `<section><h2>${name}</h2><ul>${posts.map((post) => `<li><a href="${publicPostPath(post)}">${esc(post.title)}</a> <time datetime="${esc(post.createdAt)}">${day(post.createdAt)}</time><p>${esc(describe(post))}</p></li>`).join('')}</ul></section>`;

/** A board list page (or /community with both boards) that links every post. */
export function withLists(html, posts, boards) {
    const sections = boards.map((board) => [board, posts.filter((post) => post.board === board)]).filter(([, list]) => list.length);
    return sections.length ? intoRoot(html, `<main>${sections.map(([board, list]) => listHtml(BOARD_NAME[board], list)).join('')}</main>`) : html;
}

export function withSitemap(sitemap, posts) {
    const lists = ['news', 'notice'].map((board) => [board, posts.find((post) => post.board === board)]).filter(([, newest]) => newest);
    const entry = (path, iso, priority, images = []) => `  <url>\n    <loc>${ORIGIN}${path}</loc>\n${day(iso) ? `    <lastmod>${day(iso)}</lastmod>\n` : ''}    <priority>${priority}</priority>\n`
        + `${images.map((src) => `    <image:image><image:loc>${esc(src)}</image:loc></image:image>\n`).join('')}  </url>`;
    const add = [...lists.map(([board, newest]) => entry(`/${board}`, newest.createdAt, '0.8')),
        ...posts.map((post) => entry(publicPostPath(post), post.updatedAt || post.createdAt, '0.7', pictureList(post)))];
    if (!add.length) return sitemap;
    const spaced = sitemap.includes('xmlns:image') ? sitemap : sitemap.replace('<urlset ', '<urlset xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" ');
    return spaced.replace('</urlset>', () => `${add.join('\n')}\n</urlset>`);
}

export function rssFeed(posts, limit = 30) {
    const when = (iso) => new Date(iso).toUTCString();
    const items = posts.slice(0, limit).map((post) => {
        const url = ORIGIN + publicPostPath(post);
        const html = bodyHtml(post).replace(/src="\//g, `src="${ORIGIN}/`).replace(/\]\]>/g, ']]&gt;');
        return `    <item>\n      <title>${esc(post.title)}</title>\n      <link>${url}</link>\n      <guid isPermaLink="true">${url}</guid>\n      <category>${BOARD_NAME[post.board]}</category>\n`
            + `      <pubDate>${when(post.createdAt)}</pubDate>\n      <description>${esc(describe(post))}</description>\n      <content:encoded><![CDATA[${html}]]></content:encoded>\n    </item>`;
    });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>리더스프로 소식</title>\n    <link>${ORIGIN}/community</link>\n`
        + `    <atom:link href="${ORIGIN}/rss.xml" rel="self" type="application/rss+xml" />\n    <description>블로그 하는 분께 필요한 AI 소식과 리더스프로 업데이트입니다.</description>\n    <language>ko-KR</language>\n`
        + `${posts.length ? `    <lastBuildDate>${when(posts[0].createdAt)}</lastBuildDate>\n` : ''}${items.join('\n')}\n  </channel>\n</rss>\n`;
}
