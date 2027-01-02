// A benchmark's suggested headline, captures, and search demand do not prove
// that multiple publishers wrote on the same topic. Verify original titles.
const DAY = 86400000;
const list = x => Array.isArray(x) ? x : [];
const positive = x => Number.isSafeInteger(x) && x > 0 ? x : null;
const clean = (s, limit) => {
  if (typeof s !== 'string' || s.length > limit) return '';
  const text = s.normalize('NFKC');
  if (text.length > limit || /[<>\x00-\x1f\x7f]|https?:|무조건|완치보장|확정수익|상위노출보장/i.test(text)) return '';
  return text.replace(/\s+/g, ' ').trim();
};
const key = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function recent(s, now) {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s)) return false;
  const ms = Date.parse(s), day = Date.parse(s.slice(0, 10));
  return now >= ms && now - ms < 7 * DAY && Number.isFinite(day) &&
    new Date(day).toISOString().slice(0, 10) === s.slice(0, 10);
}

function naverPost(url) {
  const post = /^\/([a-z0-9_-]{2,50})\/([1-9]\d{0,19})\/?$/i.exec(url.pathname);
  const q = url.searchParams;
  if (post && url.search) return null;
  if (!post && (url.pathname !== '/PostView.naver' || q.size !== 2 || !q.has('blogId') || !q.has('logNo'))) return null;
  const id = (post?.[1] ?? q.get('blogId')).toLowerCase();
  const number = post?.[2] ?? q.get('logNo');
  if (!/^[a-z0-9_-]{2,50}$/.test(id) || !/^[1-9]\d{0,19}$/.test(number)) return null;
  return { publisher: 'naver:' + id, url: 'https://blog.naver.com/' + id + '/' + number };
}

