import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildKeywordDetail, keywordSlug, isEvergreenKeyword } from '../src/lib/keywordDetailContent.mjs';
import { courses } from '../src/lib/classroom.mjs';
import { classroomPrerender } from './classroom-prerender.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
const templatePath = path.join(distDir, 'index.html');
const siteOrigin = 'https://leaderspro.kr';

const routes = [
  {
    path: 'products',
    title: '제품정보 | Leaders Pro',
    description: 'LEWORD, Better Life Naver, Orbit, LDB 워커 제품과 요금을 한곳에서 확인하세요.',
  },
  {
    path: 'ldb-worker',
    title: 'LDB 워커 | 리더스프로 Chrome 확장 프로그램',
    description: 'AI 대화에서 글과 사진을 정리하고 블로그 원고를 카드뉴스와 쇼츠로 만듭니다. 현재 올인원 1년 이상 이용권에 포함됩니다.',
  },
  {
    path: 'detail',
    title: 'Better Life Naver | 네이버 블로그 자동화',
    description: 'AI 글쓰기, 이미지 생성, 예약 발행까지 처리하는 네이버 블로그 자동화 솔루션입니다.',
  },
  {
    path: 'leword-detail',
    title: 'LEWORD 상세 | AI 키워드 인텔리전스',
    description: '검색량, 문서수, 경쟁 비율, 실시간 신호를 바탕으로 블로그 키워드 후보를 발굴합니다.',
  },
  {
    path: 'leword',
    title: 'LEWORD Pro Web | 실시간 키워드 분석',
    description: '서버 기반 실시간 키워드 분석과 황금 키워드 보드를 제공하는 LEWORD Pro Web입니다.',
  },
  {
    path: 'classroom',
    title: '강의실 | 리더스프로',
    description: '리더남의 무료 강의를 회차별로 시청하세요. 블로그 기초부터 AI 브리핑 인용, 프롬프트 작성, 네이버 홈판까지 관심 있는 과정부터 시작할 수 있습니다.',
  },
  {
    path: 'briefing',
    title: '무료 선정 황금키워드 | Leaders Pro',
    description: '로그인 없이 무료 선정 황금키워드의 검토 시점 검색량, 문서 수, 기회지수를 비교해 보세요.',
  },
  {
    path: 'orbit',
    title: 'Leaders Orbit | 외부유입 자동화',
    description: '블로그스팟, 워드프레스, 티스토리로 외부유입 보조 글을 발행하는 자동화 도구입니다.',
  },
  {
    path: 'pricing',
    title: '구매 및 요금제 | Leaders Pro',
    description: 'Leaders Pro 제품별 요금제, 구매 옵션, 기간제 이용권 안내를 확인하세요.',
  },
  {
    path: 'download',
    title: '다운로드 | Leaders Pro',
    description: 'LEWORD와 Leaders Pro 제품 설치 파일 및 업데이트 안내를 확인하세요.',
  },
  {
    path: 'chatbots',
    title: '무료 챗봇·프롬프트 | Leaders Pro',
    description: '글쓰기를 도와줄 무료 제미나이 챗봇과 네이버 무료 프롬프트를 바로 열어 쓰세요.',
  },
  {
    path: 'reviews',
    title: '후기 | Leaders Pro',
    description: 'Leaders Pro 사용자 후기와 자동화 성과 사례를 확인하세요.',
  },
  {
    path: 'muse-tokens',
    title: '뮤즈AI 토큰 · 추천코드 공유 | Leaders Pro',
    description: '회원들의 Muse 추천코드를 둘러보고 내 코드를 공유하세요. 내가 사용한 코드는 계정별로 따로 보관합니다.',
  },
  {
    path: 'community',
    title: '커뮤니티 | Leaders Pro',
    description: 'Leaders Pro 공지, 업데이트, 사용 팁과 커뮤니티 소식을 확인하세요.',
  },
  // [2026-11-24] Share addresses of the notice board: one board, three cards (notice / update / tip). The board is
  // picked by ?board= inside /community, and a share card cannot differ by query, so each kind gets its own path
  // that opens the notice board (App.tsx redirects).
  {
    path: 'news',
    title: '블로그 AI 소식 모음 | 리더스프로',
    description: '네이버 블로그·구글·챗GPT·클로드·제미나이 새 소식을 블로그 하는 분 기준으로 정리합니다. 무엇이 바뀌었고 오늘 무엇을 하면 되는지 적었습니다.',
  },
  {
    path: 'notice',
    title: '공지사항·업데이트 내역 | 리더스프로',
    description: '리더스 네이버 자동화·LEWORD·Orbit 업데이트 내역과 무료강의 실습 자료, 사용 안내를 확인하세요.',
  },
  {
    path: 'updates',
    title: '업데이트 | Leaders Pro',
    description: '새로운 기능과 개선 사항을 확인하세요.',
  },
  {
    path: 'tips',
    title: '사용 팁 | Leaders Pro',
    description: '더 효율적으로 블로그를 운영하는 사용 팁을 확인하세요.',
  },
  {
    path: 'login',
    title: '로그인 | Leaders Pro',
    description: 'Leaders Pro 계정으로 로그인하고 LEWORD와 커뮤니티를 이용하세요.',
  },
  {
    path: 'signup',
    title: '회원가입 | Leaders Pro',
    description: 'Leaders Pro 커뮤니티 회원가입. 휴대폰 번호 하나로 계정 하나만 만들 수 있습니다.',
  },
  {
    path: 'me',
    title: '내 정보 | Leaders Pro',
    description: 'Leaders Pro 내 정보, 내가 쓴 글, 비밀번호 설정을 확인하는 페이지입니다. 로그인이 필요합니다.',
  },
  {
    path: 'lookup',
    title: '주문 조회 | Leaders Pro',
    description: 'Leaders Pro 주문 및 라이선스 정보를 조회합니다.',
  },
  {
    path: 'refund',
    title: '환불 및 취소 정책 | Leaders Pro',
    description: 'Leaders Pro 환불, 취소, 구독 정책을 확인하세요.',
  },
  {
    path: 'privacy',
    title: '개인정보처리방침 | Leaders Pro',
    description: 'Leaders Pro 개인정보 수집, 이용, 보관 정책을 확인하세요.',
  },
  {
    path: 'terms',
    title: '이용약관 | Leaders Pro',
    description: 'Leaders Pro 서비스 이용약관과 사용자 권리 및 의무를 확인하세요.',
  },
];

function escapeAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function escapeText(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function replaceRequired(html, pattern, replacement, label) {
  const next = html.replace(pattern, replacement);
  if (next === html) {
    throw new Error(`Failed to update ${label} in ${templatePath}`);
  }
  return next;
}

const numberFormat = new Intl.NumberFormat('ko-KR');

/**
 * 검색 크롤러용 본문 프리렌더.
 *
 * SPA 는 내용을 브라우저에서 불러오기 때문에 크롤러에게는 빈 껍데기로 보인다
 * (측정값: /briefing 본문 텍스트 112자). 그래서 빌드 시점에 실제 키워드 표를
 * #root 안에 미리 그려 둔다. React 가 마운트하면 이 내용을 그대로 교체하므로
 * 사용자에게는 항상 최신 데이터가 보이고, 크롤러에게만 본문이 남는다.
 *
 * 주의: 빌드 시점 시드 스냅샷이라 관리자가 새로 발행하면 정적 본문은 다음
 * 빌드까지 이전 내용이다. 사용자 화면은 API 최신본이라 영향 없다.
 */
function briefingPrerender() {
  const seedPath = path.resolve(__dirname, '..', 'public', 'data', 'home-keyword-briefing-seed.json');
  if (!fs.existsSync(seedPath)) return '';
  let seed;
  try {
    seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
  } catch (error) {
    console.warn(`[static-routes] briefing seed parse failed: ${error.message}`);
    return '';
  }
  const rows = Array.isArray(seed?.rows) ? seed.rows : [];
  if (!rows.length) return '';

  const items = rows
    .filter((row) => row && typeof row.keyword === 'string' && row.keyword.trim())
    .map((row) => {
      const raw = row.keyword.trim();
      const keyword = escapeText(raw);
      const slug = keywordSlug(raw);
      const volume = Number.isFinite(Number(row.searchVolume)) ? numberFormat.format(Number(row.searchVolume)) : '-';
      const documents = Number.isFinite(Number(row.documentCount)) ? numberFormat.format(Number(row.documentCount)) : '-';
      const opportunity = Number.isFinite(Number(row.opportunity)) ? Number(row.opportunity).toFixed(1) : '-';
      // 상세 페이지로 링크한다 — 내부 링크가 없으면 크롤러가 상세를 타고 들어가지 못한다.
      // 단, 상세가 실제로 생성되는 evergreen 키워드에만 건다. 실시간 이슈 키워드까지 링크하면
      // 존재하지 않는 /keyword/* 로 보내 소프트 404 가 대량 발생한다.
      const cell = slug && isEvergreenKeyword(raw) ? `<a href="/keyword/${encodeURIComponent(slug)}">${keyword}</a>` : keyword;
      return `<tr><th scope="row">${cell}</th><td>${volume}</td><td>${documents}</td><td>${opportunity}</td></tr>`;
    });
  if (!items.length) return '';

  const title = escapeText(seed.title || '무료 선정 황금키워드');
  const author = escapeText(seed.author || '');
  const published = escapeText(seed.publishedAt || '');
  const byline = [author && `${author} 제공`, published].filter(Boolean).join(' · ');

  return [
    '<div id="briefing-prerender">',
    `<h1>${title}</h1>`,
    byline ? `<p>${byline}</p>` : '',
    `<p>무료 선정 황금키워드 ${items.length}개의 검색량과 문서 수를 비교해 보세요. 수치는 검토 시점 기준이며, 기회지수는 검색량 ÷ (문서 수 + 1)로 계산합니다.</p>`,
    '<p><a href="/leword?trial=1">내 블로그 맞춤 추천 · 30일 무료체험</a> · <a href="/pricing?product=leword">LEWORD 요금 보기</a> · <a href="/leword">이용권으로 LEWORD 열기</a></p>',
    '<table><caption>키워드별 검색량·문서수·기회지수</caption><thead><tr>',
    '<th scope="col">키워드</th><th scope="col">검색량</th><th scope="col">문서수</th><th scope="col">기회지수</th>',
    '</tr></thead><tbody>',
    items.join(''),
    '</tbody></table>',
    '</div>',
  ].filter(Boolean).join('');
}

/**
 * 판매/제품 페이지 크롤러용 본문.
 *
 * SPA 라우트는 브라우저에서 React 가 그리므로 크롤러에는 #root 가 빈 채로 보였다
 * (products·pricing·detail 등 본문 색인 근거 0). prerender-content.json 에
 * 각 페이지의 실제 내용을 정직하게 요약한 시맨틱 HTML 을 담아 두고, 빌드 시
 * #root 안에 심는다. React 마운트 시 교체되므로 사용자 화면에는 영향이 없다.
 * 내용은 각 페이지 소스를 근거로 생성했으며 없는 수치/후기/가격은 넣지 않았다.
 */
function loadSalePrerender() {
  const p = path.resolve(__dirname, 'prerender-content.json');
  if (!fs.existsSync(p)) return {};
  try {
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch (error) {
    console.warn(`[static-routes] prerender-content.json parse failed: ${error.message}`);
    return {};
  }
}

const PRERENDER_BY_PATH = {
  classroom: () => classroomPrerender(courses),
  briefing: briefingPrerender,
  'ldb-worker': () => '<main><h1>LDB 워커</h1><p>Chrome 확장 프로그램으로 AI 대화 속 글과 사진을 정리해 블로그 원고, 인스타그램 카드뉴스와 캡션, 쇼츠를 만듭니다. 현재 올인원 1년 이상 이용권으로 사용할 수 있습니다.</p><a href="/products#price">제품과 이용권 요금</a></main>',
};
for (const [route, html] of Object.entries(loadSalePrerender())) {
  if (typeof html === 'string' && html.trim()) {
    PRERENDER_BY_PATH[route] = () => html;
  }
}

let briefingPublishedAt = '';

function loadBriefingRows() {
  const seedPath = path.resolve(__dirname, '..', 'public', 'data', 'home-keyword-briefing-seed.json');
  if (!fs.existsSync(seedPath)) return [];
  try {
    const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
    briefingPublishedAt = String(seed?.publishedAt || '');
    return Array.isArray(seed?.rows) ? seed.rows : [];
  } catch (error) {
    console.warn(`[static-routes] briefing seed parse failed: ${error.message}`);
    return [];
  }
}

/** 키워드 상세 페이지 본문. 얇으면 저품질로 취급되므로 실측 근거·해석·목차·연관을 모두 넣는다. */
function keywordDetailPrerender(detail) {
  const esc = escapeText;
  const num = (value) => (Number.isFinite(value) ? numberFormat.format(value) : '-');
  // 관련 키워드도 상세가 생성되는 것만 링크한다(나머지는 텍스트로 남겨 소프트 404 를 막는다).
  const relatedLinkable = detail.related.filter((row) => isEvergreenKeyword(row.keyword));
  const related = relatedLinkable.length
    ? `<h2>같은 브리핑의 관련 키워드</h2><ul>${relatedLinkable
        .map((row) => `<li><a href="/keyword/${encodeURIComponent(keywordSlug(row.keyword))}">${esc(row.keyword)}</a></li>`)
        .join('')}</ul>`
    : '';
  return [
    '<article id="keyword-detail-prerender">',
    `<h1>${esc(detail.keyword)}</h1>`,
    `<p>${esc(detail.meaning)}</p>`,
    detail.measuredAt ? `<h2>실측 지표 (${esc(detail.measuredAt)})</h2>` : '<h2>실측 지표</h2>',
    '<ul>',
    `<li>월 검색량 ${num(detail.volume)}회</li>`,
    `<li>관련 문서수 ${num(detail.documents)}개</li>`,
    `<li>기회지수 ${detail.opportunity === null ? '-' : detail.opportunity.toFixed(1)} (검색량 ÷ (문서수 + 1))</li>`,
    '</ul>',
    '<h2>지금 이 키워드의 경쟁 상황</h2>',
    `<p>${esc(detail.competition)}</p>`,
    `<p>검색량과 문서수는 ${detail.measuredAt ? esc(detail.measuredAt) + ' ' : '검토 시점에 '}실제로 측정한 값입니다. 실시간 값이 아니라 고정 스냅샷이라, 글을 쓰기 전에 현재 상태를 한 번 더 확인하시는 편이 좋습니다.</p>`,
    '<h2>글에 넣어야 할 것</h2>',
    `<ol>${detail.outline.map((item) => `<li>${esc(item)}</li>`).join('')}</ol>`,
    related,
    '<p><a href="/briefing">무료 선정 황금키워드 전체 보기</a></p>',
    '</article>',
  ].filter(Boolean).join('');
}

function writeKeywordDetailPages(template) {
  const rows = loadBriefingRows();
  const seen = new Set();
  const written = [];
  for (const row of rows) {
    const keyword = String(row?.keyword || '').trim();
    if (!keyword) continue;
    // 오래 유효한 키워드만 개별 페이지로 만든다. 실시간 이슈는 낡은 자동생성 페이지가 되므로
    // 날짜 아카이브(writeBriefingArchivePage)에만 남긴다.
    if (!isEvergreenKeyword(keyword)) continue;
    const slug = keywordSlug(keyword);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);

    const detail = buildKeywordDetail(row, rows, briefingPublishedAt);
    const url = `${siteOrigin}/keyword/${encodeURIComponent(slug)}`;
    const title = `${keyword} 키워드 분석 | Leaders Pro`;
    let html = template;
    html = replaceRequired(html, /<title>[\s\S]*?<\/title>/, `<title>${escapeText(title)}</title>`, 'title');
    html = replaceRequired(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escapeAttribute(detail.metaDescription)}" />`, 'description');
    html = replaceRequired(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`, 'canonical');
    html = replaceRequired(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${escapeAttribute(title)}" />`, 'og:title');
    html = replaceRequired(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${escapeAttribute(detail.metaDescription)}" />`, 'og:description');
    html = replaceRequired(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`, 'og:url');
    html = replaceRequired(html, /<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${escapeAttribute(title)}" />`, 'twitter:title');
    html = replaceRequired(html, /<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${escapeAttribute(detail.metaDescription)}" />`, 'twitter:description');
    html = replaceRequired(html, /<div id="root"><\/div>/, `<div id="root">${keywordDetailPrerender(detail)}</div>`, 'keyword prerender');

    const dir = path.join(distDir, 'keyword', slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    written.push(slug);
  }
  return written;
}

/**
 * 라우트별 공유 카드 이미지.
 *
 * 예전에는 전 페이지가 og-image.jpg 한 장을 공유했다. 요금제를 공유해도
 * 다운로드를 공유해도 같은 그림이 떠서, 카드가 무엇에 대한 링크인지
 * 알려주지 못했다. og:title·description 은 페이지별로 바꾸면서 이미지만
 * 안 바꾼 탓이다.
 *
 * 없는 라우트는 기본값(og-image.jpg)으로 떨어진다 — 조용히 깨지지 않는다.
 */
// [2026-11-24] The owner's card set (dark + gold, 1200x630): spa/public/og/*.jpg. The home card is og-image.jpg
// (payment-page/), which every route without its own card keeps.
const OG_IMAGE_BY_ROUTE = {
  products: 'og/products.jpg',
  detail: 'og/naver.jpg',            // Better Life Naver 상세
  'leword-detail': 'og/leword.jpg',
  leword: 'og/leword.jpg',
  briefing: 'og/golden-keywords.jpg',   // 무료 선정 황금키워드
  orbit: 'og/orbit.jpg',
  pricing: 'og/pricing.jpg',
  download: 'og/download.jpg',
  chatbots: 'og/chatbot.jpg',
  reviews: 'og/revenue.jpg',         // 수익 후기
  community: 'og/community.jpg',
  news: 'og/community.jpg',
  notice: 'og/notice.jpg',
  updates: 'og/updates.jpg',
  tips: 'og/tips.jpg',
};

/**
 * og:image 와 twitter:image 를 함께 갈아 끼운다.
 * 둘 중 하나만 바꾸면 플랫폼마다 다른 그림이 떠서 더 헷갈린다.
 *
 * 전용 이미지가 없는 라우트는 건드리지 않는다. 기본값을 다시 써 넣으면
 * replaceRequired 가 "바뀐 게 없다"를 치환 실패로 보고 빌드를 세운다
 * (briefing 라우트에서 실제로 걸렸다).
 */
function replaceCardImage(html, routePath) {
  const file = OG_IMAGE_BY_ROUTE[routePath];
  if (!file) return html;
  /*
   * 파일이 실제로 있어야 갈아 끼운다.
   *
   * 매핑만 걸어 두고 이미지를 안 넣었더니 공유 카드 6개가 404 로 나갔다
   * (하네스가 잡았다: "공유하면 깨진 카드가 나간다"). 없는 그림을 가리키느니
   * 기본 카드를 쓰는 편이 낫다 — 기본은 최소한 살아 있다.
   */
  if (!fs.existsSync(path.join(distDir, file))) {
    console.warn(`  · og 이미지 없음 — 기본 카드 유지: ${file} (${routePath})`);
    return html;
  }
  const imageUrl = `${siteOrigin}/${file}`;
  let next = replaceRequired(html, /<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${imageUrl}" />`, `og:image (${routePath})`);
  next = replaceRequired(next, /<meta name="twitter:image" content="[^"]*" \/>/, `<meta name="twitter:image" content="${imageUrl}" />`, `twitter:image (${routePath})`);
  return next;
}

function routeHtml(template, route) {
  const url = `${siteOrigin}/${route.path}`;
  const title = escapeText(route.title);
  const attrTitle = escapeAttribute(route.title);
  const description = escapeAttribute(route.description);
  let html = template;

  html = replaceRequired(html, /<title>[\s\S]*?<\/title>/, `<title>${title}</title>`, 'title');
  html = replaceRequired(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${description}" />`, 'description');
  html = replaceRequired(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`, 'canonical');
  html = replaceRequired(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${attrTitle}" />`, 'og:title');
  html = replaceRequired(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${description}" />`, 'og:description');
  html = replaceRequired(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`, 'og:url');
  html = replaceRequired(html, /<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${attrTitle}" />`, 'twitter:title');
  html = replaceRequired(html, /<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${description}" />`, 'twitter:description');
  html = replaceCardImage(html, route.path);

  const prerender = PRERENDER_BY_PATH[route.path];
  if (prerender) {
    const body = prerender();
    if (body) {
      // #root 안에 넣는다 — React 마운트 시 이 내용이 교체되므로 중복 표시가 없다.
      html = replaceRequired(html, /<div id="root"><\/div>/, `<div id="root">${body}</div>`, `${route.path} prerender`);
    } else {
      console.warn(`[static-routes] ${route.path}: prerender produced no content`);
    }
  }

  return html;
}

if (!fs.existsSync(templatePath)) {
  throw new Error(`Missing Vite build output: ${templatePath}`);
}

const template = fs.readFileSync(templatePath, 'utf8');

for (const route of routes) {
  const routeDir = path.join(distDir, route.path);
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, 'index.html'), routeHtml(template, route), 'utf8');
}

/** 그날 브리핑 전체를 담은 날짜 아카이브. 실시간 이슈는 여기에 '그날의 기록'으로 남아 낡지 않는다. */
function writeBriefingArchivePage(template) {
  const rows = loadBriefingRows();
  if (!rows.length) return null;
  const seed = (() => {
    const p = path.resolve(__dirname, '..', 'public', 'data', 'home-keyword-briefing-seed.json');
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; }
  })();
  // 아카이브 날짜는 브리핑 발행일 기준(publishedAt). 없으면 만들지 않는다(Date.now 미사용).
  const published = String(seed.publishedAt || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(published)) {
    console.warn('[static-routes] briefing archive skipped: no valid publishedAt');
    return null;
  }
  const items = rows
    .filter((row) => row && String(row.keyword || '').trim())
    .map((row) => {
      const keyword = escapeText(String(row.keyword).trim());
      const volume = Number.isFinite(Number(row.searchVolume)) ? numberFormat.format(Number(row.searchVolume)) : '-';
      const documents = Number.isFinite(Number(row.documentCount)) ? numberFormat.format(Number(row.documentCount)) : '-';
      const opportunity = Number.isFinite(Number(row.opportunity)) ? Number(row.opportunity).toFixed(1) : '-';
      return `<tr><th scope="row">${keyword}</th><td>${volume}</td><td>${documents}</td><td>${opportunity}</td></tr>`;
    });
  if (!items.length) return null;

  const body = [
    '<article id="briefing-archive-prerender">',
    `<h1>${published} 무료 선정 황금키워드</h1>`,
    `<p>${published} 기준으로 검토해 올린 무료 선정 황금키워드 ${items.length}개입니다. 이 페이지는 그날의 기록이라 이후에도 값이 바뀌지 않습니다. 기회지수는 검색량 ÷ (문서수 + 1) 로, 문서수가 검색량에 비해 적을수록 아직 글이 적어 노려볼 만한 키워드입니다.</p>`,
    '<table><caption>키워드별 검색량·문서수·기회지수</caption><thead><tr>',
    '<th scope="col">키워드</th><th scope="col">검색량</th><th scope="col">문서수</th><th scope="col">기회지수</th>',
    '</tr></thead><tbody>',
    items.join(''),
    '</tbody></table>',
    '<p><a href="/briefing">오늘의 무료 선정 황금키워드 보기</a></p>',
    '</article>',
  ].join('');

  const url = `${siteOrigin}/briefing/${published}`;
  const title = `${published} 무료 선정 황금키워드 | Leaders Pro`;
  const description = `${published} 기준 무료 선정 황금키워드 ${items.length}개 — 검색량·문서수·기회지수 기록입니다.`;
  let html = template;
  html = replaceRequired(html, /<title>[\s\S]*?<\/title>/, `<title>${escapeText(title)}</title>`, 'title');
  html = replaceRequired(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${escapeAttribute(description)}" />`, 'description');
  html = replaceRequired(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`, 'canonical');
  html = replaceRequired(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${escapeAttribute(title)}" />`, 'og:title');
  html = replaceRequired(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${escapeAttribute(description)}" />`, 'og:description');
  html = replaceRequired(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`, 'og:url');
  html = replaceRequired(html, /<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${escapeAttribute(title)}" />`, 'twitter:title');
  html = replaceRequired(html, /<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${escapeAttribute(description)}" />`, 'twitter:description');
  html = replaceRequired(html, /<div id="root"><\/div>/, `<div id="root">${body}</div>`, 'archive prerender');

  const dir = path.join(distDir, 'briefing', published);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
  return { date: published, url };
}

const keywordPages = writeKeywordDetailPages(template);
const archive = writeBriefingArchivePage(template);
console.log(`Generated ${routes.length} static route pages for search crawlers.`);
console.log(`Generated ${keywordPages.length} evergreen keyword detail pages.`);
if (archive) console.log(`Generated briefing archive: ${archive.date}`);

// 사이트맵에 롱테일(evergreen 상세) + 날짜 아카이브를 반영한다.
// 실시간 이슈 개별 페이지는 만들지 않으므로 사이트맵에도 넣지 않는다.
// 아카이브는 append-only: 과거 날짜 URL 은 지우지 않고 유지한다(그날의 기록이라 계속 유효).
const sitemapPath = path.resolve(__dirname, '..', '..', 'payment-page', 'sitemap.xml');
if (fs.existsSync(sitemapPath)) {
  const original = fs.readFileSync(sitemapPath, 'utf8');
  // 이전 실행이 남긴 실시간 이슈 개별 /keyword URL 은 정리한다(더 이상 만들지 않으므로).
  let sitemap = original.replace(/\s*<url>\s*<loc>[^<]*\/keyword\/[^<]*<\/loc>[\s\S]*?<\/url>/g, '');

  const archiveDate = archive ? archive.date : null;
  const existingArchive = new Set(
    [...original.matchAll(/<loc>[^<]*\/briefing\/(\d{4}-\d{2}-\d{2})<\/loc>/g)].map((m) => m[1]),
  );

  const entries = [];
  for (const slug of keywordPages) {
    entries.push(`  <url>\n    <loc>${siteOrigin}/keyword/${encodeURIComponent(slug)}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`);
  }
  // 오늘 아카이브가 사이트맵에 아직 없으면 추가(있으면 중복 방지).
  if (archiveDate && !existingArchive.has(archiveDate)) {
    entries.push(`  <url>\n    <loc>${siteOrigin}/briefing/${archiveDate}</loc>\n    <lastmod>${archiveDate}</lastmod>\n    <changefreq>never</changefreq>\n    <priority>0.6</priority>\n  </url>`);
  }
  if (entries.length) {
    sitemap = sitemap.replace('</urlset>', `${entries.join('\n')}\n</urlset>`);
  }
  if (sitemap !== original) {
    fs.writeFileSync(sitemapPath, sitemap, 'utf8');
    console.log(`Sitemap updated: ${keywordPages.length} evergreen keyword URLs${archiveDate && !existingArchive.has(archiveDate) ? `, +archive ${archiveDate}` : ''}.`);
  }
}
