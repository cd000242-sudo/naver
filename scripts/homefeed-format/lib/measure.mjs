// Turn parsed components into per-post formatting measurements (see summary.md for the rules).
import { isChromatic } from './parseText.mjs';

const HEAD_MAX = 40; // a quote/line this short, followed by content, is treated as a subheading
const SHORT_PARA = 30; // "one-line" paragraph threshold in characters
const DEFAULT_FS = 15; // editor default size, used only to compare against explicit sizes
const norm = (s) => (s || '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
const tally = (obj, k, n = 1) => { obj[k] = (obj[k] || 0) + n; };
// A heading must lead into body content (text, photo, table, video, map), not a link card or another heading.
const BODY_TYPES = /^(text|image|imageStrip|imageGroup|table|video|placesMap|map)$/;
const NOT_HEAD = /^(#|출처|※|▲|▼|사진|이미지|\[?출처)/;

function modal(map) {
  let best = '';
  let max = -1;
  for (const [k, v] of Object.entries(map)) if (v > max) { max = v; best = k; }
  return best;
}

function baseStyle(textComps) {
  const fs = {}; const ff = {}; const color = {};
  for (const c of textComps) {
    for (const p of c.paras) for (const s of p.spans) {
      tally(fs, s.fs === null ? 'default' : String(s.fs), s.len);
      tally(ff, s.ff || 'default', s.len);
      tally(color, s.color || 'default', s.len);
    }
  }
  return { fs: modal(fs) || 'default', ff: modal(ff) || 'default', color: modal(color) || 'default' };
}

function lineStyle(p, base) {
  const len = p.spans.reduce((a, s) => a + s.len, 0) || 1;
  const baseNum = base.fs === 'default' ? DEFAULT_FS : Number(base.fs);
  const w = (f) => p.spans.reduce((a, s) => a + (f(s) ? s.len : 0), 0) / len;
  return {
    bold: p.spans.reduce((a, s) => a + s.boldChars, 0) / len >= 0.8,
    big: w((s) => (s.fs === null ? DEFAULT_FS : s.fs) > baseNum) >= 0.8,
    color: w((s) => isChromatic(s.color) && s.color !== base.color) >= 0.8,
    highlight: w((s) => !!s.bg) >= 0.8,
  };
}

function hasContentAfter(comps, i) {
  for (let j = i + 1; j < comps.length; j++) {
    const c = comps[j];
    if (c.type === 'horizontalLine') continue;
    if (c.paras ? c.paras.some((p) => !p.empty) : true) return c;
  }
  return null;
}

export function measure($, comps, title) {
  const textComps = comps.filter((c) => c.type === 'text');
  const base = baseStyle(textComps);
  const r = { base, quotes: { all: {}, heading: {}, long: {}, notHeading: {} }, divider: {}, other: {}, headMix: { quote: 0, sectionTitle: 0, styled: 0 } };
  const headingAligns = [];
  const headParas = new Set();
  let contentIdx = 0;
  const styledKinds = { bold: 0, big: 0, color: 0, highlight: 0 };

  comps.forEach((c, i) => {
    const t = c.type;
    if (t === 'quotation') {
      const text = c.paras.filter((p) => !p.empty).map((p) => p.text).join(' ');
      tally(r.quotes.all, c.layout || 'default');
      if (!text) return;
      const next = hasContentAfter(comps, i);
      const echo = contentIdx <= 1 && title && norm(text).length >= 8 && (norm(title).includes(norm(text)) || norm(text).includes(norm(title)));
      if (text.length <= HEAD_MAX && next && BODY_TYPES.test(next.type) && !echo) {
        tally(r.quotes.heading, c.layout || 'default'); r.headMix.quote++;
        c.paras.filter((p) => !p.empty).forEach((p) => headingAligns.push(p.align));
      } else if (text.length > HEAD_MAX) tally(r.quotes.long, c.layout || 'default');
      else tally(r.quotes.notHeading, echo ? 'titleEcho' : c.layout || 'default');
      contentIdx++;
    } else if (t === 'sectionTitle') {
      if (c.paras.some((p) => !p.empty)) { r.headMix.sectionTitle++; c.paras.filter((p) => !p.empty).forEach((p) => headingAligns.push(p.align)); contentIdx++; }
    } else if (t === 'horizontalLine') tally(r.divider, c.layout || 'default');
    else if (t === 'text') {
      c.paras.forEach((p, k) => {
        if (p.empty) return;
        contentIdx++;
        const prevEmpty = k === 0 || c.paras[k - 1].empty;
        const lastLine = !hasContentAfter(comps, i) && c.paras.slice(k + 1).every((q) => q.empty);
        if (!prevEmpty || p.len > HEAD_MAX || NOT_HEAD.test(p.text) || /[.]$/.test(p.text) || lastLine) return;
        const st = lineStyle(p, base);
        const nx = c.paras[k + 1];
        // Standalone: followed by a blank line, the component end, or a paragraph that is not styled the same way.
        const nxSt = nx && !nx.empty ? lineStyle(nx, base) : null;
        const standalone = !nxSt || !['bold', 'big', 'color', 'highlight'].some((key) => st[key] && nxSt[key]);
        if (standalone && (st.bold || st.big || st.color || st.highlight)) {
          headParas.add(p); r.headMix.styled++; headingAligns.push(p.align);
          for (const key of Object.keys(styledKinds)) if (st[key]) styledKinds[key]++;
        }
      });
    } else if (/^image/.test(t)) contentIdx++;
    else if (!['sticker'].includes(t)) tally(r.other, t);
  });
  r.styledKinds = styledKinds;
  r.headingCenterRatio = headingAligns.length ? headingAligns.filter((a) => a === 'center').length / headingAligns.length : null;

  // Subheading method: needs at least 2 instances of the leading type, otherwise "none" or "single".
  const total = r.headMix.quote + r.headMix.sectionTitle + r.headMix.styled;
  const order = ['quote', 'sectionTitle', 'styled'];
  const lead = order.reduce((b, k) => (r.headMix[k] > r.headMix[b] ? k : b), 'quote');
  r.headingTotal = total;
  r.headingMethod = total === 0 ? 'none' : total === 1 ? 'single' : lead;
  r.headingMixed = order.filter((k) => r.headMix[k] >= 2).length >= 2;
  r.headingQuoteShape = r.headingMethod === 'quote' ? modal(r.quotes.heading) : '';

  // Body paragraphs (headings excluded)
  const body = [];
  let blank = 0; let allParas = 0;
  for (const c of textComps) for (const p of c.paras) { allParas++; if (p.empty) blank++; else if (!headParas.has(p)) body.push(p); }
  const chars = body.reduce((a, p) => a + p.len, 0);
  r.text = {
    chars, charsNoSpace: body.reduce((a, p) => a + p.text.replace(/\s/g, '').length, 0), paragraphs: body.length,
    avgParaChars: body.length ? Math.round((chars / body.length) * 10) / 10 : null,
    shortParaRatio: body.length ? body.filter((p) => p.len <= SHORT_PARA).length / body.length : null,
    blankParaRatio: allParas ? blank / allParas : null,
  };
  const al = { left: 0, center: 0, right: 0, justify: 0 };
  body.forEach((p) => tally(al, p.align in al ? p.align : 'left'));
  r.align = { ...al, centerRatio: body.length ? al.center / body.length : null };
  const top = Object.entries(al).sort((a, b) => b[1] - a[1])[0];
  r.alignLabel = !body.length ? 'unknown' : top[1] / body.length >= 0.8 ? top[0] : 'mixed';

  // Emphasis inside body paragraphs
  const em = { bold: 0, color: 0, highlight: 0, underline: 0, italic: 0 };
  const colors = {}; const bgs = {};
  for (const p of body) for (const s of p.spans) {
    em.bold += s.boldPhrases;
    if (isChromatic(s.color) && s.color !== base.color) { em.color++; tally(colors, s.color); }
    if (s.bg) { em.highlight++; tally(bgs, s.bg); }
    if (s.underline) em.underline++;
    if (s.italic) em.italic++;
  }
  r.emphasis = em; r.colors = colors; r.bgs = bgs;
  const used = ['bold', 'color', 'highlight'].filter((k) => em[k] >= 3);
  r.emphasisLabel = used.length ? used.join('+') : 'none';

  // Images, captions, sources
  const imgComps = comps.filter((c) => c.image);
  r.images = {
    components: imgComps.length, photos: imgComps.reduce((a, c) => a + c.image.imgs, 0),
    groupComponents: imgComps.filter((c) => c.image.group).length,
    groupKinds: imgComps.filter((c) => c.image.group).reduce((o, c) => { tally(o, c.image.groupKind); return o; }, {}),
    captioned: imgComps.filter((c) => c.image.caption).length,
    sourceInCaption: imgComps.filter((c) => /출처/.test(c.image.caption)).length,
  };
  r.imageLayout = !imgComps.length ? 'none' : r.images.groupComponents === 0 ? 'single' : r.images.groupComponents === imgComps.length ? 'group' : 'mixed';
  const sourceLines = body.filter((p) => p.len <= 50 && /출처/.test(p.text)).length;
  r.source = { inCaption: r.images.sourceInCaption, shortLine: sourceLines, anywhere: body.some((p) => /출처/.test(p.text)) || r.images.sourceInCaption > 0 };

  // Ending question + hashtags (in-body only; the tag list is loaded by script and is not in the static HTML)
  const tail = [...body].reverse().find((p) => !/^#/.test(p.text) && !/출처/.test(p.text));
  r.endsQuestion = tail ? /[?？][\s"'”’)\]~!.ㅎㅋㅠ\p{Extended_Pictographic}]*$/u.test(tail.text) : null;
  r.hashtagsInBody = body.reduce((a, p) => a + (p.text.match(/#[\p{L}\p{N}_]+/gu) || []).length, 0);
  r.counts = {
    quotes: Object.values(r.quotes.all).reduce((a, b) => a + b, 0),
    dividers: Object.values(r.divider).reduce((a, b) => a + b, 0),
    stickers: comps.filter((c) => c.type === 'sticker').length,
    tables: r.other.table || 0, places: (r.other.placesMap || 0) + (r.other.map || 0),
    videos: (r.other.video || 0) + (r.other.oembed || 0), linkCards: r.other.oglink || 0,
  };
  return r;
}
