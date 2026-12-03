import * as cheerio from 'cheerio';
import { isIP } from 'node:net';
import type { Element } from 'domhandler';
import { isIssueBlockedUrl, normalizeIssueUrl } from '../urlPolicy.js';

export interface ArticlePhotoEvidence {
  readonly image: string;
  readonly caption?: string;
  readonly credit?: string;
}

const MAX_HTML_BYTES = 1024 * 1024;
const MAX_IMAGES = 8;
const EXPLICIT_BODY_SELECTOR = '[itemprop="articleBody"], #dic_area, .newsct_article, #articleBodyContents, '
  + '#newsEndContents, #article-view-content-div, .article-body, .article_body, #articleBody, #articleText';
const BODY_SELECTOR = `${EXPLICIT_BODY_SELECTOR}, article`;
const EXCLUDED_TAGS = 'nav, aside, header, footer, script, style, noscript, template, iframe, '
  + '[role="navigation"], [role="complementary"], [hidden], [aria-hidden="true"]';
const EXCLUDED_CLASS = /(?:^|[\s_-])(?:ad|ads|advert|advertisement|banner|related|recommend|recommended|recommendation|logo|social|share|navigation|tracking)(?:$|[\s_-])/i;
const NON_CONTENT_WIDGET = /(?:^|[\s_-])(?:reporter|byline|by[_-]line|author|avatar|profile|ico|icon|google[_-]news|openlink|thistime[_-]news)(?:$|[\s_-])/i;
const EDITOR_PROFILE = /(?:^|\s)(?:editor|editor[_-](?:info|img))(?:$|\s)/i;
const CAPTION_SELECTOR = 'figcaption, .caption, .img_desc, .image-caption, .photo_caption, .photo-caption, .photo_credit';
const shortText = (value: string | undefined, max = 350): string => String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Lexical SSRF guard for extracted URLs. No DNS, redirects, or fetching happens in this helper. */
function publicHttpUrl(value: string, base?: string): string | undefined {
  try {
    const url = new URL(value, base);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined;
    // Article CDN addresses are hostnames. Refuse all IP literals, including URL-normalized decimal IPv4.
    if (isIP(host) || host.includes(':') || !host.includes('.') || /(?:^|\.)(?:localhost|local|internal|lan)$/.test(host)) return undefined;
    url.hash = '';
    return url.href;
  } catch { return undefined; }
}

export function resolveArticlePhotoUrl(value: string, pageUrl: string): string | undefined {
  const url = publicHttpUrl(value, pageUrl);
  return url && !isIssueBlockedUrl(url) ? url : undefined;
}

function imageUrl($: cheerio.CheerioAPI, node: Element, pageUrl: string): string | undefined {
  const image = $(node);
  const sources = ['data-original', 'data-src', 'data-lazy-src', 'data-url'].map(name => image.attr(name));
  const srcset = image.attr('data-srcset') || image.attr('srcset') || image.closest('picture').find('source[srcset]').first().attr('srcset');
  const variants = String(srcset || '').split(',').map(part => {
    const [url, size] = part.trim().split(/\s+/);
    return { url, size: Number.parseFloat(size || '1') || 1 };
  }).sort((a, b) => b.size - a.size);
  for (const value of [...sources, ...variants.map(v => v.url), image.attr('src')]) {
    if (!value) continue;
    const url = resolveArticlePhotoUrl(value.trim(), pageUrl);
    if (url) return url;
  }
  return undefined;
}

function excludedImage($: cheerio.CheerioAPI, node: Element): boolean {
  const image = $(node);
  for (const dimension of ['width', 'height']) {
    const value = image.attr(dimension);
    if (value && /^\d+(?:px)?$/i.test(value.trim()) && Number.parseInt(value, 10) <= 32) return true;
  }
  return image.add(image.parents()).toArray().some(element => {
    const item = $(element);
    const labels = `${item.attr('id') || ''} ${item.attr('class') || ''}`;
    return EXCLUDED_CLASS.test(labels) || NON_CONTENT_WIDGET.test(labels) || EDITOR_PROFILE.test(labels)
      || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(item.attr('style') || '');
  });
}

function nearbyEvidence($: cheerio.CheerioAPI, node: Element): Pick<ArticlePhotoEvidence, 'caption' | 'credit'> {
  const image = $(node);
  const figure = image.closest('figure');
  const wrapper = figure.length ? figure : image.parent();
  const localWrapper = !wrapper.is(`${BODY_SELECTOR}, main`) && (figure.length > 0 || wrapper.find('img').length === 1);
  const explicit = localWrapper ? shortText(wrapper.find(CAPTION_SELECTOR).first().text()) : '';
  const alt = shortText(image.attr('alt'));
  const anchor = localWrapper ? wrapper : image;
  const siblingCaption = shortText(anchor.next(CAPTION_SELECTOR).text());
  const adjacent = shortText(anchor.next('p').text() || anchor.prev('p').text());
  const parts = [...new Set([explicit, siblingCaption, alt, adjacent].filter(Boolean))];
  const caption = shortText(parts.join(' · '), 700);
  // Keep only a publisher's explicit attribution, never infer identity/date/ownership from a face or URL.
  const attribution = [explicit, siblingCaption, alt].filter(Boolean).join(' · ');
  const credit = attribution.match(/\[(?:사진|출처)\s*[=:：][^\]]{1,120}\]|(?:출처|사진\s*제공)\s*[:：=]\s*[^·|\n]{1,120}/)?.[0]?.trim();
  return { ...(caption ? { caption } : {}), ...(credit ? { credit } : {}) };
}

/** Extract bounded evidence from article content only; OG consumers keep their existing single-image API. */
export function extractArticlePhotoEvidence(
  html: string,
  pageUrl: string,
  options: { readonly maxImages?: number } = {},
): ArticlePhotoEvidence[] {
  const base = publicHttpUrl(pageUrl);
  const max = options.maxImages === undefined || !Number.isFinite(options.maxImages)
    ? MAX_IMAGES : Math.max(0, Math.min(MAX_IMAGES, Math.floor(options.maxImages)));
  if (!html || !base || max === 0) return [];
  const $ = cheerio.load(Buffer.from(html).subarray(0, MAX_HTML_BYTES).toString('utf8'));
  $(EXCLUDED_TAGS).remove();
  // News sites also use <article> for author cards and recommendations. A known body container
  // takes precedence; unioning it with every semantic article reintroduced those unrelated photos.
  const bodies = $(EXPLICIT_BODY_SELECTOR);
  const articles = $('article');
  const roots = bodies.length ? bodies : articles.length ? articles : $('main');
  const seen = new Set<string>();
  const photos: ArticlePhotoEvidence[] = [];
  for (const node of roots.find('img').toArray()) {
    if (photos.length >= max) break;
    if (excludedImage($, node)) continue;
    const image = imageUrl($, node, base);
    if (!image) continue;
    const identity = normalizeIssueUrl(image);
    if (seen.has(identity)) continue;
    seen.add(identity);
    photos.push({ image, ...nearbyEvidence($, node) });
  }
  return photos;
}
