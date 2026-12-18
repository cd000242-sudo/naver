// Measure only public, cited SmartEditor ONE articles. No session, rendered HTML,
// article excerpts, embedded resources or source identifiers leave this module.
import { load } from 'cheerio';

const MAX_BYTES = 2 * 1024 * 1024;
const BLOG = /^https:\/\/blog\.naver\.com\/([a-z0-9_-]{1,50})\/([1-9]\d{0,19})$/i;
const clean = value => value.replace(/[\u200b-\u200d\ufeff]/gu, '').replace(/\s+/gu, ' ').trim();
const norm = value => value.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

async function publicHtml(target) {
  const response = await fetch(target, {
    credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(7000),
  });
  const blocked = response.status === 403 || response.status === 429;
  if (response.status !== 200 || response.redirected ||
      !/^text\/html(?:\s*;|$)/i.test(response.headers.get('content-type') || '') ||
      Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel().catch(() => {});
    if (blocked) throw Object.assign(new Error('Public access blocked'), {code: 'BLOCKED'});
    return null;
  }
  let bytes = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_BYTES) return null; // Also bound chunked and decompressed bodies.
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes).toString('utf8');
}

// Presence of a phrase is not verification of any price, date or official source.
function detectSignals(text) {
  const steps = /(?:^|\s)1(?:\s*단계|[.)]\s)/m.test(text) && /(?:^|\s)2(?:\s*단계|[.)]\s)/m.test(text);
  return [
    ['steps', steps || /첫\s*번째.{0,100}두\s*번째|단계별\s*(?:방법|절차|안내)/.test(text)],
    ['comparison', /비교|차이(?:점|가|는|를|에|로|입니다|[ .?!\n]|$)|\bvs\b/i.test(text)],
    ['exception', /예외|제외|다만[,\s]|해당하지\s*않/.test(text)],
    ['official', /공식\s*(?:홈페이지|사이트|안내|문서|자료|공고|누리집|발표|채널)|정부24|국가법령정보센터/.test(text)],
    ['date', /(?:19|20)\d{2}\s*(?:년\s*|[-./]\s*)(?:0?[1-9]|1[0-2])(?:월|[-./]\s*\d{1,2})|(?:^|\D)(?:0?[1-9]|1[0-2])월\s*(?:[12]?\d|3[01])일/.test(text)],
    ['example', /예를\s*들|예시|사례|가령[,\s]/.test(text)],
    ['cost', /\d\s*(?:만|천|백|억)?\s*원(?!인|칙|본|산지)/.test(text)],
    ['faq', /자주\s*(?:묻는|하는)\s*질문|\bFAQ\b|Q\s*&\s*A\b/i.test(text)],
  ].filter(([, found]) => found).map(([id]) => id);
}

function articleMatches($, id, post) {
  const meta = $('meta[property="og:url"]');
  if (meta.length !== 1) return false;
  const canonical = new URL(meta.attr('content'));
  if (!/^https?:$/.test(canonical.protocol) || !/^(?:m\.)?blog\.naver\.com$/.test(canonical.host) ||
      canonical.username || canonical.password) return false;
  return canonical.pathname.replace(/\/$/, '').toLowerCase() === '/' + id.toLowerCase() + '/' + post;
}

function measure(html, id, post, keyword) {
  const $ = load(html);
  if (!articleMatches($, id, post)) return null;
  $('script, style, template, noscript, aside, iframe, [hidden], [aria-hidden="true"], .se-caption').remove();
  $('[style]').filter((_, el) => /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test($(el).attr('style'))).remove();
  const root = $('.se-main-container');
  if (root.length !== 1) return null;
  const blocks = root.children('.se-component');
  const paragraphs = blocks.filter('.se-text').find('p.se-text-paragraph')
    .map((_, el) => clean($(el).text())).get().filter(Boolean);
  const chars = paragraphs.reduce((total, paragraph) => total + paragraph.length, 0);
  if (paragraphs.length < 2 || chars < 80) return null;
  const headings = blocks.filter('.se-sectionTitle').map((_, el) => clean($(el).text())).get().filter(Boolean);
  const images = blocks.filter('.se-image, .se-imageStrip, .se-imageGroup')
    .find('img.se-image-resource, img[data-lazy-src]').length;
  const text = paragraphs.join('\n');
  if (text.includes('\ufffd')) return null;
  return {
    paragraphs: Math.min(500, paragraphs.length),
    chars: Math.min(50_000, chars),
    images: Math.min(200, images),
    headings: Math.min(100, headings.length),
    tables: Math.min(50, blocks.filter('.se-table').find('table').length),
    introMatch: norm(text.slice(0, 200)).includes(norm(keyword)),
    signals: detectSignals(text + '\n' + headings.join('\n')),
  };
}

// The collector must stop on BLOCKED. Other failures only mean "not measured".
export async function inspectBody(url, keyword) {
  if (typeof url !== 'string' || url.length > 120 || typeof keyword !== 'string' ||
      keyword.length > 100 || !norm(keyword)) return null;
  const match = BLOG.exec(url);
  if (!match || /^01[016789]\d{7,8}$/.test(match[1])) return null;
  const [, id, post] = match;
  const target = 'https://blog.naver.com/PostView.naver?blogId=' + id + '&logNo=' + post;
  try {
    const html = await publicHtml(target);
    return html ? measure(html, id, post, keyword) : null;
  } catch (err) {
    if (err?.code === 'BLOCKED') throw err;
    return null;
  }
}
