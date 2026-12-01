// Parse one Smart Editor ONE post (PostView HTML) into formatting measurements.
import * as cheerio from 'cheerio';
import { parseText } from './parseText.mjs';

export const clean = (s) => (s || '').replace(/[\u200b\u200c\ufeff]|\u200d/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const norm = (s) => clean(s).replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

function detectStatus($, html) {
  if ($('.se-main-container').length) return 'ok';
  if (/삭제되었거나 존재하지 않는|비공개|이웃공개|서로이웃/.test($('body').text().slice(0, 4000)) && !$('#postViewArea').length) return 'deleted_or_private';
  if ($('#postViewArea').length || /se_component|se2_|SE2/.test(html.slice(0, 400000))) return 'old_editor';
  return 'no_body';
}

function componentType($, el) {
  const cls = ($(el).attr('class') || '').split(/\s+/);
  const type = cls.find((c) => c.startsWith('se-') && c !== 'se-component' && !c.startsWith('se-l-')) || 'unknown';
  const layout = (cls.find((c) => c.startsWith('se-l-')) || '').replace('se-l-', '');
  return { type: type.replace('se-', ''), layout };
}

function imageInfo($, el, type, layout) {
  const imgs = $(el).find('img.se-image-resource, img[data-lazy-src]').length || $(el).find('img').length;
  const capEl = $(el).find('[class*="se-caption"]');
  let caption = '';
  capEl.each((_, c) => { caption += ' ' + $(c).text(); });
  caption = clean(caption);
  if (/^(사진|이미지|동영상)?\s*설명을 입력하세요\.?$/.test(caption)) caption = '';
  const group = /imageStrip|imageGroup/.test(type) || /collage|slide|strip|group/.test(layout) || imgs >= 2;
  return { imgs: Math.max(imgs, 1), group, groupKind: group ? (layout && layout !== 'default' ? layout : type) : 'single', caption };
}

export function parsePost(html) {
  const $ = cheerio.load(html);
  const status = detectStatus($, html);
  if (status !== 'ok') return { status };
  const root = $('.se-main-container').first();
  const title = clean($('.se-title-text').first().text());
  const comps = [];
  root.children('.se-component').each((_, el) => {
    const { type, layout } = componentType($, el);
    if (type === 'documentTitle') return;
    const c = { el, type, layout };
    if (type === 'text' || type === 'quotation' || type === 'sectionTitle') c.paras = parseText($, el);
    if (/^image/.test(type)) c.image = imageInfo($, el, type, layout);
    comps.push(c);
  });
  if (!comps.length) return { status: 'no_components' };
  const out = { status: 'ok', title, componentCount: comps.length };
  return { ...out, ...measure($, comps, title) };
}

import { measure } from './measure.mjs';
export { norm };
