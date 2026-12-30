// src/image/businessCard.ts
// [2026-12-30] The shop's contact table at the end of its article, drawn like a business card.
//
// Only what the owner typed in the shop form is shown. The card is 720px wide and a phone shows it at about half that size, so every
// letter is drawn at twice the size it should have on a phone.
import type { BusinessInfoPromptInput } from '../content/businessInfoPromptBlock.js';
import { visitArea, visitsCustomers } from '../content/businessVisit.js';

export interface BusinessCardRow { readonly label: string; readonly value: string; readonly main?: boolean }
export interface BusinessCard { readonly name: string; readonly line: string; readonly rows: readonly BusinessCardRow[]; readonly call: string; readonly ask: string; readonly color: string }

const COLORS = ['#1f3a5f', '#1e5245', '#6b2737', '#2f3542', '#7a4a1e', '#3d3a6b'] as const;
const LONG_ADDRESS = 34;
/** Longer than this breaks over two lines in the big letters of the main row. */
const LONG_FOR_MAIN = 18;

const textOf = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/gu, ' ').trim() : '');

/** Digits typed in one go get their dashes. A number the owner already divided stays as it is. */
export function phoneWithDashes(value: string): string {
  if (!/^\d+$/u.test(value)) return value;
  const shapes: ReadonlyArray<readonly [RegExp, string]> = [
    [/^(02)(\d{3,4})(\d{4})$/u, '$1-$2-$3'],
    [/^(050\d)(\d{3,4})(\d{4})$/u, '$1-$2-$3'],
    [/^(1[568]\d{2})(\d{4})$/u, '$1-$2'],
    [/^(0\d{2})(\d{3,4})(\d{4})$/u, '$1-$2-$3'],
  ];
  const shape = shapes.find(([pattern]) => pattern.test(value));
  return shape ? value.replace(shape[0], shape[1]) : value;
}

/** An address as people say it: no "https://", and only the site when the rest is long. */
function shortUrl(value: string): string {
  const bare = value.replace(/^https?:\/\/(?:www\.)?/iu, '').replace(/\/+$/u, '');
  return /^https?:/iu.test(value) && bare.length > LONG_ADDRESS ? bare.split(/[/?#]/u)[0] : bare;
}

/** The same shop always gets the same colour, as its card would. */
function colorOf(name: string): string {
  const sum = [...name].reduce((total, letter) => (total * 31 + (letter.codePointAt(0) ?? 0)) % 100_003, 7);
  return COLORS[sum % COLORS.length];
}

/** Null when there is no way to reach the shop: a card without a contact is of no use. */
export function businessCardOf(info: unknown): BusinessCard | null {
  if (!info || typeof info !== 'object') return null;
  const own = info as Readonly<Record<string, unknown>>;
  const name = textOf(own.name);
  const phone = phoneWithDashes(textOf(own.phone));
  const kakao = shortUrl(textOf(own.kakao));
  if (!phone && !kakao) return null;
  const rows: BusinessCardRow[] = [
    { label: '전화', value: phone, main: true },
    { label: '카카오톡', value: kakao, main: !phone && kakao.length <= LONG_FOR_MAIN },
    { label: '운영시간', value: textOf(own.hours) },
    { label: '주소', value: textOf(own.address) },
    { label: '홈페이지', value: shortUrl(textOf(own.researchUrl)) },
  ].filter((row) => row.value);
  const ways = [phone && '전화', kakao && '카카오톡'].filter(Boolean).join('나 ');
  const region = own.serviceArea === 'nationwide' ? '' : textOf(own.region);
  const shop = info as BusinessInfoPromptInput;
  const call = visitsCustomers(shop) ? `${visitArea(shop) || '계신 곳으로'} 달려갑니다` : '';
  return { name: name || '문의 안내', call, line: [textOf(own.industry), region].filter(Boolean).join(' · '), rows, ask: `${call ? '' : '궁금한 점은 '}${ways}${phone && !kakao ? '' : '으'}로 편하게 ${call ? '문의' : '연락'} 주세요`, color: colorOf(name) };
}

const escapeHtml = (text: string): string => text
  .replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/'/gu, '&#039;');

export function businessCardHtml(card: BusinessCard): string {
  const rows = card.rows.map((row) => `
        <tr${row.main ? ' class="main"' : ''}><th>${escapeHtml(row.label)}</th><td>${escapeHtml(row.value)}</td></tr>`).join('');
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap" rel="stylesheet">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; background: #fff; }
    .card { width: 720px; background: #fff; border: 2px solid #dfe3e8; border-top: 12px solid ${card.color}; color: #1b1f24; word-break: keep-all; overflow-wrap: anywhere; }
    .head { padding: 40px 44px 30px; }
    .line { font-size: 24px; font-weight: 500; line-height: 1.4; color: #5c6670; margin-bottom: 6px; }
    .name { font-size: 50px; font-weight: 900; line-height: 1.25; letter-spacing: -1.5px; color: ${card.color}; }
    table { width: calc(100% - 88px); margin: 0 44px 34px; border-collapse: collapse; border-top: 2px solid ${card.color}; }
    tr + tr { border-top: 1px solid #e3e7eb; }
    th { width: 150px; padding: 20px 0; text-align: left; vertical-align: middle; font-size: 24px; font-weight: 500; color: #5c6670; white-space: nowrap; }
    td { padding: 20px 0; vertical-align: middle; font-size: 28px; font-weight: 500; line-height: 1.45; }
    .ask { padding: 22px 44px 24px; background: ${card.color}; color: #fff; font-size: 28px; font-weight: 700; line-height: 1.4; }
    .call { font-size: 38px; font-weight: 900; line-height: 1.35; letter-spacing: -1px; }
    .main td { font-size: 40px; font-weight: 900; line-height: 1.3; letter-spacing: -0.5px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="head">${card.line ? `
      <div class="line">${escapeHtml(card.line)}</div>` : ''}
      <div class="name">${escapeHtml(card.name)}</div>
    </div>
    <table>
      <tbody>${rows}
      </tbody>
    </table>
    <div class="ask">${card.call ? `<div class="call">${escapeHtml(card.call)}</div>` : ''}${escapeHtml(card.ask)}</div>
  </div>
</body>
</html>`;
}
