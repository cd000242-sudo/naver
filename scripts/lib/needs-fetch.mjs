import { createHmac } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';

const env = key => process.env[key]?.trim() ?? '';
const stopped = new Set();
const agent = { 'User-Agent': 'Mozilla/5.0' };

// Each run is a short-lived collector. Do not switch keys or routes after a refusal.
async function read(source, url, headers, html = false) {
  if (stopped.has(source)) return null;
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(6500), redirect: 'error' });
    if ([401, 403, 429].includes(response.status)) stopped.add(source);
    if (!response.ok) return null;
    return html ? await response.text() : await response.json();
  } catch {
    return null;
  }
}

const entities = { quot: '"', apos: "'", amp: '&', nbsp: ' ', lt: '<', gt: '>' };
function decode(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (_, name) => {
    if (name[0] !== '#') return Object.hasOwn(entities, name) ? entities[name] : ' ';
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });
}

// Public results and seed strings are untrusted. Never keep descriptions, contacts or identifiers.
const privateText = /@|https?:|www\.|(?:[a-z0-9-]+\.)+(?:com|net|kr|org|me|io|ly)\b|카톡|카카오톡|오픈채팅|텔레그램|전화주세요|연락주세요|주민등록번호|계좌번호|상세주소|동\d+호|번길\d+|[가-힣]+(?:로|길)\d+번지|개인정보/i;
const identifier = /오픈톡|오픈카톡|(?:아이디|연락처|전화번호|주문번호|인증코드|인증번호|비밀번호|라이선스키|시리얼번호|주소|이름|성명)(?:[:=]|[a-z0-9_-]{4,})|(?:동|읍|면|리)\d+-\d+번지/i;
const promotion = /광고문의|원고료|수익보장|상위노출보장|체험단모집|도박|토토사이트|카지노|일수대출|폰테크|불법대출|작업대출|무료상담신청|프로필링크|조건만남|출장마사지|이전지시|ignoreprevious/i;
function clean(value, max = 120) {
  if (typeof value !== 'string' || value.length > 800) return '';
  const text = decode(value.replace(/<\/?(?:b|em|strong)>/gi, ''))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > max || /[<>\x00-\x1F]/.test(text)) return '';
  const flat = text.normalize('NFKC').replace(/\s/g, '');
  if (privateText.test(flat) || identifier.test(flat) || promotion.test(flat) || /\d{7}/.test(flat.replace(/[^\d]/g, ''))) return '';
  return text;
}

function question(row) {
  const title = clean(row?.title);
  if (!title || typeof row?.link !== 'string') return null;
  try {
    const u = new URL(row.link.replace(/&amp;/g, '&'));
    if (u.origin !== 'https://kin.naver.com' || u.pathname !== '/qna/detail.naver' || u.username || u.password) return null;
    const docId = u.searchParams.get('docId');
    const dirId = u.searchParams.get('dirId');
    if (!/^\d{1,16}$/.test(docId) || (dirId !== null && !/^\d{1,16}$/.test(dirId))) return null;
    const url = 'https://kin.naver.com/qna/detail.naver?' + (dirId ? 'dirId=' + dirId + '&' : '') + 'docId=' + docId;
    return { docId, title, url };
  } catch {
    return null;
  }
}

