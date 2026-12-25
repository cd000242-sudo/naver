/**
 * Tells the search engines which addresses are new or changed (IndexNow: https://www.indexnow.org/documentation,
 * https://searchadvisor.naver.com/guide/indexnow-request). The key is public by design: it is served at /<key>.txt
 * to show that the sender owns the site. Runs after the deploy, when the pages already answer; never fails the job.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOST = 'leaderspro.kr';
export const KEY = 'a611724d10f9e29f73aa49f2599689f6';
export const ENDPOINTS = ['https://searchadvisor.naver.com/indexnow', 'https://api.indexnow.org/indexnow'];
const MAX = 500;

export const message = (urls) => ({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls });

/** Only addresses of this site, each once. */
export const ownUrls = (list) => [...new Set((Array.isArray(list) ? list : []).filter((url) => typeof url === 'string' && url.startsWith(`https://${HOST}/`)))].slice(0, MAX);

export async function notify(list, { fetchImpl = fetch, log = console.log } = {}) {
    const urls = ownUrls(list);
    if (!urls.length) { log('[search] nothing new to announce'); return []; }
    return Promise.all(ENDPOINTS.map(async (endpoint) => {
        try {
            const reply = await fetchImpl(endpoint, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(message(urls)), signal: AbortSignal.timeout(20_000) });
            log(`[search] ${new URL(endpoint).host}: HTTP ${reply.status} for ${urls.length} addresses`);
            return reply.status;
        } catch (error) {
            log(`::warning::[search] ${new URL(endpoint).host}: ${error.message}`);
            return 0;
        }
    }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    let list = [];
    try { list = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); } catch { console.log('[search] no address list'); }
    await notify(list);
}
