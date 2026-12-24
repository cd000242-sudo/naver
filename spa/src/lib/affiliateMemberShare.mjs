function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

export function publicProductUrl(lane, value) {
  const url = httpsUrl(value);
  if (!url) return '';
  if (lane === 'coupang' && /^(?:(?:www|m)\.)?coupang\.com$/.test(url.hostname)) {
    const id = /^\/(?:vp|vm)\/products\/(\d+)\/?$/.exec(url.pathname)?.[1];
    if (!id) return '';
    const canonical = new URL('https://www.coupang.com/vp/products/' + id);
    for (const field of ['itemId', 'vendorItemId']) {
      const variant = url.searchParams.get(field);
      if (variant && /^\d+$/.test(variant)) canonical.searchParams.set(field, variant);
    }
    return canonical.href;
  }
  if (lane === 'brandconnect' && /^(?:smartstore|brand)\.naver\.com$/.test(url.hostname)
      && /^\/[\w.-]+\/products\/\d+\/?$/.test(url.pathname)) return url.origin + url.pathname;
  return '';
}

export function issuedLink(lane, value) {
  const url = httpsUrl(String(value || '').trim());
  if (!url) return '';
  const host = url.hostname, path = url.pathname;
  if (lane === 'toss' && host === 'toss.im' && /^\/_m\/[\w-]+\/?$/.test(path)) return url.origin + path.replace(/\/$/, '');
  if (lane === 'brandconnect' && host === 'naver.me' && /^\/[\w-]+\/?$/.test(path)) return url.origin + path.replace(/\/$/, '');
  if (lane === 'brandconnect' && host === 'brandconnect.naver.com' && /^\/affiliates\/[\w-]+\/?$/.test(path)) return url.href;
  if (lane === 'coupang' && host === 'link.coupang.com' && /^\/a\/[\w-]+\/?$/.test(path)) return url.href;
  return '';
}

export function shareStorageKey(member, lane, { productId, canonical, brand, name }) {
  if (!member || !['coupang', 'toss', 'brandconnect'].includes(lane)) return '';
  const identity = productId ? ['id', String(productId)] : canonical ? ['url', canonical] : name ? ['name', brand || '', name] : null;
  return identity ? 'leword.affiliate.share.v1.' + JSON.stringify([member, lane, ...identity]) : '';
}

/** Where a member issues their own link. With a space ID and a search word, Brand Connect opens on that search. */
export function officialIssueUrl(lane, spaceId = '', query = '') {
  if (lane === 'coupang') return 'https://partners.coupang.com/';
  if (lane === 'toss') return 'https://sharelink.toss.im/links/best-ranking';
  if (lane === 'brandconnect') {
    if (!/^[\w-]+$/.test(spaceId)) return 'https://brandconnect.naver.com/';
    const products = 'https://brandconnect.naver.com/' + spaceId + '/affiliate/products';
    const word = String(query || '').trim();
    return word ? products + '/search?query=' + encodeURIComponent(word) + '&tab=product' : products;
  }
  return '';
}

export function clipboardIssuedLink(lane, text) {
  const urls = String(text || '').match(/https:\/\/[^\s<>"']+/gi) || [];
  const links = new Set(urls.map(url => issuedLink(lane, url.replace(/[).,\]]+$/, ''))).filter(Boolean));
  return links.size === 1 ? [...links][0] : '';
}

export function productImageUrl(value) { return httpsUrl(value)?.href || ''; }

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

export function shareContent(name, link, image) {
  const img = productImageUrl(image);
  const safeLink = httpsUrl(link)?.href;
  if (!safeLink) return null;
  return {
    plain: [name, safeLink, img].filter(Boolean).join('\n'),
    html: '<a href="' + escapeHtml(safeLink) + '">' + (img ? '<img src="' + escapeHtml(img) + '" alt="' + escapeHtml(name) + '"><br>' : '') + escapeHtml(name) + '</a>',
  };
}