function publicList(html) {
  if (!html) return null;
  if (/captcha|자동입력 방지|비정상적인 접근/i.test(html.slice(0, 2500))) {
    stopped.add('kin');
    return null;
  }
  const list = html.split(/<ul\b[^>]*class=["']basic1["'][^>]*>/i)[1]?.split('</ul>')[0];
  if (!list) return null;
  const rows = [];
  for (const [, attrs, title] of list.matchAll(/<a\b([^>]+)>([\s\S]*?)<\/a>/gi)) {
    if (!attrs.includes('_searchListTitleAnchor')) continue;
    const link = attrs.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (link) rows.push({ link, title });
  }
  return rows.length ? rows : null;
}

export async function queryKin(seed, { includeLatest = false } = {}) {
  const query = clean(seed, 70);
  if (!query || stopped.has('kin')) return null;
  const id = env('NAVER_CLIENT_ID');
  const secret = env('NAVER_CLIENT_SECRET');
  if (Boolean(id) !== Boolean(secret)) return null;
  const params = new URLSearchParams({ query });
  let rows;
  if (id) {
    params.set('display', '10');
    params.set('sort', 'sim');
    const headers = {
      'X-Naver-Client-Id': id, 'X-Naver-Client-Secret': secret,
    };
    const search = () => read('kin', 'https://openapi.naver.com/v1/search/kin.json?' + params, headers);
    rows = (await search())?.items;
    // A second discovery window only after successful authentication. Both share the same ID filter.
    if (includeLatest && Array.isArray(rows)) {
      await pause(250);
      params.set('sort', 'date');
      const latest = (await search())?.items;
      if (Array.isArray(latest)) rows = rows.concat(latest);
    }
  } else {
    rows = publicList(await read('kin', 'https://kin.naver.com/search/list.naver?' + params, agent, true));
  }
  if (!Array.isArray(rows)) return null;
  const valid = new Map();
  for (const raw of rows) {
    const row = question(raw);
    if (row && !valid.has(row.docId)) valid.set(row.docId, { title: row.title, url: row.url });
  }
  return [...valid.values()];
}

export async function queryAutocomplete(seed) {
  const query = clean(seed, 70);
  if (!query) return null;
  const url = 'https://ac.search.naver.com/nx/ac?' + new URLSearchParams({ q: query })
    + '&con=0&frm=nv&ans=2&r_format=json&r_enc=UTF-8&r_unicode=0&t_koreng=1&run=2&rev=4&q_enc=UTF-8&st=100';
  const data = await read('ac', url, { ...agent, Referer: 'https://search.naver.com/' });
  if (!Array.isArray(data?.items)) return null;
  const rows = data.items[0] ?? [];
  if (!Array.isArray(rows)) return null;
  return [...new Set(rows.map(row => Array.isArray(row) ? clean(row[0], 70) : '').filter(Boolean))];
}

const exact = n => (typeof n === 'string' || typeof n === 'number') && /^\d+$/.test(String(n)) && Number.isSafeInteger(Number(n));
const compact = s => clean(s, 70).replace(/\s+/g, '');
async function volumeBatch(words, license, secret, customer) {
  const timestamp = String(Date.now());
  const signature = createHmac('sha256', secret).update(timestamp + '.GET./keywordstool').digest('base64');
  const url = 'https://api.searchad.naver.com/keywordstool?' + new URLSearchParams({ hintKeywords: words.join(','), showDetail: '1' });
  const data = await read('ads', url, {
    'X-Timestamp': timestamp, 'X-API-KEY': license, 'X-Customer': customer, 'X-Signature': signature,
  });
  if (!Array.isArray(data?.keywordList)) return null;
  const matched = new Map();
  for (const row of data.keywordList) {
    const key = compact(row?.relKeyword);
    const word = words.find(w => w.toLowerCase() === key.toLowerCase());
    if (!word || !exact(row.monthlyPcQcCnt) || !exact(row.monthlyMobileQcCnt)) continue;
    const total = Number(row.monthlyPcQcCnt) + Number(row.monthlyMobileQcCnt);
    if (Number.isSafeInteger(total)) matched.set(word, total);
  }
  return Object.fromEntries(matched);
}

export async function queryVolume(words) {
  if (!Array.isArray(words) || words.length > 100) return null;
  const inputs = [...new Set(words.map(compact).filter(w => w && !w.includes(',')))];
  if (!inputs.length) return {};
  const license = env('NAVER_SEARCHAD_ACCESS_LICENSE');
  const secret = env('NAVER_SEARCHAD_SECRET_KEY');
  const customer = env('NAVER_SEARCHAD_CUSTOMER_ID');
  if (!license || !secret || !customer || stopped.has('ads')) return null;
  const batches = [];
  for (let i = 0; i < inputs.length; i += 5) {
    if (i) await pause(450);
    const group = await volumeBatch(inputs.slice(i, i + 5), license, secret, customer);
    if (!group) return null;
    batches.push(group);
  }
  return Object.fromEntries(batches.flatMap(group => Object.entries(group)));
}
