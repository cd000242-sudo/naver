/**
 * [2026-12-29 owner] Where a member makes their own commission link, and what such a link looks like. The rules are the ones
 * the LEWORD site already uses (affiliateMemberShare.mjs).
 *
 * The app opens the member's own screen and recognises the link the member copied there. It never presses 「링크 발급」, never
 * reads the platform's product or commission lists: Naver blocks link issuing for a week when it is called by a machine.
 */
export type AffiliateLane = 'brandconnect' | 'coupang' | 'toss';
export const isAffiliateLane = (value: unknown): value is AffiliateLane => value === 'brandconnect' || value === 'coupang' || value === 'toss';

function httpsUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url : null;
  } catch { return null; }
}

/** `space` is the member's own Brand Connect number. Without it their front page opens. Toss has no search by name. */
export function affiliateIssueUrl(lane: AffiliateLane, word: string, space = ''): string {
  const query = word.replace(/\s+/g, ' ').trim();
  if (lane === 'toss') return 'https://sharelink.toss.im/links/best-ranking';
  if (lane === 'coupang') {
    const plain = query.replace(/[\s/?#%&]+/g, ' ').trim();
    return `https://partners.coupang.com/${plain ? `#affiliate/ws/link/0/${encodeURIComponent(plain)}` : ''}`;
  }
  return /^\d{8,}$/.test(space)
    ? `https://brandconnect.naver.com/${space}/affiliate/products/search?query=${encodeURIComponent(query)}&tab=product`
    : 'https://brandconnect.naver.com/';
}

function issuedLink(lane: AffiliateLane, value: string): string {
  const url = httpsUrl(value);
  if (!url) return '';
  const { hostname: host, pathname: path } = url;
  if (lane === 'toss' && host === 'toss.im' && /^\/_m\/[\w-]+\/?$/.test(path)) return url.origin + path.replace(/\/$/, '');
  if (lane === 'brandconnect' && host === 'naver.me' && /^\/[\w-]+\/?$/.test(path)) return url.origin + path.replace(/\/$/, '');
  if (lane === 'brandconnect' && host === 'brandconnect.naver.com' && /^\/affiliates\/[\w-]+\/?$/.test(path)) return url.href;
  if (lane === 'coupang' && host === 'link.coupang.com' && /^\/a\/[\w-]+\/?$/.test(path)) return url.href;
  return '';
}

/** The member's link in a copied text. '' when there is none, or more than one to choose from. */
export function affiliateLinkIn(lane: AffiliateLane, text: string): string {
  const urls = text.slice(0, 5000).match(/https:\/\/[^\s<>"']+/gi) ?? [];
  const links = new Set(urls.map((url) => issuedLink(lane, url.replace(/[).,\]]+$/, ''))).filter(Boolean));
  return links.size === 1 ? [...links][0] : '';
}

/** The Brand Connect number out of a copied address of any page after login. Digits alone may be a phone or an account number. */
export function affiliateSpaceIn(text: string): string {
  return /^(?:https:\/\/)?brandconnect\.naver\.com\/(\d{8,})(?:[/?#]|$)/.exec(text.trim())?.[1] ?? '';
}
