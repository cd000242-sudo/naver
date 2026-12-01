// Extract paragraphs and styled runs from a text-like Smart Editor component.
const cleanTxt = (s) => (s || '').replace(/[\u200b\u200c\ufeff]|\u200d/g, '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

const NAMED = { red: '#ff0000', blue: '#0000ff', black: '#000000', white: '#ffffff', green: '#008000', orange: '#ffa500' };

export function normColor(v) {
  if (!v) return '';
  let s = v.trim().toLowerCase();
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s);
  if (rgb) return '#' + [rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s.slice(1).split('').map((c) => c + c).join('');
  return NAMED[s] || s;
}

export function isChromatic(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(hex || '');
  if (!m) return false;
  const v = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  return Math.max(...v) - Math.min(...v) >= 40;
}

const styleProp = (style, prop) => {
  const m = new RegExp('(?:^|;)\\s*' + prop + '\\s*:\\s*([^;]+)', 'i').exec(style || '');
  return m ? m[1].trim() : '';
};

function parseSpan($, s) {
  const el = $(s);
  const cls = el.attr('class') || '';
  const style = el.attr('style') || '';
  const text = cleanTxt(el.text());
  const fs = /se-fs-fs(\d+)/.exec(cls);
  const ff = /se-ff-([A-Za-z0-9_]+)/.exec(cls);
  const bg = normColor(styleProp(style, 'background-color'));
  const whole = /bold|[6-9]00/.test(styleProp(style, 'font-weight'));
  let boldPhrases = 0;
  let boldChars = 0;
  el.find('b, strong').each((_, b) => {
    const t = cleanTxt($(b).text());
    if (t) { boldPhrases++; boldChars += t.length; }
  });
  if (whole && text) { boldPhrases = Math.max(boldPhrases, 1); boldChars = text.length; }
  return {
    text, len: text.length,
    fs: fs ? Number(fs[1]) : null,
    ff: ff ? ff[1] : '',
    color: normColor(styleProp(style, 'color')),
    bg: bg && !['#ffffff', 'transparent', 'none', 'inherit', 'initial'].includes(bg) ? bg : '',
    boldPhrases, boldChars,
    underline: el.find('u').length > 0 || /underline/.test(styleProp(style, 'text-decoration')),
    italic: el.find('i, em').length > 0 || /italic/.test(styleProp(style, 'font-style')),
  };
}

export function parseText($, comp) {
  const paras = [];
  $(comp).find('p.se-text-paragraph').each((_, p) => {
    const el = $(p);
    const am = /se-text-paragraph-align-(\w*)/.exec(el.attr('class') || '');
    const align = am && am[1] ? am[1] : 'left';
    let spans = [];
    el.find('span[class*="se-fs-"], span[class*="se-ff-"]').each((__, s) => {
      if ($(s).parents('span[class*="se-fs-"], span[class*="se-ff-"]').length) return;
      spans.push(parseSpan($, s));
    });
    const text = cleanTxt(el.text());
    if (!spans.length && text) spans = [parseSpan($, p)];
    spans = spans.filter((s) => s.len > 0);
    paras.push({ text, len: text.length, empty: text.length === 0, align, spans });
  });
  return paras;
}
