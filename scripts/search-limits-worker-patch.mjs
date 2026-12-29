/**
 * NAVER's search limits of 2027-01-25 for the leword-keyword-api Worker. Like coupang-worker-patch.mjs this edits the CURRENT
 * deployed source: every search goes through naverSearch(), which changes nothing before that day. From then on it asks 20 at a
 * time, finds the newest articles among 60 of the best matches (`sort=date` is gone) and never passes "200" on as a count.
 */
const MARK = 'async function naverSearch(address, init)';

export const HELPER = `
/* NAVER search from 2027-01-25: 20 items a request, start up to 181, no sort=date, and total stops at 200 (= "200 or more"). */
const NAVER_LIMITS_FROM = Date.parse('2027-01-25T00:00:00+09:00');
${MARK} {
  if (Date.now() < NAVER_LIMITS_FROM) return fetch(address, init);
  const url = new URL(address);
  const asked = Number(url.searchParams.get('display')) || 10;
  const newest = url.searchParams.get('sort') === 'date';
  const wanted = newest ? 60 : Math.min(asked, 100);
  url.searchParams.set('display', String(Math.min(20, wanted)));
  if (newest) url.searchParams.set('sort', 'sim');
  let found = null;
  for (let start = 1; start <= wanted; start += 20) {
    url.searchParams.set('start', String(start));
    const response = await fetch(url.href, init);
    if (!response.ok) { if (found) break; return response; }
    const page = await response.json().catch(() => null);
    const items = page && Array.isArray(page.items) ? page.items : [];
    found = found ? { ...found, items: [...found.items, ...items] } : { ...page, items };
    if (items.length < 20) break;
  }
  if (newest) found.items = found.items.slice().sort((a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0));
  found.items = found.items.slice(0, asked);
  if (Number(found.total) >= 200) { delete found.total; found.totalCapped = true; }
  return new Response(JSON.stringify(found), { status: 200, headers: { 'Content-Type': 'application/json' } });
}
`;

const once = (source, from, to) => {
  if (source.split(from).length !== 2) throw new Error(`Worker structure changed; inspect current code before patching: ${from.slice(0, 60)}`);
  return source.replace(from, () => to);
};

export function patchSearchLimits(source) {
  const current = source.replace(/\r\n/g, '\n');
  if (current.includes(MARK)) return current;
  const searches = current.split('https://openapi.naver.com/v1/search/').length - 1;
  let moved = 0;
  let next = current.replace(/\bfetch\((\s*`https:\/\/openapi\.naver\.com\/v1\/search\/)/g, (_, rest) => { moved += 1; return `naverSearch(${rest}`; });
  if (!moved || moved !== searches) throw new Error(`Worker structure changed: ${searches} searches, ${moved} recognised`);
  // The board of Coupang goods wrote 0 when there was no total.
  next = once(next, 'docs = Number(parsed.total || 0);', 'docs = parsed.total == null ? null : Number(parsed.total);');
  // keyword-docs names the words that are over the cap, so that a screen can say "200 or more" instead of nothing.
  next = once(next, 'if (Number.isFinite(total)) docs[keyword] = total;', 'if (Number.isFinite(total)) docs[keyword] = total; else if (parsed && parsed.totalCapped) many.push(keyword);');
  next = once(next, 'return json({ ok: true, docs });', 'return json({ ok: true, docs, many });');
  const at = next.lastIndexOf('const docs = {};', next.indexOf('docs[keyword] = total; else if'));
  if (at < 0) throw new Error('Worker structure changed: the answer of keyword-docs was not found');
  next = `${next.slice(0, at)}const many = [];\n        ${next.slice(at)}`;
  return `${next.trimEnd()}\n${HELPER}`;
}