// Collapse www/mobile aliases and self-hosted subdomains. Preserve independent
// blog tenants on hosted services, where using the parent would lose them all.
function article(raw) {
  if (typeof raw !== 'string' || raw.length > 420 || !/^https:\/\//i.test(raw) || /[\s\\\x00-\x1f]/.test(raw)) return null;
  try {
    const u = new URL(raw), host = u.hostname;
    if (u.username || u.password || u.port || /[\x00-\x1f\x7f\\]/.test(decodeURIComponent(u.pathname)) ||
        !/^(?:[a-z0-9](?:[-a-z0-9]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ||
        /\.(?:local|internal|localhost|invalid|lan|home)$/.test(host)) return null;
    if (/^(?:m\.)?blog\.naver\.com$/.test(host)) return naverPost(u);
    if (/^(?:.*\.)?naver\.com$/.test(host) || /^\/+$/.test(u.pathname) && !/^\?p=\d+$/.test(u.search)) return null;
    if (u.search && !/^\?(?:p|id|no|articleId|articleNo|idx|idxno)=\d+$/.test(u.search)) return null;
    const tenant = /(?:^|\.)([a-z0-9-]+)\.(tistory|blogspot|wordpress)\.com$/.exec(host);
    const depth = /\.(co|com|org|or|go|net|ne|ac)\.[a-z]{2}$/.test(host) ? 3 : 2;
    const publisher = tenant ? tenant[1] + '.' + tenant[2] + '.com' : host.split('.').slice(-depth).join('.');
    u.hash = '';
    return u.href.length <= 420 ? { publisher, url: u.href } : null;
  } catch { return null; }
}

function inspect(source, now) {
  if (!recent(source?.publishedAt, now) || source.platform === 'news-ranking') return null;
  const target = article(source.url), title = clean(source.title, 180);
  if (!target || !title) return null;
  const { publisher, url } = target;
  const name = clean(source.name, 65) || new URL(url).hostname;
  const at = Date.parse(source.publishedAt);
  return { publisher, at, content: key(title), ref: { title, name, url, publishedAt: new Date(at).toISOString() } };
}

function contains(content, phrase) {
  const at = content.indexOf(phrase);
  if (at < 0) return false;
  // '모델 12' and '모델 120' are not the same product.
  return !(/\d$/.test(phrase) && /\d/.test(content[at + phrase.length] || '')) &&
    !(/^\d/.test(phrase) && /\d/.test(content[at - 1] || ''));
}

function fragment(text) {
  const terms = text.split(' ');
  // A date, unfinished predicate, or generic descriptor alone is not an entity.
  const last = terms.at(-1);
  if (/^(?:적도|입은|모델|양의|끓이|손잡|신청|그대로|정리|배운|나온|받은|되는|쓰는|제발|최신|조건|대상|AI)$/i.test(last)) return true;
  return !terms.some(word => !/^(?:\d+[년월일]?|마지막날|오늘|내일|이번달|올해)$/.test(word));
}

function prefixes(keyword, query) {
  const parts = keyword.split(' ');
  const terms = parts.map((_, i) => parts.slice(0, i + 1).join(' ')).reverse();
  const measured = terms.find(t => key(t) === query);
  // Do not reduce a measured multi-word query to an unrelated broad term.
  if (measured && (measured === keyword || query.length >= 4 && measured.includes(' ') && !fragment(measured))) return [measured];
  // A headline fragment can supply a narrower shared phrase. Keep the lead
  // entity/model; never search arbitrary word pairs in the middle of a title.
  return terms.filter(t => t === keyword || (parts.length >= 4 && t.includes(' ') && !fragment(t)));
}

function observation(candidate, channel, now) {
  if (candidate?.recommended !== true || !recent(candidate.capturedAt, now) ||
      (candidate.status && candidate.status !== 'review-now')) return null;
  const keyword = clean(candidate.keyword, 80), category = clean(candidate.category, 60);
  if (!category || key(keyword).length < 2) return null;
  const m = candidate.metrics, query = key(clean(m?.query, 80));
  const articles = list(candidate.sources).map(s => inspect(s, now)).filter(Boolean);
  if (!articles.length) return null;
  let single = null;
  for (const text of prefixes(keyword, query)) {
    const phrase = key(text);
    if (phrase.length < 2 || !/[가-힣a-z]/.test(phrase) || /^(?:\d+[년월일]?)+$/.test(phrase)) continue;
    const hits = articles.filter(a => contains(a.content, phrase));
    if (!hits.length) continue;
    const exact = phrase === query && recent(m?.measuredAt, now);
    const values = !exact ? null : {
      searchVolume: m.searchVolumeLt10 ? null : positive(m.searchVolume),
      documentCount: m.manyPosts || m.documentCountMeasured === false ? null : positive(m.documentCount),
      measuredAt: m.measuredAt,
      ...(positive(m.bid) && { bid: m.bid }),
    };
    const match = { keyword: text, phrase, category, channel, hits, values };
    if (uniquePublishers(hits) >= 2) return match;
    if (text === keyword || exact) single = match;
  }
  return single;
}

function uniquePublishers(hits) {
  return new Map(hits.map(a => [a.publisher, a])).size;
}

function collect(board, channel, now) {
  if (board?.generatedAt && !recent(board.generatedAt, now)) return [];
  const groups = new Map();
  for (const c of list(board?.candidates)) {
    const r = observation(c, channel, now);
    if (!r) continue;
    const old = groups.get(r.phrase);
    if (!old) groups.set(r.phrase, r);
    else {
      const latest = r.values && (!old.values || Date.parse(r.values.measuredAt) > Date.parse(old.values.measuredAt));
      groups.set(r.phrase, { ...old, hits: old.hits.concat(r.hits), values: latest ? r.values : old.values });
    }
  }
  return [...groups.values()].map(r => {
    const overlap = uniquePublishers(r.hits);
    if (overlap < 2) return null;
    const sorted = [...r.hits].sort((a, b) => b.at - a.at || a.ref.url.localeCompare(b.ref.url));
    const sources = sorted.filter((s, i) => sorted.findIndex(a => a.publisher === s.publisher) === i)
      .slice(0, 3).map(a => a.ref);
    const current = uniquePublishers(sorted.filter(a => now - a.at < DAY));
    const previous = uniquePublishers(sorted.filter(a => now - a.at >= DAY));
    // The same blog can be observed in both time windows. Do not add the counts
    // or interpret lack of earlier evidence as proof that a topic is new.
    const history = board.windowDays >= 7 || previous ? ' · 직전 6일 ' + previous + '곳' : '';
    const label = channel==='애드센스' && board.fallbackLabel ? board.fallbackLabel+' · ' : '';
    const reason = label + '최근 7일 수집 표본 ' + overlap + '곳 · 최근 24시간 ' + current + '곳' + history;
    const item = { keyword:r.keyword, category:r.category, channel, overlap, sources, signalAt: sorted[0].at,
      reason, sourceUrl: sources[0].url, ...(r.values || { searchVolume:null, documentCount:null }) };
    return { current, item };
  }).filter(Boolean);
}

export function strategyWatch(adsense, homefeed, now = Date.now()) {
  if (!Number.isFinite(now)) return [];
  const groups = [...collect(adsense, '애드센스', now), ...collect(homefeed, '홈판', now)];
  return groups.sort((a,b) => b.current - a.current || b.item.signalAt - a.item.signalAt ||
    b.item.overlap - a.item.overlap || a.item.keyword.localeCompare(b.item.keyword, 'ko'))
    .slice(0, 60).map(g => g.item);
}
