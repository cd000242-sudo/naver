/**
 * What the community pages get on top of the common page: the files their screen needs are asked for at once (instead
 * of one after another), the list data is inside the page, and the first screen is already drawn (prerender.mjs).
 * Everything here is an extra: a page without it opens as before.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ARCHIVE_ID } from '../src/lib/boardArchive.mjs';

/** Things the home page and the music player want early; on a reading page they only take the line. */
const NOT_HERE = [
    /[ \t]*<link rel="preload" as="image" href="\/images\/hero-[^>]*>\r?\n?/g,
    /[ \t]*<link rel="preconnect" href="https:\/\/(?:www\.youtube\.com|s\.ytimg\.com)"[^>]*>\r?\n?/g,
];

/** `{ styles, scripts }` of one lazily loaded page, in the order the browser would fetch them. */
export function pageAssets(manifest, entry) {
    const styles = new Set();
    const scripts = new Set();
    const visit = (key) => {
        const chunk = manifest[key];
        if (!chunk || scripts.has(chunk.file)) return;
        scripts.add(chunk.file);
        (chunk.imports ?? []).forEach(visit);
        (chunk.css ?? []).forEach((file) => styles.add(file));
    };
    if (!manifest[entry]) throw new Error(`no chunk for ${entry}`);
    visit(entry);
    return { styles: [...styles], scripts: [...scripts] };
}

export function readManifest(dist) {
    try {
        return JSON.parse(fs.readFileSync(path.join(dist, '.vite', 'manifest.json'), 'utf8'));
    } catch {
        return null;
    }
}

export function withAssets(html, { styles, scripts }) {
    const calm = NOT_HERE.reduce((page, find) => page.replace(find, ''), html);
    const fresh = (files) => files.filter((file) => !calm.includes(`"/${file}"`));
    const links = [
        ...fresh(styles).map((file) => `<link rel="stylesheet" crossorigin href="/${file}">`),
        ...fresh(scripts).map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`),
    ];
    return links.length ? calm.replace('</head>', () => `${links.join('\n')}\n</head>`) : calm;
}

const inScript = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

/** Puts the right drawn screen into #root before the first paint. Kept tiny: it runs on every community page. */
const CHOOSE = `(function(){try{
var d=document,q=new URLSearchParams(location.search),p=location.pathname.replace(/(\\.html)?\\/?$/,''),post=q.get('post')||'';
var board=p==='/news'?'news':p==='/notice'?'notice':q.get('board')||'';
var name=q.get('write')?'':post?'post':board;
var nav=d.getElementById('lp-snap-nav'),page=d.getElementById('lp-snap-'+name),root=d.getElementById('root');
if(!nav||!root)return;
root.innerHTML=nav.innerHTML+'<main style="min-height:100vh;padding-top:0">'+(page?page.innerHTML:'')+'</main>';
var saved=null;try{saved=localStorage.getItem('leaderspro.community.session.v1')||localStorage.getItem('leaderspro.leword.session.v2')}catch(e){}
var login=root.querySelector('.site-nav-login');if(saved&&login)login.style.visibility='hidden';
if(/^[A-Za-z0-9_-]{1,80}$/.test(post)&&d.getElementById('${ARCHIVE_ID}').textContent.indexOf('"id":"'+post+'"')>0){
var l=d.createElement('link');l.rel='preload';l.as='fetch';l.crossOrigin='anonymous';l.href='/data/posts/'+post+'.json';d.head.appendChild(l)}
}catch(e){}})();`;

/** `screens`: `{ nav, news, notice, post }` as HTML, or null: then only the data goes in and #root keeps its links. */
export function withListScreens(html, list, screens) {
    const data = `<script type="application/json" id="${ARCHIVE_ID}">${inScript(list)}</script>`;
    const drawn = screens
        ? `${Object.entries(screens).map(([name, body]) => `<template id="lp-snap-${name}">${body}</template>`).join('\n')}\n<script>${CHOOSE}</script>`
        : '';
    // Right behind #root: the links a search engine reads stay in the page as it was sent.
    const at = html.indexOf('<div id="root">');
    const end = at < 0 ? -1 : closingOf(html, at);
    if (end < 0) throw new Error('page has no #root');
    return `${html.slice(0, end)}\n${data}\n${drawn}${html.slice(end)}`;
}

/** Where the <div> that opens at `at` ends (after its closing tag); -1 when it never does. */
function closingOf(html, at) {
    const tags = /<(\/?)div\b[^>]*>/g;
    tags.lastIndex = at;
    let depth = 0;
    for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
        depth += tag[1] ? -1 : 1;
        if (depth === 0) return tags.lastIndex;
    }
    return -1;
}
