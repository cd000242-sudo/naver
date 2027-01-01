// src/image/businessCardHtml.ts
// [2027-01-01] The markup of the shop's card, after the card the owner sent: pictures top left, name and number top right, shop and address
// bottom left, the other ways to reach it bottom right. The one at the end carries a strip that asks the reader to get in touch.
import type { BusinessCard, BusinessCardPictures, CardPlace } from './businessCard.js';

/** Wider than these and the two halves at the bottom stand one under the other instead of side by side. */
const WIDE_ROW = 26;
const WIDE_ADDRESS = 42;
const WIDE_NAME = 20;
/** Names are set wide on a card; a shop name or a foreign name is not. */
const SHORT_NAME = /^[가-힣]{2,4}$/u;
const PICTURE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/u;

const escapeHtml = (text: string): string => text
  .replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/'/gu, '&#039;');

/** In widths of a Latin letter: a Korean one takes almost two. */
const widthOf = (text: string): number => [...text].reduce((sum, letter) => sum + (/[가-힣]/u.test(letter) ? 1.9 : 1), 0);

function picturesHtml({ face, logo }: BusinessCardPictures): string {
  const shown = ([['face', face], ['logo', logo]] as const).filter(([, url]) => url && PICTURE.test(url))
    .map(([kind, url]) => `<img class="${kind}${url!.startsWith('data:image/jpeg') ? ' photo' : ''}" src="${url}" alt="">`);
  return shown.length > 0 ? `<div class="pics">${shown.join('<i></i>')}</div>` : '';
}

const STYLE = `
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; background: #fff; }
    .card { width: 960px; background: #22333f; color: #fff; word-break: keep-all; overflow-wrap: anywhere; }
    .face-side { display: flex; flex-direction: column; justify-content: space-between; gap: 56px; min-height: 430px; padding: 56px 64px 52px; }
    .row { display: flex; justify-content: space-between; gap: 40px; }
    .row.low { align-items: flex-end; }
    .row.low.stack { flex-direction: column; align-items: stretch; gap: 26px; }
    .low.stack .right { max-width: none; }
    .left { flex: 1 1 0; min-width: 0; }
    .right { flex: 0 1 auto; max-width: 560px; }
    .pics { display: flex; align-items: center; gap: 24px; }
    .pics i { flex: none; width: 3px; height: 92px; background: #fff; }
    .pics img { display: block; flex: none; object-fit: contain; }
    .pics img.face { height: 146px; max-width: 146px; }
    .pics img.logo { height: 110px; max-width: 176px; }
    .pics img.logo:only-child { height: 130px; max-width: 320px; }
    .pics img.face.photo { width: 146px; border-radius: 50%; object-fit: cover; object-position: 50% 25%; }
    .pics img.logo.photo { border-radius: 12px; }
    .shop { font-size: 56px; font-weight: 900; line-height: 1.25; letter-spacing: -1.5px; }
    .shop.long { font-size: 44px; }
    .low .shop { font-size: 38px; font-weight: 700; letter-spacing: -0.5px; margin-bottom: 14px; }
    .line, .address { font-size: 34px; font-weight: 500; line-height: 1.45; }
    .line { opacity: 0.82; }
    .who { display: flex; align-items: baseline; justify-content: flex-end; gap: 26px; margin-bottom: 10px; font-size: 34px; font-weight: 500; }
    .who b { font-size: 50px; font-weight: 700; line-height: 1.2; }
    .who b.wide { letter-spacing: 0.42em; margin-right: -0.42em; }
    .main { font-size: 56px; font-weight: 700; line-height: 1.25; letter-spacing: 0.5px; text-align: right; white-space: nowrap; }
    .main small { display: block; font-size: 34px; font-weight: 500; }
    table { border-collapse: collapse; }
    th, td { padding: 3px 0; font-size: 34px; font-weight: 500; line-height: 1.4; text-align: left; vertical-align: top; }
    th { padding-right: 18px; white-space: nowrap; opacity: 0.82; }
    .ask { padding: 26px 64px 28px; background: rgba(0, 0, 0, 0.26); font-size: 34px; font-weight: 500; line-height: 1.4; }
    .call { font-size: 44px; font-weight: 900; line-height: 1.35; letter-spacing: -1px; }`;

export function businessCardHtml(card: BusinessCard, place: CardPlace = 'end', pictures: BusinessCardPictures = {}): string {
  const main = card.rows.find((row) => row.main);
  const address = card.rows.find((row) => row.label === '주소');
  const rest = card.rows.filter((row) => row !== main && row !== address);
  const pics = picturesHtml(pictures);
  const shop = `<div class="shop${widthOf(card.name) > WIDE_NAME ? ' long' : ''}">${escapeHtml(card.name)}</div>`;
  const who = card.manager
    ? `<div class="who">${card.manager.title ? `<span>${escapeHtml(card.manager.title)}</span>` : ''}<b${SHORT_NAME.test(card.manager.name) ? ' class="wide"' : ''}>${escapeHtml(card.manager.name)}</b></div>` : '';
  const low = [pics ? shop : '', ...card.lines.map((line) => `<div class="line">${escapeHtml(line)}</div>`), address ? `<div class="address">${escapeHtml(address.value)}</div>` : ''].join('');
  const table = rest.length > 0
    ? `<table><tbody>${rest.map((row) => `<tr><th>${escapeHtml(row.label)}</th><td>${escapeHtml(row.value)}</td></tr>`).join('')}</tbody></table>` : '';
  const stacked = rest.some((row) => widthOf(row.value) > WIDE_ROW) || widthOf(address?.value ?? '') > WIDE_ADDRESS || (Boolean(pics) && widthOf(card.name) > WIDE_NAME);
  const ask = place === 'end' ? `<div class="ask">${card.call ? `<div class="call">${escapeHtml(card.call)}</div>` : ''}${escapeHtml(card.ask)}</div>` : '';
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap" rel="stylesheet">
  <style>${STYLE}
  </style>
</head>
<body>
  <div class="card">
    <div class="face-side">
      <div class="row"><div class="left">${pics || shop}</div><div class="right">${who}${main ? `<div class="main">${main.label === '전화' ? '' : `<small>${escapeHtml(main.label)}</small>`}${escapeHtml(main.value)}</div>` : ''}</div></div>
      <div class="row low${stacked ? ' stack' : ''}"><div class="left">${low}</div><div class="right">${table}</div></div>
    </div>
    ${ask}
  </div>
</body>
</html>`;
}
