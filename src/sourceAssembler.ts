import { callNaverSearch, naverSearchAvailable, resolveAllNaverCredentials } from './naver/index.js';
import { isEmptyProductCrawl } from './crawler/storeCrawlSanity.js';
import { STORE_CRAWL_FAILED, StoreProductGoneError } from './crawler/storeProductGone.js';
import { isSearchRedirectedToHome, looksLikeEmptySearchResult } from './content/searchRedirectedHome.js';
import { narrowSearchQueries } from './content/searchQueryNarrowing.js';
import { parseNaverMobileSearchSnippets } from './content/naverMobileSearchParse.js';
import type { NaverSearchParams, NaverSearchType } from './naver/index.js';
import { orderFullTextCandidates } from './content/fullTextCandidateOrder.js';
import { assessQueryCoverage, mergeCandidateRounds } from './content/researchRounds.js';
import { resolveResearchQueriesForCollection } from './content/researchQueryRoute.js';
import { auditSourceMaterial, classifySourceKind } from './content/sourceMaterialAudit.js';
import { buildMaterialTierNotice } from './content/materialTierNotice.js';
import { askAgainWhenBusy } from './crawler/textResearch/askAgainWhenBusy.js';
import { consumeInOrder, readConcurrency } from './crawler/textResearch/orderedPrefetch.js';
import { isCommerceLink, supplementLinkSource } from './crawler/textResearch/linkSupplement.js';
import { collectProductResearch } from './crawler/textResearch/productResearch.js';
import { appendTranscripts } from './crawler/textResearch/transcriptMaterial.js';
import { collectYoutubeTranscripts } from './crawler/textResearch/youtubeTranscript.js';
import { isOnTopicForKeyword, isPrimaryTopicMaterial, scoreTopicMatch } from './content/supplementTopicGuard.js';
import Parser from 'rss-parser';
import * as iconv from 'iconv-lite';
import type { ContentSource, ContentGeneratorProvider, ArticleType } from './contentGenerator.js';
import type { ContentPolicyPayloadContext } from './contentPolicy/policyService.js';
import { smartCrawler } from './crawler/smartCrawler.js';
import { getProxyUrl, reportProxyFailed, reportProxySuccess } from './crawler/utils/proxyManager.js';
import {
  parseNaverPostDate, withFreshnessLabel, isStaleSource, mergeRecentFirst, resolveSourceDate,
  orderNewsWithinKstDay, parseNaverPublishedAt, isFuturePublication,
} from './content/sourceFreshness.js';
import { resolveBulkSourceMix } from './content/factSourceTierPolicy.js';
// [2026-09-22 audit P0] structured source documents + honest search status.
import { classifySourceTier, deriveSourceName, makeSourceId, type SourceDocument, type SourceKind } from './content/sourceDocument.js';
// [P1 relevance v2] Generic publisher-name/domain resolution — no per-keyword rules.
import { resolveSourceName } from './content/sourceName.js';
import { precheckCollectedArticle } from './content/sourceRelevancePrecheck.js';
import { collectResearchPhotos, rememberResearchPhotos } from './crawler/issueHarness/researchPhotos.js';
import { aggregateSearchStatus, classifyHttpStatus, type SourceSearchResult } from './content/searchStatus.js';
import { isPublicInfoTopic } from './content/publicInfoFactTable.js';
import { getChromiumExecutablePath } from './browserUtils.js';
import { extractLabeledPrice, formatPriceOrEmpty, hasValidPrice, parsePrice } from './services/priceNormalizer.js';
import { validateProductInfo } from './schemas/productInfoSchema.js';
import { buildShoppingEvidenceSnapshot, type ShoppingEvidenceSnapshot } from './content/shoppingEvidenceSource.js';
import { buildCoupangSource, nameLedShop, requireCoupangProductName, splitCoupangLinks } from './crawler/coupangLink.js';
import { findCoupangPage } from './crawler/coupangPage.js';
import {
  buildReviewSamplingPageUrls,
  collectGenericReviewTextCandidates,
} from './crawler/shopping/utils/genericReviewDom.js';
import { selectDecisionUsefulReviewTexts } from './crawler/shopping/utils/reviewTextSelection.js';
// 이미지 라이브러리 기능 제거됨 - 네이버 블로그 크롤링도 제거
// import { extractImagesFromHtml, extractImagesFromRss, collectImages } from './imageLibrary.js';

// ✅ [2026-01-31] puppeteer-extra + stealth 플러그인 (봇 탐지 우회)
import puppeteerExtra from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';

// ⚠️ [2026-01-31] got-scraping 제거 - ESM 전용 모듈이라 Electron과 호환 안됨
// 대신 일반 fetch + 모바일 User-Agent 사용

// Stealth 플러그인 적용 (한 번만)
puppeteerExtra.use(StealthPlugin());

// ✅ [2026-01-31] 최신 크롬 User-Agent (고정값 대신 최신 버전 사용)
const LATEST_CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function createTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  const timeoutFactory = (AbortSignal as typeof AbortSignal & { timeout?: (ms: number) => AbortSignal }).timeout;
  return typeof timeoutFactory === 'function' ? timeoutFactory(timeoutMs) : undefined;
}

// ✅ 한국 사이트 인코딩 자동 감지 및 변환 (EUC-KR, CP949 등 지원)
// ✅ [FIX] URL 파라미터 추가 - 네이버 도메인은 강제 UTF-8
/**
 * [2026-08 API HUB] 네이버 검색 어댑터 — URL/헤더/키선택/자동 토스는 게이트웨이가 담당한다.
 * 호출부는 기존 Response 형태를 그대로 쓴다(회귀 표면 최소화).
 */
async function naverSearchResponse(
  type: NaverSearchType,
  params: NaverSearchParams,
  clientId?: string,
  clientSecret?: string,
): Promise<{ ok: boolean; status: number; statusText: string; json: () => Promise<any>; searchStatus?: string }> {
  const credentials = resolveAllNaverCredentials(
    clientId && clientSecret ? { naverClientId: clientId, naverClientSecret: clientSecret } : undefined,
  );
  const result = await callNaverSearch<any>(type, params, {
    credentials,
    maxAttempts: Math.max(2, credentials.length),
    rotateOnQuota: true,
  });
  return {
    ok: result.ok,
    status: result.status,
    statusText: result.error || '',
    searchStatus: result.searchStatus,
    json: async () => result.data ?? {},
  };
}


async function decodeResponseWithCharset(response: Response, url?: string): Promise<string> {
  // 1. Content-Type 헤더에서 charset 확인
  const contentType = response.headers.get('content-type') || '';
  let charset = 'utf-8';

  const charsetMatch = contentType.match(/charset=([^\s;]+)/i);
  if (charsetMatch) {
    charset = charsetMatch[1].toLowerCase().replace(/['"]/g, '');
  }

  // 2. 바이너리로 받기
  const buffer = Buffer.from(await response.arrayBuffer());

  // 3. HTML 내 meta 태그에서 charset 재확인 (Content-Type보다 우선)
  const previewText = buffer.toString('utf-8').substring(0, 2000);

  // <meta charset="euc-kr"> 또는 <meta http-equiv="Content-Type" content="text/html; charset=euc-kr">
  const metaCharsetMatch = previewText.match(/<meta[^>]*charset=["']?([^"'\s>]+)/i);
  if (metaCharsetMatch) {
    charset = metaCharsetMatch[1].toLowerCase();
  }

  // 4. charset 정규화 (다양한 표기 대응)
  const charsetMap: Record<string, string> = {
    'euc-kr': 'euc-kr',
    'euckr': 'euc-kr',
    'ks_c_5601-1987': 'euc-kr',
    'korean': 'euc-kr',
    'cp949': 'cp949',
    'ms949': 'cp949',
    'windows-949': 'cp949',
    'utf-8': 'utf-8',
    'utf8': 'utf-8',
  };

  const normalizedCharset = charsetMap[charset] || charset;

  // 5. 인코딩 변환
  if (normalizedCharset !== 'utf-8' && iconv.encodingExists(normalizedCharset)) {
    console.log(`[크롤링] 🔄 인코딩 변환: ${normalizedCharset} → UTF-8`);
    return iconv.decode(buffer, normalizedCharset);
  }

  // 6. UTF-8인 경우 또는 알 수 없는 인코딩
  const text = buffer.toString('utf-8');

  // ✅ [FIX] 네이버 도메인은 무조건 UTF-8 (EUC-KR 재시도 안 함)
  const isNaverDomain = url && url.includes('naver.com');
  if (isNaverDomain) {
    console.log('[크롤링] ✅ 네이버 도메인 감지 → UTF-8 강제 사용 (EUC-KR 재시도 안 함)');
    return text;
  }

  // ✅ [FIX 2026-04-17] Content-Type 또는 meta가 명시적으로 UTF-8이면 재시도 금지
  // (이전: \uFFFD 하나만 있어도 CP949 재시도 → 우연히 매칭된 한글로 mojibake 반환)
  if (normalizedCharset === 'utf-8') {
    console.log('[크롤링] ✅ UTF-8 명시 → 재시도 없이 UTF-8 유지');
    return text;
  }

  // 7. charset 미상 + 한글 없음인 경우에만 EUC-KR/CP949 재시도 (한글 수 비교)
  const hasKorean = /[가-힣]/.test(text);
  if (!hasKorean) {
    console.log('[크롤링] ⚠️ UTF-8로 한글 없음, EUC-KR/CP949 재시도...');
    const utf8Score = (text.match(/[가-힣]/g) || []).length;

    const eucKrText = iconv.decode(buffer, 'euc-kr');
    const eucKrScore = (eucKrText.match(/[가-힣]/g) || []).length;

    const cp949Text = iconv.decode(buffer, 'cp949');
    const cp949Score = (cp949Text.match(/[가-힣]/g) || []).length;

    if (eucKrScore > utf8Score * 2 && eucKrScore >= cp949Score) {
      console.log(`[크롤링] ✅ EUC-KR 복구 (한글 ${utf8Score}→${eucKrScore})`);
      return eucKrText;
    }
    if (cp949Score > utf8Score * 2) {
      console.log(`[크롤링] ✅ CP949 복구 (한글 ${utf8Score}→${cp949Score})`);
      return cp949Text;
    }
  }

  return text;
}


// ✅ 네이버 검색 API로 관련 콘텐츠 수집 (크롤링 실패 시 폴백)
interface NaverSearchResult {
  title: string;
  description: string;
  link: string;
  /**
   * [2026-08-11] 블로그 검색이 주는 작성일(YYYYMMDD).
   * 이걸 버려서 모델이 자료 시점을 알 수 없었고, 작년 조건이 올해 글에 섞였다.
   * 자세한 경위는 content/sourceFreshness.ts 주석 참고.
   */
  postdate?: string;
  /** [P1] 뉴스 원문 URL(originallink) — link 는 네이버 호스팅 사본이라 매체명은 이 도메인으로 푼다. */
  originalLink?: string;
  /** [2026-08-28] 뉴스 발행일(RFC 822). 문서 종류마다 필드명이 다르다. */
  pubDate?: string;
}

// ✅ 네이버 쇼핑 검색 결과 타입
interface NaverShoppingResult {
  title: string;
  link: string;
  image: string;
  lprice: string;
  hprice: string;
  mallName: string;
  productId: string;
  productType: string;
  brand: string;
  maker: string;
  category1: string;
  category2: string;
  category3: string;
  category4: string;
}

// ✅ 네이버 이미지 검색 결과 타입
interface NaverImageResult {
  title: string;
  link: string;
  thumbnail: string;
  sizeheight: string;
  sizewidth: string;
}

// ✅ 쇼핑몰 크롤링 옵션 타입
interface CrawlOptions {
  imagesOnly?: boolean;
  naverClientId?: string;
  naverClientSecret?: string;
  /** Treat an arbitrary URL as a product page when Shopping Connect requested it. */
  forceProductPage?: boolean;
}

// ✅ 쇼핑몰 크롤링 결과 타입
// ✅ [2026-01-30] 스펙, 리뷰, 리뷰이미지 필드 추가
interface CrawlResult {
  images: string[];
  title?: string;
  description?: string;
  price?: string;
  mallName?: string;
  brand?: string;
  productInfo?: {
    name?: string;
    price?: string;
    description?: string;
    brand?: string;
    availability?: string;
    canonicalUrl?: string;
  };
  pageQuality?: {
    blocked: boolean;
    requiresLogin: boolean;
    isSoldOut: boolean;
    isErrorPage: boolean;
    signals: string[];
    warning?: string;
  };
  resolvedUrl?: string;
  // ✅ [2026-01-30] 추가 필드
  spec?: string;           // 제품 스펙 (크기, 무게, 소재 등)
  category?: string;       // 카테고리 정보
  reviews?: string[];      // 리뷰 텍스트 배열 (최대 5개)
  reviewImages?: string[]; // 포토리뷰 이미지 (우선 수집)
  isErrorPage?: boolean;   // 에러 페이지 감지 플래그
  hasProductStructuredData?: boolean;
}

// ✅ [2026-01-31] JSON-LD 구조화 데이터 파싱 (가장 안정적인 데이터 추출 방식)
// 네이버가 검색엔진을 위해 숨겨놓은 표준 데이터 - 디자인이 바뀌어도 절대 변하지 않음
interface JsonLdProduct {
  name?: string;
  description?: string;
  image?: string | string[];
  offers?: {
    price?: number | string;
    priceCurrency?: string;
  };
  brand?: {
    name?: string;
  };
  aggregateRating?: {
    ratingValue?: number;
    reviewCount?: number;
  };
}

/**
 * ✅ [2026-01-31] 페이지에서 JSON-LD 구조화 데이터 추출
 * @returns 제품 정보 또는 null (JSON-LD가 없는 경우)
 */
function extractJsonLdFromHtml(html: string): JsonLdProduct | null {
  try {
    // application/ld+json 스크립트 태그 찾기
    const ldJsonMatch = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    if (!ldJsonMatch) return null;

    for (const match of ldJsonMatch) {
      const jsonContent = match.replace(/<script[^>]*>|<\/script>/gi, '').trim();
      try {
        const parsed = JSON.parse(jsonContent);

        // @type이 Product인 것 찾기
        if (parsed['@type'] === 'Product' ||
          (Array.isArray(parsed['@graph']) && parsed['@graph'].some((item: any) => item['@type'] === 'Product'))) {
          const product = parsed['@type'] === 'Product'
            ? parsed
            : parsed['@graph'].find((item: any) => item['@type'] === 'Product');

          if (product) {
            console.log('[JSON-LD] ✅ Product 데이터 발견!');
            return product as JsonLdProduct;
          }
        }
      } catch (parseError) {
        // JSON 파싱 실패 - 다음 스크립트 시도
        continue;
      }
    }

    return null;
  } catch (error) {
    console.warn('[JSON-LD] 파싱 실패:', (error as Error).message);
    return null;
  }
}

/**
 * ✅ [2026-01-31] 단축 URL 최종 목적지 획득 (fetch HEAD 방식)
 * ✅ [2026-02-16] naver.me Playwright 전용세션 폴백 추가 (fetch 실패/에러페이지 대응)
 * naver.me, link.coupang 등 단축 URL을 실제 URL로 변환
 */
// ✅ [v2.10.306] export 추가 — imageCollectShoppingHandlers에서 진입부 redirect 처리에 필요
export async function resolveShortUrl(url: string): Promise<string> {
  // 단축 URL 패턴 확인
  // ✅ [v2.10.317] brandconnect.naver.com 추가 — handler 정규식(v2.10.307)과 일치시킴.
  //   누락 시 2회차 resolve에서 isShortUrl=false → Playwright 폴백 미발동 회귀.
  const shortUrlPatterns = [
    'naver.me/',
    'brandconnect.naver.com/',
    'link.coupang.com/',
    'coupa.ng/',
    'bit.ly/',
    'goo.gl/',
    't.ly/',
    'tinyurl.com/'
  ];

  const isShortUrl = shortUrlPatterns.some(pattern => url.includes(pattern));
  if (!isShortUrl) return url;

  const isNaverMe = url.includes('naver.me/');
  // ✅ [v2.10.307] brandconnect.naver.com도 Playwright 폴백 발동 — fetch HEAD가 brandconnect에서
  //   멈춰서 isErrorRedirect=false && finalUrl !== 원본 URL 조건으로 그대로 return되는 회귀 차단.
  //   brandconnect는 affiliate 중간 페이지라 실제 brand.naver.com까지 추가 redirect 필요.
  const isBrandConnect = url.includes('brandconnect.naver.com');
  console.log(`[단축URL] 📎 ${url.substring(0, 40)}... 최종 목적지 확인 중...`);

  // ✅ [1단계] fetch HEAD 시도 (v2.10.317: 미사용 변수 fetchSuccess 제거)
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'User-Agent': LATEST_CHROME_UA }
    });

    const finalUrl = response.url;

    // ✅ [2026-02-16] fetch 성공이지만 에러/캡차 페이지로 리다이렉트된 경우 감지
    const errorIndicators = ['error', 'captcha', 'blocked', 'denied', 'login', 'restrict'];
    const isErrorRedirect = errorIndicators.some(kw => finalUrl.toLowerCase().includes(kw));

    if (!isErrorRedirect && finalUrl !== url) {
      console.log(`[단축URL] ✅ 최종 URL: ${finalUrl.substring(0, 60)}...`);
      return finalUrl;
    }

    if (isErrorRedirect) {
      console.warn(`[단축URL] ⚠️ fetch 결과가 에러 URL로 리다이렉트됨: ${finalUrl.substring(0, 50)}...`);
    } else {
      // finalUrl === url → 리다이렉트가 되지 않음
      console.warn(`[단축URL] ⚠️ fetch 리다이렉트 미발생 (원본 URL 그대로)`);
    }
  } catch (error) {
    console.warn(`[단축URL] ⚠️ fetch 리다이렉트 실패: ${(error as Error).message}`);
  }

  // ✅ [2단계] naver.me / brandconnect 전용: Playwright 전용세션 폴백 (v2.10.307 brandconnect 추가)
  if (isNaverMe || isBrandConnect) {
    console.log(`[단축URL] 🎭 Playwright 전용세션으로 naver.me 리다이렉트 추적 시작...`);
    let browser = null;
    try {
      const { chromium } = await import('playwright');
      browser = await chromium.launch({ headless: true });
      const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
      });
      const page = await context.newPage();

      // 리소스 절약: 이미지/스타일/폰트/미디어 차단
      await page.route('**/*', route => {
        const type = route.request().resourceType();
        if (['image', 'font', 'media', 'stylesheet'].includes(type)) {
          route.abort();
        } else {
          route.continue();
        }
      });

      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });

      // 최종 URL 추출 (최대 5초 대기, 500ms 간격)
      let finalUrl = page.url();
      const storePatterns = ['smartstore.naver.com', 'brand.naver.com', 'shopping.naver.com', 'search.shopping.naver.com'];
      for (let i = 0; i < 10; i++) {
        if (storePatterns.some(p => finalUrl.includes(p))) break;
        await page.waitForTimeout(500);
        finalUrl = page.url();
      }

      await browser.close().catch(() => undefined);
      browser = null;

      // ✅ [v2.10.307] brandconnect도 중간 페이지 — Playwright가 brand.naver.com까지 도달했는지 확인
      const isStillIntermediate = finalUrl.includes('naver.me') || finalUrl.includes('brandconnect.naver.com');
      if (finalUrl !== url && !isStillIntermediate) {
        console.log(`[단축URL] ✅ Playwright 성공! 최종 URL: ${finalUrl.substring(0, 60)}...`);
        return finalUrl;
      } else {
        console.warn(`[단축URL] ⚠️ Playwright에서도 최종 URL 추출 실패 (여전히 중간 페이지): ${finalUrl.substring(0, 60)}`);
      }
    } catch (playwrightError) {
      console.warn(`[단축URL] ❌ Playwright 폴백 실패: ${(playwrightError as Error).message}`);
      if (browser) {
        try { await browser.close(); } catch { }
      }
    }
  }

  // 모든 시도 실패 시 원본 URL 반환
  console.warn(`[단축URL] ⚠️ 모든 리다이렉트 추적 실패 → 원본 URL 사용: ${url.substring(0, 50)}...`);
  return url;
}

/**
 * ✅ [2026-01-31] URL에서 상품번호 또는 상품명 추출
 * brandconnect, smartstore, brand.naver.com 등에서 상품 식별 정보 추출
 */
function extractProductIdFromUrl(url: string): { productId?: string; storeName?: string } {
  // 1. channelProductNo 파라미터에서 추출 (브랜드 커넥트)
  const channelProductMatch = url.match(/[?&]channelProductNo=(\d+)/);
  if (channelProductMatch) {
    console.log(`[상품ID] channelProductNo에서 추출: ${channelProductMatch[1]}`);
    return { productId: channelProductMatch[1] };
  }

  // 2. productNo 파라미터에서 추출
  const productNoMatch = url.match(/[?&]productNo=(\d+)/);
  if (productNoMatch) {
    console.log(`[상품ID] productNo에서 추출: ${productNoMatch[1]}`);
    return { productId: productNoMatch[1] };
  }

  // 3. products/숫자 패턴에서 추출
  const productsMatch = url.match(/products\/(\d+)/);
  if (productsMatch) {
    console.log(`[상품ID] products/에서 추출: ${productsMatch[1]}`);
    return { productId: productsMatch[1] };
  }

  // 4. 스토어명 추출 (smartstore.naver.com/스토어명)
  const storeMatch = url.match(/smartstore\.naver\.com\/([^\/\?]+)/);
  if (storeMatch) {
    console.log(`[상품ID] 스토어명 추출: ${storeMatch[1]}`);
    return { storeName: storeMatch[1] };
  }

  // 5. 브랜드스토어명 추출 (brand.naver.com/브랜드명)
  const brandMatch = url.match(/brand\.naver\.com\/([^\/\?]+)/);
  if (brandMatch) {
    console.log(`[상품ID] 브랜드명 추출: ${brandMatch[1]}`);
    return { storeName: brandMatch[1] };
  }

  return {};
}

/**
 * ✅ [2026-01-31] [Secret] 스마트스토어 모바일 내부 API 호출
 * 스토어명을 몰라도 '상품번호'만 있으면 모든 정보를 JSON으로 가져옵니다.
 * brandconnect 에러 페이지 우회용 치트키
 * Endpoint: https://m.smartstore.naver.com/i/v1/products/{상품번호}
 */
async function fetchFromMobileApi(productId: string): Promise<CrawlResult | null> {
  if (!productId) return null;

  const apiUrl = `https://m.smartstore.naver.com/i/v1/products/${productId}`;
  console.log(`[Mobile API] 🕵️ Secret API로 우회 접속: ${apiUrl}`);

  // ✅ 429 Rate Limit 대응: 최대 3회 리트라이 + 지수 백오프
  const maxRetries = 3;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      // 첫 시도 외에는 대기
      if (attempt > 0) {
        const delay = Math.pow(2, attempt) * 1000 + Math.random() * 500; // 2초, 4초, ...
        console.log(`[Mobile API] ⏳ ${attempt + 1}차 재시도 (${Math.round(delay / 1000)}초 대기)...`);
        await new Promise(r => setTimeout(r, delay));
      }

      const response = await fetch(apiUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1',
          'Accept': 'application/json, text/plain, */*',
          'Referer': 'https://m.smartstore.naver.com/',
          'Accept-Language': 'ko-KR,ko;q=0.9',
          'Cache-Control': 'no-cache'
        }
      });

      // 429 Rate Limit → 리트라이
      if (response.status === 429) {
        console.warn(`[Mobile API] ⚠️ 429 Rate Limit (${attempt + 1}/${maxRetries})`);
        continue;
      }

      if (!response.ok) {
        console.warn(`[Mobile API] 요청 실패: ${response.status}`);
        return null;
      }

      const data = await response.json();

      // 데이터 유효성 검사
      if (!data || !data.name) {
        console.warn('[Mobile API] 유효하지 않은 데이터');
        return null;
      }

      console.log(`[Mobile API] ✅ 데이터 확보 성공: ${data.name}`);

      // 이미지 배열 구성
      const images: string[] = [];
      if (data.repImage?.url) images.push(data.repImage.url);
      if (data.optionalImages && Array.isArray(data.optionalImages)) {
        data.optionalImages.forEach((img: any) => {
          if (img.url) images.push(img.url);
        });
      }

      return {
        title: data.name,
        price: data.salePrice ? `${data.salePrice.toLocaleString()}원` : undefined,
        brand: data.brand || data.manufacturerName,
        mallName: data.channel?.channelName || '네이버 스마트스토어',
        description: data.content || `상품번호 ${productId}에 대한 상세 정보입니다.`,
        images: images,
        spec: data.modelName ? `모델명: ${data.modelName}` : undefined
      };

    } catch (error) {
      console.warn(`[Mobile API] ❌ 에러: ${(error as Error).message}`);
      // 리트라이 계속
      continue;
    }
  }

  // 모든 리트라이 실패
  console.warn(`[Mobile API] ❌ ${maxRetries}회 시도 후에도 실패`);
  return null;
}

/**
 * ✅ [2026-01-31] [1단계: 초고속 HTTP 스텔스] fetch 기반 빠른 요청
 * 브라우저를 띄우지 않고 HTTP 요청만으로 데이터를 가져옴 (속도 0.1초)
 * 동적 렌더링(CSR) 페이지는 내용이 없을 수 있으므로 검증 로직 필수
 * ⚠️ got-scraping 대신 일반 fetch 사용 (ESM 호환성 문제로 교체)
 */
async function fetchWithTLS(url: string): Promise<{ html: string; success: boolean; finalUrl: string }> {
  try {
    console.log(`[Stage 1] 🚀 HTTP 스텔스 요청 시도: ${url.substring(0, 60)}...`);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      },
      redirect: 'follow',
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (response.ok) {
      const html = await response.text();
      console.log(`[Stage 1] ✅ HTTP 요청 성공 (${html.length} bytes)`);
      return { html, success: true, finalUrl: response.url };
    }

    return { html: '', success: false, finalUrl: url };
  } catch (error) {
    console.warn(`[Stage 1] ⚠️ HTTP 요청 실패 (2단계로 전환): ${(error as Error).message}`);
    return { html: '', success: false, finalUrl: url };
  }
}

/**
 * ✅ [2026-01-31] 범용 메타 데이터 추출 (Universal Meta Fallback)
 * 네이버 API 검색 결과가 0건일 때 OG/Twitter 메타 태그에서 추출
 * 전세계 웹사이트 99%에 적용 가능
 */
function extractUniversalMeta(html: string): CrawlResult | null {
  console.log('[Meta 폴백] 🌐 범용 메타 데이터 추출 시도...');

  // 제목 추출 (우선순위: og:title > twitter:title > title 태그)
  let title = '';
  const ogTitle = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
  const twitterTitle = html.match(/<meta[^>]*name=["']twitter:title["'][^>]*content=["']([^"']+)["']/i);
  const titleTag = html.match(/<title>([^<]+)<\/title>/i);

  if (ogTitle) title = ogTitle[1];
  else if (twitterTitle) title = twitterTitle[1];
  else if (titleTag) title = titleTag[1];

  if (!title) {
    console.log('[Meta 폴백] ⚠️ 제목 추출 실패');
    return null;
  }

  // 이미지 추출 (og:image, twitter:image)
  const images: string[] = [];
  const ogImage = html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
  const twitterImage = html.match(/<meta[^>]*name=["']twitter:image["'][^>]*content=["']([^"']+)["']/i);

  if (ogImage && ogImage[1]) images.push(ogImage[1]);
  if (twitterImage && twitterImage[1] && !images.includes(twitterImage[1])) images.push(twitterImage[1]);

  // 가격 추출 (og:price:amount, product:price:amount)
  let price = '';
  const ogPrice = html.match(/<meta[^>]*property=["'](?:og:price:amount|product:price:amount)["'][^>]*content=["']([^"']+)["']/i);
  if (ogPrice) {
    price = formatPriceOrEmpty(ogPrice[1]);
  }

  // 설명 추출 (og:description, description)
  let description = '';
  const ogDesc = html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i);
  const metaDesc = html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i);

  if (ogDesc) description = ogDesc[1];
  else if (metaDesc) description = metaDesc[1];

  console.log(`[Meta 폴백] ✅ 범용 메타 추출 성공!`);
  console.log(`  제목: ${title.substring(0, 50)}...`);
  console.log(`  이미지: ${images.length}개`);
  console.log(`  가격: ${price || '없음'}`);

  return {
    images,
    title,
    price: price || undefined,
    description: description || undefined
  };
}

/**
 * ✅ [2026-01-31] 네이버 쇼핑 API로 상품 정보 폴백 검색
 * Puppeteer 크롤링 실패 시 최후의 보루
 * productName: 페이지에서 추출한 상품명 (우선 사용)
 */
async function fallbackToNaverShoppingApi(
  url: string,
  clientId?: string,
  clientSecret?: string,
  productName?: string  // ✅ 상품명 파라미터 추가
): Promise<CrawlResult | null> {

  // ✅ [2026-01-31] [SECRET] 상품번호가 있으면 내부 모바일 API 먼저 시도 (가장 강력함)
  const { productId } = extractProductIdFromUrl(url);
  if (productId) {
    console.log(`[API 폴백] 🕵️ 상품번호 발견: ${productId} → Secret API 시도`);
    const mobileResult = await fetchFromMobileApi(productId);
    if (mobileResult) {
      console.log(`[API 폴백] ✅ Secret Mobile API로 완벽 복구 성공!`);
      return mobileResult;
    }
    console.log(`[API 폴백] ⚠️ Secret API 실패 → 네이버 쇼핑 API로 폴백`);
  }

  if (!naverSearchAvailable(clientId, clientSecret)) {
    console.log('[API 폴백] ⚠️ 네이버 API 키 없음 - 폴백 불가');
    return null;
  }

  console.log('[API 폴백] 🔄 네이버 쇼핑 API로 폴백 시도...');

  // ✅ 우선순위: 상품명 > 스토어명 > 상품번호
  let searchQuery = '';

  if (productName) {
    // 상품명에서 불필요한 부분 제거
    searchQuery = productName
      .replace(/\[에러\].*$/, '')
      .replace(/에러페이지.*$/, '')
      .replace(/시스템오류.*$/, '')
      .trim();
    console.log(`[API 폴백] 상품명으로 검색: "${searchQuery}"`);
  }

  // 상품명이 없거나 에러 관련이면 URL에서 추출
  if (!searchQuery || searchQuery.length < 5) {
    const { productId, storeName } = extractProductIdFromUrl(url);
    searchQuery = storeName || productId || '';
    console.log(`[API 폴백] URL에서 검색어 추출: "${searchQuery}"`);
  }

  if (!searchQuery || searchQuery.length < 2) {
    console.log('[API 폴백] ⚠️ 검색어 추출 실패');
    return null;
  }

  try {
    // 네이버 쇼핑 API 호출
    // 쇼핑 검색 API 는 2026-07-31 종료됐다 — 게이트웨이가 네트워크 호출 없이 410 을 돌려준다.
    const response = await naverSearchResponse('shop', { query: searchQuery, display: 10 }, clientId, clientSecret);

    // ✅ [2026-01-31] Quota Error (429) 처리 - 프로그램 절대 죽지 않음
    if (!response.ok) {
      if (response.status === 429) {
        console.warn('[API 폴백] ⚠️ API 할당량 초과 (429) - 더미 데이터 반환');
        return {
          images: [],
          title: '[수동 확인 필요] API 할당량 초과',
          price: undefined,
          mallName: undefined,
          brand: undefined,
          description: `API 할당량 초과로 자동 크롤링 실패. URL: ${url}`
        };
      }
      console.warn(`[API 폴백] ⚠️ ${response.statusText || `API 응답 오류: ${response.status}`}`);
      return {
        images: [],
        title: '[수동 확인 필요] 쇼핑 검색 API 종료',
        price: undefined,
        mallName: undefined,
        brand: undefined,
        description: `네이버 쇼핑 검색 API 가 종료되어 자동 수집이 불가합니다. URL: ${url}`
      };
    }

    const data = await response.json() as any;

    if (data.items && data.items.length > 0) {
      const item = data.items[0];
      console.log(`[API 폴백] ✅ 상품 발견: ${item.title?.replace(/<[^>]+>/g, '')}`);

      return {
        images: item.image ? [item.image] : [],
        title: item.title?.replace(/<[^>]+>/g, ''),
        price: formatPriceOrEmpty(item.lprice) || undefined,
        mallName: item.mallName,
        brand: item.brand,
        description: item.productType
      };
    }

    console.log('[API 폴백] ⚠️ 검색 결과 없음 - 더미 데이터 반환');
    // ✅ 검색 결과 없어도 더미 데이터 반환 (프로그램 죽지 않음)
    return {
      images: [],
      title: searchQuery ? `[수동 확인 필요] ${searchQuery}` : '[수동 확인 필요]',
      price: undefined,
      description: `검색 결과 없음. URL: ${url}`
    };
  } catch (error) {
    console.error('[API 폴백] ❌ 실패:', (error as Error).message);
    // ✅ 에러가 나도 더미 데이터 반환 (프로그램 절대 죽지 않음)
    return {
      images: [],
      title: '[수동 확인 필요] 크롤링 실패',
      price: undefined,
      description: `크롤링 실패: ${(error as Error).message}. URL: ${url}`
    };
  }
}


/*
 * [2026-09-22 audit P0-2] Per-source search status ledger. Search failures used to collapse
 * into an empty array — 429, 403 and "0 results" were indistinguishable and the collector
 * reported success:true. The ledger is reset at the start of collectContentFromPlatforms
 * (text generation is serialized in this app) and aggregated into the returned searchStatus.
 */
let searchStatusLedger: SourceSearchResult[] = [];

export function resetSearchStatusLedger(): void {
  searchStatusLedger = [];
}

export function readSearchStatusLedger(): SourceSearchResult[] {
  return [...searchStatusLedger];
}

/** True when a Naver Search API call was rejected with 401/403 — the saved keys are unusable for this run. */
export function hasRejectedNaverKeys(entries: readonly SourceSearchResult[]): boolean {
  return entries.some((entry) => entry.source.startsWith('NAVER_') && entry.status === 'SEARCH_BLOCKED');
}

function recordSearchStatus(entry: SourceSearchResult): void {
  searchStatusLedger = [...searchStatusLedger, entry];
  if (entry.status !== 'SEARCH_OK') {
    console.warn(`[SearchStatus] ${entry.source}: ${entry.status}${entry.httpStatus ? ` (HTTP ${entry.httpStatus})` : ''}${entry.detail ? ` — ${entry.detail}` : ''}`);
  }
}

async function searchNaverForContent(
  query: string,
  clientId: string,
  clientSecret: string,
  searchType: 'blog' | 'news' | 'webkr' | 'shop' | 'image' = 'blog',
  displayCount: number = 30,  // ✅ 더 많은 결과 수집
  // [v2.11.133] 'sim' (relevance) approximates actual top-ranked posts for
  // full-text sourcing; default stays 'date' for existing snippet callers.
  sort: 'date' | 'sim' = 'date'
): Promise<NaverSearchResult[]> {
  const results: NaverSearchResult[] = [];
  const ledgerSource = `NAVER_${searchType.toUpperCase()}(${sort})`;

  try {
    console.log(`[네이버 검색 API] "${query}" 검색 중 (${searchType}, ${displayCount}개)...`);

    const response = await askAgainWhenBusy(() => naverSearchResponse(
      searchType,
      { query, display: displayCount, sort },
      clientId,
      clientSecret,
    ));

    if (!response.ok) {
      console.warn(`[네이버 검색 API] HTTP ${response.status}: ${response.statusText}`);
      recordSearchStatus({
        source: ledgerSource,
        status: (response.searchStatus as SourceSearchResult['status']) || classifyHttpStatus(response.status, 0, response.statusText),
        count: 0,
        httpStatus: response.status,
        detail: response.statusText,
      });
      return results;
    }

    const data = await response.json();
    recordSearchStatus({
      source: ledgerSource,
      status: classifyHttpStatus(response.status, Array.isArray(data?.items) ? data.items.length : 0),
      count: Array.isArray(data?.items) ? data.items.length : 0,
      httpStatus: response.status,
    });

    if (data.items && Array.isArray(data.items)) {
      for (const item of data.items) {
        // HTML 태그 제거 및 특수문자 정리
        const title = (item.title || '')
          .replace(/<[^>]*>/g, '')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .trim();
        const description = (item.description || '')
          .replace(/<[^>]*>/g, '')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .trim();

        // ✅ 30자 이상의 의미있는 콘텐츠만 수집
        if (description.length > 30 && !isFuturePublication(item)) {
          results.push({
            title,
            description,
            link: item.link || item.originallink || '',
            // [P1] publisher's own URL — the sourceName resolver reads the outlet from its domain.
            originalLink: typeof item.originallink === 'string' ? item.originallink : undefined,
            // [2026-08-11] 시점 라벨용 — 예전엔 버렸다
            postdate: typeof item.postdate === 'string' ? item.postdate : undefined,
            // [2026-08-28] 뉴스는 pubDate 로 온다. 이걸 안 읽어서 뉴스 재료에 시점이 없었다.
            pubDate: typeof item.pubDate === 'string' ? item.pubDate : undefined,
          });
        }
      }
      console.log(`[네이버 검색 API] ✅ ${results.length}개 결과 수집 (총 ${data.items.length}개 중)`);
    }
  } catch (error) {
    console.error(`[네이버 검색 API] ❌ 실패: ${(error as Error).message}`);
    recordSearchStatus({ source: ledgerSource, status: 'SEARCH_ERROR', count: 0, detail: (error as Error).message });
  }

  return searchType === 'news' && sort === 'date' ? orderNewsWithinKstDay(results) : results;
}

// ✅ 네이버 쇼핑 검색 API (스마트스토어, 쇼핑커넥트, 브랜드스토어 포함)
async function searchNaverShopping(
  query: string,
  clientId: string,
  clientSecret: string,
  displayCount: number = 20
): Promise<NaverShoppingResult[]> {
  const results: NaverShoppingResult[] = [];

  try {
    console.log(`[네이버 쇼핑 API] "${query}" 검색 중...`);

    // 2026-07-31 종료 — 게이트웨이가 호출 없이 410 을 돌려주고 아래에서 빈 결과로 흐른다.
    const response = await naverSearchResponse('shop', { query, display: displayCount, sort: 'sim' }, clientId, clientSecret);

    if (!response.ok) {
      console.warn(`[네이버 쇼핑 API] HTTP ${response.status}`);
      return results;
    }

    const data = await response.json();

    if (data.items && Array.isArray(data.items)) {
      for (const item of data.items) {
        results.push({
          title: (item.title || '').replace(/<[^>]*>/g, '').trim(),
          link: item.link || '',
          image: item.image || '',
          // ✅ [v1.4.77] '0' 폴백 제거 — 0원 비상구 차단. 빈 문자열로 남겨 하류 parsePrice가 null 처리
          lprice: item.lprice || '',
          hprice: item.hprice || '',
          mallName: item.mallName || '',
          productId: item.productId || '',
          productType: item.productType || '',
          brand: item.brand || '',
          maker: item.maker || '',
          category1: item.category1 || '',
          category2: item.category2 || '',
          category3: item.category3 || '',
          category4: item.category4 || '',
        });
      }
      console.log(`[네이버 쇼핑 API] ✅ ${results.length}개 상품 검색됨`);
    }
  } catch (error) {
    console.error(`[네이버 쇼핑 API] ❌ 실패: ${(error as Error).message}`);
  }

  return results;
}

// ✅ 네이버 이미지 검색 API (제목 기반 이미지 수집 - 최신순)
async function searchNaverImages(
  query: string,
  clientId: string,
  clientSecret: string,
  displayCount: number = 30,
  sortByDate: boolean = true, // ✅ 최신순 정렬 기본값
  filter: 'all' | 'large' | 'medium' | 'small' | 'cc_any' | 'cc_commercial' = 'large' // ✅ 필터 옵션 추가
): Promise<NaverImageResult[]> {
  const results: NaverImageResult[] = [];

  try {
    const sortParam = sortByDate ? 'date' : 'sim';

    console.log(`[네이버 이미지 API] "${query}" 검색 중 (필터: ${filter})...`);

    const response = await naverSearchResponse(
      'image',
      { query, display: displayCount, sort: sortParam, filter },
      clientId,
      clientSecret,
    );

    if (!response.ok) {
      console.warn(`[네이버 이미지 API] HTTP ${response.status}`);
      return results;
    }

    const data = await response.json();

    if (data.items && Array.isArray(data.items)) {
      for (const item of data.items) {
        // ✅ 깨진/흐린 이미지 필터링
        const width = parseInt(item.sizewidth || '0', 10);
        const height = parseInt(item.sizeheight || '0', 10);
        const link = item.link || '';

        // 너무 작은 이미지 제외 (흐린 이미지 가능성 높음)
        if (width < 300 || height < 200) {
          console.log(`[네이버 이미지 API] ⚠️ 작은 이미지 제외: ${width}x${height}`);
          continue;
        }

        // 깨진 이미지 패턴 필터링 (placeholder, noimage, error 등)
        const brokenImagePatterns = [
          /noimage/i,
          /placeholder/i,
          /no_image/i,
          /default/i,
          /blank/i,
          /error/i,
          /missing/i,
          /notfound/i,
          /404/i,
          /broken/i,
          /empty/i,
          /dummy/i,
          /spacer\.gif/i,
          /1x1\.png/i,
          /pixel\.gif/i,
        ];

        const isBrokenImage = brokenImagePatterns.some(pattern => pattern.test(link));
        if (isBrokenImage) {
          console.log(`[네이버 이미지 API] ⚠️ 깨진 이미지 패턴 제외: ${link.substring(0, 50)}...`);
          continue;
        }

        // 유효한 이미지만 추가
        results.push({
          title: (item.title || '').replace(/<[^>]*>/g, '').trim(),
          link: link,
          thumbnail: item.thumbnail || '',
          sizeheight: item.sizeheight || '0',
          sizewidth: item.sizewidth || '0',
        });
      }
      console.log(`[네이버 이미지 API] ✅ ${results.length}개 유효한 이미지 검색됨 (깨진/흐린 이미지 제외)`);
    }
  } catch (error) {
    console.error(`[네이버 이미지 API] ❌ 실패: ${(error as Error).message}`);
  }

  return results;
}

// ✅ URL에서 제품명 추출 함수 (스마트스토어, 쿠팡 등)
// ✅ CAPTCHA 우회: Puppeteer 실패 시 스토어명으로 네이버 쇼핑 API 검색
// ✅ [2026-01-30] brandconnect.naver.com 및 naver.me 단축 URL 지원
async function extractProductNameFromUrl(url: string): Promise<string> {
  try {
    // ✅ [최우선] naver.me 단축 URL → 실제 URL로 리다이렉트
    // ✅ [2026-02-18] resolveShortUrl 사용 (fetch + Playwright 폴백 포함)
    if (url.includes('naver.me/')) {
      console.log(`[제품명 추출] naver.me 단축 URL 감지, resolveShortUrl로 리다이렉트 확인 중...`);
      try {
        const finalUrl = await resolveShortUrl(url);
        if (finalUrl !== url) {
          console.log(`[제품명 추출] 리다이렉트: ${url} → ${finalUrl}`);
          // 재귀 호출로 실제 URL 처리
          return extractProductNameFromUrl(finalUrl);
        } else {
          console.warn(`[제품명 추출] resolveShortUrl에서도 리다이렉트 실패, 원본 URL로 진행`);
        }
      } catch (redirectError) {
        console.warn(`[제품명 추출] 리다이렉트 실패: ${(redirectError as Error).message}`);
      }
    }

    // ✅ [2026-01-30] brandconnect.naver.com (쇼핑커넥트) - og:title에서 제품명 추출
    if (url.includes('brandconnect.naver.com')) {
      console.log(`[제품명 추출] 🛒 brandconnect.naver.com 감지, og:title 추출 시도...`);
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml',
          },
        });
        const html = await response.text();

        // 1순위: og:title 메타 태그
        const ogTitleMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
        if (ogTitleMatch && ogTitleMatch[1]) {
          const ogTitle = ogTitleMatch[1]
            .replace(/ - 네이버 쇼핑$/, '')
            .replace(/ : 네이버 쇼핑$/, '')
            .trim();
          if (ogTitle && ogTitle.length > 5) {
            console.log(`[제품명 추출] ✅ og:title에서 추출: "${ogTitle}"`);
            return ogTitle;
          }
        }

        // 2순위: 제품명 JSON 데이터 추출
        const productNameMatch = html.match(/"productName"\s*:\s*"([^"]+)"/);
        if (productNameMatch && productNameMatch[1]) {
          console.log(`[제품명 추출] ✅ JSON에서 추출: "${productNameMatch[1]}"`);
          return productNameMatch[1];
        }

        // 3순위: title 태그
        const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
        if (titleMatch && titleMatch[1]) {
          const title = titleMatch[1]
            .replace(/ - 네이버 쇼핑$/, '')
            .replace(/ : 네이버.*$/, '')
            .trim();
          if (title && title.length > 5) {
            console.log(`[제품명 추출] ✅ title에서 추출: "${title}"`);
            return title;
          }
        }
      } catch (brandConnectError) {
        console.warn(`[제품명 추출] brandconnect 크롤링 실패: ${(brandConnectError as Error).message}`);
      }
    }

    // 1. 스마트스토어 URL 패턴: /products/제품ID 또는 제품명이 URL에 포함
    if (url.includes('smartstore.naver.com')) {
      // URL 디코딩
      const decodedUrl = decodeURIComponent(url);

      // 제품명이 URL에 있는 경우 추출 (한글 포함)
      const productMatch = decodedUrl.match(/products\/\d+\/([^/?]+)/);
      if (productMatch && productMatch[1]) {
        return productMatch[1].replace(/-/g, ' ').trim();
      }

      // URL 파라미터에서 제품명 추출
      const urlObj = new URL(url);
      const productName = urlObj.searchParams.get('productName') || urlObj.searchParams.get('keyword');
      if (productName) return productName;

      // ✅ 스토어명 추출 (CAPTCHA 우회용)
      const storeMatch = url.match(/smartstore\.naver\.com\/([^/]+)/);
      const storeName = storeMatch ? storeMatch[1] : '';

      console.log(`[제품명 추출] 스마트스토어 URL - 스토어명: "${storeName}", Puppeteer 시도...`);

      // ✅ Puppeteer 시도 (빠르게 실패 처리)
      try {
        const puppeteer = await import('puppeteer');
        const executablePath = await getChromiumExecutablePath();
        const browser = await puppeteer.default.launch({
          headless: true,
          executablePath: executablePath || undefined,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-gpu',
            '--disable-dev-shm-usage',
            '--disable-extensions',
            '--disable-background-networking',
            '--js-flags=--max-old-space-size=128', // ✅ 저사양 최적화
          ]
        });
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });

        const pageTitle = await page.title();
        await browser.close().catch(() => undefined);

        // ✅ [100점 수정] 에러 페이지 감지 강화 - 에러 메시지가 검색 키워드로 사용되는 버그 수정
        // Knowledge Item 참조: "Naver Access Denied Search Fallback Bug"
        const errorPagePatterns = [
          '에러', '오류', '접근', '차단', '점검', '불가', '삭제', '존재하지',
          '페이지를 찾을 수', '주소가 바르게', '서비스 접속',
          'security', 'verification', 'error', 'denied', 'blocked', 'captcha',
          'maintenance', 'not found', '404', '500'
        ];

        const isErrorPage = !pageTitle ||
          pageTitle.length < 5 ||
          errorPagePatterns.some(pattern => pageTitle.toLowerCase().includes(pattern.toLowerCase()));

        if (isErrorPage) {
          console.error(`[제품명 추출] ❌ 에러 페이지 감지! 타이틀: "${pageTitle}"`);
          console.error(`[제품명 추출] ❌ 잘못된 제품명이 검색 키워드로 사용되는 것을 방지하기 위해 빈 값 반환`);
          // ✅ [핵심 수정] 스토어명 폴백도 하지 않음 - 잘못된 검색 결과 방지
          // 이전: return storeName ? `${storeName} 인기상품` : '';
          return ''; // 빈 값 반환 → 크롤링 실패로 처리
        }

        // 정상 제목이면 추가 검증 후 사용
        if (pageTitle && pageTitle.length > 5) {
          const cleanTitle = pageTitle
            .replace(/\s*[-|:]\s*(스마트스토어|네이버|NAVER).*/gi, '')
            .replace(/\s*\[.*?\]\s*/g, '')
            .trim();

          // ✅ 최종 검증: 클리닝 후에도 에러 패턴이 있으면 거부
          if (errorPagePatterns.some(pattern => cleanTitle.toLowerCase().includes(pattern.toLowerCase()))) {
            console.error(`[제품명 추출] ❌ 클리닝 후에도 에러 패턴 발견: "${cleanTitle}"`);
            return '';
          }

          console.log(`[제품명 추출] ✅ 제품명: "${cleanTitle}"`);
          return cleanTitle;
        }
      } catch (puppeteerError) {
        console.warn(`[제품명 추출] Puppeteer 실패: ${(puppeteerError as Error).message}`);
      }

      // ✅ Puppeteer 실패 시 스토어명으로 폴백
      if (storeName) {
        console.log(`[제품명 추출] 스토어명 "${storeName}"으로 검색합니다.`);
        return `${storeName} 인기상품`;
      }
    }

    // 2. 쿠팡 URL 패턴
    if (url.includes('coupang.com') || url.includes('coupa.ng')) {
      const decodedUrl = decodeURIComponent(url);
      // 제품명이 URL 경로에 있는 경우
      const productMatch = decodedUrl.match(/\/vp\/products\/\d+\?.*itemName=([^&]+)/i);
      if (productMatch && productMatch[1]) {
        return productMatch[1].replace(/\+/g, ' ').trim();
      }

      // URL 경로에서 제품 ID 추출
      const idMatch = url.match(/\/vp\/products\/(\d+)/);
      if (idMatch) {
        return `쿠팡 상품 ${idMatch[1]}`;
      }
    }

    // 3. 지마켓/옥션/11번가 등
    if (url.includes('gmarket.co.kr') || url.includes('auction.co.kr') || url.includes('11st.co.kr')) {
      const urlObj = new URL(url);
      const keyword = urlObj.searchParams.get('keyword') || urlObj.searchParams.get('kwd') || urlObj.searchParams.get('q');
      if (keyword) return keyword;
    }

    // 4. 일반적인 URL 파라미터에서 추출 시도
    try {
      const urlObj = new URL(url);
      const possibleParams = ['q', 'query', 'keyword', 'search', 'name', 'productName', 'item'];
      for (const param of possibleParams) {
        const value = urlObj.searchParams.get(param);
        if (value) return value;
      }
    } catch { }

    // 5. 마지막 수단: Puppeteer로 페이지 제목 추출
    try {
      const puppeteer = await import('puppeteer');
      const executablePath = await getChromiumExecutablePath();
      const browser = await puppeteer.default.launch({
        headless: true,
        executablePath: executablePath || undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      });
      const page = await browser.newPage();
      await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });

      // 제품명 셀렉터들 시도
      const selectors = [
        'h1.product-title', '.product-name', '.prod_name', '.prd_name',
        'h1[class*="product"]', 'h1[class*="title"]', '.item-title', '.goods_name',
        'meta[property="og:title"]', 'title'
      ];

      let productName = '';
      for (const selector of selectors) {
        try {
          if (selector.startsWith('meta')) {
            productName = await page.$eval(selector, el => el.getAttribute('content') || '') || '';
          } else if (selector === 'title') {
            productName = await page.title();
          } else {
            productName = await page.$eval(selector, el => el.textContent?.trim() || '') || '';
          }
          if (productName && productName.length > 3) break;
        } catch { }
      }

      await browser.close().catch(() => undefined);

      if (productName) {
        // 불필요한 텍스트 제거
        productName = productName
          .replace(/\s*[-|:]\s*(스마트스토어|네이버|쿠팡|지마켓|옥션|11번가).*/gi, '')
          .replace(/\s*\[.*?\]\s*/g, '')
          .trim();
        return productName;
      }
    } catch (puppeteerError) {
      console.warn(`[제품명 추출] Puppeteer 실패: ${(puppeteerError as Error).message}`);
    }

    return '';
  } catch (error) {
    console.error(`[제품명 추출] 오류: ${(error as Error).message}`);
    return '';
  }
}

// ✅ 네이버 API 우선 크롤링 (할당량 초과 시 기존 방식 폴백)
async function tryNaverApiFirst(
  url: string,
  productName: string,
  options: CrawlOptions
): Promise<{ success: boolean; images: string[]; title?: string; description?: string; price?: string }> {
  if (!options.naverClientId || !options.naverClientSecret) {
    console.log(`[네이버 API] API 키 없음, 기존 크롤링 사용`);
    return { success: false, images: [] };
  }

  try {
    console.log(`[네이버 API] 🔍 "${productName}" 검색 시도...`);

    // 네이버 쇼핑 API로 제품 정보 검색
    const shoppingResults = await searchNaverShopping(
      productName,
      options.naverClientId,
      options.naverClientSecret,
      10
    );

    // ✅ [2026-01-31 FIX] 네이버 이미지 API 비활성화 - 제품과 다른 이미지를 반환하는 문제
    // 쇼핑 API에서 가져온 이미지만 사용하여 정확도 보장
    const imageResults: { link: string }[] = []; // 이미지 API 사용 안함
    console.log(`[네이버 API] ⚠️ 이미지 API 비활성화 (잘못된 이미지 반환 방지)`);

    if (shoppingResults.length > 0) {
      const product = shoppingResults[0];
      const baseCategory = `${product.category1}|${product.category2}`;

      // ✅ [2026-03-11 FIX] 카테고리 기반 필터링 - 무관한 상품 이미지 혼입 방지
      // 1번째 검색 결과의 카테고리와 동일한 상품만 허용
      const filteredResults = shoppingResults.filter(r => {
        const itemCategory = `${r.category1}|${r.category2}`;
        return itemCategory === baseCategory;
      });

      const images = filteredResults
        .map(r => r.image)
        .filter(Boolean)
        .map(url => {
          // ✅ [2026-03-14 FIX] 네이버 쇼핑 API 이미지를 고해상도로 변환
          // API 기본값은 작은 썸네일(type=f300 등)이므로 최대 크기로 변경
          // ✅ [v2.10.317 BUG FIX] type=f860/w860은 네이버 CDN 404 유발 무효 type.
          //   curl 실측: o1000 → 200 OK. v2.10.315에서 Provider만 고치고 이 경로를 놓침.
          if (url.includes('pstatic.net') || url.includes('naver.net')) {
            url = url.replace(/[?&]type=[fwms]\d+[^&]*/gi, '?type=o1000');
          }
          // 쿠팡 이미지 고해상도 변환
          if (url.includes('coupang.com') || url.includes('coupangcdn.com')) {
            url = url.replace(/\/thumbnail\//gi, '/original/');
            url = url.replace(/\/\d+x\d+(ex)?\//gi, '/');
            url = url.replace(/_\d+x\d+(\.(jpg|jpeg|png|webp))/gi, '$1');
          }
          return url;
        });

      // 중복 제거
      const uniqueImages = [...new Set(images)];

      console.log(`[네이버 API] ✅ 성공: 상품 ${shoppingResults.length}개 중 동일 카테고리 ${filteredResults.length}개, 이미지 ${uniqueImages.length}개`);
      if (filteredResults.length < shoppingResults.length) {
        console.log(`[네이버 API] 🔍 필터링됨: ${shoppingResults.length - filteredResults.length}개 상품 제외 (카테고리 불일치: ${baseCategory})`);
      }

      return {
        success: true,
        images: uniqueImages.slice(0, 10),
        title: product?.title || productName,
        description: product
          ? `${product.brand || ''} ${product.category1 || ''} ${product.category2 || ''} - 가격: ${Number(product.lprice).toLocaleString()}원`.trim()
          : '',
        price: product?.lprice,
      };
    }

    console.log(`[네이버 API] ⚠️ 검색 결과 없음`);
    return { success: false, images: [] };

  } catch (error: any) {
    // API 할당량 초과 감지
    if (error.message?.includes('429') || error.message?.includes('quota') || error.message?.includes('할당량')) {
      console.warn(`[네이버 API] ⚠️ 할당량 초과! 기존 크롤링으로 폴백...`);
    } else {
      console.error(`[네이버 API] ❌ 오류: ${error.message}`);
    }
    return { success: false, images: [] };
  }
}

// ✅ 쇼핑몰/스마트스토어 이미지 수집 함수
export async function collectShoppingImages(
  query: string,
  clientId: string,
  clientSecret: string,
  maxImages: number = 10
): Promise<string[]> {
  const images: string[] = [];

  try {
    const shopResults = await searchNaverShopping(query, clientId, clientSecret, maxImages * 2);

    if (shopResults.length === 0) return images;

    // ✅ [2026-03-11 FIX] 카테고리 기반 필터링 - 무관한 상품 이미지 혼입 방지
    const baseProduct = shopResults[0];
    const baseCategory = `${baseProduct.category1}|${baseProduct.category2}`;
    const filteredResults = shopResults.filter(r =>
      `${r.category1}|${r.category2}` === baseCategory
    );

    console.log(`[쇼핑 이미지] 검색 ${shopResults.length}개 → 동일 카테고리 ${filteredResults.length}개`);

    for (const item of filteredResults) {
      if (item.image && images.length < maxImages) {
        // 원본 이미지 URL로 변환
        let imageUrl = item.image;
        if (imageUrl.includes('pstatic.net')) {
          imageUrl = imageUrl.replace(/[?&]type=\w+/gi, ''); // 썸네일 파라미터 제거
        }
        images.push(imageUrl);
      }
    }

    console.log(`[쇼핑 이미지] ✅ ${images.length}개 이미지 수집 완료`);
  } catch (error) {
    console.error(`[쇼핑 이미지] ❌ 실패: ${(error as Error).message}`);
  }

  return images;
}

// ✅ 제목 기반 이미지 수집 함수 (핵심/서브 키워드 추출 강화)
export async function collectImagesByTitle(
  title: string,
  clientId: string,
  clientSecret: string,
  maxImages: number = 10
): Promise<string[]> {
  const images: string[] = [];

  try {
    // ✅ 제목에서 핵심 키워드와 서브 키워드 분리 추출
    const { coreKeywords, subKeywords } = extractKeywordsFromTitle(title);

    console.log(`[제목 이미지] 핵심 키워드: ${coreKeywords.join(', ')}`);
    console.log(`[제목 이미지] 서브 키워드: ${subKeywords.join(', ')}`);

    // 1. 핵심 키워드로 상업적 이미지 먼저 검색
    const coreQuery = coreKeywords.join(' ');
    if (coreQuery) {
      // 1-1. 상업적 이미지 시도 (요청 개수의 1.5배까지 넉넉히 시도)
      const commercialImages = await searchNaverImages(coreQuery, clientId, clientSecret, maxImages, true, 'cc_commercial');
      for (const item of commercialImages) {
        if (item.link && images.length < maxImages) {
          images.push(item.link);
        }
      }
      console.log(`[제목 이미지] 상업적 필터로 ${images.length}개 수집 완료`);

      // 1-2. 부족하면 일반 고품질 이미지로 보충
      if (images.length < maxImages) {
        const remaining = maxImages - images.length;
        const generalImages = await searchNaverImages(coreQuery, clientId, clientSecret, remaining, true, 'large');
        for (const item of generalImages) {
          if (item.link && !images.includes(item.link) && images.length < maxImages) {
            images.push(item.link);
          }
        }
        console.log(`[제목 이미지] 일반 이미지 ${images.length - (commercialImages.length)}개 추가 보충 (총 ${images.length}개)`);
      }
    }

    // 2. 서브 키워드 추가 검색 (여전히 부족할 경우에만)
    if (images.length < maxImages && subKeywords.length > 0) {
      const subQuery = [...coreKeywords.slice(0, 1), ...subKeywords.slice(0, 2)].join(' ');

      // 서브 키워드도 상업적 우선 시도 후 일반 보충
      const subCommercial = await searchNaverImages(subQuery, clientId, clientSecret, maxImages - images.length, true, 'cc_commercial');
      for (const item of subCommercial) {
        if (item.link && !images.includes(item.link) && images.length < maxImages) {
          images.push(item.link);
        }
      }

      if (images.length < maxImages) {
        const subGeneral = await searchNaverImages(subQuery, clientId, clientSecret, maxImages - images.length, true, 'large');
        for (const item of subGeneral) {
          if (item.link && !images.includes(item.link) && images.length < maxImages) {
            images.push(item.link);
          }
        }
      }
      console.log(`[제목 이미지] 서브 키워드 보충 후 총 ${images.length}개 완료`);
    }

    // 3. 쇼핑 이미지도 추가 (제품 관련 키워드인 경우)
    const productKeywords = ['제품', '상품', '추천', '리뷰', '후기', '구매', '가격'];
    const isProductRelated = productKeywords.some(kw => title.includes(kw));

    if (isProductRelated && images.length < maxImages) {
      const shopImages = await collectShoppingImages(coreQuery, clientId, clientSecret, maxImages - images.length);
      images.push(...shopImages);
    }

    console.log(`[제목 이미지] ✅ "${title}" 관련 ${images.length}개 이미지 수집 완료`);
  } catch (error) {
    console.error(`[제목 이미지] ❌ 실패: ${(error as Error).message}`);
  }

  return images;
}

// ✅ 소제목별 시각적 키워드 기반 이미지 정밀 수집
export async function collectImagesBySubheadings(
  visualKeywordData: Array<{ index: number; visualQueries: string[] }>,
  clientId: string,
  clientSecret: string,
  imagesPerHeading: number = 2
): Promise<Array<{ index: number; urls: string[] }>> {
  console.log(`🚀 소제목별 정밀 이미지 수집 시작 (${visualKeywordData.length}개 세션)`);

  const results: Array<{ index: number; urls: string[] }> = [];

  for (const session of visualKeywordData) {
    const headingUrls: string[] = [];
    console.log(`📸 소제목 ${session.index} 시각적 키워드: ${session.visualQueries.join(', ')}`);

    for (const query of session.visualQueries) {
      if (headingUrls.length >= imagesPerHeading) break;

      try {
        // ✅ 1차 시도: 상업적 이용 가능 이미지 검색
        const commercialResults = await searchNaverImages(query, clientId, clientSecret, imagesPerHeading, true, 'cc_commercial');
        for (const item of commercialResults) {
          if (item.link && !headingUrls.includes(item.link) && headingUrls.length < imagesPerHeading) {
            headingUrls.push(item.link);
          }
        }

        // ✅ 2차 시도: 상업적 이미지가 부족하면 일반 고품질 이미지로 보충
        if (headingUrls.length < imagesPerHeading) {
          const generalResults = await searchNaverImages(query, clientId, clientSecret, imagesPerHeading - headingUrls.length, true, 'large');
          for (const item of generalResults) {
            if (item.link && !headingUrls.includes(item.link) && headingUrls.length < imagesPerHeading) {
              headingUrls.push(item.link);
            }
          }
        }
      } catch (e) {
        console.warn(`⚠️ [소제목 수집 실패] 쿼리: ${query}, 에러: ${(e as Error).message}`);
      }
    }

    results.push({ index: session.index, urls: headingUrls });
    console.log(`✅ 소제목 ${session.index} 이미지 ${headingUrls.length}개 수집 완료`);
  }

  return results;
}

// ✅ 제목에서 핵심/서브 키워드 추출 함수 (최대한 많이 추출)
function extractKeywordsFromTitle(title: string): { coreKeywords: string[]; subKeywords: string[] } {
  // 불필요한 문자 제거 및 단어 분리
  const cleanTitle = title
    .replace(/[^\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318Fa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleanTitle.split(' ').filter(w => w.length >= 2);

  // ✅ 핵심 키워드 패턴 (인물명, 사건명, 드라마 키워드) - 확장
  const corePatterns = [
    // 인물명 (2-5글자 한글, 영문)
    /^[가-힣]{2,5}$/,
    /^[A-Za-z]{2,}$/,
    // 사건/드라마 키워드 - 확장
    /이혼|열애|결별|논란|폭로|하차|녹취|공개|발언|충격|사망|체포|결혼|임신|출산|사건|사고|폭행|고소|고발|소송|재판|판결|선고|구속|기소|불구속|석방|보석|항소|무죄|유죄|합의|화해|사과|해명|반박|입장|심경|고백|커밍아웃|탈퇴|복귀|컴백|데뷔|은퇴|방출|해고|경질|입대|전역|활동|중단|재개/
  ];

  // ✅ 제외할 단어 (조사, 접미사, 후킹 단어)
  const excludeWords = ['결국', '급', '실화', '헉', '왜', '진짜', '이유', '현재', '상황', '무슨', '일이', '길래'];

  const coreKeywords: string[] = [];
  const subKeywords: string[] = [];

  for (const word of words) {
    if (excludeWords.includes(word)) continue;

    // 핵심 키워드 판별
    const isCore = corePatterns.some(pattern => pattern.test(word));

    // ✅ 핵심 키워드 최대 5개까지 수집 (기존 3개 → 5개)
    if (isCore && coreKeywords.length < 5) {
      coreKeywords.push(word);
    } else if (subKeywords.length < 10) {
      // ✅ 서브 키워드도 최대 10개까지 (기존 5개 → 10개)
      subKeywords.push(word);
    }
  }

  // 핵심 키워드가 없으면 처음 3개 단어를 핵심으로
  if (coreKeywords.length === 0 && words.length > 0) {
    coreKeywords.push(...words.slice(0, 3));
  }

  return { coreKeywords, subKeywords };
}

// ✅ 네이버 검색 API로 풍부한 콘텐츠 수집 (모든 소스에서)
async function collectNaverSearchContent(
  query: string,
  clientId: string,
  clientSecret: string
): Promise<{ content: string; totalChars: number; sources: string[] }> {
  console.log(`\n[네이버 API] ⚡ 빠른 콘텐츠 수집 시작: "${query}"`);
  const startTime = Date.now();

  // ✅ 블로그, 뉴스, 웹문서, 쇼핑을 병렬로 검색 (빠른 속도) — allSettled로 부분 실패 허용
  // [2026-08-29] 지원금·공고 글에 블로그 30개가 재료로 들어오던 것을 막는다.
  const bulkMix = resolveBulkSourceMix(query);
  console.log(`[네이버 API] 📚 근거 구성: ${bulkMix.reason}`);
  const _settled = await Promise.allSettled([
    searchNaverForContent(query, clientId, clientSecret, 'blog', bulkMix.blogCount),
    searchNaverForContent(query, clientId, clientSecret, 'news', bulkMix.newsCount),
    searchNaverForContent(query, clientId, clientSecret, 'webkr', bulkMix.webDocCount),
    searchNaverShopping(query, clientId, clientSecret, 20),
  ]);
  const blogResults = _settled[0].status === 'fulfilled' ? _settled[0].value : [];
  const newsResults = _settled[1].status === 'fulfilled' ? _settled[1].value : [];
  const webResults  = _settled[2].status === 'fulfilled' ? _settled[2].value : [];
  const shopResults = _settled[3].status === 'fulfilled' ? _settled[3].value : [];

  const allResults = [...blogResults, ...newsResults, ...webResults];
  const sources: string[] = [];

  if (blogResults.length > 0) sources.push(`블로그 ${blogResults.length}개`);
  if (newsResults.length > 0) sources.push(`뉴스 ${newsResults.length}개`);
  if (webResults.length > 0) sources.push(`웹문서 ${webResults.length}개`);
  if (shopResults.length > 0) sources.push(`쇼핑 ${shopResults.length}개`);

  // ✅ 쇼핑 결과도 콘텐츠에 추가 (제품 정보)
  for (const shop of shopResults) {
    allResults.push({
      title: shop.title,
      description: `[${shop.mallName}] ${shop.brand || shop.maker || ''} | ${shop.category1} > ${shop.category2} | 가격: ${Number(shop.lprice).toLocaleString()}원`,
      link: shop.link,
    });
  }

  // ✅ 중복 제거 및 콘텐츠 정리
  const uniqueContents = new Set<string>();
  const cleanedResults: string[] = [];

  /*
   * [2026-09-01] 여기에도 같은 출구 게이트를 단다.
   *
   * 크롤링 경로에만 주제 검사가 있었고, 정작 자료의 대부분을 대는 이 API 경로에는
   * 없었다. 에어컨 글에 KT&G 릴 토니노 람보르기니 가격과 필립모리스 캡슐 갑당 가격이
   * 실린 것이 이 문으로 들어온 것이다 — 질의가 "필터 청소 및 내부" 였을 때
   * 뉴스 11개 안에 담배 신제품 뉴스가 섞였다.
   *
   * 질의를 고쳤어도 검색엔진은 늘 무관한 것을 섞어 준다. 문은 그대로 달아 둔다.
   */
  let offTopicDropped = 0;
  // [2026-09-02] 스니펫 경로에도 곁가지 몫을 건다. 전문 수집에만 걸었더니 홈판 글이
  //   스니펫만으로 에버랜드 정기권 · 크린토피아 세일 섹션을 만들었다. 같은 규칙, 같은 비율.
  let snippetPrimaryChars = 0;
  let snippetSecondaryChars = 0;
  let snippetSecondaryDropped = 0;
  for (const result of allResults) {
    if (!isOnTopicForKeyword(`${result.title} ${result.description}`, query)) {
      offTopicDropped += 1;
      continue;
    }
    const contentKey = result.description.slice(0, 100);
    if (!uniqueContents.has(contentKey)) {
      uniqueContents.add(contentKey);
      // [2026-08-28] 시점을 재료에 붙인다. 스니펙은 "오는 29일"처럼 발행일 기준
      //   상대 표현을 쓰기 때문에, 기사 날짜가 없으면 모델이 월을 복원할 수 없다.
      const sourceDate = resolveSourceDate(result as { postdate?: unknown; pubDate?: unknown });
      const snippetMatch = scoreTopicMatch(`${result.title} ${result.description}`, query);
      const snippetLen = String(result.description || '').length;
      if (isPrimaryTopicMaterial(snippetMatch)) {
        snippetPrimaryChars += snippetLen;
      } else {
        const cap = (snippetPrimaryChars + snippetSecondaryChars + snippetLen) * FULLTEXT_SECONDARY_RATIO;
        if (snippetSecondaryChars + snippetLen > cap) {
          snippetSecondaryDropped += 1;
          continue;
        }
        snippetSecondaryChars += snippetLen;
      }
      cleanedResults.push(withFreshnessLabel(`【${result.title}】\n${result.description}`, sourceDate));
    }
  }

  const combinedContent = cleanedResults.join('\n\n');
  const elapsed = Date.now() - startTime;

  console.log(`[네이버 API] ✅ ${combinedContent.length}자 수집 완료! (${elapsed}ms, ${sources.join(', ')})`);
  if (offTopicDropped > 0) {
    console.log(`[네이버 API] ⛔ 주제와 무관한 결과 ${offTopicDropped}건 버림`);
  }
  if (snippetSecondaryDropped > 0) {
    console.log(`[네이버 API] ⚖️ 곁가지 스니펫 ${snippetSecondaryDropped}건 버림 (주제 머리 명사 없음, 몫 초과)`);
  }

  return {
    content: combinedContent,
    totalChars: combinedContent.length,
    sources,
  };
}

// [v2.11.133] Snippet-only sourcing was the root cause of thin posts: each
// search-API item is an 80-160 char preview with no numbers/conditions/steps.
// This fetches the FULL TEXT of top-ranked posts so the model has concrete
// facts to cite. Failures are non-fatal — callers fall back to snippets alone.
/*
 * [2026-09-11 실측] 8,000 → 18,000.
 *
 * 로그가 보여 준 것: "네이버 API 성공 1,781자(문서 20개)" — 문서당 90자, 스니펫이다.
 * 본문은 4건만 붙었고 설계도 인용이 0개로 나왔다. 설계도는 인용을 자료에 글자 그대로
 * 있을 때만 싣는데(환각 차단), 스니펫에는 당사자 발언이 거의 없다.
 *
 * 설계도는 30,000자를 받을 수 있는데 여기서 8,000에 멈춰 3배 여유를 안 쓰고 있었다.
 * 본문 프롬프트는 안 키운다 — 늘어난 재료는 설계도 전용으로만 간다(materialBudget).
 * 시간: 본문 4건에 2.0초였으므로 7건이면 3.5초, 수집 예산 20초 안이다.
 */
// [2026-09-22 P1] 18000 → 20000, 건당 2500 → 3200: 관련도 v2 가 무관 자료를 거르면 남는 자료가 절반이라
//   지시문:자료 비율이 8:1 로 벌어졌다(라이브 청약통장 금리). 통과한 자료가 더 길게 실리게 한다.
// [2026-10-13 심층 리서치 A1] 20000 → 40000: 설계도가 재료를 압축하므로 본문 호출 비용은 그대로다(materialBudget).
const FULLTEXT_TOTAL_BUDGET_CHARS = 40000;
/*
 * [2026-09-02 실측] 곁가지 자료의 몫 상한.
 *
 * "장마 아파트 베란다 창문" 으로 모은 자료의 절반이 실외기 화재와 지하주차장 침수였다.
 * 주제 게이트(isOnTopicForKeyword)는 그것들을 정상 통과시킨다 — 실제로 아파트와 베란다를
 * 말하니 버릴 근거가 없다. 문제는 통과한 뒤 얼마나 실릴지를 아무도 정하지 않은 것이다.
 * URL 모드는 MAX_SUPPLEMENT_RATIO 로 보강 자료 비중을 잡는데 키워드 모드에는 대응물이 없었다.
 *
 * 게이트를 조이면 자료가 마른다. 머리 명사(창문)를 말하는 본류는 예산 안에서 다 받고,
 * 곁가지는 예산의 이 비율까지만 받는다. 초과분은 버리고 건수를 남긴다. 발행은 막지 않는다.
 */
const FULLTEXT_SECONDARY_RATIO = 0.3;
const FULLTEXT_PER_ARTICLE_CHARS = 3200;
// [2026-09-11] 5 → 8. 예산만 늘리면 건수 상한에 먼저 걸린다.
// [2026-10-13 심층 리서치 A1] 8 → 16. 첫 검색에 안 걸린 사실은 글에 못 들어가던 것이 품질의 뿌리였다.
const FULLTEXT_MAX_SUCCESS = 16;

/**
 * [2026-08-11] 한 편이 오래 걸려도 **확보한 만큼은 건진다.**
 *
 * 렌더러가 collectContentFromPlatforms 전체를 30초로 감싸고 있는데(contentGeneration.ts:1051)
 * 부분 결과를 돌려주는 경로가 없다. 그래서 본문 한 편이 Playwright 폴백으로 넘어가
 * 20초를 먹으면 **스니펫까지 포함해 수집 결과 전부가 폐기**되고
 * "가능한 정보로 계속합니다" 로 근거 0 상태 글이 나간다.
 * 느린 PC 일수록 자주 터진다 — dev 에서만 되는 전형적인 형태다.
 *
 * 한 편당 상한과 전체 마감을 둔다. 마감이 닿으면 그때까지 모은 것을 그대로 반환한다.
 */
const FULLTEXT_PER_ARTICLE_TIMEOUT_MS = 9000;
/** 마감까지 이만큼도 안 남았으면 새 요청을 시작하지 않는다 */
const FULLTEXT_STOP_MARGIN_MS = 2000;
/**
 * 본문 수집에 쓸 시간 예산.
 * 렌더러 상한이 30초인데(contentGeneration.ts:1051) 그 안에는 검색 API 호출과
 * IPC 왕복도 들어간다. 20초로 잡아 **렌더러가 끊기 전에 반드시 반환**되게 한다.
 */
// [2026-10-13 심층 리서치 A1] 20초 → 45초: 수집은 순차라 16건이면 시간이 더 필요하다.
const FULLTEXT_COLLECT_BUDGET_MS = 45000;
// Articles are read side by side (at most four, so one host never gets more requests than that at once).
const FULLTEXT_CONCURRENCY = readConcurrency();
const FULLTEXT_LOOKAHEAD = FULLTEXT_CONCURRENCY * 2;

export interface FullTextOptions {
  /** Search news only: the candidates for a personal blog post's supplement. */
  newsOnly?: boolean;
  /** Addresses that must not come back (the article the user gave). */
  excludeUrls?: readonly string[];
  maxSuccess?: number;
  /** Skip the question-splitting research rounds. */
  skipResearch?: boolean;
}

export async function collectTopArticleFullTexts(
  keyword: string,
  clientId: string,
  clientSecret: string,
  logger: (message: string) => void = console.log,
  /** 이 시각까지만 수집한다 (epoch ms). 없으면 지금까지처럼 끝까지 돈다. */
  deadlineAt?: number,
  options: FullTextOptions = {},
): Promise<{ text: string; count: number; urls: string[]; documents: SourceDocument[] }> {
  const maxSuccess = options.maxSuccess ?? FULLTEXT_MAX_SUCCESS;
  const blogSearch = (query: string, count: number, sort: 'date' | 'sim') =>
    options.newsOnly ? Promise.resolve([]) : searchNaverForContent(query, clientId, clientSecret, 'blog', count, sort);
  const excluded = new Set(options.excludeUrls ?? []);
  // Nate forbids automated collection in robots.txt.
  const allowed = (c: { link?: string; originalLink?: string }): boolean =>
    !excluded.has(String(c.link || '')) && !excluded.has(String(c.originalLink || ''))
    && !/(^|\/\/|\.)nate\.com\//i.test(String(c.link || ''));
  const remainingMs = (): number => (deadlineAt ? deadlineAt - Date.now() : Number.POSITIVE_INFINITY);
  const documents: SourceDocument[] = [];
  const researchPhotos: ReturnType<typeof collectResearchPhotos> = [];
  try {
    /**
     * [2026-08-11] 최신순을 함께 긁는다.
     *   'sim' 단독이면 글이 가장 많이 쓰인 **첫 시행 연도** 글이 상위를 독점한다.
     *   실측(Orbit, 같은 구조): "부산 청년 게임개발자 정착지원" sim 상위 5건이
     *   전부 1년 이상 지난 글(2022·2024)이었고, 그 2024년 조건이 2026년 글에 섞여 나갔다.
     *   date 를 섞으면 현재 공고 글이 재료에 반드시 들어온다.
     */
    /*
     * [2026-09-01] 문장형 키워드는 여기서도 0건이다. 검색 가능한 형태로 좁혀 쓴다.
     * 원문이 짧으면 narrowSearchQueries 가 원문 하나만 돌려주므로 기존 동작과 같다.
     * 두 번째 후보(콜론 뒤 본체)가 있으면 그것으로 찾는다 — 앞머리 "추석 연휴 대비" 는
     * 맥락일 뿐 검색어가 아니다.
     */
    const searchQueries = narrowSearchQueries(keyword);
    const searchKeyword = searchQueries[1] || searchQueries[0] || keyword;
    if (searchKeyword !== keyword) {
      logger(`[상위글 수집] 🔎 검색어를 좁힙니다: "${keyword}" → "${searchKeyword}"`);
    }
    // [2026-10-13 심층 리서치 A3] 질문 분해(선택 엔진 저비용 1회)는 기본 검색과 겹쳐 돌린다 — 실패·구독 CLI 면 빈 목록.
    const extraQueriesPromise = options.skipResearch
      ? Promise.resolve([] as string[])
      : resolveResearchQueriesForCollection(searchKeyword, undefined, logger);
    const settled = await Promise.allSettled([
      // [2026-10-13 심층 리서치 A1] 후보 풀 8/4/8/6 → 12/8/12/8: 성공 상한 16건을 채우려면 풀이 더 커야 한다.
      blogSearch(searchKeyword, 12, 'sim'),
      searchNaverForContent(searchKeyword, clientId, clientSecret, 'news', 8, 'sim'),
      blogSearch(searchKeyword, 12, 'date'),
      // [2026-08-27] 최신 기사를 따로 찾는다. 이슈 키워드는 방금 나온 기사가 뼈대다 —
      //   sim 만 보면 오래된 기사가 상위를 차지해 지금 사건을 놓친다.
      searchNaverForContent(searchKeyword, clientId, clientSecret, 'news', 8, 'date'),
    ]);
    const blogLinks = settled[0].status === 'fulfilled' ? settled[0].value : [];
    const newsLinks = settled[1].status === 'fulfilled' ? settled[1].value : [];
    const recentBlogs = settled[2].status === 'fulfilled' ? settled[2].value : [];
    const recentNews = settled[3].status === 'fulfilled' ? settled[3].value : [];

    /*
     * [2026-08-27 사장님 지적] 예전 주석은 "블로그가 결과물 형식에 가깝다"는 이유로
     * 블로그를 앞세웠다. 그런데 예산이 5편·8,000자라, 앞의 블로그 8개가 다 먹으면
     * 뉴스 4개는 차례가 오지 않는다. 이슈 키워드는 선점한 블로그가 아직 없어서
     * 엉뚱한 블로그가 뼈대가 됐다 — 서인영 다이어트 글에 미니 컨트리맨 스펙이
     * 소제목 두 개를 차지한 이유다.
     *
     * 기사가 1차 자료다. 결과물의 형식은 프롬프트가 정하지 재료가 정하지 않는다.
     */
    // [2026-09-22 P1] 후보 풀 6+8 → 8+10: 수집 시점 관련도 사전검사가 무관 기사를 건너뛰므로 여유가 필요하다.
    // [2026-10-13 A1] 8+10 → 12+14 (성공 상한 16건).
    const mergedNews = mergeRecentFirst(recentNews, newsLinks, 12, (r) => String(r.link || ''));
    const mergedBlogs = mergeRecentFirst(recentBlogs, blogLinks, 14, (r) => String(r.link || ''));
    const baseCandidates = orderFullTextCandidates({ news: orderNewsWithinKstDay(mergedNews), blogs: mergedBlogs });
    // [2026-10-13 심층 리서치 A3] 질문별 검색 라운드: 질문마다 뉴스 4·블로그 4(관련도순)를 더 찾아 기본 후보 뒤에 붙인다.
    const extraQueries = await extraQueriesPromise;
    let extraCandidates: typeof baseCandidates = [];
    if (extraQueries.length > 0 && remainingMs() > FULLTEXT_STOP_MARGIN_MS) {
      const extraSettled = await Promise.allSettled(extraQueries.flatMap((q) => [
        searchNaverForContent(q, clientId, clientSecret, 'news', 4, 'sim'),
        blogSearch(q, 4, 'sim'),
      ]));
      extraCandidates = extraSettled.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])) as typeof baseCandidates;
      logger(`[심층 리서치] 질문 ${extraQueries.length}개 검색 → 후보 ${extraCandidates.length}건 추가 (기본 ${baseCandidates.length}건)`);
    }
    const candidates = mergeCandidateRounds(baseCandidates, extraCandidates).filter(allowed);

    const parts: string[] = [];
    const usedUrls: string[] = [];
    let totalChars = 0;
    let staleParts = 0;   // [2026-08-11] 시점 경고를 붙인 자료 수
    let offTopicSkipped = 0;  // [2026-08-27] 검색어와 주제가 다른 자료 수
    let secondaryChars = 0;     // [2026-09-02] 곁가지(머리 명사 없음) 자료가 차지한 글자 수
    let secondaryDropped = 0;   // [2026-09-02] 곁가지 몫 초과로 버린 자료 수

    let stoppedByDeadline = false;
    const seenCandidateLinks = new Set(candidates.map((c) => String(c.link || '')));
    const loadArticle = async (candidate: (typeof candidates)[number]) => {
      /**
       * 한 편이 통째로 늦어지는 것을 막는다. Playwright 폴백은 goto 만 18초라
       * 한 편이 남은 예산을 다 먹을 수 있다. 시간이 지나면 그 편만 포기한다
       * (진행 중인 크롤러는 자기 finally 에서 브라우저를 닫는다).
       */
      const perArticleMs = Math.max(
        3000,
        Math.min(FULLTEXT_PER_ARTICLE_TIMEOUT_MS, remainingMs() - FULLTEXT_STOP_MARGIN_MS),
      );
      return Promise.race([
        fetchArticleContent(candidate.link),
        new Promise<Awaited<ReturnType<typeof fetchArticleContent>>>((resolve) =>
          setTimeout(() => resolve({}), perArticleMs)),
      ]);
    };
    const takeArticle = (candidate: (typeof candidates)[number], article: Awaited<ReturnType<typeof fetchArticleContent>>): void => {
      const content = (article.content || '').trim();
      if (content.length < 300) return;
      /*
       * [2026-08-27] 검색어와 주제를 대조한다.
       *
       * 키워드 모드에는 기준이 될 원본 기사가 없어 filterOnTopicSupplement 를 쓸 수
       * 없다. 블로그 여러 편이 대등하게 섞이고, 그중 하나가 자동차 얘기면 그대로
       * 들어온다 — "서인영 46kg" 글에 미니 컨트리맨 스펙이 소제목 두 개를 차지했다.
       * 기준이 없으면 검색어 자체를 기준으로 삼는다.
       */
      if (!isOnTopicForKeyword(`${article.title || candidate.title || ''} ${content}`, keyword)) {
        offTopicSkipped += 1;
        return;
      }
      // [2026-09-22 P1] Same scorer as the ranking pass: an article whose body only mentions the
      //   main entity in passing must not take one of the FULLTEXT_MAX_SUCCESS slots.
      const precheck = precheckCollectedArticle(keyword, article.title || candidate.title || '', content);
      if (!precheck.ok) {
        offTopicSkipped += 1;
        logger(`[본문 수집] ⏭️ 관련도 사전검사 ${precheck.reason} (${precheck.score.toFixed(2)}) — ${String(article.title || candidate.title || '').slice(0, 40)}`);
        return;
      }
      /*
       * [2026-09-02] 통과한 자료를 본류와 곁가지로 나눈다.
       * 본류(머리 명사를 말하고 주제어 절반 이상)는 예산 안에서 다 받는다.
       * 곁가지는 예산의 FULLTEXT_SECONDARY_RATIO 까지만 — 그래야 창문 글의 절반이
       * 화재 통계로 채워지지 않는다. 버린 건수는 로그로 남겨 추적 가능하게 한다.
       */
      const topicMatch = scoreTopicMatch(`${article.title || candidate.title || ''} ${content}`, keyword);
      const excerptLength = Math.min(content.length, FULLTEXT_PER_ARTICLE_CHARS);
      if (!isPrimaryTopicMaterial(topicMatch)) {
        if (secondaryChars + excerptLength > FULLTEXT_TOTAL_BUDGET_CHARS * FULLTEXT_SECONDARY_RATIO) {
          secondaryDropped += 1;
          return;
        }
        secondaryChars += excerptLength;
      }
      const excerpt = content.substring(0, FULLTEXT_PER_ARTICLE_CHARS);
      if (content.length > FULLTEXT_PER_ARTICLE_CHARS) {
        logger(`[플랫폼 콘텐츠 수집] ✂️ 자료 ${parts.length + 1} 본문 ${content.length}자 → ${FULLTEXT_PER_ARTICLE_CHARS}자 (편당 상한)`);
      }
      const title = article.title || candidate.title || '';
      /**
       * [2026-08-11] 자료 시점을 본문 앞에 박는다.
       *   날짜가 없으면 모델은 그게 작년 자료인지 알 수 없고, 근거 대조도
       *   "장부에 있는 값"이라 통과시켜 작년 조건이 그대로 실린다.
       *   오래된 자료에는 "그대로 옮기지 말라"는 경고까지 붙는다.
       * [2026-09-22 audit H7] resolveSourceDate reads BOTH blog postdate and news pubDate.
       *   parseNaverPostDate only knew postdate, so every news article (the primary
       *   source) went in without a date and without the stale warning.
       */
      const sourceDate = resolveSourceDate(candidate as { postdate?: unknown; pubDate?: unknown });
      const dated = withFreshnessLabel(excerpt, sourceDate);
      if (isStaleSource(sourceDate)) staleParts += 1;
      // [2026-09-01] "[상위글 N]" 이라는 내부 라벨을 모델이 출처 이름으로 알고
      //   본문에 옮겼다("상위 글에서 정리 주기는…"). 독자는 그게 무엇인지 모른다.
      //   번호표만 남기고 우리 용어는 뺀다.
      parts.push(`[자료 ${parts.length + 1}${title ? ` — ${title}` : ''}]\n${dated}`);
      usedUrls.push(candidate.link);
      totalChars += excerpt.length;
      const kind = classifySourceKind(candidate.link) as SourceKind;
      if ('images' in article && Array.isArray(article.images)) {
        researchPhotos.push(...collectResearchPhotos({
          title: title || '', link: candidate.link, images: article.images, imageContexts: article.imageContexts,
          publishedAt: parseNaverPublishedAt(candidate.pubDate),
        }));
      }
      // [P1 relevance v2] Resolve a real publisher name (never invented) + bare domain;
      // deriveSourceName's hostname/Korean-label guess remains the fallback when unresolved.
      const resolvedSource = resolveSourceName({
        url: candidate.link,
        originalLink: (candidate as { originalLink?: string }).originalLink,
        title,
        sourceType: kind === 'news' || kind === 'blog' ? kind : 'web',
      });
      documents.push({
        id: makeSourceId(documents.length + 1),
        title,
        sourceType: kind === 'news' || kind === 'blog' ? kind : 'web',
        sourceName: resolvedSource.sourceName ?? deriveSourceName(candidate.link, title),
        domain: resolvedSource.domain,
        url: candidate.link,
        pubDate: sourceDate || undefined,
        publishedAt: parseNaverPublishedAt(candidate.pubDate),
        dateStatus: sourceDate ? 'KNOWN' : 'UNKNOWN_DATE',
        body: excerpt,
        sourceTier: classifySourceTier(candidate.link),
      });
    };
    const runRound = (roundCandidates: typeof candidates): Promise<void> => consumeInOrder(roundCandidates, {
      concurrency: FULLTEXT_CONCURRENCY,
      lookahead: FULLTEXT_LOOKAHEAD,
      isFull: () => parts.length >= maxSuccess || totalChars >= FULLTEXT_TOTAL_BUDGET_CHARS,
      // 남은 시간이 없으면 새로 시작하지 않는다 — 확보한 만큼 돌려주는 게 전부 잃는 것보다 낫다
      canStart: () => {
        if (remainingMs() <= FULLTEXT_STOP_MARGIN_MS) { stoppedByDeadline = true; return false; }
        return true;
      },
      load: loadArticle,
      consume: takeArticle,
    });
    await runRound(candidates);

    // [2026-10-13 심층 리서치 A4] 갭 보충(모델 호출 없음): 수집 본문이 아직 답하지 않은 질문만 골라 한 번 더 찾는다.
    if (
      extraQueries.length > 0 && !stoppedByDeadline
      && parts.length < maxSuccess && totalChars < FULLTEXT_TOTAL_BUDGET_CHARS
      && remainingMs() > FULLTEXT_STOP_MARGIN_MS + 6000
    ) {
      const coverage = assessQueryCoverage(extraQueries, parts.join('\n'), keyword);
      const missing = coverage.missing.slice(0, 3);
      if (missing.length === 0) {
        logger(`[심층 리서치] 질문 ${extraQueries.length}개가 1차 수집에 모두 들어 있어 2차 검색을 생략합니다.`);
      } else {
        const secondSettled = await Promise.allSettled(missing.flatMap((q) => [
          searchNaverForContent(q, clientId, clientSecret, 'news', 4, 'sim'),
          blogSearch(q, 4, 'sim'),
        ]));
        const secondRound = mergeCandidateRounds([], secondSettled.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])) as typeof candidates)
          .filter((c) => !seenCandidateLinks.has(String(c.link || '')) && allowed(c));
        const before = parts.length;
        logger(`[심층 리서치] 빠진 질문 ${missing.length}개(${missing.join(' · ')}) → 2차 후보 ${secondRound.length}건 수집 시작`);
        await runRound(secondRound);
        logger(`[심층 리서치] 2차 수집 ${parts.length - before}건 추가 (총 ${parts.length}건 · ${totalChars.toLocaleString()}자)`);
      }
    } else if (extraQueries.length > 0) {
      // [2026-10-20 실측] 13건·40,000자 예산을 1차에서 다 쓰면 2차가 조용히 빠졌다 — 이유를 남긴다.
      const why = stoppedByDeadline ? '시간 마감'
        : parts.length >= maxSuccess ? `건수 상한 ${maxSuccess}건`
        : totalChars >= FULLTEXT_TOTAL_BUDGET_CHARS ? `글자 예산 ${FULLTEXT_TOTAL_BUDGET_CHARS.toLocaleString()}자`
        : '남은 시간 부족';
      logger(`[심층 리서치] 2차 검색 생략 — ${why} (1차 ${parts.length}건 · ${totalChars.toLocaleString()}자)`);
    }

    if (stoppedByDeadline) {
      logger(`[플랫폼 콘텐츠 수집] ⏱️ 시간 예산 소진 — 확보한 ${parts.length}건으로 진행합니다 (전부 버리지 않습니다)`);
    }
    rememberResearchPhotos(keyword, researchPhotos);
    logger(`[플랫폼 콘텐츠 수집] 사진 검수 후보 ${researchPhotos.length}장 (설명 확보 ${researchPhotos.filter(p => p.photoCaption).length}장)`);
    if (parts.length === 0) return { text: '', count: 0, urls: [], documents: [] };
    if (offTopicSkipped > 0) {
      logger(`[플랫폼 콘텐츠 수집] ⚠️ 주제 밖 자료 ${offTopicSkipped}건 제외 (검색어의 고유명사가 하나도 없음)`);
    }
    if (secondaryDropped > 0) {
      logger(`[플랫폼 콘텐츠 수집] ⚖️ 곁가지 자료 ${secondaryDropped}건 제외 (주제 머리 명사가 없어 예산의 ${Math.round(FULLTEXT_SECONDARY_RATIO * 100)}% 몫 초과)`);
    }
    if (staleParts > 0) {
      logger(`[플랫폼 콘텐츠 수집] 🕐 1년 넘은 자료 ${staleParts}건 — 시점 경고를 붙였습니다 (작년 조건이 그대로 실리지 않도록)`);
    }
    logger(`[플랫폼 콘텐츠 수집] 📚 상위글 풀텍스트 ${parts.length}건 확보 (${totalChars.toLocaleString()}자)`);

    /*
     * [2026-08-27 사장님 지시] "실시간 검색어가 떴다는 건 기사가 떴다는 소리이니까."
     *
     * 이슈 키워드로 검색했는데 기사를 하나도 못 긁었다면, 블로그 요약만으로 글을 쓰게 된다.
     * "서은광 애교 자판기" 글이 그랬다 — 풀텍스트 4건이 전부 블로그였고 키 172cm·
     * 발사이즈 250mm·차트 1위가 확정 사실처럼 실렸다. 원 기사로 확인된 건 하나도 없다.
     *
     * 막지 않고 알리기만 한다. 판단은 사장님 몫이다.
     */
    const newsCount = usedUrls.filter((u) => classifySourceKind(u) === 'news').length;
    const audit = auditSourceMaterial({
      newsCount,
      blogCount: usedUrls.length - newsCount,
      totalChars,
    });
    if (audit.message) {
      logger(`[자료 점검] ${audit.level === 'severe' ? '⛔' : '⚠️'} ${audit.message}`);
    } else {
      logger(`[자료 점검] ✅ 기사 ${newsCount}건이 근거를 받칩니다`);
    }
    /*
     * [2026-09-01] 자료 등급을 모델에게도 알린다.
     *
     * 지금까지 이 판정은 로그에만 찍혔다. 사장님은 "블로그 4건이 전부" 를 보지만
     * 모델은 그 사실을 모르니, 블로그에서 온 수치를 공식 사실처럼 단정한다.
     * 냉장고 글의 "1cm", "주 1회" 가 그렇게 나왔다 — 원출처는 제조사 안내인데
     * 우리가 받은 것은 블로그가 옮긴 인용이다.
     *
     * 모델을 바꿔도 이건 안 고쳐진다. 자료의 급을 알려줘야 귀속해서 쓸 수 있다.
     */
    const tierNotice = buildMaterialTierNotice({
      newsCount,
      blogCount: usedUrls.length - newsCount,
      totalChars,
    });
    return {
      text: `${tierNotice ? `${tierNotice}\n\n` : ''}=== 사실 자료 (수치·조건·절차는 이 범위에서만 사용) ===
※ '[자료 N]' 같은 번호표와 이 안내문은 내부 표기다 — 번호표를 본문에 옮겨 적지 마라. 자료를 읽고 쓴다는 티도 내지 마라 — 확인된 사실은 근거 표현 없이 그냥 단정한다. 실제 출처 귀속은 확정 아닌 정보·수치·발언을 옮기는 1~2곳에서만, 아래 각 자료의 '출처'를 보고 "OO부는 ~라고 발표했다", "OO 공식 안내 기준", "소속사 측은 ~라고 밝혔다"처럼 그 기관·매체·당사자를 주어로 세워 쓴다. 문서를 화자로 세우는 말투("~라고 적혀 있습니다", "~라고 나와 있습니다", "해당 보도는 ~라고 전했다", "기사/자료에 따르면", "읽는 편이 맞겠습니다")은 금지다. 자료에 없는 기관·매체를 지어내지 않는다.\n※ 대괄호·【】 안의 글 제목은 **다른 사람이 쓴 글의 이름**이다. 근거로 인용하거나 본문에 옮겨 적지 마라 — 남의 제목을 끌어오면 독자에게는 뜬금없다. 쓸 것은 제목이 아니라 그 아래 본문의 수치·조건·절차다.\n${parts.join('\n\n')}`,
      count: parts.length,
      urls: usedUrls,
      documents,
    };
  } catch (error) {
    logger(`[플랫폼 콘텐츠 수집] ⚠️ 상위글 풀텍스트 수집 실패 (스니펫만 사용): ${(error as Error).message}`);
    return { text: '', count: 0, urls: [], documents };
  }
}

/**
 * [2026-11-05] Business mode drops the top-ranked blog bodies: for a "지역 + 업종" keyword they are other
 * businesses' promo posts, and their prices/terms would leak into this business's post as "facts".
 * 지식iN questions (collectKinReaderContext) and the business's own homepage are collected separately and stay.
 * Call sites: `skip ? EMPTY_FULL_TEXTS : await collectTopArticleFullTexts(...)`.
 */
const EMPTY_FULL_TEXTS = { text: '', count: 0, urls: [], documents: [] } as unknown as Awaited<ReturnType<typeof collectTopArticleFullTexts>>;

/** What was said on YouTube about the keyword. Never rejects; [] when it is not wanted. */
function transcriptsFor(keyword: string, skip: boolean, logger: (message: string) => void = console.log): Promise<SourceDocument[]> {
  if (skip) return Promise.resolve([]);
  const narrowed = narrowSearchQueries(keyword);
  return collectYoutubeTranscripts(narrowed[1] || narrowed[0] || keyword, { logger });
}

/** A shopping link's material also gets what others wrote and said about the very same product. */
async function withProductResearch(
  source: ContentSource,
  contentMode: unknown,
  naverClientId?: string,
  naverClientSecret?: string,
  keyword?: string,
): Promise<ContentSource> {
  if (contentMode === 'business' || contentMode === 'custom') return source;
  const extra = await collectProductResearch(source.title || '', {
    searchBlogs: async (query) => (naverSearchAvailable(naverClientId, naverClientSecret)
      ? searchNaverForContent(query, naverClientId ?? '', naverClientSecret ?? '', 'blog', 10, 'sim')
      : []),
    fetchArticle: (url) => fetchArticleContent(url),
    collectTranscripts: (query, deadlineAt) => collectYoutubeTranscripts(query, { deadlineAt }),
  }, keyword).catch(() => '');
  if (!extra) return source;
  console.log(`[쇼핑 자료] ✅ 같은 제품을 다룬 글·영상 ${extra.length.toLocaleString()}자 추가`);
  return { ...source, rawText: `${source.rawText}\n${extra}\n` };
}

// [v2.11.133] Reader-situation material for empathy-driven modes (homefeed/
// business/mate): real 지식iN questions show what readers actually face before
// they search. Full question body preferred; snippet fallback when the page
// crawl fails. Non-fatal — empty string keeps the previous behavior.
export async function collectKinReaderContext(
  keyword: string,
  maxQuestions: number = 3,
): Promise<string> {
  try {
    const query = (keyword || '').trim();
    if (!query) return '';
    const { searchKin, stripHtmlTags } = await import('./naverSearchApi.js');
    const result = await searchKin({ query, display: 6, sort: 'sim' });
    const items = (result?.items || []).filter((it) => typeof it?.link === 'string' && /^https?:\/\//.test(it.link));
    if (items.length === 0) return '';

    const parts: string[] = [];
    for (const item of items) {
      if (parts.length >= maxQuestions) break;
      const title = stripHtmlTags(String(item.title || ''));
      let body = '';
      try {
        const article = await fetchArticleContent(item.link);
        body = (article.content || '').trim().substring(0, 800);
      } catch {
        // Page crawl failure -> snippet fallback below.
      }
      if (body.length < 100) body = stripHtmlTags(String(item.description || ''));
      if (!title && !body) continue;
      parts.push(`[질문 ${parts.length + 1}] ${title}\n${body}`);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }

    if (parts.length === 0) return '';
    console.log(`[sourceAssembler] 💬 지식iN 독자 상황 재료 ${parts.length}건 확보 ("${query}")`);
    return `=== 독자의 실제 상황 (지식iN 질문 — 공감·구성 재료) ===\n`
      + `⚠️ 아래는 실제 독자들이 검색 전에 겪는 상황입니다. 서두 공감과 본문 구성(조건·예외·확인 순서)에 참고하되, 특정 질문자의 상황을 그대로 복사하거나 작성자 본인 경험처럼 쓰지 마세요.\n`
      + parts.join('\n\n') + '\n';
  } catch (error) {
    console.warn(`[sourceAssembler] 지식iN 상황 재료 수집 실패 (무시): ${(error as Error).message}`);
    return '';
  }
}

// ✅ 네이버 검색 API로 풍부한 콘텐츠 수집 (빠르고 안정적!)
async function fetchContentWithNaverFallback(
  url: string,
  title: string,
  naverClientId?: string,
  naverClientSecret?: string
): Promise<{ content: string; source: string }> {
  // 제목에서 핵심 키워드 추출 (더 정교하게)
  const keywords = title
    .replace(/[^\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318Fa-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(k => k.length >= 2)
    .slice(0, 7)  // ✅ 더 많은 키워드 사용
    .join(' ');

  if (!keywords) {
    return { content: '', source: 'none' };
  }

  // ✅ 네이버 API로 빠른 콘텐츠 수집
  if (naverSearchAvailable(naverClientId, naverClientSecret)) {
    const result = await collectNaverSearchContent(keywords, (naverClientId ?? ''), (naverClientSecret ?? ''));

    if (result.content.length > 500) {
      return {
        content: result.content,
        source: `naver-api (${result.sources.join(', ')})`
      };
    }
  }

  return { content: '', source: 'none' };
}


export interface SourceAssemblyInput {
  keywords?: string[];
  draftText?: string;
  baseText?: string;
  rssUrl?: string; // 여러 URL은 줄바꿈으로 구분
  generator?: ContentGeneratorProvider;
  targetAge?: '20s' | '30s' | '40s' | '50s' | 'all';
  /** 사용자가 임의로 지정한 최소 글자수 (지정 시 우선 적용) */
  minChars?: number;
  /** 사용자가 지정한 기사 카테고리 */
  articleType?: ArticleType;
  /** 네이버 검색 API 클라이언트 ID (크롤링 실패 시 폴백용) */
  naverClientId?: string;
  /** 네이버 검색 API 클라이언트 시크릿 (크롤링 실패 시 폴백용) */
  naverClientSecret?: string;
  /** 리뷰형 글 여부 (구매전환 유도) */
  isReviewType?: boolean;
  /** 사용자가 직접 입력한 실사용 메모. 구매자 리뷰와 구분한다. */
  personalExperience?: string;
  /** 사용자 정의 프롬프트 (추가 지시사항) */
  customPrompt?: string;
  /** ✅ [2026-02-09 v2] 이전 생성 제목 (연속발행 중복 방지) */
  previousTitles?: string[];
  contentPolicyContext?: ContentPolicyPayloadContext;
  /** [2026-09-22] Structured full-text documents from collectContentFromPlatforms (pass-through). */
  sourceDocuments?: SourceDocument[];
  /** [2026-09-22] Honest search status from collectContentFromPlatforms (pass-through). */
  searchStatus?: { overall: string; summary: string; perSource: SourceSearchResult[] };
  /** Renderer flag: real-time material was found (legacy name). */
  useRealTimeInfo?: boolean;
  /** [2026-09-22] Renderer flag: a real-time crawl was REQUESTED (the article is source-based even if 0 found). */
  realtimeCrawlRequested?: boolean;
}

export interface AssembledSource {
  source: ContentSource;
  warnings: string[];
}

const rssParser = new Parser({
  timeout: 5000,
});

type FetchFn = typeof globalThis.fetch;
let cachedFetch: FetchFn | null = typeof fetch === 'function' ? fetch : null;

async function ensureFetch(): Promise<FetchFn> {
  if (cachedFetch) {
    return cachedFetch;
  }
  const module = await import('node-fetch');
  cachedFetch = module.default as unknown as FetchFn;
  return cachedFetch;
}

function cleanText(text: string): string {
  if (!text) return '';

  // 불필요한 패턴 제거
  const unwantedPatterns = [
    /^홈\s+이슈\s+/i,
    /^이슈\s+/i,
    /발행일:\s*\d{4}\.\d{2}\.\d{2}/i,
    /조회수:\s*\d*/i,
    /구독\s*0\s*공유/i,
    /강지호\s*구독/i,
    /^\s*\[.*?\]\s*$/gm, // 단독으로 있는 [공식] 같은 태그
    // ✅ [2026-03-07 FIX] 네이버 블로그 메타데이터 패턴 추가 (콘텐츠 오염 방지)
    /구독\s*\d*\s*공유/gi,
    /좋아요\s*\d*\s*개?/gi,
    /공감\s*\d*\s*건?/gi,
    /댓글\s*\d*\s*개?/gi,
    /이웃추가/gi,
    /블로그 홈/gi,
    /이 블로그.*?전체보기/gi,
    /카카오스토리.*?공유/gi,
    /페이스북.*?공유/gi,
    /트위터.*?공유/gi,
    /URL 복사/gi,
    /신고하기/gi,
    /인쇄하기/gi,
    /본문 기타 기능/gi,
    /작성자.*?님의\s*블로그/gi,
    /이전 포스트.*?다음 포스트/gi,
    /맨\s*위로/gi,
    /\b\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\.?\s*\d{1,2}:\d{2}/g, // 날짜+시간 (2026. 3. 7. 14:30)
  ];

  let cleaned = text;
  unwantedPatterns.forEach((pattern) => {
    cleaned = cleaned.replace(pattern, '');
  });

  return cleaned
    // [2026-09-22 audit H12] Collapse spaces/tabs only — the old `\s+` also ate every newline, so an
    //   article reached the model as one paragraph-less blob and every line-based noise rule below
    //   (and in sourceNoiseFilter) was unreachable.
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    // 연속된 줄바꿈을 두 개로 제한
    .replace(/\n{3,}/g, '\n\n')
    // 앞뒤 공백 제거
    .trim()
    // 짧은 단독 줄 제거 (1-2자만 있는 줄)
    .split('\n')
    .filter((line) => {
      const trimmed = line.trim();
      // 너무 짧은 줄 제거
      if (trimmed.length <= 2) return false;
      // 숫자만 있는 줄 제거
      if (/^\d+$/.test(trimmed)) return false;
      // 특수문자만 있는 줄 제거
      if (/^[^\w가-힣]+$/.test(trimmed)) return false;
      return true;
    })
    .join('\n')
    .trim();
}

function removeUnwantedElements($: any, $target: any): void {
  const unwantedSelectors = [
    'script',
    'style',
    'noscript',
    'iframe',
    'nav',
    'header',
    'footer',
    '.nav',
    '.navigation',
    '.menu',
    '.header',
    '.footer',
    '.sidebar',
    '.ad',
    '.advertisement',
    '.ads',
    '.ad-banner',
    '.ad-wrapper',
    // [2026-09-22 audit H13] `[class*="ad"]` matched "head", "read", "lead", "breadcrumb",
    //   "download" — real body containers vanished silently. Match ad-shaped tokens only.
    '[class^="ad-"]', '[class^="ad_"]', '[class$="-ad"]', '[class$="_ad"]', '[class*="-ad-"]', '[class*="_ad_"]',
    '[class*="advert"]', '[class*="banner"]', '[class*="sponsor"]',
    '[id^="ad-"]', '[id^="ad_"]', '[id$="-ad"]', '[id*="advert"]',
    '.social-share',
    '.share',
    '.comment',
    '.comments',
    '.related',
    '.recommend',
    '.tag',
    '.tags',
    '.author-info',
    '.byline',
    '.date',
    '.publish-date',
    '.breadcrumb',
    '.breadcrumbs',
    'button',
    '.button',
    '.btn',
    'form',
    '.form',
    '.subscribe',
    '.newsletter',
    '.popup',
    '.modal',
    // ✅ [2026-03-07 FIX] 네이버 블로그 전용 비본문 요소 제거
    '.blog_author_profile',       // 블로그 작성자 프로필
    '.blog-profile',
    '.post_author',               // 포스트 작성자 정보
    '.post_footer',
    '.post_header',
    '.se-oglink',                 // Smart Editor OG 링크 카드
    '.se-sticker',                // Smart Editor 스티커
    '.se-map',                    // Smart Editor 지도
    '.se-module-oglink',          // Smart Editor OG 링크 모듈
    '.se-module-code',            // Smart Editor 코드 블록 (본문 아님)
    '.se-oglink-info',            // OG 링크 메타 정보
    '.se-section-oglink',         // OG 링크 섹션
    '.blog_like',                 // 좋아요 영역
    '.like_areaPost',             // 좋아요 영역 (구형)
    '.post-btn',                  // 포스트 버튼 (공유/신고)
    '.post-share',                // 포스트 공유 버튼
    '.action',                    // 액션 버튼 영역
    '.actionfunc',                // 액션 기능 영역
    '.prev_next',                 // 이전글/다음글
    '.paging',                    // 페이지네이션
    '.cmt_wrap',                  // 댓글 래퍼
    '.comment_area',              // 댓글 영역
    '.comment_wrap',              // 댓글 래퍼 (구형)
    '.post-relate',               // 관련 포스트
    '#printPost',                 // 인쇄 영역
    '.sns_share',                 // SNS 공유 버튼
    '.profile_area',              // 프로필 영역
    '.author_info',               // 작성자 정보
    '.writer_info',               // 작성자 정보 (다른 스타일)
    '[class*="profile"]',         // 프로필 관련 전체
    '[class*="comment"]',         // 댓글 관련 전체
    '[class*="share"]',           // 공유 관련 전체
    '[class*="like_area"]',       // 좋아요 관련 전체
  ];

  unwantedSelectors.forEach((unwanted) => {
    $target.find(unwanted).remove();
  });
}

/**
 * ✅ 보안이 강한 쇼핑몰을 위한 Puppeteer 크롤링
 */
async function fetchWithPuppeteer(url: string): Promise<{ html: string; finalUrl: string; title?: string; content?: string; publishedAt?: string; images?: string[] }> {
  let browser: any = null;
  try {
    const puppeteer = await import('puppeteer');

    console.log(`[Puppeteer 크롤링] ${url}`);

    // ✅ 배포 환경에서 Chromium 경로 찾기
    const executablePath = await getChromiumExecutablePath();

    browser = await puppeteer.launch({
      headless: true,
      executablePath: executablePath, // ✅ 배포 환경 지원
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-web-security',
        // ✅ 저사양 컴퓨터 최적화
        '--disable-gpu',
        '--disable-software-rasterizer',
        '--disable-accelerated-2d-canvas',
        '--disable-accelerated-jpeg-decoding',
        '--disable-accelerated-video-decode',
        '--disable-background-networking',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        '--disable-extensions',
        '--disable-sync',
        '--disable-default-apps',
        '--disable-translate',
        '--disable-features=TranslateUI,VizDisplayCompositor',
        '--no-first-run',
        '--mute-audio',
        '--disable-logging',
        '--disable-hang-monitor',
        '--disable-component-update',
        '--metrics-recording-only',
        '--js-flags=--max-old-space-size=256', // ✅ JS 메모리 제한 (256MB)
      ],
    });

    const page = await browser.newPage();

    // ✅ 불필요한 리소스 차단 (속도 최적화)
    await page.setRequestInterception(true);
    page.on('request', (req: any) => {
      const resourceType = req.resourceType();
      const url = req.url();
      // 폰트, 미디어, 광고/트래킹 차단 (이미지와 스타일은 콘텐츠에 필요할 수 있음)
      if (['font', 'media'].includes(resourceType) ||
        url.includes('google-analytics') ||
        url.includes('googletagmanager') ||
        url.includes('facebook.net') ||
        url.includes('analytics') ||
        url.includes('tracking')) {
        req.abort();
      } else {
        req.continue();
      }
    });

    // ✅ 자동화 감지 우회
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
      Object.defineProperty(navigator, 'languages', { get: () => ['ko-KR', 'ko', 'en-US', 'en'] });
      (window as any).chrome = { runtime: {} };
    });

    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );

    // 네이버 블로그 감지
    const isNaverBlog = /blog\.naver\.com/i.test(url);

    // 페이지 로드 (리디렉션 자동 추적)
    await page.goto(url, {
      waitUntil: 'domcontentloaded', // ✅ networkidle2 대신 domcontentloaded (더 빠름)
      timeout: 20000 // ✅ 모든 사이트 20초 통일 (타임아웃 방지)
    });

    // 최종 URL 확인
    const finalUrl = page.url();
    if (finalUrl !== url) {
      console.log(`[Puppeteer] 리디렉션됨: ${url} → ${finalUrl}`);
      // [2026-09-01] fetch 경로와 같은 구멍이 여기에도 있었다.
      //   검색 결과가 없어 홈으로 튕긴 페이지를 긁으면 그날의 헤드라인이 자료가 된다.
      if (isSearchRedirectedToHome(url, finalUrl)) {
        console.warn(`[Puppeteer] ⛔ 검색 결과 없음 → 홈으로 튕김. 자료로 쓰지 않는다: ${finalUrl}`);
        throw new Error('SEARCH_REDIRECTED_TO_HOME');
      }
    }

    // ✅ 네이버 블로그는 더 긴 대기 시간 (JavaScript 렌더링 대기)
    const waitTime = isNaverBlog ? 3000 : 2000;
    console.log(`[Puppeteer] 페이지 로드 대기 중... (${waitTime}ms)`);
    await new Promise(resolve => setTimeout(resolve, waitTime));

    // ✅ 네이버 블로그 특화: 본문 영역이 로드될 때까지 대기
    if (isNaverBlog) {
      try {
        await page.waitForSelector('.se-main-container, ._2-I30XS1lA, #postViewArea, .post-view', {
          timeout: 10000
        });
        console.log(`[네이버 블로그] 본문 영역 로드 완료`);
      } catch (error) {
        console.warn(`[네이버 블로그] 본문 영역 대기 시간 초과, 계속 진행...`);
      }
    }

    // ✅ 스크롤을 끝까지 내려서 모든 이미지 로드 (Lazy Loading 대응)
    console.log(`[Puppeteer] 스크롤 시작 - 모든 이미지 로드 중...`);

    // 10단계로 나눠서 스크롤
    for (let i = 0; i < 10; i++) {
      await page.evaluate((scrollIndex: number) => {
        window.scrollTo(0, (document.body.scrollHeight / 10) * (scrollIndex + 1));
      }, i);
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    // 페이지 끝까지 스크롤
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
    });
    await new Promise(resolve => setTimeout(resolve, 1500));

    // 한 번 더 스크롤 (동적 로딩 대응)
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
    });
    await new Promise(resolve => setTimeout(resolve, 1000));

    console.log(`[Puppeteer] 스크롤 완료`);

    // ✅ 이미지 추출 (브라우저에서 직접) - 고해상도 원본 우선
    const images = await page.evaluate(() => {
      const imageUrls: string[] = [];
      const seenUrls = new Set<string>();

      // 원본 이미지 URL로 변환하는 함수
      const getOriginalImageUrl = (url: string): string => {
        if (!url) return url;

        // 네이버 이미지 원본 변환
        // 예: https://shopping-phinf.pstatic.net/main_1234567/12345678901.jpg?type=f300 → type=f640 또는 원본
        if (url.includes('pstatic.net') || url.includes('naver.net')) {
          // ✅ [2026-02-08] checkout.phinf / image.nmv는 type 파라미터 미지원 (404 방지)
          if (url.includes('checkout.phinf') || url.includes('image.nmv')) {
            url = url.replace(/\?type=.*$/, '');
          } else {
            // type 파라미터 제거 또는 최대 크기로 변경
            url = url.replace(/[?&]type=f\d+/gi, '?type=f640'); // 640px (최대 크기)
            url = url.replace(/[?&]type=w\d+/gi, '?type=w968'); // 968px (최대 크기)
          }
          // 썸네일 접미사 제거
          url = url.replace(/_thumb/gi, '');
          url = url.replace(/_small/gi, '');
          url = url.replace(/_medium/gi, '');
        }

        // 쿠팡 이미지 원본 변환
        // 예: thumbnail/123.jpg → 123.jpg
        if (url.includes('coupang.com')) {
          url = url.replace(/\/thumbnail\//gi, '/');
          url = url.replace(/_thumb/gi, '');
          url = url.replace(/\/\d+x\d+\//gi, '/'); // 크기 지정 제거
        }

        // 일반적인 썸네일 패턴 제거
        url = url.replace(/_thumb\./gi, '.');
        url = url.replace(/_small\./gi, '.');
        url = url.replace(/_medium\./gi, '.');
        url = url.replace(/\.thumb\./gi, '.');
        url = url.replace(/\.small\./gi, '.');
        url = url.replace(/\.medium\./gi, '.');

        // 크기 파라미터 제거 또는 최대화
        url = url.replace(/[?&]w=\d+/gi, ''); // width 파라미터 제거
        url = url.replace(/[?&]h=\d+/gi, ''); // height 파라미터 제거
        url = url.replace(/[?&]size=\d+/gi, ''); // size 파라미터 제거
        url = url.replace(/[?&]quality=\d+/gi, ''); // quality 파라미터 제거

        return url;
      };

      // 모든 img 태그 수집
      document.querySelectorAll('img').forEach((img) => {
        // ✅ 리뷰/상세 이미지인지 확인 (부모 요소 기준)
        let element = img.parentElement;
        let isReviewOrDetail = false;

        // 최대 5단계 부모까지 확인
        for (let i = 0; i < 5 && element; i++) {
          const className = element.className?.toLowerCase() || '';
          const id = element.id?.toLowerCase() || '';

          if (className.includes('review') ||
            className.includes('photo') ||
            className.includes('detail') ||
            className.includes('description') ||
            className.includes('content') ||
            className.includes('후기') ||
            className.includes('리뷰') ||
            id.includes('review') ||
            id.includes('detail') ||
            id.includes('content')) {
            isReviewOrDetail = true;
            break;
          }

          element = element.parentElement;
        }

        // 여러 소스 확인 (고해상도 우선)
        const src =
          img.getAttribute('data-original') || // 원본 이미지 (Lazy Loading)
          img.getAttribute('data-src-original') || // 원본 이미지
          img.getAttribute('data-lazy-src-original') || // 원본 이미지
          img.src || // 현재 표시 중인 이미지
          img.getAttribute('data-src') || // Lazy Loading 이미지
          img.getAttribute('data-lazy-src') || // Lazy Loading 이미지
          img.getAttribute('data-srcset')?.split(',')[0]?.trim()?.split(' ')[0]; // srcset에서 첫 번째 이미지

        if (src && src.startsWith('http')) {
          // 원본 이미지 URL로 변환
          const originalSrc = getOriginalImageUrl(src);

          if (!seenUrls.has(originalSrc)) {
            // ✅ 리뷰/상세 이미지는 크기 필터링 없이 모두 수집
            if (isReviewOrDetail) {
              imageUrls.push(originalSrc);
              seenUrls.add(originalSrc);
              return;
            }

            // ✅ 그 외 이미지는 크기 필터링 적용
            const width = img.naturalWidth || img.width || 0;
            const height = img.naturalHeight || img.height || 0;

            // 최소 크기: 300x300 (완화)
            if (width >= 300 && height >= 300) {
              // 너무 작은 이미지 URL 패턴 제외
              const lowerUrl = originalSrc.toLowerCase();
              if (!lowerUrl.includes('_80x80') &&
                !lowerUrl.includes('_100x100') &&
                !lowerUrl.includes('_150x150') &&
                !lowerUrl.includes('/80/') &&
                !lowerUrl.includes('/100/') &&
                !lowerUrl.includes('/150/')) {
                imageUrls.push(originalSrc);
                seenUrls.add(originalSrc);
              }
            }
          }
        }
      });

      return imageUrls;
    });

    console.log(`[Puppeteer] ${images.length}개 이미지 추출 완료`);

    // HTML 추출
    const html = await page.content();

    await browser.close().catch(() => undefined);
    browser = null;

    // cheerio로 파싱
    const cheerio = await import('cheerio');
    const $ = cheerio.load(html);

    return {
      html,
      finalUrl,
      title: $('title').text().trim(),
      content: $('body').text().trim(),
      images: images || [] // ✅ 추출한 이미지 반환
    };

  } catch (error) {
    console.error(`[Puppeteer 크롤링 실패] ${(error as Error).message}`);
    throw error;
  } finally {
    if (browser) {
      await browser.close().catch(() => { });
    }
    // ✅ 메모리 최적화: 가비지 컬렉션 힌트
    if (typeof global !== 'undefined' && (global as any).gc) {
      (global as any).gc();
    }
  }
}

/**
 * 쇼핑몰 전용 이미지 수집 함수
 * 제품 이미지만 추출하여 반환
 * ✅ [2026-01-31] 전면 개편: puppeteer-extra + JSON-LD 우선 + 네이버 API 폴백
 */
export async function fetchShoppingImages(url: string, options: CrawlOptions = {}): Promise<CrawlResult> {
  if (!url) return { images: [] };

  // ✅ Puppeteer로 추출한 이미지를 저장할 변수 (함수 전체에서 접근 가능)
  let puppeteerExtractedData: {
    images: string[];
    title?: string;
    spec?: string;
    price?: string;
    reviewTexts?: string[];
    reviewImageUrls?: string[];
    stats?: any;
  } = { images: [] };
  let hasProductStructuredData = false;

  try {
    // ========================================
    // ✅ [2026-01-31] STEP 1: 단축 URL 선행 처리
    // ========================================
    const resolvedUrl = await resolveShortUrl(url);
    url = resolvedUrl; // 이후 로직에서 실제 URL 사용

    // ✅ imagesOnly가 false이면 텍스트만 추출 (이미지는 이미지 관리 탭에서 별도 수집)
    if (options.imagesOnly === false) {
      console.log(`[쇼핑몰 크롤링] 텍스트만 수집 시작: ${url.substring(0, 60)}...`);
    } else {
      console.log(`[쇼핑몰 크롤링] ${options.imagesOnly ? '이미지만' : '이미지+텍스트'} 수집 시작: ${url.substring(0, 60)}...`);
    }

    // ========================================
    // ✅ [2026-01-31] 3단 로켓 아키텍처 시작
    // ========================================
    const isSmartStore = url.includes('smartstore.naver.com') || url.includes('m.smartstore.naver.com');
    const isBrandStore = url.includes('brand.naver.com');
    const isNaverShopping = isSmartStore || isBrandStore || url.includes('shopping.naver.com');

    // 모바일 URL 변환 (스마트스토어 및 브랜드스토어)
    let crawlUrl = url;
    if (isSmartStore && !url.includes('m.smartstore.naver.com')) {
      crawlUrl = url.replace('smartstore.naver.com', 'm.smartstore.naver.com');
    }
    // ✅ [2026-02-08] 브랜드스토어도 모바일 URL로 변환 (OG 태그 추출 가능)
    if (isBrandStore && !url.includes('m.brand.naver.com')) {
      crawlUrl = url.replace('brand.naver.com', 'm.brand.naver.com');
      console.log(`[브랜드스토어] 📱 모바일 URL로 변환: ${crawlUrl.substring(0, 60)}...`);
    }

    // ========================================
    // 🚀 [Stage 1] 초고속 TLS 스텔스 (0.1초)
    // ========================================
    // ⚠️ brandconnect는 CSR 페이지라 TLS로 데이터 획득 불가 → Stage 2로 바로 이동
    const isBrandConnect = url.includes('brandconnect.naver.com');

    let stage1Success = false;

    if (!isBrandConnect) {
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('🚀 [Stage 1] TLS 스텔스 크롤링 (브라우저 없이 0.1초)');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      try {
        const tlsResult = await fetchWithTLS(crawlUrl);

        if (tlsResult.success && tlsResult.html.length > 500) {
          // 🧪 핵심 검증: JSON-LD 데이터가 있는지 확인
          const jsonLd = extractJsonLdFromHtml(tlsResult.html);

          if (jsonLd && jsonLd.name) {
            hasProductStructuredData = true;
            console.log(`[Stage 1] 🎯 JSON-LD 데이터 확보 완료! (Puppeteer 생략)`);

            puppeteerExtractedData.title = jsonLd.name;

            if (jsonLd.offers?.price) {
              const formatted = formatPriceOrEmpty(jsonLd.offers.price);
              if (formatted) puppeteerExtractedData.price = formatted;
            }

            if (jsonLd.image) {
              const imgs = Array.isArray(jsonLd.image) ? jsonLd.image : [jsonLd.image];
              puppeteerExtractedData.images = imgs.filter((img: string) => img && img.startsWith('http'));
            }

            // OG 태그에서 추가 정보 추출
            const metaResult = extractUniversalMeta(tlsResult.html);
            if (metaResult) {
              if (!puppeteerExtractedData.title && metaResult.title) {
                puppeteerExtractedData.title = metaResult.title;
              }
              if (metaResult.images && metaResult.images.length > 0) {
                puppeteerExtractedData.images.push(...metaResult.images.filter(img =>
                  !puppeteerExtractedData.images.includes(img)
                ));
              }
            }

            stage1Success = true;
            console.log(`[Stage 1] ✅ 성공! 제목: ${puppeteerExtractedData.title}`);
            console.log(`[Stage 1] ✅ 이미지: ${puppeteerExtractedData.images.length}개`);
          } else {
            // ✅ [2026-02-08] 브랜드스토어: JSON-LD 없어도 OG 태그에서 상품 정보 추출
            if (isBrandStore && tlsResult.html.length > 500) {
              console.log(`[Stage 1] 🏪 브랜드스토어 JSON-LD 없음 → OG 태그 폴백 시도...`);
              const metaResult = extractUniversalMeta(tlsResult.html);
              if (metaResult && metaResult.title && metaResult.title.length > 3) {
                // OG 타이틀에서 "공식스토어" 같은 비상품명 제거
                const ogTitle = metaResult.title
                  .replace(/\s*:\s*네이버\s*브랜드스토어$/i, '')
                  .replace(/\s*-\s*네이버\s*브랜드스토어$/i, '')
                  .replace(/\s*\|\s*네이버\s*브랜드스토어$/i, '')
                  .trim();

                // "공식스토어"만 있으면 상품명이 아님
                if (ogTitle && ogTitle !== '공식스토어' && ogTitle.length > 3) {
                  puppeteerExtractedData.title = ogTitle;
                  console.log(`[Stage 1:BrandStore] 📝 OG 제목: "${ogTitle}"`);

                  if (metaResult.images && metaResult.images.length > 0) {
                    puppeteerExtractedData.images = metaResult.images.filter(img =>
                      img.startsWith('http') &&
                      (img.includes('shop-phinf.pstatic.net') || img.includes('shopping-phinf.pstatic.net'))
                    );
                    console.log(`[Stage 1:BrandStore] 🖼️ OG 이미지: ${puppeteerExtractedData.images.length}개`);
                  }

                  // OG에서 가격 추출 시도 (description에서)
                  if (metaResult.description) {
                    const priceMatch = metaResult.description.match(/([\d,]+)\s*원/);
                    if (priceMatch) {
                      puppeteerExtractedData.price = priceMatch[0];
                    }
                    puppeteerExtractedData.spec = metaResult.description.substring(0, 500);
                  }

                  // ✅ [2026-04-18 FIX] HTML regex로 shop-phinf 이미지 추가 수집
                  //    증상: 브랜드스토어는 OG 태그에 이미지 1개만 노출 → 사용자는 "1개만 수집" 경험
                  //    실제 HTML엔 갤러리/상세 이미지가 더 들어있음 (SSR 일부) → regex로 스캔
                  try {
                    const brandImageRegex = /https?:\/\/shop-phinf\.pstatic\.net\/[\w\-\/.%]+(?:\?type=[\w_-]+)?/g;
                    const htmlImages = tlsResult.html.match(brandImageRegex) || [];
                    const dedupMap = new Map<string, string>();
                    for (const u of puppeteerExtractedData.images) {
                      dedupMap.set(u.split('?')[0], u);
                    }
                    for (const u of htmlImages) {
                      const key = u.split('?')[0];
                      if (!dedupMap.has(key)) dedupMap.set(key, u);
                    }
                    puppeteerExtractedData.images = [...dedupMap.values()];
                    console.log(`[Stage 1:BrandStore] 🖼️ HTML regex 보강 후 총 ${puppeteerExtractedData.images.length}개`);
                  } catch { /* regex 실패 무시 */ }

                  // ✅ [2026-04-18 FIX] 이미지 7개 미만이면 Stage 2 (Puppeteer 렌더)로 진입
                  //    기존 버그: OG 1개 + 상품명만으로 stage1Success=true → Stage 2 스킵
                  //               → CSR로 로드되는 나머지 30+ 이미지 수집 누락 → 사용자 "1개만 수집"
                  //    수정: 충분한 이미지 확보 못 하면 stage1Success=false 유지해 Stage 2 진입
                  const MIN_STAGE1_IMAGES = 7;
                  const hasEnoughImages = puppeteerExtractedData.images.length >= MIN_STAGE1_IMAGES;
                  stage1Success = hasEnoughImages;
                  console.log(`[Stage 1:BrandStore] ✅ 상품 정보 확보 (이미지 ${puppeteerExtractedData.images.length}개, Stage 2 ${hasEnoughImages ? '건너뜀' : '진입 필요 — CSR 이미지 보강'})`);
                } else {
                  console.log(`[Stage 1] ⚠️ OG 제목이 상품명이 아님: "${ogTitle}" → Stage 2 진입`);
                }
              } else {
                console.log(`[Stage 1] ⚠️ OG 태그에서도 상품 정보 없음 → Stage 2 진입`);
              }
            } else {
              console.log(`[Stage 1] ⚠️ HTML은 받았으나 유효한 JSON-LD 없음 (CSR 페이지) → Stage 2로 진입`);
            }
          }
        }
      } catch (stage1Error) {
        console.warn(`[Stage 1] ⚠️ 에러 무시하고 Stage 2 진행:`, (stage1Error as Error).message);
      }
    } else {
      // brandconnect URL은 CSR이므로 Stage 1 스킵
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('⚠️ [Stage 1 스킵] brandconnect CSR 페이지 → Stage 2로 직행');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    }

    // ========================================
    // 🐢 [Stage 2] Puppeteer Stealth 브라우저 (Stage 1 실패 시만)
    // ✅ [2026-02-08] 브랜드스토어 전면 강화: DOM 이미지 수집, 에러 재시도, 리뷰탭 클릭
    // ========================================
    // ✅ [2026-02-08] 브랜드스토어: OG로 제목은 확보했지만 이미지 부족 시에도 Stage 2 실행
    const needsMoreImages = isBrandStore && stage1Success && puppeteerExtractedData.images.length < 5;
    if ((!stage1Success || needsMoreImages) && isNaverShopping) {
      console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('🐢 [Stage 2] Puppeteer Stealth 브라우저 가동');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      let stage2Browser: any = null;
      try {
        const executablePath = await getChromiumExecutablePath();

        // ✅ [2026-03-16] 프록시 자동 적용 (proxyManager)
        const proxyServer = await getProxyUrl();
        const launchArgs = [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-blink-features=AutomationControlled',
          '--disable-web-security',
          '--disable-features=IsolateOrigins,site-per-process',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--disable-gpu',
          '--window-size=1920,1080',
          '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        ];

        // 프록시 서버가 설정되어 있으면 추가
        if (proxyServer) {
          launchArgs.push(`--proxy-server=${proxyServer}`);
          console.log(`[Puppeteer] 🌐 프록시 사용: ${proxyServer}`);
        }

        // ✅ [2026-01-31] 강화된 브라우저 설정 - 네이버 차단 우회
        stage2Browser = await puppeteerExtra.launch({
          headless: true,
          executablePath: executablePath || undefined,
          args: launchArgs,
          ignoreDefaultArgs: ['--enable-automation']  // ✅ 자동화 플래그 제거
        });

        const page = await stage2Browser.newPage();

        // ✅ 강화된 anti-detection 설정
        await page.evaluateOnNewDocument(() => {
          // webdriver 프로퍼티 숨기기
          Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
          // plugins 배열 위장
          Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
          // languages 설정
          Object.defineProperty(navigator, 'languages', { get: () => ['ko-KR', 'ko', 'en-US', 'en'] });
          // Chrome 객체 위장
          (window as any).chrome = { runtime: {} };
        });

        await page.setUserAgent(LATEST_CHROME_UA);
        await page.setViewport({ width: 1920, height: 1080 });

        // ✅ 쿠키 설정 (로봇 탐지 우회)
        await page.setCookie({
          name: 'NNB',
          value: 'UKZZN4Z3P8TAA',
          domain: '.naver.com'
        });

        // 페이지 로드
        console.log(`[Puppeteer] 📄 페이지 로딩 중: ${crawlUrl.substring(0, 50)}...`);

        // ✅ [2026-01-31] Brand Connect 대응 - 더 긴 타임아웃
        const isBrandConnect = crawlUrl.includes('brandconnect.naver.com');
        const pageTimeout = isBrandConnect ? 60000 : 45000;

        // ✅ [2026-02-08] 브랜드스토어 에러 페이지 감지 + 재시도 (최대 3회)
        const MAX_RETRIES = isBrandStore ? 3 : 1;
        let lastError = '';

        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
          if (attempt > 1) {
            console.log(`[Stage 2] 🔄 재시도 ${attempt}/${MAX_RETRIES}...`);
          }

          await page.goto(crawlUrl, { waitUntil: 'networkidle2', timeout: pageTimeout });

          // ✅ [2026-02-08] 에러 페이지 감지
          if (isBrandStore) {
            const errorCheck = await page.evaluate(() => {
              const bodyText = document.body?.innerText || '';
              const errorKeywords = [
                '서비스 접속이 불가',
                '에러페이지',
                '보안 확인',
                '캡차',
                'captcha',
                '비정상적인 접근',
                '상품이 존재하지 않습니다',
                '페이지를 찾을 수 없습니다'
              ];
              return errorKeywords.find(kw => bodyText.toLowerCase().includes(kw.toLowerCase())) || null;
            });

            if (errorCheck) {
              lastError = errorCheck;
              console.log(`[Stage 2] ⚠️ 에러 페이지 감지: "${errorCheck}"`);
              if (attempt < MAX_RETRIES) {
                const waitTime = 3000 + Math.random() * 7000;
                console.log(`[Stage 2] ⏳ ${Math.round(waitTime / 1000)}초 대기 후 재시도...`);
                await new Promise(r => setTimeout(r, waitTime));
                continue;
              } else {
                // ✅ [2026-03-03 FIX] 마지막 재시도에서도 에러 → 에러 페이지 플래그 설정
                console.error(`[Stage 2] ❌ ${MAX_RETRIES}회 재시도 후에도 에러 페이지 → DOM 수집 스킵`);
                // 에러 DOM을 정상 데이터로 수집하지 않도록 브라우저 닫고 Stage 3으로 직행
                await stage2Browser.close();
                stage2Browser = null;
                throw new Error(`브랜드스토어 에러 페이지 지속: "${lastError}"`);
              }
            } else {
              console.log(`[Stage 2] ✅ 정상 페이지 로드 (시도 ${attempt})`);
              break;
            }
          } else {
            break;
          }
        }

        // ✅ [2026-01-31] Humanize 딜레이 - 인간적인 행동 시뮬레이션
        const humanDelay = Math.random() * 2000 + 1000;  // 1~3초 랜덤 딜레이
        console.log(`[Puppeteer] ⏰ Humanize 딜레이: ${Math.round(humanDelay)}ms`);
        await new Promise(r => setTimeout(r, humanDelay));

        // ✅ 마우스 이동 시뮬레이션 (봇 탐지 우회)
        await page.mouse.move(
          Math.random() * 800 + 100,  // x: 100~900
          Math.random() * 400 + 100   // y: 100~500
        );

        // ✅ Brand Connect 전용 셀렉터 대기 (15초)
        if (isBrandConnect) {
          console.log('[Puppeteer] 🏷️ Brand Connect 감지 - 추가 대기...');
          try {
            await page.waitForSelector('._1_n6S_5R6Y, .se-main-container, [class*="product"]', { timeout: 15000 });
          } catch {
            console.log('[Puppeteer] ⚠️ Brand Connect 셀렉터 타임아웃 - 계속 진행');
          }
        }

        // ✅ [2026-02-08] 브랜드스토어 전용: 상품 요소 대기 + 충분한 스크롤
        if (isBrandStore) {
          console.log('[Stage 2:BrandStore] ⏳ 상품 정보 로드 대기...');
          try {
            await page.waitForSelector('h3.DCVBehA8ZB, .P2lBbUWPNi h3, [class*="ProductName"], img.fxmqPhYp6y, img[src*="shop-phinf"]', { timeout: 15000 });
            console.log('[Stage 2:BrandStore] ✅ 상품 정보 로드 완료');
          } catch {
            console.log('[Stage 2:BrandStore] ⚠️ 상품 정보 로드 타임아웃, 계속 진행...');
          }

          // ✅ 충분한 스크롤 (lazy-loading 이미지 로드)
          console.log('[Stage 2:BrandStore] 📜 페이지 스크롤 중...');
          for (let i = 0; i < 8; i++) {
            await page.evaluate((idx: number) => window.scrollBy(0, 400 + idx * 100), i);
            await new Promise(r => setTimeout(r, 400));
          }
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await new Promise(r => setTimeout(r, 2000));

          // ✅ [2026-02-08] 리뷰/후기 탭 클릭하여 리뷰 이미지 렌더링
          console.log('[Stage 2:BrandStore] 🔍 리뷰/후기 탭 클릭 시도...');
          try {
            const reviewClicked = await page.evaluate(() => {
              const keywords = ['리뷰', '후기', '상품평', '포토리뷰', '사용후기', '구매후기', '포토'];
              const els = Array.from(document.querySelectorAll('a, button, [role="tab"], [role="button"], li, span')) as HTMLElement[];
              for (const el of els) {
                const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!text || text.length > 20) continue;
                const rect = el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;
                if (keywords.some(k => text.includes(k))) {
                  el.click();
                  return text;
                }
              }
              return null;
            });

            if (reviewClicked) {
              console.log(`[Stage 2:BrandStore] ✅ 리뷰 탭 클릭 성공: "${reviewClicked}"`);
              await new Promise(r => setTimeout(r, 2000));
              // 리뷰 영역까지 스크롤
              for (let i = 0; i < 3; i++) {
                await page.evaluate(() => window.scrollBy(0, 600));
                await new Promise(r => setTimeout(r, 500));
              }
              await new Promise(r => setTimeout(r, 1000));
            } else {
              console.log('[Stage 2:BrandStore] ⚠️ 리뷰 탭 없음, 추가 스크롤...');
              await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
              await new Promise(r => setTimeout(r, 1000));
            }
          } catch (reviewErr) {
            console.log(`[Stage 2:BrandStore] ⚠️ 리뷰 탭 클릭 실패: ${(reviewErr as Error).message}`);
          }
        } else {
          // 일반 네이버 쇼핑 CSR 렌더링 대기
          await new Promise(r => setTimeout(r, 5000));
        }

        // HTML 가져오기
        const pageHtml = await page.content();
        const pageTitle = await page.title();

        // ========================================
        // ✅ [2026-01-31] STEP 3: JSON-LD 우선 파싱 (가장 안정적)
        // ========================================
        const jsonLdData = extractJsonLdFromHtml(pageHtml);

        if (jsonLdData && jsonLdData.name) {
          hasProductStructuredData = true;
          console.log('[JSON-LD] ✅ 구조화 데이터에서 제품 정보 추출 성공!');

          puppeteerExtractedData.title = jsonLdData.name;

          if (jsonLdData.offers?.price) {
            const formatted = formatPriceOrEmpty(jsonLdData.offers.price);
            if (formatted) {
              puppeteerExtractedData.price = formatted;
              console.log(`[JSON-LD] 가격: ${puppeteerExtractedData.price}`);
            }
          }

          if (jsonLdData.image) {
            const images = Array.isArray(jsonLdData.image) ? jsonLdData.image : [jsonLdData.image];
            puppeteerExtractedData.images = images.filter(img => img && img.startsWith('http'));
            console.log(`[JSON-LD] 이미지: ${puppeteerExtractedData.images.length}개`);
          }

          if (jsonLdData.description) {
            puppeteerExtractedData.spec = jsonLdData.description.substring(0, 500);
          }
        } else {
          console.log('[JSON-LD] ⚠️ 구조화 데이터 없음 - DOM 파싱 폴백');
        }

        // ✅ [2026-02-08] 브랜드스토어: JSON-LD가 없거나 이미지가 7장 미만이면 DOM에서 직접 수집
        const MIN_IMAGES = 7;
        if (isBrandStore && puppeteerExtractedData.images.length < MIN_IMAGES) {
          console.log(`[Stage 2:BrandStore] 📷 DOM 기반 이미지 수집 시작 (현재 ${puppeteerExtractedData.images.length}개 < 목표 ${MIN_IMAGES}개)...`);

          const domResult = await page.evaluate((existingImages: string[]) => {
            const images: string[] = [];
            const seenUrls = new Set<string>(existingImages.map(u => u.split('?')[0]));
            let title = '';

            // ✅ 상품명 추출 (DOM 우선 — JSON-LD보다 정확)
            const titleSelectors = [
              'h3.DCVBehA8ZB._copyable',
              '.P2lBbUWPNi h3',
              '[class*="ProductName"] h3',
              '[class*="productName"]',
              'meta[property="og:title"]',
            ];
            for (const sel of titleSelectors) {
              const el = document.querySelector(sel);
              if (el) {
                title = sel.startsWith('meta')
                  ? (el.getAttribute('content') || '').trim()
                  : (el.textContent || '').trim();
                if (title && title.length > 3) break;
              }
            }

            // ✅ [2026-02-08 v2] 엄격한 제품/리뷰 이미지 전용 필터
            const isValidProductImage = (src: string, el?: Element): boolean => {
              if (!src || src.length < 20) return false;

              const lower = src.toLowerCase();

              // ❌ 확실한 비제품 이미지 URL 패턴
              const blacklistPatterns = [
                'video-phinf', 'dthumb', 'vod-',
                'searchad-phinf',  // ✅ [2026-02-08] 검색광고 이미지
                '/banner/', '/logo/', '/icon/', '/badge/',
                'storelogo', 'brandlogo', 'store_logo', 'brand_logo',
                '/event/', '/promotion/', '/coupon/', '/sale/',
                'npay', 'naverpay', 'kakaopay', 'toss', 'payment',
                'arrow', 'button', 'btn_', '_btn', 'close_', 'more_',
                'star_', 'rating', 'grade', 'emoji', 'emoticon',
                'placeholder', 'loading', 'blur', 'transparent',
                'reviewmania', 'review_mania', 'powerlink', 'brandzone',
                'navershopping', 'naver_shopping', 'affiliate', 'partner',
                'ad_', '_ad.', 'promo', 'stamp', 'seal', 'emblem',
                'delivery', 'shipping', 'free_', 'discount',
                'storefront', 'store_info', 'shop_info',
                'sprite', 'svg', '.gif', 'data:image',
                '_thumb', '_small', '_s.', '1x1', 'spacer',
                'gnb', 'lnb', 'footer', 'header_',
                'type=f40', 'type=f60', 'type=f80', 'type=f100',
                '50x50', '60x60', '80x80', '100x100', '120x120',
              ];

              if (blacklistPatterns.some(p => lower.includes(p))) return false;
              // ✅ [2026-02-08] shopping-phinf/main_ = 다른 상품 카탈로그 썸네일
              if (lower.includes('shopping-phinf') && lower.includes('/main_')) return false;

              // ❌ 너무 작은 이미지 (아이콘/배지급)
              if (el) {
                const img = el as HTMLImageElement;
                const w = img.naturalWidth || img.width || 0;
                const h = img.naturalHeight || img.height || 0;
                if (w > 0 && h > 0) {
                  if (w < 150 || h < 150) return false;  // 최소 150x150
                  const ratio = w / h;
                  if (ratio > 3 || ratio < 0.33) return false;  // 배너형 비율 제외
                }

                // ❌ 비제품 영역 내 이미지 제외
                const nonProductParent = el.closest(
                  'header, nav, footer, ' +
                  '.header, .nav, .footer, ' +
                  '[class*="gnb"], [class*="lnb"], [class*="snb"], ' +
                  '[class*="store_info"], [class*="storeBanner"], [class*="StoreInfo"], ' +
                  '[class*="Footer"], [class*="Header"], [class*="Navigation"], ' +
                  '[class*="sidebar"], [class*="SideBar"], ' +
                  '[class*="breadcrumb"], [class*="Breadcrumb"], ' +
                  '[class*="banner"], [class*="Banner"], ' +
                  '[class*="coupon"], [class*="Coupon"], ' +
                  '[class*="recommend"], [class*="Recommend"], ' +
                  '[class*="recently"], [class*="Recently"]'
                );
                if (nonProductParent) return false;
              }

              // ✅ 제품 이미지 CDN 도메인 확인 (네이버 쇼핑 이미지 서버)
              const isNaverProductCdn =
                lower.includes('shop-phinf.pstatic.net') ||
                lower.includes('shopping-phinf.pstatic.net') ||
                lower.includes('checkout.phinf') ||   // ✅ [2026-02-08] 리뷰 이미지 CDN
                lower.includes('image.nmv');           // ✅ [2026-02-08] 비디오 썸네일 CDN

              return isNaverProductCdn;
            };

            const toHighRes = (src: string): string => {
              // ✅ [2026-02-08] checkout.phinf / image.nmv는 type 파라미터 미지원 (404 방지)
              if (src.includes('checkout.phinf') || src.includes('image.nmv')) {
                return src.replace(/\?type=.*$/, '');
              }
              return src
                .replace(/type=f\d+(_\d+)?(_q\d+)?/, 'type=f640_640')
                .replace(/\?type=.*$/, '?type=f640_640')
                .replace(/\/s_\d+\//, '/o/')
                .replace(/_\d+x\d+\./, '.');
            };

            const addImage = (src: string) => {
              const highRes = toHighRes(src);
              const normalized = highRes.split('?')[0];
              if (!seenUrls.has(normalized)) {
                seenUrls.add(normalized);
                images.push(highRes);
              }
            };

            // ✅ 1순위: 갤러리 슬라이드 이미지 (상품 대표/추가이미지 — 가장 중요!)
            const gallerySelectors = [
              'img.fxmqPhYp6y',                    // 브랜드스토어 상품 갤러리 이미지
              '[class*="ProductImage"] img',
              '[class*="productImage"] img',
              '[class*="ProductThumb"] img',
              '[class*="ImageSlide"] img',
              '[class*="GallerySlide"] img',
              '.K4l1t0ryUq img',
              '.bd_3SCnU img',
              '.MLx6OjiZJZ img',
              '.slick-slide img',
              '.swiper-slide img',
            ];

            for (const sel of gallerySelectors) {
              document.querySelectorAll(sel).forEach(img => {
                const src = (img as HTMLImageElement).src || img.getAttribute('data-src') || '';
                if (src && isValidProductImage(src, img)) addImage(src);
              });
            }

            // ✅ 2순위: 리뷰/후기 이미지 (고객 실제 사진 — shop-phinf CDN만)
            const reviewSelectors = [
              '.YvTyxRfXAK img',                   // 리뷰 이미지 컨테이너
              'img.K0hV0afCJe',
              'img.M6TOdPtHmb',
              '.V5XROudBPi img',
              '.NXwbdiybnm img',
              '[class*="review"] img[src*="shop-phinf"]',
              '[class*="review"] img[src*="shopping-phinf"]',
              '[class*="ReviewItem"] img',
              '.review_item img',
              '[class*="photoReview"] img',
              '[class*="PhotoReview"] img',
            ];

            for (const sel of reviewSelectors) {
              document.querySelectorAll(sel).forEach(img => {
                const src = (img as HTMLImageElement).src || img.getAttribute('data-src') || '';
                if (src && isValidProductImage(src, img)) addImage(src);
              });
            }

            // ✅ 3순위: 상품 영역 내 이미지만 (전체 페이지 img 수집 금지!)
            // 상품 정보 영역으로 확인된 컨테이너 안의 이미지만 수집
            const productAreaSelectors = [
              '[class*="ProductArea"]',
              '[class*="productArea"]',
              '[class*="ProductContent"]',
              '[class*="itemArea"]',
              '[class*="ItemArea"]',
              'main[role="main"]',
              '#content',
            ];

            for (const areaSel of productAreaSelectors) {
              document.querySelectorAll(areaSel).forEach(area => {
                area.querySelectorAll('img').forEach(img => {
                  const src = (img as HTMLImageElement).src || img.getAttribute('data-src') || '';
                  if (src && isValidProductImage(src, img)) addImage(src);
                });
              });
            }

            // ✅ 4순위: OG 이미지 (배너일 수 있어 후순위)
            const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content');
            if (ogImage && ogImage.startsWith('http') && isValidProductImage(ogImage)) {
              addImage(ogImage);
            }

            // ✅ 가격 추출
            let price = '';
            const priceSelectors = [
              'strong.Xu9MEKUuIo span.e1DMQNBPJ_',
              'del.VaZJPclpdJ span.e1DMQNBPJ_',
              '.e1DMQNBPJ_',
              '[class*="price"]',
            ];
            for (const sel of priceSelectors) {
              const el = document.querySelector(sel);
              if (el) {
                const text = (el.textContent || '').trim();
                const match = text.match(/[\d,]+/);
                if (match && parseInt(match[0].replace(/,/g, '')) > 0) {
                  price = match[0] + '원';
                  break;
                }
              }
            }

            console.log(`[DOM 이미지 수집] 갤러리+리뷰+일반 총 ${images.length}개 수집`);

            return { images, title, price };
          }, puppeteerExtractedData.images);

          // DOM 결과 병합
          if (domResult.title && !puppeteerExtractedData.title) {
            puppeteerExtractedData.title = domResult.title;
            console.log(`[Stage 2:BrandStore] 📝 DOM에서 상품명 추출: "${domResult.title}"`);
          }
          if (domResult.price && !puppeteerExtractedData.price) {
            puppeteerExtractedData.price = domResult.price;
          }
          if (domResult.images.length > 0) {
            // 이미지 중복 제거 후 병합
            const existingNorm = new Set(puppeteerExtractedData.images.map(u => u.split('?')[0]));
            const newImages = domResult.images.filter((img: string) => !existingNorm.has(img.split('?')[0]));
            puppeteerExtractedData.images = [...puppeteerExtractedData.images, ...newImages];
            console.log(`[Stage 2:BrandStore] 📷 DOM 이미지 ${newImages.length}개 추가 → 총 ${puppeteerExtractedData.images.length}개`);
          }
        }

        // ✅ [2026-02-08] 최종 이미지 개수 로그
        console.log(`[Stage 2] 📊 최종 결과: 제목="${puppeteerExtractedData.title || '없음'}", 이미지=${puppeteerExtractedData.images.length}개, 가격=${puppeteerExtractedData.price || '없음'}`);

        await stage2Browser.close();
        stage2Browser = null;
      } catch (puppeteerError) {
        console.warn('[Puppeteer] ⚠️ Stage 2 추출 실패:', (puppeteerError as Error).message);
        if (stage2Browser) {
          try { await stage2Browser.close(); } catch { }
          stage2Browser = null;
        }
      }
    }

    // ========================================
    // ✅ [2026-02-08] 브랜드스토어 전용세션 폴백 (Stage 2 실패 시)
    // Puppeteer headless → 실패 → Playwright + headless:false + 세션 유지로 폴백
    // ========================================
    if (isBrandStore && (!puppeteerExtractedData.title || puppeteerExtractedData.images.length < 3)) {
      console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('🔄 [브랜드스토어] 전용세션 폴백 시작 (Playwright + 세션 유지)');
      console.log(`📊 현재 상태: 제목="${puppeteerExtractedData.title || '없음'}", 이미지=${puppeteerExtractedData.images.length}개`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      try {
        // URL에서 brandName, productId 추출
        const brandMatch = url.match(/brand\.naver\.com\/([^\/\?]+)\/products\/(\d+)/);
        if (brandMatch) {
          const [, brandName, productId] = brandMatch;
          const { crawlBrandStoreProduct } = await import('./crawler/productSpecCrawler');

          console.log(`[전용세션] 🏪 브랜드: ${brandName}, 상품ID: ${productId}`);
          const dedicatedResult = await crawlBrandStoreProduct(productId, brandName, url);

          if (dedicatedResult && dedicatedResult.name && dedicatedResult.name.length > 3) {
            console.log(`[전용세션] ✅ 성공! 상품명: "${dedicatedResult.name}"`);

            // 제목 갱신 (전용세션 결과가 더 정확)
            puppeteerExtractedData.title = dedicatedResult.name;

            // 가격 갱신
            if (dedicatedResult.price > 0) {
              puppeteerExtractedData.price = dedicatedResult.price.toLocaleString() + '원';
            }

            // 이미지 병합 (중복 제거)
            const allImages = [
              ...(dedicatedResult.mainImage ? [dedicatedResult.mainImage] : []),
              ...(dedicatedResult.galleryImages || []),
              ...(dedicatedResult.detailImages || []),
            ].filter(img => img && img.startsWith('http'));

            if (allImages.length > 0) {
              const existingNorm = new Set(puppeteerExtractedData.images.map(u => u.split('?')[0]));
              const newImages = allImages.filter(img => !existingNorm.has(img.split('?')[0]));
              puppeteerExtractedData.images = [...puppeteerExtractedData.images, ...newImages];
              console.log(`[전용세션] 📷 이미지 ${newImages.length}개 추가 → 총 ${puppeteerExtractedData.images.length}개`);
            }

            // 설명 갱신
            if (dedicatedResult.description) {
              puppeteerExtractedData.spec = dedicatedResult.description;
            }

            console.log(`[전용세션] 🏁 최종: 제목="${puppeteerExtractedData.title}", 이미지=${puppeteerExtractedData.images.length}개`);
          } else {
            console.log('[전용세션] ⚠️ 전용세션에서도 유효한 상품명 추출 실패');
          }
        } else {
          console.log('[전용세션] ⚠️ URL에서 브랜드명/상품ID 추출 실패');
        }
      } catch (dedicatedError) {
        console.warn('[전용세션] ❌ 전용세션 폴백 실패:', (dedicatedError as Error).message);
      }
    }
    if (url.includes('smartstore.naver.com')) {
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
      console.log('🛒 [스마트스토어] 네이버 API로 제품 정보 검색');
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

      // URL에서 제품명 추출 시도
      const productName = await extractProductNameFromUrl(url);

      if (productName && naverSearchAvailable(options.naverClientId, options.naverClientSecret)) {
        console.log(`[스마트스토어] 제품명 추출: "${productName}"`);

        try {
          // 네이버 쇼핑 API로 제품 정보 검색
          const shoppingResults = await searchNaverShopping(
            productName,
            (options.naverClientId ?? ''),
            (options.naverClientSecret ?? ''),
            10
          );

          // 네이버 이미지 API로 이미지 검색
          const imageResults = await searchNaverImages(
            productName,
            (options.naverClientId ?? ''),
            (options.naverClientSecret ?? ''),
            30
          );

          if (shoppingResults.length > 0 || imageResults.length > 0) {
            const product = shoppingResults[0];
            const images = [
              ...shoppingResults.map((r: any) => r?.image).filter(Boolean),
              ...imageResults.map((r: any) => r?.link).filter(Boolean),
            ];
            const uniqueImages = Array.from(new Set(images.map((v: any) => String(v || '').trim()).filter(Boolean)));

            console.log(`[스마트스토어] ✅ 네이버 API 성공: 상품 ${shoppingResults.length}개, 이미지 ${uniqueImages.length}개`);

            return {
              images: uniqueImages.slice(0, 50),
              title: product?.title || productName,
              description: product ? `${product.brand || ''} ${product.category1 || ''} ${product.category2 || ''} - 가격: ${Number(product.lprice).toLocaleString()}원` : '',
              price: product?.lprice,
              mallName: product?.mallName,
              brand: product?.brand,
            };
          }
        } catch (apiError: any) {
          // API 할당량 초과 (429) 등의 에러
          if (apiError.message?.includes('429') || apiError.message?.includes('할당량')) {
            console.warn(`[스마트스토어] ⚠️ 네이버 API 할당량 초과, 크롤링 시도...`);
            // 폴백: 아래 일반 크롤링 로직으로 계속 진행
          } else {
            console.error(`[스마트스토어] ❌ 네이버 API 실패: ${apiError.message}`);
          }
        }
      } else {
        console.warn(`[스마트스토어] ⚠️ 네이버 API 키가 없거나 제품명 추출 실패`);
        console.warn(`[스마트스토어] 💡 환경설정에서 네이버 API 키를 설정하세요.`);
      }
    }

    // ✅ 네이버 블로그 URL 감지 (가장 먼저 처리)
    const isNaverBlog = /blog\.naver\.com/i.test(url);

    // ✅ 네이버 블로그 URL이면 이미지 수집 시도 (imagesOnly가 false가 아닐 때만)
    if (isNaverBlog) {
      // imagesOnly가 명시적으로 false가 아니면 네이버 블로그 이미지 수집 실행
      if (options.imagesOnly === false) {
        console.log(`[네이버 블로그 크롤링] 텍스트만 수집 모드: 이미지 수집 건너뜀`);
      } else {
        console.log(`[네이버 블로그 크롤링] 이미지 수집 시작: ${url}`);
        console.log(`[네이버 블로그 크롤링] options.imagesOnly: ${options.imagesOnly}`);

        try {
          const { crawlNaverBlogWithPuppeteer } = await import('./naverBlogCrawler.js');
          const result = await crawlNaverBlogWithPuppeteer(url, (msg) => {
            console.log(`[네이버 블로그] ${msg}`);
          });

          if (result.images && result.images.length > 0) {
            console.log(`[네이버 블로그 크롤링] ✅ ${result.images.length}개 이미지 수집 완료`);
            return {
              images: result.images.slice(0, 50), // 최대 50개
              title: result.title,
              description: result.content?.substring(0, 200)
            };
          } else {
            console.log(`[네이버 블로그 크롤링] ⚠️ 이미지를 찾을 수 없습니다.`);
            // 이미지를 찾을 수 없어도 텍스트는 추출할 수 있으므로 계속 진행하지 않고 빈 배열 반환
            return { images: [] };
          }
        } catch (error) {
          console.error(`[네이버 블로그 크롤링] ❌ 오류: ${(error as Error).message}`);
          console.error(`[네이버 블로그 크롤링] 스택 트레이스:`, (error as Error).stack);
          // 에러가 발생하면 빈 배열 반환 (나중에 텍스트만 추출하도록)
          return { images: [] };
        }
      }
    }

    // ✅ 쇼핑몰 감지 (국내외 주요 쇼핑몰 모두 포함)
    const isPartnerLink = /coupa\.ng|link\.coupang\.com|shoppingconnect|adcash|adcrops|adfit|adpopcorn/i.test(url);
    const isShoppingMall = /coupang\.com|gmarket\.co\.kr|11st\.co\.kr|auction\.co\.kr|shopping\.naver\.com|brand\.naver\.com|brandconnect\.naver\.com|smartstore\.naver\.com|aliexpress\.com|amazon\.com|amazon\.co\.kr|wemakeprice\.com|tmon\.co\.kr/i.test(url);
    const forceProductPage = options.forceProductPage === true;

    let html = '';
    let finalUrl = url;

    // ✅ 쇼핑몰 URL이면 네이버 API를 먼저 시도 (빠르고 안정적)
    if ((isPartnerLink || isShoppingMall) && !forceProductPage && naverSearchAvailable(options.naverClientId, options.naverClientSecret)) {
      console.log(`[쇼핑몰 크롤링] 🔍 네이버 API 우선 시도...`);

      // URL에서 제품명 추출
      const productName = await extractProductNameFromUrl(url);

      if (productName) {
        console.log(`[쇼핑몰 크롤링] 제품명 추출: "${productName}"`);

        const apiResult = await tryNaverApiFirst(url, productName, options);

        if (apiResult.success && apiResult.images.length > 0) {
          console.log(`[쇼핑몰 크롤링] ✅ 네이버 API 성공! 이미지 ${apiResult.images.length}개`);
          return {
            images: apiResult.images,
            title: apiResult.title,
            description: apiResult.description,
            price: apiResult.price,
          };
        } else {
          console.log(`[쇼핑몰 크롤링] ⚠️ 네이버 API 결과 없음, Puppeteer 폴백...`);
        }
      } else {
        console.log(`[쇼핑몰 크롤링] ⚠️ 제품명 추출 실패, Puppeteer 사용`);
      }
    }

    // ✅ 보안이 강한 사이트는 Puppeteer 사용 (네이버 API 실패 시 폴백)
    if (isPartnerLink || isShoppingMall || forceProductPage) {
      console.log(`[쇼핑몰 크롤링] Puppeteer 사용`);

      // ✅ 스마트스토어: 모바일 URL로 변환 (CAPTCHA 우회)
      // ✅ [FIX] m.m. 중복 방지 조건 추가
      let crawlUrl = url;
      if (url.includes('smartstore.naver.com') && !url.includes('m.smartstore.naver.com')) {
        // smartstore.naver.com → m.smartstore.naver.com
        crawlUrl = url.replace('smartstore.naver.com', 'm.smartstore.naver.com');
        console.log(`[스마트스토어] 📱 모바일 URL로 변환: ${crawlUrl.substring(0, 60)}...`);
      }

      try {
        // ✅ Puppeteer로 직접 이미지 추출 (글 작성용과 동일한 설정 사용)
        const puppeteer = await import('puppeteer');

        // ✅ 배포 환경에서 Chromium 경로 찾기
        const executablePath = await getChromiumExecutablePath();
        console.log(`[쇼핑몰 크롤링] Chromium 경로: ${executablePath || '자동 감지'}`);

        const browser = await puppeteer.launch({
          headless: true,
          executablePath: executablePath, // ✅ 배포 환경 지원
          args: [
            '--disable-blink-features=AutomationControlled',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-web-security',
            // ✅ 저사양 컴퓨터 최적화
            '--disable-gpu',
            '--disable-software-rasterizer',
            '--disable-extensions',
            '--disable-background-networking',
            '--disable-background-timer-throttling',
            '--disable-sync',
            '--no-first-run',
            '--mute-audio',
            '--js-flags=--max-old-space-size=256',
          ],
        });

        const page = await browser.newPage();

        // ✅ 자동화 감지 우회 (글 작성용과 동일)
        await page.evaluateOnNewDocument(() => {
          Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
          Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
          Object.defineProperty(navigator, 'languages', { get: () => ['ko-KR', 'ko', 'en-US', 'en'] });
          (window as any).chrome = { runtime: {} };
        });

        // ✅ 스마트스토어 모바일: 모바일 User-Agent 사용
        if (url.includes('smartstore.naver.com') || crawlUrl.includes('m.smartstore.naver.com')) {
          await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1');
          await page.setViewport({ width: 390, height: 844 }); // iPhone 14 크기
        } else {
          // User-Agent 설정
          await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
          // ✅ 뷰포트 설정 (실제 브라우저 크기)
          await page.setViewport({ width: 1920, height: 1080 });

          // ✅ 쇼핑몰별 쿠키 설정 (실제 브라우저처럼)
          if (url.includes('coupang.com')) {
            await page.setCookie({
              name: 'x-coupang-origin-region',
              value: 'KR',
              domain: '.coupang.com'
            });
            await page.setCookie({
              name: 'x-coupang-accept-language',
              value: 'ko_KR',
              domain: '.coupang.com'
            });
          }
        }

        // ✅ 리디렉션을 따라가며 최종 URL까지 이동 (스마트스토어는 crawlUrl 사용)
        try {
          await page.goto(crawlUrl, {
            waitUntil: 'domcontentloaded', // ✅ 속도 개선: domcontentloaded로 변경 (더 빠름)
            timeout: 30000 // ✅ 타임아웃 30초로 단축
          });

          // ✅ 네이버 브랜드 스토어/커넥트 감지 (goto 전에 미리 체크)
          const isNaverBrandBeforeWait = url.includes('brand.naver.com') || url.includes('brandconnect.naver.com');

          // ✅ 속도 개선: 대기 시간 단축
          const initialWaitTime = isNaverBrandBeforeWait ? 2000 : 1500; // 브랜드 스토어: 2초, 일반: 1.5초
          console.log(`[쇼핑몰 크롤링] 페이지 로드 완료, 대기 중... (${initialWaitTime}ms)`);
          await new Promise(resolve => setTimeout(resolve, initialWaitTime));

          finalUrl = page.url();

          // Access Denied 페이지 감지
          const pageTitle = await page.title();
          const pageContent = await page.content();

          if (pageTitle.includes('Access Denied') || pageContent.includes('Access Denied') ||
            pageContent.includes('접근이 거부되었습니다') || pageContent.includes('Request blocked')) {
            console.log(`[쇼핑몰 크롤링] ⚠️ Access Denied 감지. 재시도 중...`);

            // 페이지 새로고침 후 재시도
            await page.reload({ waitUntil: 'domcontentloaded' });
            await new Promise(resolve => setTimeout(resolve, 3000));

            const retryTitle = await page.title();
            const retryContent = await page.content();

            if (retryTitle.includes('Access Denied') || retryContent.includes('Access Denied')) {
              throw new Error('쿠팡 접근이 차단되었습니다. 잠시 후 다시 시도해주세요.');
            }
          }
        } catch (gotoError) {
          console.error(`[쇼핑몰 크롤링] goto 실패:`, gotoError);
          throw new Error(`페이지 로드 실패: ${(gotoError as Error).message}`);
        }

        finalUrl = page.url();

        if (finalUrl !== url) {
          console.log(`[쇼핑몰 크롤링] 리디렉션: ${url} → ${finalUrl}`);
        }

        // ✅ 네이버 브랜드 스토어/커넥트 및 스마트스토어 감지
        const isNaverBrand = url.includes('brand.naver.com') || url.includes('brandconnect.naver.com');
        // ✅ 스마트스토어: 원본 URL 또는 모바일 URL 모두 감지
        const isSmartStore = url.includes('smartstore.naver.com') || crawlUrl.includes('m.smartstore.naver.com');

        // ✅ 스마트스토어: 특정 요소가 로드될 때까지 대기
        if (isSmartStore) {
          console.log(`[스마트스토어] 제품 정보 로드 대기 중...`);

          try {
            // ✅ 모바일/데스크톱 모두 지원하는 선택자
            await page.waitForSelector('.se-main-container, ._2-I30XS1lA, .product-detail__content, #INTRODUCE, .CDVK7KtpZn, .UMv5kEGtch, [class*="product_title"], [class*="ProductInfo"]', {
              timeout: 10000
            });
            console.log(`[스마트스토어] ✅ 제품 정보 로드 완료`);

            // 추가 대기 단축
            await new Promise(resolve => setTimeout(resolve, 1000));
          } catch (waitError) {
            console.warn(`[스마트스토어] ⚠️ 제품 정보 로드 실패, 계속 진행: ${(waitError as Error).message}`);
            // ✅ 속도 개선: 실패 시 대기 시간 단축
            await new Promise(resolve => setTimeout(resolve, 1500));
          }
        } else {
          // ✅ 속도 개선: 일반 쇼핑몰 대기 시간 단축
          const waitTime = isNaverBrand ? 2000 : 1500; // 브랜드 스토어: 2초, 일반: 1.5초
          console.log(`[쇼핑몰 크롤링] 페이지 로드 대기 중... (${waitTime}ms)`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
        }

        console.log(`[쇼핑몰 크롤링] 빠른 스크롤 시작...${isNaverBrand ? ' (네이버 브랜드 스토어)' : ''}`);

        // ✅ 속도 개선: 스크롤 횟수 및 대기 시간 단축
        try {
          console.log(`[쇼핑몰 크롤링] 빠른 스크롤 중...`);

          // ✅ 속도 개선: 스크롤 횟수 줄임
          const scrollIterations = isNaverBrand ? 4 : 3; // 브랜드 스토어: 4회, 일반: 3회

          for (let i = 0; i < scrollIterations; i++) {
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
            await new Promise(r => setTimeout(r, 400)); // 400ms로 단축
            await page.evaluate(() => window.scrollTo(0, 0));
            await new Promise(r => setTimeout(r, 200)); // 200ms로 단축
          }

          // 최종 스크롤
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await new Promise(r => setTimeout(r, 500));

          console.log(`[쇼핑몰 크롤링] ✅ 스크롤 완료 (${scrollIterations}회)`);

          // ✅ 속도 개선: 이미지 로드 대기 시간 단축
          const imageWaitTime = isNaverBrand ? 1500 : 1000;
          console.log(`[쇼핑몰 크롤링] 이미지 로드 대기 중... (${imageWaitTime}ms)`);
          await new Promise(resolve => setTimeout(resolve, imageWaitTime));

        } catch (e) {
          console.log(`[쇼핑몰 크롤링] 스크롤 실패 (무시):`, (e as Error).message);
        }

        // ✅ 리뷰/후기(UGC) 영역 로딩 유도: 탭 클릭 + 추가 스크롤
        // (리뷰 이미지는 DOM에 렌더링되어야만 img 태그로 추출 가능)
        try {
          const clicked = await page.evaluate(() => {
            const keywords = ['리뷰', '후기', '상품평', '포토', '포토리뷰', '사용후기', '구매후기'];
            const isVisible = (el: Element) => {
              const r = (el as HTMLElement).getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            };

            const candidates: HTMLElement[] = [];
            const els = Array.from(document.querySelectorAll('a, button, [role="tab"], [role="button"], li')) as HTMLElement[];
            for (const el of els) {
              const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
              if (!text) continue;
              if (!isVisible(el)) continue;
              if (keywords.some((k) => text.includes(k))) {
                candidates.push(el);
              }
            }
            const target = candidates[0];
            if (!target) return false;
            try {
              target.click();
              return true;
            } catch {
              return false;
            }
          });

          if (clicked) {
            await new Promise((r) => setTimeout(r, 1200));
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
            await new Promise((r) => setTimeout(r, 900));
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
            await new Promise((r) => setTimeout(r, 900));
          } else {
            // 탭이 없어도 리뷰 섹션이 아래쪽에 있는 경우가 많아 추가 스크롤
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
            await new Promise((r) => setTimeout(r, 900));
          }
        } catch (e) {
          console.log(`[쇼핑몰 크롤링] 리뷰/후기 로딩 유도 실패 (무시):`, (e as Error).message);
        }

        // ✅ imagesOnly가 false이면 이미지 추출 건너뛰기 (텍스트만 추출)
        if (options.imagesOnly !== false) {
          console.log(`[쇼핑몰 크롤링] 스크롤 완료, 이미지 추출 시작...`);

          // ✅ 네이버 브랜드 스토어: 이미지 요소 확인 (더 많은 이미지를 위해 대기 시간 증가)
          if (isNaverBrand) {
            // 이미지 요소가 있는지 확인 (타임아웃 증가)
            try {
              await page.waitForSelector('img[src*="shop-phinf"], img[src*="brand.naver"], img[src*="pstatic"], .product_img img, [class*="product"] img, img[src*="http"]', {
                timeout: 5000, // 2초 → 5초로 증가
                visible: false
              });
              console.log(`[쇼핑몰 크롤링] ✅ 이미지 요소 감지됨`);
            } catch (waitError) {
              // 타임아웃되어도 계속 진행 (이미지가 없을 수도 있음)
              console.log(`[쇼핑몰 크롤링] 이미지 요소 대기 타임아웃, 계속 진행...`);
            }
          }

          // ✅ 브라우저에서 직접 이미지 추출 (최적화된 방식 - 타임아웃 방지)
          const structuredSnapshot = puppeteerExtractedData;
          const domExtractedData = await page.evaluate((isBrandStore: boolean) => {
            const images: string[] = [];
            const seenUrls = new Set<string>();
            let totalImgTags = 0;
            let filteredByUI = 0;
            let filteredBySize = 0;

            // ✅ 리뷰 포토와 일반 이미지를 분리 수집
            const reviewImages: string[] = []; // 리뷰 포토 (최우선)
            const detailImages: string[] = []; // 상세 정보 이미지
            const productImages: string[] = []; // 제품 이미지

            // ✅ 네이버 브랜드 스토어 전용 선택자 추가
            const brandStoreSelectors = isBrandStore ? [
              // ✅ [2026-02-02] brand.naver.com 전용 리뷰 이미지 (사용자 제공 - 최신 셀렉터)
              { priority: 'review', selector: '.YvTyxRfXAK img' }, // 네이버 쇼핑 리뷰 이미지 컨테이너
              { priority: 'review', selector: 'img.K0hV0afCJe' }, // 네이버 쇼핑 리뷰 이미지 클래스
              { priority: 'review', selector: '.M6TOdPtHmb' }, // 리뷰 이미지 클래스
              { priority: 'review', selector: '.V5XROudBPi img' }, // 리뷰 아이템 내 이미지
              { priority: 'review', selector: '.NXwbdiybnm img' }, // 리뷰 이미지 컨테이너

              // 브랜드 스토어 리뷰 이미지 (최우선)
              { priority: 'review', selector: '.review_item img, [class*="ReviewItem"] img, .review-photo img' },
              { priority: 'review', selector: '[class*="review-photo"] img, [class*="reviewPhoto"] img' },
              { priority: 'review', selector: '[class*="review"] img[src*="shop-phinf"], [class*="review"] img[src*="pstatic"]' },
              { priority: 'review', selector: 'img[src*="shop-phinf"][src*="review"], img[src*="shop-phinf"][src*="photo"]' },

              // 브랜드 스토어 제품 이미지 (네이버 쇼핑 이미지 URL 포함)
              { priority: 'product', selector: 'img[src*="shop-phinf.pstatic.net"]' }, // 네이버 쇼핑 이미지 서버
              { priority: 'product', selector: 'img[src*="brand.naver.com"]' }, // 브랜드 스토어 도메인
              { priority: 'product', selector: 'img[src*="pstatic.net"]' }, // 네이버 정적 서버
              { priority: 'product', selector: '.product_img img, .product-image img, .prod-image img' },
              { priority: 'product', selector: '[class*="ProductImage"] img, [class*="productImage"] img' },
              { priority: 'product', selector: '[class*="product"] img[src*="http"]' }, // 제품 영역의 모든 이미지

              // 브랜드 스토어 상세 이미지
              { priority: 'detail', selector: '.detail_img img, .detail-image img, [class*="DetailImage"] img' },
              { priority: 'detail', selector: '.product_detail img, .productDetail img, [class*="product-detail"] img' },
              { priority: 'detail', selector: '[class*="detail"] img[src*="http"]' }, // 상세 영역의 모든 이미지
            ] : [];

            // ✅ 쿠팡 전용 선택자 (추가!)
            const isCoupang = window.location.href.includes('coupang.com');
            const coupangSelectors = isCoupang ? [
              // 쿠팡 대표 이미지 (상품 메인 이미지)
              { priority: 'product', selector: '.prod-image img' },
              { priority: 'product', selector: '.prod-image__detail img' },
              { priority: 'product', selector: '.prod-image__item img' },
              { priority: 'product', selector: '.prod-image-container img' },
              { priority: 'product', selector: '[class*="prod-image"] img' },
              { priority: 'product', selector: 'img[alt="Product image"]' },

              // 쿠팡 상세 설명 이미지 (displayitem = 상품 상세)
              { priority: 'detail', selector: '#productDetail img' },
              { priority: 'detail', selector: '.product-description-container img' },
              { priority: 'detail', selector: '.vendor-item-description-container img' },
              { priority: 'detail', selector: 'img[src*="displayitem"]' },
              { priority: 'detail', selector: 'img[src*="retail/images"]' },

              // 쿠팡 리뷰 이미지
              { priority: 'review', selector: '.sdp-review__article__photo img' },
              { priority: 'review', selector: '.sdp-review__article__image img' },
              { priority: 'review', selector: '[class*="review"] img[src*="coupang"]' },
            ] : [];

            // ✅ 스마트스토어 전용 선택자 (추가!)
            const isSmartStoreSelector = window.location.href.includes('smartstore.naver.com') || window.location.href.includes('m.smartstore.naver.com');
            const smartStoreSelectors = isSmartStoreSelector ? [
              // 스마트스토어 대표 이미지 (상품 메인 이미지)
              { priority: 'product', selector: 'img[src*="shop-phinf.pstatic.net"]' },
              { priority: 'product', selector: '.CDVK7KtpZn img' },
              { priority: 'product', selector: '.UMv5kEGtch img' },
              { priority: 'product', selector: '[class*="ProductImage"] img' },

              // 스마트스토어 상세 설명 이미지 (SE Editor)
              { priority: 'detail', selector: '.se-main-container img' },
              { priority: 'detail', selector: '.se-module-image img' },
              { priority: 'detail', selector: '#INTRODUCE img' },
              { priority: 'detail', selector: '[id*="DETAIL"] img' },

              // 스마트스토어 리뷰 이미지
              { priority: 'review', selector: '.review_photo img' },
              { priority: 'review', selector: '[class*="review"] img[src*="pstatic"]' },
            ] : [];

            // ✅ 알리익스프레스 전용 선택자 (추가!)
            const isAliExpress = window.location.href.includes('aliexpress.com');
            const aliExpressSelectors = isAliExpress ? [
              // 알리익스프레스 대표 이미지 (상품 메인 이미지)
              { priority: 'product', selector: '[class*="slider--slider"] img' },
              { priority: 'product', selector: '[class*="magnifier--image"] img' },
              { priority: 'product', selector: '[class*="pdp-main-image"] img' },
              { priority: 'product', selector: '.gallery--imageItem img' },
              { priority: 'product', selector: 'img[src*="alicdn.com"]' },
              { priority: 'product', selector: 'img[src*="aliexpress-media.com"]' },

              // 알리익스프레스 상세 설명 이미지
              { priority: 'detail', selector: '#nav-description img' },
              { priority: 'detail', selector: '[class*="description--wrap"] img' },
              { priority: 'detail', selector: '[class*="description--product-description"] img' },
              { priority: 'detail', selector: '[class*="product-description"] img' },

              // 알리익스프레스 리뷰 이미지
              { priority: 'review', selector: '#nav-review img' },
              { priority: 'review', selector: '[class*="review--wrap"] img' },
              { priority: 'review', selector: '[class*="feedback--wrap"] img' },
            ] : [];

            // ✅ img 태그에서 이미지 추출 (우선순위별 분리 수집)
            const selectors = [
              // 브랜드 스토어 전용 선택자 (최우선)
              ...brandStoreSelectors,

              // 쿠팡 전용 선택자 (추가!)
              ...coupangSelectors,

              // ✅ 스마트스토어 전용 선택자 (추가!)
              ...smartStoreSelectors,

              // 알리익스프레스 전용 선택자 (추가!)
              ...aliExpressSelectors,

              // 1순위: 리뷰/포토 이미지 (일반인 실제 사용 사진)
              { priority: 'review', selector: '[class*="review"] img, [class*="Review"] img, [class*="photo"] img, [class*="Photo"] img' },
              { priority: 'review', selector: '[class*="후기"] img, [class*="리뷰"] img, [class*="포토"] img, [class*="동영상"] img' },
              { priority: 'review', selector: '.review_photo img, .photo_review img, .sdp-review__article__photo img' },
              { priority: 'review', selector: '.c_review_photo img, .review-photo img, .review-image img' },

              // 2순위: 상세 정보 이미지
              { priority: 'detail', selector: '[class*="detail"] img, [class*="Detail"] img, [class*="description"] img' },
              { priority: 'detail', selector: '[class*="상세"] img, [class*="정보"] img, [class*="content"] img' },
              { priority: 'detail', selector: '.prod-description img, #prdDetail img, .detail_img img' },

              // 3순위: 제품 이미지
              { priority: 'product', selector: '[class*="product"] img, [class*="item"] img' },
              { priority: 'product', selector: '.product_img img, .prod-image__detail img, .item_photo img' },
              { priority: 'product', selector: '.prd_img img, img[src*="product"], img[itemprop="image"]' },

              // 4순위: 모든 이미지 (폴백)
              { priority: 'all', selector: 'img' },
            ];

            // 원본 이미지 URL로 변환하는 함수 (안전한 버전 - 원본이 없을 수 있으므로 최소 변환)
            const getOriginalImageUrl = (url: string): string => {
              if (!url) return url;

              // ✅ 네이버 이미지: type 파라미터만 고화질로 변경 (원본 제거는 위험)
              if (url.includes('pstatic.net') || url.includes('naver.net')) {
                // ✅ [2026-02-08] checkout.phinf / image.nmv는 type 파라미터 미지원 (404 방지)
                if (url.includes('checkout.phinf') || url.includes('image.nmv')) {
                  url = url.replace(/\?type=.*$/, '');
                } else if (url.includes('type=')) {
                  // type 파라미터를 고화질로 변경 (f640 또는 w640)
                  // ⚠️ 완전 제거하면 404 발생 가능 → 고화질로만 변경
                  url = url.replace(/type=f\d+/gi, 'type=f640');
                  url = url.replace(/type=w\d+/gi, 'type=w640');
                  url = url.replace(/type=m\d+/gi, 'type=w640');
                  url = url.replace(/type=s\d+/gi, 'type=w640');
                }
                // _thumb, _small 등은 제거하지 않음 (원본이 없을 수 있음)
              }

              // ✅ 쿠팡 이미지: 고해상도 원본 변환 강화 [2026-03-14 FIX]
              if (url.includes('coupang.com') || url.includes('coupangcdn.com')) {
                // thumbnail → original 변환
                url = url.replace(/\/thumbnail\//gi, '/original/');
                // 크기 제한 경로 제거 (예: /230x230ex/, /492x492ex/ → /)
                url = url.replace(/\/\d+x\d+(ex)?\//gi, '/');
                // 크기 접미사 제거 (예: _230x230, _120x120)
                url = url.replace(/_\d+x\d+(\.(jpg|jpeg|png|webp))/gi, '$1');
                // 리사이즈 파라미터 제거 (예: ?resize=230:230)
                url = url.replace(/[?&](resize|width|height|w|h|size)=[^&]*/gi, '');
                url = url.replace(/\?$/, '');
              }

              // ✅ 알리익스프레스 이미지: 크기/품질 접미사 제거
              if (url.includes('alicdn.com') || url.includes('aliexpress-media.com')) {
                // 예: xxx.jpg_220x220q75.jpg_.avif → xxx.jpg
                // 또는: xxx.jpg_Q90.jpg → xxx.jpg
                url = url.replace(/_\d+x\d+[^.]*(\.(jpg|jpeg|png|webp|avif))?(_\.(avif|webp))?$/gi, '');
                url = url.replace(/_Q\d+[^.]*(\.(jpg|jpeg|png|webp|avif))?$/gi, '');
                // .avif 확장자를 .jpg로 변경 (호환성)
                if (url.endsWith('.avif') || url.endsWith('_.avif')) {
                  url = url.replace(/(\.(jpg|jpeg|png))?\._?\.avif$/gi, '.jpg');
                  url = url.replace(/\.avif$/gi, '.jpg');
                }
              }

              // ⚠️ 공격적인 변환 제거 - 원본이 존재하지 않으면 404 발생
              // _thumb, _small 등 제거하지 않음

              return url;
            };

            selectors.forEach((selectorObj, selectorIndex) => {
              const { priority, selector } = selectorObj;
              document.querySelectorAll(selector).forEach((img: Element) => {
                totalImgTags++;
                const imgElement = img as HTMLImageElement;

                // ✅ 리뷰 이미지인지 확인 (선택자 및 부모 요소 기반 - URL은 나중에 확인)
                const isReviewImageBySelector =
                  selector.includes('review') ||
                  selector.includes('Review') ||
                  selector.includes('photo') ||
                  selector.includes('Photo') ||
                  selector.includes('후기') ||
                  selector.includes('리뷰') ||
                  selector.includes('동영상') ||
                  selector.includes('Video') ||
                  selector.includes('video') ||
                  // 부모 요소 확인
                  (() => {
                    let parent = imgElement.parentElement;
                    let depth = 0;
                    while (parent && depth < 5) {
                      const className = parent.className?.toLowerCase() || '';
                      const id = parent.id?.toLowerCase() || '';
                      if (className.includes('review') || className.includes('photo') ||
                        className.includes('후기') || className.includes('리뷰') ||
                        className.includes('동영상') || className.includes('video') ||
                        id.includes('review') || id.includes('photo') || id.includes('video')) {
                        return true;
                      }
                      parent = parent.parentElement;
                      depth++;
                    }
                    return false;
                  })();

                const isDetailImage =
                  selector.includes('detail') ||
                  selector.includes('Detail') ||
                  selector.includes('description') ||
                  selector.includes('Description') ||
                  selector.includes('content') ||
                  selector.includes('Content') ||
                  selector.includes('상세') ||
                  selector.includes('정보') ||
                  selector.includes('설명') ||
                  // 부모 요소 확인
                  (() => {
                    let parent = imgElement.parentElement;
                    let depth = 0;
                    while (parent && depth < 5) {
                      const className = parent.className?.toLowerCase() || '';
                      const id = parent.id?.toLowerCase() || '';
                      if (className.includes('detail') || className.includes('description') ||
                        className.includes('content') || className.includes('상세') ||
                        className.includes('정보') || className.includes('설명') ||
                        id.includes('detail') || id.includes('description') || id.includes('content')) {
                        return true;
                      }
                      parent = parent.parentElement;
                      depth++;
                    }
                    return false;
                  })();

                // ✅ 여러 소스 확인 (고해상도 우선) - 더 많은 속성 체크
                const src =
                  imgElement.getAttribute('data-original') || // 원본 이미지 (Lazy Loading)
                  imgElement.getAttribute('data-src-original') || // 원본 이미지
                  imgElement.getAttribute('data-lazy-src-original') || // 원본 이미지
                  imgElement.getAttribute('data-original-src') || // 원본 이미지
                  imgElement.getAttribute('data-origin') || // 원본 이미지
                  imgElement.src || // 현재 표시 중인 이미지
                  imgElement.getAttribute('data-src') || // Lazy Loading 이미지
                  imgElement.getAttribute('data-lazy-src') || // Lazy Loading 이미지
                  imgElement.getAttribute('data-lazy') || // Lazy Loading 이미지
                  imgElement.getAttribute('data-image') || // 이미지 URL
                  imgElement.getAttribute('data-url') || // 이미지 URL
                  imgElement.getAttribute('data-img') || // 이미지 URL
                  imgElement.getAttribute('data-srcset')?.split(',').pop()?.trim()?.split(' ')[0] || // srcset에서 마지막 (가장 큰) 이미지
                  imgElement.srcset?.split(',').pop()?.trim()?.split(' ')[0] || // srcset에서 마지막 이미지
                  '';

                if (src && src.startsWith('http')) {
                  // ✅ 쿠팡 추천/광고 상품 영역 제외 (부모 요소 확인)
                  const isInRecommendSection = (() => {
                    let parent = imgElement.parentElement;
                    let depth = 0;
                    while (parent && depth < 10) {
                      const className = parent.className?.toLowerCase() || '';
                      const id = parent.id?.toLowerCase() || '';
                      // 쿠팡 추천 상품 영역 감지 (함께 보면 좋은 상품, 다른 판매자, 추천, 번들 등)
                      // + 알리익스프레스 추천 영역 감지 (More to Love, Similar items 등)
                      if (
                        className.includes('bundle') ||
                        className.includes('recommend') ||
                        className.includes('similar') ||
                        className.includes('related') ||
                        className.includes('other-seller') ||
                        className.includes('otherseller') ||
                        className.includes('sdp-bundle') ||
                        className.includes('product-card') ||
                        className.includes('productcard') ||
                        className.includes('thumbnail-list') ||
                        className.includes('thumbnaillist') ||
                        className.includes('ab-items') ||
                        // 알리익스프레스 추천 영역 (추가!)
                        className.includes('more-to-love') ||
                        className.includes('moretolove') ||
                        className.includes('recommend-platform') ||
                        className.includes('pick-for-you') ||
                        className.includes('pickforyou') ||
                        className.includes('may-like') ||
                        className.includes('maylike') ||
                        id.includes('bundle') ||
                        id.includes('recommend') ||
                        id.includes('similar') ||
                        id.includes('related') ||
                        id.includes('otherseller') ||
                        // 알리익스프레스 추천 영역 ID (추가!)
                        id.includes('moretolove') ||
                        id.includes('nav-moretolove') ||
                        id.includes('maylike') ||
                        id.includes('pickforyou')
                      ) {
                        return true;
                      }
                      parent = parent.parentElement;
                      depth++;
                    }
                    return false;
                  })();

                  if (isInRecommendSection) {
                    filteredByUI++;
                    return;
                  }

                  // UI 요소 필터링 (정확하게)
                  const lowerSrc = src.toLowerCase();
                  const isUIElement =
                    lowerSrc.includes('/icon/') ||
                    lowerSrc.includes('/logo/') ||
                    lowerSrc.includes('logo_') ||
                    lowerSrc.includes('_logo') ||
                    lowerSrc.includes('main_logo') ||
                    lowerSrc.includes('/button/') ||
                    lowerSrc.includes('/ad/') ||
                    lowerSrc.includes('/banner/') ||
                    lowerSrc.endsWith('icon.png') ||
                    lowerSrc.endsWith('logo.png') ||
                    lowerSrc.includes('favicon') ||
                    lowerSrc.includes('sprite') ||
                    lowerSrc.includes('blank.gif') ||
                    lowerSrc.includes('spacer.gif') ||
                    lowerSrc.includes('transparent.gif') ||
                    lowerSrc.includes('loading.gif') ||
                    lowerSrc.includes('loading.png') ||
                    lowerSrc.includes('spinner') ||
                    lowerSrc.includes('banner') ||
                    lowerSrc.includes('promo') ||
                    lowerSrc.includes('ad_') ||
                    lowerSrc.includes('_ad.') ||
                    lowerSrc.includes('/ads/') ||
                    lowerSrc.includes('npay') ||
                    lowerSrc.includes('naver_pay') ||
                    lowerSrc.includes('naverpay') ||
                    lowerSrc.includes('point_') ||
                    lowerSrc.includes('coupon_') ||
                    lowerSrc.includes('event_') ||
                    lowerSrc.includes('placeholder') ||
                    // ✅ 네이버 UI 요소 필터링 강화
                    lowerSrc.includes('ico_gnb') ||
                    lowerSrc.includes('sp_gnb') ||
                    lowerSrc.includes('ico_arrow') ||
                    lowerSrc.includes('ico_nav') ||
                    lowerSrc.includes('ico_menu') ||
                    lowerSrc.includes('ico_btn') ||
                    lowerSrc.includes('btn_') ||
                    lowerSrc.includes('_btn') ||
                    lowerSrc.includes('/gnb/') ||
                    lowerSrc.includes('/common/') && (lowerSrc.includes('.svg') || lowerSrc.includes('.gif')) ||
                    // 매우 작은 이미지 (아이콘 크기)
                    lowerSrc.includes('_16x16') ||
                    lowerSrc.includes('_20x20') ||
                    lowerSrc.includes('_24x24') ||
                    lowerSrc.includes('_32x32') ||
                    lowerSrc.includes('_40x40') ||
                    lowerSrc.includes('_42x') ||
                    // ✅ 로고 이미지 추가 필터링
                    /logo.*\.(png|jpg|jpeg|svg|gif)/i.test(lowerSrc);

                  if (isUIElement) {
                    filteredByUI++;
                    return;
                  }

                  // ✅ 크기 필터링 완화 (더 많은 이미지 수집을 위해 필터링 완화)
                  const lowerUrl = src.toLowerCase();
                  // 매우 작은 썸네일만 제외 (40x40, 50x50 등)
                  if ((lowerUrl.includes('_40x40') || lowerUrl.includes('_50x50')) &&
                    !lowerUrl.includes('product') && !lowerUrl.includes('review') && !lowerUrl.includes('detail')) {
                    filteredBySize++;
                    return;
                  }

                  // ✅ 원본 이미지 URL로 변환
                  const originalSrc = getOriginalImageUrl(src);

                  // ✅ 중복 체크: 고품질 이미지 중복 제거 (개선된 버전)
                  // 1. 쿼리 파라미터 제거
                  const normalizedUrl = originalSrc
                    .replace(/[?&](type|size|w|h|quality|q|resize)=[^&]*/gi, '') // 크기/품질 파라미터 제거
                    .replace(/\?$/, '') // 빈 쿼리 제거
                    .replace(/&$/, ''); // 빈 앰퍼샌드 제거

                  // ✅ 중복 체크 완화: 정확히 같은 URL만 중복으로 처리
                  // 브랜드 스토어에서 더 많은 이미지를 수집하기 위해 중복 체크 완화
                  if (seenUrls.has(normalizedUrl)) {
                    return; // 정확히 같은 URL만 중복 제외
                  }

                  // 새 URL 저장
                  seenUrls.add(normalizedUrl);

                  if (!originalSrc.match(/\.(jpg|jpeg|png|gif|webp)/i)) {
                    console.log(`  [확장자 제외] ${originalSrc.substring(0, 80)}...`);
                    return;
                  }

                  // ✅ URL 기반 리뷰 이미지 감지 (checkout.phinf, shopnbuyer는 리뷰 이미지)
                  const lowerSrcForReview = originalSrc.toLowerCase();
                  const isReviewImageByUrl =
                    lowerSrcForReview.includes('checkout.phinf') ||
                    lowerSrcForReview.includes('checkout-phinf') ||
                    lowerSrcForReview.includes('shopnbuyer') ||
                    lowerSrcForReview.includes('/review/') ||
                    lowerSrcForReview.includes('photo_review') ||
                    lowerSrcForReview.includes('review_photo');

                  // 최종 리뷰 이미지 판단 (선택자 기반 + URL 기반)
                  const isReviewImage = isReviewImageBySelector || isReviewImageByUrl;

                  // ✅ 우선순위별로 분리 저장 (중복 체크는 이미 위에서 처리)
                  if (isReviewImage || priority === 'review') {
                    // 리뷰 포토 (최우선)
                    reviewImages.push(originalSrc);
                  } else if (isDetailImage || priority === 'detail') {
                    // 상세 정보 이미지
                    detailImages.push(originalSrc);
                  } else if (priority === 'product') {
                    // 제품 이미지
                    productImages.push(originalSrc);
                  } else {
                    // 기타 이미지 (폴백)
                    images.push(originalSrc);
                  }
                }
              });
            });

            // ✅ OG 이미지도 추가 (제품 이미지로)
            const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content');
            if (ogImage) {
              const originalOgImage = getOriginalImageUrl(ogImage);
              const normalizedOgUrl = originalOgImage
                .replace(/[?&](type|size|w|h|quality)=[^&]*/gi, '')
                .replace(/\?$/, '')
                .replace(/&$/, '');

              if (!seenUrls.has(normalizedOgUrl)) {
                productImages.push(originalOgImage);
                seenUrls.add(normalizedOgUrl);
              }
            }

            // [2026-06-12 정책 확정] 배치 우선순위: 추가이미지(제품 사진) 전체
            // → 리뷰 포토(부족분 채움, 저작권 감수 정책). 상세페이지 이미지는
            // 본문 내용과 무관해 배치 금지 — finalImages에서 제외.
            const finalImages = [
              ...productImages,              // 📦 제품 이미지 전체 (추가이미지 우선)
              ...reviewImages,               // 🔥 리뷰 포토 (제품 이미지 부족 시 채움)
              ...images                      // 기타 이미지
            ];

            // ✅ 제목 추출 (네이버 브랜드 스토어 특화)
            let title = '';

            // 네이버 브랜드 스토어 제품명 선택자 (우선순위 순)
            const titleSelectors = [
              // ✅ [2026-01-30] brand.naver.com 전용 셀렉터 (사용자 제공)
              '.DCVBehA8ZB', // 제품명: [에버조이] 건식 좌훈 족욕기 (JOY-010)
              '.vqznXAI2JL h3', // 제품명 컨테이너

              'meta[property="og:title"]',
              '[class*="product"][class*="name"]',
              '[class*="product"][class*="title"]',
              '[class*="ProductName"]',
              '[class*="productName"]',
              'h1[class*="product"]',
              'h2[class*="product"]',
              '.prod-buy-header__title',
              '#productTitle',
              '.product-title',
              'h1',
              'title'
            ];

            for (const selector of titleSelectors) {
              const el = document.querySelector(selector);
              if (el) {
                if (selector.startsWith('meta')) {
                  title = el.getAttribute('content')?.trim() || '';
                } else {
                  title = el.textContent?.trim() || '';
                }

                // 제목이 유효한지 확인 (너무 짧거나 의미없는 텍스트 제외)
                if (title && title.length > 5 && !title.includes('네이버') && !title.includes('NAVER')) {
                  // 브랜드명 제거 (끝에 : 브랜드명 형식)
                  if (title.includes(' : ')) {
                    title = title.split(' : ')[0].trim();
                  }
                  break;
                }
              }
            }

            if (!title) {
              title = document.querySelector('title')?.textContent?.trim() || '';
            }

            // 상세 통계 로그
            console.log(`[이미지 수집 통계]`);
            console.log(`  - 전체 img 태그: ${totalImgTags}개`);
            console.log(`  - UI 요소 제외: ${filteredByUI}개`);
            console.log(`  - 크기 제외: ${filteredBySize}개`);
            console.log(`  - 리뷰 포토: ${reviewImages.length}개 ⭐`);
            console.log(`  - 상세 정보: ${detailImages.length}개`);
            console.log(`  - 제품 이미지: ${productImages.length}개`);
            console.log(`  - 기타 이미지: ${images.length}개`);
            console.log(`  - 최종 수집: ${finalImages.length}개`);
            console.log(`  - 제품명: ${title}`);

            // ✅ 브랜드 스토어 디버그: img 태그 샘플 출력
            if (isBrandStore && totalImgTags > 0 && finalImages.length === 0) {
              console.log(`[브랜드 스토어 디버그] ⚠️ 이미지가 추출되지 않았습니다. 샘플 img 태그 확인 중...`);
              const sampleImgs = Array.from(document.querySelectorAll('img')).slice(0, 5);
              sampleImgs.forEach((img, idx) => {
                const src = (img as HTMLImageElement).src || '';
                const dataSrc = img.getAttribute('data-src') || '';
                const className = img.className || '';
                console.log(`  [${idx + 1}] src: ${src.substring(0, 80)}...`);
                console.log(`      data-src: ${dataSrc.substring(0, 80) || '없음'}...`);
                console.log(`      class: ${className.substring(0, 50)}...`);
              });
            }

            // 수집된 이미지 URL 일부 출력 (디버깅용)
            if (finalImages.length > 0) {
              console.log(`[수집된 이미지 샘플]`);
              finalImages.slice(0, 10).forEach((img, idx) => {
                const type = idx === 0 ? '🎯대표' :
                  idx <= reviewImages.length ? '🔥리뷰' :
                    idx <= reviewImages.length + detailImages.length ? '📝상세' :
                      '📦제품';
                console.log(`  ${idx + 1}. [${type}] ${img.substring(0, 80)}...`);
              });
            }

            // ✅ [2026-01-30] 스펙 추출
            let spec = '';
            const specSelectors = [
              // ✅ [2026-01-30] brand.naver.com 전용 셀렉터 (사용자 제공)
              '.RCLS1uAn0a', // 상품정보 테이블
              '.m_PTftTaj7 table', // 상품정보 컨테이너

              '.I4JHe9c6G5', '.TVoJw6oCtc', // 배송/딜 정보
              '.product-spec', '.spec-table', '[class*="spec"]',
              '.detail-info table', '.product-detail-info',
              '[class*="specification"]', '.product-info-table',
              '.product-attribute', '[class*="attribute"]'
            ];
            for (const selector of specSelectors) {
              const specEl = document.querySelector(selector);
              if (specEl) {
                spec = specEl.textContent?.trim().substring(0, 500) || '';
                if (spec.length > 20) {
                  console.log(`[스펙 추출] ✅ ${selector}에서 ${spec.length}자 추출`);
                  break;
                }
              }
            }

            // ✅ [2026-01-30] 가격 추출
            let price = '';
            const priceSelectors = [
              // 구조화 가격을 UI 숫자/적립금보다 먼저 사용
              'meta[property="og:price:amount"]', 'meta[property="product:price:amount"]',
              // ✅ [2026-01-30] brand.naver.com 전용 셀렉터 (사용자 제공)
              '.e1DMQNBPJ_', // 가격 숫자 (129,000)
              '.Xu9MEKUuIo span.e1DMQNBPJ_', // 할인가 컨테이너 내 가격
              '.VaZJPclpdJ .e1DMQNBPJ_', // 원래 가격
              '.product-price', '.price-value', '[class*="price"]',
              '.sale-price', '.selling-price', '[class*="sellingPrice"]'
            ];
            for (const selector of priceSelectors) {
              const priceEl = document.querySelector(selector);
              if (priceEl) {
                if (selector.startsWith('meta')) {
                  price = priceEl.getAttribute('content') || '';
                } else {
                  price = priceEl.textContent?.trim() || '';
                }
                // 가격 형식 정규화
                const priceMatch = price.match(/[\d,]+/);
                if (priceMatch && parseInt(priceMatch[0].replace(/,/g, '')) > 0) {
                  price = priceMatch[0] + '원';
                  console.log(`[가격 추출] ✅ ${price}`);
                  break;
                }
              }
            }

            // ✅ [2026-01-30] 리뷰 텍스트 추출 (최대 5개)
            const reviewTexts: string[] = [];
            const reviewSelectors = [
              // ✅ [2026-01-30] brand.naver.com 전용 셀렉터 (사용자 제공)
              '.vhlVUsCtw3 .K0kwJOXP06', // 리뷰 텍스트 컨테이너
              '.V5XROudBPi .K0kwJOXP06', // 리뷰 아이템 내 텍스트
              '.XnpoHCCmiR .K0kwJOXP06', // 리뷰 내용 영역
              '.review-content', '.review-text', '[class*="review"] p',
              '.review-body', '.user-review', '[class*="reviewContent"]',
              '.photo-review-text', '.review-description'
            ];
            for (const selector of reviewSelectors) {
              const reviewEls = document.querySelectorAll(selector);
              reviewEls.forEach((el, idx) => {
                if (reviewTexts.length < 5) {
                  const text = el.textContent?.trim();
                  if (text && text.length >= 8 && text.length < 500) {
                    reviewTexts.push(text);
                  }
                }
              });
              if (reviewTexts.length >= 3) break;
            }
            if (reviewTexts.length > 0) {
              console.log(`[리뷰 추출] ✅ ${reviewTexts.length}개 리뷰 텍스트 추출`);
            }

            return {
              images: finalImages,
              title,
              spec,
              price,
              reviewTexts,
              reviewImageUrls: reviewImages, // 리뷰 이미지 별도 반환
              stats: {
                totalImgTags,
                filteredByUI,
                filteredBySize,
                reviewImages: reviewImages.length,
                detailImages: detailImages.length,
                productImages: productImages.length,
                collected: finalImages.length
              }
            };
          }, isNaverBrand);

          // TLS/JSON-LD is the trusted identity/price source. DOM rendering is
          // used to add images/reviews/specs, never to replace a structured
          // 159,000원 price with an unrelated 300원 point/reward number.
          puppeteerExtractedData = {
            ...structuredSnapshot,
            ...domExtractedData,
            images: [...new Set([
              ...(domExtractedData.images || []),
              ...(structuredSnapshot.images || []),
            ])],
            title: structuredSnapshot.title || domExtractedData.title,
            spec: domExtractedData.spec || structuredSnapshot.spec,
            price: structuredSnapshot.price || domExtractedData.price,
            reviewTexts: selectDecisionUsefulReviewTexts([
              ...(structuredSnapshot.reviewTexts || []),
              ...(domExtractedData.reviewTexts || []),
            ], 12),
            reviewImageUrls: [...new Set([
              ...(domExtractedData.reviewImageUrls || []),
              ...(structuredSnapshot.reviewImageUrls || []),
            ])],
          };

          // ✅ 디버그: 추출 결과 확인
          if (puppeteerExtractedData && puppeteerExtractedData.stats) {
            const stats = puppeteerExtractedData.stats;
            console.log(`[쇼핑몰 크롤링] 📊 추출 통계: 전체 img 태그 ${stats.totalImgTags}개, UI 제외 ${stats.filteredByUI}개, 크기 제외 ${stats.filteredBySize}개`);
            console.log(`[쇼핑몰 크롤링] 📊 카테고리별: 리뷰 ${stats.reviewImages || 0}개, 상세 ${stats.detailImages || 0}개, 제품 ${stats.productImages || 0}개, 기타 ${stats.collected - (stats.reviewImages || 0) - (stats.detailImages || 0) - (stats.productImages || 0)}개`);
          }
        } else {
          console.log(`[쇼핑몰 크롤링] ⏭️ 이미지 추출 건너뛰기 (텍스트만 추출)`);
        }

        // Generic stores frequently render reviews as Cafe24 article links or
        // modern data-review cards. Collect them independently from images so
        // text-only and image-enabled flows use the same evidence.
        try {
          const genericReviewCandidates = await page.evaluate(collectGenericReviewTextCandidates);
          puppeteerExtractedData.reviewTexts = selectDecisionUsefulReviewTexts([
            ...(puppeteerExtractedData.reviewTexts || []),
            ...genericReviewCandidates,
          ], 12);

          // Review-mode product pages get a bounded recency sample. Sampling
          // three pages avoids a 296-page crawl while surfacing installation,
          // noise and longer-term usage evidence that the latest five reviews
          // may not contain.
          if (forceProductPage && puppeteerExtractedData.reviewTexts.length < 8) {
            const lastReviewPage = await page.evaluate(() => {
              const lastHref = document.querySelector('.xans-product-reviewpaging a.last, .xans-product-reviewpaging a[href*="page_4="]:last-of-type')?.getAttribute('href') || '';
              return Number(lastHref.match(/[?&]page_4=(\d+)/)?.[1] || 1);
            });
            const sampleUrls = buildReviewSamplingPageUrls(finalUrl, lastReviewPage);
            for (const sampleUrl of sampleUrls) {
              try {
                await page.goto(sampleUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 });
                await new Promise(resolve => setTimeout(resolve, 800));
                const sampledCandidates = await page.evaluate(collectGenericReviewTextCandidates);
                puppeteerExtractedData.reviewTexts = selectDecisionUsefulReviewTexts([
                  ...(puppeteerExtractedData.reviewTexts || []),
                  ...sampledCandidates,
                ], 12);
                if (puppeteerExtractedData.reviewTexts.length >= 8) break;
              } catch (sampleError) {
                console.warn(`[리뷰 추출] ⚠️ 후기 표본 페이지 수집 실패: ${(sampleError as Error).message}`);
              }
            }
          }
          if (puppeteerExtractedData.reviewTexts.length > 0) {
            console.log(`[리뷰 추출] ✅ 의사결정형 구매후기 ${puppeteerExtractedData.reviewTexts.length}개 선별`);
          }
        } catch (reviewError) {
          console.warn(`[리뷰 추출] ⚠️ 일반 쇼핑몰 후기 DOM 수집 실패: ${(reviewError as Error).message}`);
        }

        // ✅ 제품 설명 추출 (항상 추출)
        let productDescription = '';
        if (true) { // 항상 제품 설명 추출
          console.log(`[쇼핑몰 크롤링] 📝 제품 설명 추출 중...`);
          html = await page.content();
          const cheerio = await import('cheerio');
          const $ = cheerio.load(html);

          // 브랜드 스토어 제품 설명 추출
          if (url.includes('brand.naver.com')) {
            const brandDescriptionSelectors = [
              '.product_detail',
              '.productDetail',
              '.product-detail-info',
              '.product-description-area',
              '.product-info-area',
              '.product-content',
              '[class*="product"] [class*="detail"]',
              '[class*="product"] [class*="description"]',
              '.detail_info',
              '.detail_content',
              '.detail-view',
              '.detail-area',
              '.product-info',
              '.product_info',
              '#INTRODUCE',
              '#content',
              '.content',
              'article',
            ];

            const descriptionParts: string[] = [];

            for (const selector of brandDescriptionSelectors) {
              const elements = $(selector);
              if (elements.length > 0) {
                elements.each((_, el) => {
                  const text = $(el).text().trim();

                  // 오류 메시지 필터링
                  const isErrorMessage =
                    text.includes('시스템 오류') ||
                    text.includes('시스템오류') ||
                    text.includes('접속이 불가') ||
                    text.includes('서비스 점검') ||
                    text.includes('현재 서비스') ||
                    text.includes('네이버 시스템 오류') ||
                    text.includes('바디프랜드 시스템 오류') ||
                    text.length < 50;

                  if (!isErrorMessage && text && text.length >= 50) {
                    if (!descriptionParts.some(part => part.includes(text) || text.includes(part))) {
                      descriptionParts.push(text);
                    }
                  }
                });

                if (descriptionParts.join('').length > 500) {
                  break;
                }
              }
            }

            // 메타 설명 추가
            const metaDescription = $('meta[property="og:description"]').attr('content')?.trim() ||
              $('meta[name="description"]').attr('content')?.trim();
            if (metaDescription && metaDescription.length > 20 &&
              !metaDescription.includes('시스템 오류') &&
              !metaDescription.includes('바디프랜드 시스템 오류')) {
              descriptionParts.unshift(metaDescription);
            }

            productDescription = descriptionParts.join('\n\n').substring(0, 3000);

            if (productDescription.length > 0) {
              console.log(`[쇼핑몰 크롤링] 📝 제품 설명 추출 완료: ${productDescription.length}자`);
            }
          } else {
            const metaDescription = $('meta[property="og:description"]').attr('content')?.trim()
              || $('meta[name="description"]').attr('content')?.trim()
              || '';
            const jsonLdDescription = extractJsonLdFromHtml(html)?.description?.trim() || '';
            productDescription = [jsonLdDescription, metaDescription]
              .filter(Boolean)
              .filter((value, index, values) => values.indexOf(value) === index)
              .join('\n\n')
              .substring(0, 3000);
          }
        }

        await browser.close().catch(() => undefined);

        // ✅ imagesOnly === false이면 텍스트만 반환
        if (options.imagesOnly === false) {
          console.log(`[쇼핑몰 크롤링] ✅ 텍스트 추출 성공: 제목="${puppeteerExtractedData.title}", 설명=${productDescription?.length || 0}자`);
          return {
            images: [], // 이미지는 반환하지 않음
            title: puppeteerExtractedData.title,
            description: productDescription || undefined,
            spec: puppeteerExtractedData.spec || undefined,
            price: puppeteerExtractedData.price || undefined,
            reviews: puppeteerExtractedData.reviewTexts || [],
            reviewImages: puppeteerExtractedData.reviewImageUrls || [],
            resolvedUrl: finalUrl,
          };
        }

        // ✅ imagesOnly === true이면 이미지와 텍스트 모두 반환
        console.log(`[쇼핑몰 크롤링] ✅ Puppeteer로 ${puppeteerExtractedData.images.length}개 이미지 수집 완료`);
        if (puppeteerExtractedData.stats) {
          const stats = puppeteerExtractedData.stats;
          console.log(`[쇼핑몰 크롤링] 📊 통계: 전체 ${stats.totalImgTags}개 → UI 제외 ${stats.filteredByUI}개 → 크기 제외 ${stats.filteredBySize}개`);
          console.log(`[쇼핑몰 크롤링] 🔥 리뷰 포토: ${stats.reviewImages || 0}개 | 📝 상세: ${stats.detailImages || 0}개 | 📦 제품: ${stats.productImages || 0}개`);
          console.log(`[쇼핑몰 크롤링] ✅ 최종 수집: ${stats.collected}개 (리뷰 포토 우선 정렬)`);
        }

        // ✅ 스마트스토어: HTML에 실제 제품 정보가 있는지 확인 (더 엄격하게)
        if (isSmartStore) {
          const hasProductInfo =
            html.includes('se-main-container') ||
            html.includes('_2-I30XS1lA') ||
            html.includes('product-detail') ||
            html.includes('INTRODUCE') ||
            html.includes('prod-buy-header') ||
            html.includes('smartstore');

          const hasErrorPage =
            html.includes('에러페이지') ||
            html.includes('시스템오류') ||
            html.includes('시스템 오류') ||
            html.includes('접속이 불가') ||
            html.includes('서비스 점검');

          if (hasErrorPage) {
            console.error(`[스마트스토어] ❌ 오류 페이지 감지! 봇으로 감지되었을 가능성이 높습니다.`);
            console.log(`[스마트스토어] HTML 샘플 (처음 500자):`, html.substring(0, 500));

            // ✅ 브라우저 닫고 에러 던지기
            await browser.close().catch(() => undefined);
            throw new Error('네이버 스마트스토어가 봇 접근을 차단했습니다. 잠시 후 다시 시도해주세요.');
          } else if (!hasProductInfo) {
            console.warn(`[스마트스토어] ⚠️ 제품 정보가 HTML에 없습니다.`);
            console.log(`[스마트스토어] HTML 샘플 (처음 500자):`, html.substring(0, 500));
          } else {
            console.log(`[스마트스토어] ✅ 제품 정보 확인됨`);
          }
        }

        await browser.close().catch(() => undefined);
        console.log(`[쇼핑몰 크롤링] 브라우저 닫음. HTML 파싱 시작...`);
      } catch (puppeteerError) {
        console.warn(`[쇼핑몰 크롤링] Puppeteer 실패, 일반 크롤링으로 폴백: ${(puppeteerError as Error).message}`);

        // 일반 크롤링으로 폴백
        const fetchImpl = await ensureFetch();
        const response = await fetchImpl(url, {
          redirect: 'follow',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        html = await response.text();
        finalUrl = response.url || url;
      }
    } else {
      // 일반 크롤링
      const fetchImpl = await ensureFetch();
      const response = await fetchImpl(url, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      html = await response.text();
      finalUrl = response.url || url;
    }

    // cheerio로 HTML 파싱
    const cheerio = await import('cheerio');
    const $ = cheerio.load(html);

    // 제목 추출
    const title =
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('.prod-buy-header__title').text().trim() ||
      $('#productTitle').text().trim() ||
      $('.product-title').text().trim() ||
      $('h1').first().text().trim() ||
      $('title').text().trim();

    // ✅ 제품 설명 추출 (스마트스토어 전용) - imagesOnly 옵션이면 스킵
    let productDescription = '';

    // 스마트스토어 감지
    if (options.imagesOnly && url.includes('smartstore.naver.com')) {
      console.log('[스마트스토어] 🖼️ 이미지만 수집 모드 - 텍스트 추출 스킵');
    } else if (!options.imagesOnly && url.includes('smartstore.naver.com')) {
      console.log('[스마트스토어] 📝 제품 설명 추출 시작 (이미지는 스킵)...');

      // ✅ 스마트스토어 제품 설명 선택자 (우선순위별)
      const descriptionSelectors = [
        // 1순위: 상품 상세 정보 (스마트에디터)
        '.se-main-container .se-component-content', // 스마트에디터 실제 콘텐츠
        '.se-section-text', // 스마트에디터 텍스트 섹션
        '._2-I30XS1lA', // 스마트스토어 상세 설명 (2024년 구조)
        '.product-detail__content', // 제품 상세 콘텐츠

        // 2순위: 제품 정보
        '.prod-buy-header__title-container', // 제품 헤더
        '.product-info__text', // 제품 정보 텍스트
        '.product_info_area', // 제품 정보 영역

        // 3순위: 일반 상세 정보
        '#INTRODUCE', // 상품 소개
        '#content', // 일반 콘텐츠
        '.detail_content', // 상세 내용
      ];

      const descriptionParts: string[] = [];
      let foundValidContent = false;

      for (const selector of descriptionSelectors) {
        const elements = $(selector);
        if (elements.length > 0) {
          console.log(`[스마트스토어] "${selector}" 발견: ${elements.length}개`);

          elements.each((_, el) => {
            const text = $(el).text().trim();

            // ✅ 오류 메시지나 시스템 메시지 필터링
            const isErrorMessage =
              text.includes('시스템 오류') ||
              text.includes('접속이 불가') ||
              text.includes('서비스 점검') ||
              text.includes('현재 서비스') ||
              text.includes('이전 페이지로') ||
              text.includes('새로고침') ||
              text.includes('고객센터에 문의') ||
              text.length < 50; // 너무 짧은 텍스트 제외

            if (!isErrorMessage && text && text.length >= 50) {
              // 중복 제거
              if (!descriptionParts.some(part => part.includes(text) || text.includes(part))) {
                descriptionParts.push(text);
                foundValidContent = true;
                console.log(`[스마트스토어] 유효한 텍스트 추출: ${text.substring(0, 100)}...`);
              }
            }
          });

          // 충분한 콘텐츠를 찾았으면 중단
          if (foundValidContent && descriptionParts.join('').length > 500) {
            break;
          }
        }
      }

      // 메타 설명도 추가 (오류 메시지가 아닌 경우만)
      const metaDescription = $('meta[property="og:description"]').attr('content')?.trim() ||
        $('meta[name="description"]').attr('content')?.trim();
      if (metaDescription && metaDescription.length > 20 &&
        !metaDescription.includes('시스템 오류') &&
        !metaDescription.includes('접속이 불가')) {
        descriptionParts.unshift(metaDescription); // 메타 설명을 맨 앞에
      }

      // 합치기 (최대 3000자)
      productDescription = descriptionParts.join('\n\n').substring(0, 3000);

      console.log(`[스마트스토어] 제품 설명 추출 완료: ${productDescription.length}자`);
      console.log(`[스마트스토어] 설명 미리보기: ${productDescription.substring(0, 300)}...`);

      // ✅ 유효한 콘텐츠가 없으면 경고
      if (productDescription.length < 100) {
        console.warn('[스마트스토어] ⚠️ 제품 설명이 너무 짧거나 없습니다. HTML 구조를 확인하세요.');
        console.log('[스마트스토어] HTML 샘플:', html.substring(0, 1000));
      }
    }

    // ✅ 브랜드 스토어 & 브랜드 커넥트 제품 설명 추출 (imagesOnly 옵션이면 스킵)
    if (!options.imagesOnly && (url.includes('brand.naver.com') || url.includes('brandconnect.naver.com')) && !productDescription) {
      const storeType = url.includes('brandconnect.naver.com') ? '브랜드 커넥트' : '브랜드 스토어';
      console.log(`[${storeType}] 📝 제품 설명 추출 시작...`);

      // ✅ 오류 페이지 감지
      const hasErrorPage =
        html.includes('시스템 오류') ||
        html.includes('시스템오류') ||
        html.includes('네이버 시스템 오류') ||
        html.includes('바디프랜드 시스템 오류') ||
        html.includes('접속이 불가') ||
        html.includes('서비스 점검') ||
        html.includes('현재 서비스 접속이 불가합니다');

      if (hasErrorPage) {
        console.warn(`[${storeType}] ⚠️ 오류 페이지 감지! 제품 설명 추출을 건너뜁니다.`);
        console.log(`[${storeType}] HTML 샘플 (처음 500자):`, html.substring(0, 500));
      } else {
        // ✅ 브랜드 스토어 & 브랜드 커넥트 제품 설명 선택자 (우선순위별)
        const brandDescriptionSelectors = [
          // 1순위: 제품 상세 정보
          '.product_detail',
          '.productDetail',
          '.product-detail-info',
          '.product-description-area',
          '.product-info-area',
          '.product-content',
          '[class*="product"] [class*="detail"]',
          '[class*="product"] [class*="description"]',

          // 2순위: 상세 설명 영역
          '.detail_info',
          '.detail_content',
          '.detail-view',
          '.detail-area',

          // 3순위: 제품 정보
          '.product-info',
          '.product_info',
          '.prod-info',
          '.prod_info',

          // 4순위: 일반 콘텐츠
          '#INTRODUCE',
          '#content',
          '.content',
          'article',
        ];

        const descriptionParts: string[] = [];
        let foundValidContent = false;

        for (const selector of brandDescriptionSelectors) {
          const elements = $(selector);
          if (elements.length > 0) {
            console.log(`[${storeType}] "${selector}" 발견: ${elements.length}개`);

            elements.each((_, el) => {
              const text = $(el).text().trim();

              // ✅ 오류 메시지나 시스템 메시지 필터링
              const isErrorMessage =
                text.includes('시스템 오류') ||
                text.includes('시스템오류') ||
                text.includes('접속이 불가') ||
                text.includes('서비스 점검') ||
                text.includes('현재 서비스') ||
                text.includes('이전 페이지로') ||
                text.includes('새로고침') ||
                text.includes('고객센터에 문의') ||
                text.includes('네이버 시스템 오류') ||
                text.includes('바디프랜드 시스템 오류') ||
                text.length < 50; // 너무 짧은 텍스트 제외

              if (!isErrorMessage && text && text.length >= 50) {
                // 중복 제거
                if (!descriptionParts.some(part => part.includes(text) || text.includes(part))) {
                  descriptionParts.push(text);
                  foundValidContent = true;
                  console.log(`[${storeType}] 유효한 텍스트 추출: ${text.substring(0, 100)}...`);
                }
              }
            });

            // 충분한 콘텐츠를 찾았으면 중단
            if (foundValidContent && descriptionParts.join('').length > 500) {
              break;
            }
          }
        }

        // 메타 설명도 추가 (오류 메시지가 아닌 경우만)
        const metaDescription = $('meta[property="og:description"]').attr('content')?.trim() ||
          $('meta[name="description"]').attr('content')?.trim();
        if (metaDescription && metaDescription.length > 20 &&
          !metaDescription.includes('시스템 오류') &&
          !metaDescription.includes('접속이 불가') &&
          !metaDescription.includes('바디프랜드 시스템 오류')) {
          descriptionParts.unshift(metaDescription); // 메타 설명을 맨 앞에
        }

        // 합치기 (최대 3000자)
        productDescription = descriptionParts.join('\n\n').substring(0, 3000);

        console.log(`[${storeType}] 제품 설명 추출 완료: ${productDescription.length}자`);
        if (productDescription.length > 0) {
          console.log(`[${storeType}] 설명 미리보기: ${productDescription.substring(0, 300)}...`);
        }

        // ✅ 유효한 콘텐츠가 없으면 경고
        if (productDescription.length < 100) {
          console.warn(`[${storeType}] ⚠️ 제품 설명이 너무 짧거나 없습니다. HTML 구조를 확인하세요.`);
          console.log(`[${storeType}] HTML 샘플:`, html.substring(0, 1000));
        }
      }
    }

    // ✅ 이미지 배열 초기화 (HTML 파싱 전에 선언)
    const images: string[] = [];
    const seenUrls = new Set<string>();

    // ✅ Puppeteer로 추출한 이미지가 있으면 먼저 추가
    const puppeteerImages: string[] = [];
    if (options.imagesOnly !== false) {
      // extractedData는 Puppeteer 블록 안에서만 접근 가능하므로, 여기서는 빈 배열로 시작
      // HTML 파싱 후에 Puppeteer 이미지와 합칠 예정
      console.log(`[쇼핑몰 크롤링] HTML에서 이미지 추출 시작 (Puppeteer 이미지는 나중에 합침)...`);
    }

    // ✅ 브랜드 스토어: 네이버 쇼핑 이미지 URL 직접 찾기 (HTML에서) - 최우선 실행
    if (url.includes('brand.naver.com')) {
      console.log(`[쇼핑몰 크롤링] 🔍 브랜드 스토어 HTML에서 네이버 쇼핑 이미지 URL 직접 추출 중...`);
      console.log(`[쇼핑몰 크롤링] HTML 길이: ${html?.length || 0}자`);

      if (!html || html.length < 1000) {
        console.error(`[브랜드 스토어] ❌ HTML이 비어있거나 너무 짧습니다! (${html?.length || 0}자)`);
      } else {
        // HTML에서 shop-phinf.pstatic.net URL 직접 찾기 (더 많은 패턴 포함)
        const shopPhinfPatterns = [
          /https?:\/\/shop-phinf\.pstatic\.net[^"'\s<>)]+\.(jpg|jpeg|png|gif|webp)/gi,
          /"https?:\/\/shop-phinf\.pstatic\.net[^"]+"/gi,
          /'https?:\/\/shop-phinf\.pstatic\.net[^']+'/gi,
          /src=["']https?:\/\/shop-phinf\.pstatic\.net[^"']+["']/gi,
          /data-src=["']https?:\/\/shop-phinf\.pstatic\.net[^"']+["']/gi,
          /data-original=["']https?:\/\/shop-phinf\.pstatic\.net[^"']+["']/gi,
        ];

        const shopPhinfMatches: string[] = [];
        shopPhinfPatterns.forEach(pattern => {
          const matches = html.match(pattern);
          if (matches) {
            matches.forEach(match => {
              // 따옴표와 속성명 제거
              const url = match.replace(/^["']|["']$/g, '').replace(/^(src|data-src|data-original)=["']/, '').replace(/["']$/, '');
              if (url && url.includes('shop-phinf.pstatic.net')) {
                shopPhinfMatches.push(url);
              }
            });
          }
        });

        if (shopPhinfMatches.length > 0) {
          console.log(`[브랜드 스토어] ✅ shop-phinf.pstatic.net URL ${shopPhinfMatches.length}개 발견`);
          shopPhinfMatches.forEach((matchUrl: string) => {
            // 썸네일을 원본으로 변환
            let originalUrl = matchUrl
              .replace(/[?&]type=f\d+/gi, '') // type 파라미터 제거
              .replace(/[?&]type=w\d+/gi, '')
              .replace(/[?&]type=m\d+/gi, '')
              .replace(/[?&]type=s\d+/gi, '')
              .replace(/_thumb(\.\w+)/gi, '$1') // _thumb 제거
              .replace(/_small(\.\w+)/gi, '$1') // _small 제거
              .replace(/_s(\.\w+)/gi, '$1') // _s 제거
              .replace(/_m(\.\w+)/gi, '$1') // _m 제거
              .replace(/_l(\.\w+)/gi, '$1'); // _l 제거

            // 빈 쿼리 스트링 정리
            originalUrl = originalUrl.replace(/\?$/, '').replace(/&$/, '');

            // 중복 체크 (base URL만 비교)
            const baseUrl = originalUrl.split('?')[0].split('#')[0];
            if (!seenUrls.has(baseUrl) && originalUrl.match(/\.(jpg|jpeg|png|gif|webp)/i)) {
              images.push(originalUrl);
              seenUrls.add(baseUrl);
            }
          });
          console.log(`[브랜드 스토어] ✅ shop-phinf URL에서 ${images.length}개 이미지 추가`);
        } else {
          console.warn(`[브랜드 스토어] ⚠️ shop-phinf.pstatic.net URL을 찾지 못했습니다.`);
        }

        // HTML에서 pstatic.net 이미지 URL 직접 찾기 (더 많은 패턴 포함)
        const pstaticPatterns = [
          /https?:\/\/[^"'\s<>)]*pstatic\.net[^"'\s<>)]+\.(jpg|jpeg|png|gif|webp)/gi,
          /"https?:\/\/[^"]*pstatic\.net[^"]+"/gi,
          /'https?:\/\/[^']*pstatic\.net[^']+'/gi,
          /src=["']https?:\/\/[^"']*pstatic\.net[^"']+["']/gi,
          /data-src=["']https?:\/\/[^"']*pstatic\.net[^"']+["']/gi,
          /data-original=["']https?:\/\/[^"']*pstatic\.net[^"']+["']/gi,
        ];

        const pstaticMatches: string[] = [];
        pstaticPatterns.forEach(pattern => {
          const matches = html.match(pattern);
          if (matches) {
            matches.forEach(match => {
              // 따옴표와 속성명 제거
              const url = match.replace(/^["']|["']$/g, '').replace(/^(src|data-src|data-original)=["']/, '').replace(/["']$/, '');
              if (url && url.includes('pstatic.net') && url.match(/\.(jpg|jpeg|png|gif|webp)/i)) {
                pstaticMatches.push(url);
              }
            });
          }
        });

        if (pstaticMatches.length > 0) {
          console.log(`[브랜드 스토어] ✅ pstatic.net URL ${pstaticMatches.length}개 발견`);
          pstaticMatches.forEach((matchUrl: string) => {
            let originalUrl = matchUrl
              .replace(/[?&]type=f\d+/gi, '')
              .replace(/[?&]type=w\d+/gi, '')
              .replace(/[?&]type=m\d+/gi, '')
              .replace(/[?&]type=s\d+/gi, '')
              .replace(/_thumb(\.\w+)/gi, '$1')
              .replace(/_small(\.\w+)/gi, '$1')
              .replace(/_s(\.\w+)/gi, '$1')
              .replace(/_m(\.\w+)/gi, '$1')
              .replace(/_l(\.\w+)/gi, '$1');

            // 빈 쿼리 스트링 정리
            originalUrl = originalUrl.replace(/\?$/, '').replace(/&$/, '');

            // ✅ UI 요소 제외 (강화)
            const lowerUrl = originalUrl.toLowerCase();
            const isUIElement =
              lowerUrl.includes('/icon/') ||
              lowerUrl.includes('/logo/') ||
              lowerUrl.includes('/button/') ||
              lowerUrl.includes('/ad/') ||
              lowerUrl.includes('/ads/') ||
              lowerUrl.includes('/banner/') ||
              lowerUrl.includes('/gnb/') ||
              lowerUrl.includes('/common/') ||
              lowerUrl.includes('/static/www/') ||
              lowerUrl.includes('/static/common/') ||
              lowerUrl.endsWith('logo.png') ||
              lowerUrl.endsWith('icon.png') ||
              lowerUrl.includes('favicon') ||
              lowerUrl.includes('sprite') ||
              lowerUrl.includes('loading.gif') ||
              lowerUrl.includes('loading.png') ||
              lowerUrl.includes('spinner') ||
              lowerUrl.includes('promo') ||
              lowerUrl.includes('npay') ||
              lowerUrl.includes('naverpay') ||
              lowerUrl.includes('naver_pay') ||
              lowerUrl.includes('placeholder') ||
              // 매우 작은 썸네일만 제외 (40x40, 50x50 등)
              (lowerUrl.includes('_40x40') || lowerUrl.includes('_50x50')) &&
              !lowerUrl.includes('product') && !lowerUrl.includes('review') && !lowerUrl.includes('detail');

            if (!isUIElement) {
              // ✅ 중복 체크 완화: base URL과 파일명 기반으로 비교
              const baseUrl = originalUrl.split('?')[0].split('#')[0];
              const fileName = baseUrl.split('/').pop()?.split('?')[0] || '';

              // ✅ 파일명이 다르면 다른 이미지로 간주 (더 많은 이미지 수집)
              const isDuplicate = seenUrls.has(baseUrl) ||
                (fileName && Array.from(seenUrls).some(seenBase => {
                  const seenFileName = seenBase.split('/').pop()?.split('?')[0] || '';
                  return seenFileName && seenFileName === fileName;
                }));

              if (!isDuplicate && originalUrl.match(/\.(jpg|jpeg|png|gif|webp)/i)) {
                images.push(originalUrl);
                seenUrls.add(baseUrl);
              }
            }
          });
          console.log(`[브랜드 스토어] ✅ pstatic.net URL에서 총 ${images.length}개 이미지 수집`);
        } else {
          console.warn(`[브랜드 스토어] ⚠️ pstatic.net URL을 찾지 못했습니다.`);
        }

        // 디버그: HTML 샘플 출력 (이미지가 없을 때만)
        if (images.length === 0) {
          console.log(`[브랜드 스토어] 🔍 HTML 샘플 (처음 1000자):`);
          console.log(html.substring(0, 1000));
        }
      }
    }

    // ✅ 쇼핑몰별 이미지 선택자 (제품 이미지만 추출) - 더 많은 선택자 추가
    const imageSelectors = [
      // 네이버 브랜드 스토어 (최우선) - 네이버 쇼핑 이미지 서버 URL
      'img[src*="shop-phinf.pstatic.net"]',
      'img[src*="brand.naver.com"]',
      'img[src*="pstatic.net"]',

      // 쿠팡
      '.prod-image__detail img',
      '.prod-image__item img',
      '.prod-image-container img',
      '.prod-images img',
      '#repImageContainer img',
      '.prod-image__detail-view img',
      '.prod-image__detail-viewer img',
      '.prod-image__thumbnail img',
      // 네이버 쇼핑
      '.product_img img',
      '.detail_img img',
      '.product_detail img',
      '#prdDetail img',
      '.detail_info img',
      '.img_full_box img',
      '.product-image-area img',
      '.product-image-view img',
      // 네이버 브랜드 스토어
      '.product_thumb img', // 제품 썸네일
      '.product_img img', // 제품 메인 이미지
      '.detail_img img', // 상세 이미지
      '.detail_view img', // 상세 뷰
      '.thumb_area img', // 썸네일 영역
      '.detail_area img', // 상세 영역
      '.product-detail-area img',
      '.product-detail-view img',
      '.product-gallery-area img',
      '.product-gallery-view img',
      '.product-content img',
      '[class*="product"] [class*="image"] img',
      '[class*="product"] [class*="gallery"] img',
      '[class*="product"] [class*="thumb"] img',
      '[class*="detail"] [class*="image"] img',
      // 지마켓, 옥션
      '.item_photo_view img',
      '.item_photo img',
      '.detail_img img',
      '.product-image-area img',
      // 11번가
      '.prd_img img',
      '.detail_cont img',
      '.product-image-area img',
      // 일반 쇼핑몰
      '.product-image img',
      '.product-images img',
      '.product-gallery img',
      '.product-detail img',
      '.item-image img',
      'img[itemprop="image"]',
      '.detail_images img',
      '.product-img img',
      '.thumb_img img',
      // OG 이미지 (최후의 수단)
      'meta[property="og:image"]',
    ];

    // ✅ images와 seenUrls는 이미 위에서 선언됨

    for (const selector of imageSelectors) {
      if (selector.includes('meta')) {
        // OG 이미지
        const ogImage = $(selector).attr('content');
        if (ogImage && !seenUrls.has(ogImage)) {
          images.push(ogImage);
          seenUrls.add(ogImage);
        }
      } else {
        // 일반 img 태그
        $(selector).each((_, elem) => {
          const $img = $(elem);
          let imgUrl = $img.attr('src') || $img.attr('data-src') || $img.attr('data-original');

          if (imgUrl) {
            // 썸네일을 원본으로 변환
            if (imgUrl.includes('thumb')) {
              imgUrl = imgUrl.replace(/thumb\d+/, 'original');
            }
            if (imgUrl.includes('thumbnail')) {
              imgUrl = imgUrl.replace(/thumbnail/, 'original');
            }
            if (imgUrl.includes('_thumb')) {
              imgUrl = imgUrl.replace(/_thumb/, '');
            }

            // 상대 경로를 절대 경로로 변환
            if (imgUrl.startsWith('//')) {
              imgUrl = 'https:' + imgUrl;
            } else if (imgUrl.startsWith('/')) {
              const urlObj = new URL(finalUrl);
              imgUrl = `${urlObj.protocol}//${urlObj.host}${imgUrl}`;
            } else if (!imgUrl.startsWith('http')) {
              const urlObj = new URL(finalUrl);
              imgUrl = `${urlObj.protocol}//${urlObj.host}/${imgUrl}`;
            }

            // 아이콘, 로고, 버튼, 광고 이미지 제외 (단, 네이버 쇼핑 이미지는 제외 안 함)
            const isNaverShoppingImage = imgUrl.includes('shop-phinf.pstatic.net') ||
              imgUrl.includes('pstatic.net') ||
              (url.includes('brand.naver.com') && imgUrl.includes('http'));

            if (!isNaverShoppingImage && (imgUrl.includes('icon') || imgUrl.includes('logo') || imgUrl.includes('button') || imgUrl.includes('ad') || imgUrl.includes('banner'))) {
              return;
            }

            // 네이버 쇼핑 이미지는 원본으로 변환
            if (imgUrl.includes('shop-phinf.pstatic.net') || imgUrl.includes('pstatic.net')) {
              imgUrl = imgUrl
                .replace(/[?&]type=f\d+/gi, '') // type 파라미터 제거
                .replace(/[?&]type=w\d+/gi, '')
                .replace(/[?&]type=m\d+/gi, '')
                .replace(/[?&]type=s\d+/gi, '')
                .replace(/_thumb(\.\w+)/gi, '$1')
                .replace(/_small(\.\w+)/gi, '$1')
                .replace(/_s(\.\w+)/gi, '$1');

              // 빈 쿼리 스트링 정리
              imgUrl = imgUrl.replace(/\?$/, '');
            }

            // ✅ 중복 제거 완화: base URL과 파일명 기반으로 비교 (더 많은 이미지 수집)
            const baseUrl = imgUrl.split('?')[0].split('#')[0];
            const fileName = baseUrl.split('/').pop()?.split('?')[0] || '';

            // ✅ 파일명이 다르면 다른 이미지로 간주
            const isDuplicate = seenUrls.has(baseUrl) ||
              (fileName && Array.from(seenUrls).some(seenBase => {
                const seenFileName = seenBase.split('/').pop()?.split('?')[0] || '';
                return seenFileName && seenFileName === fileName;
              }));

            if (!isDuplicate && (imgUrl.match(/\.(jpg|jpeg|png|gif|webp)/i) || isNaverShoppingImage)) {
              images.push(imgUrl);
              seenUrls.add(baseUrl);
            }
          }
        });
      }

      // ✅ 충분한 이미지를 찾았으면 중단 (더 많은 이미지 수집을 위해 40개까지 수집)
      if (images.length >= 40) break;
    }

    // ✅ Puppeteer로 추출한 이미지와 HTML에서 추출한 이미지 병합 (중복 제거 완화)
    if (options.imagesOnly !== false && puppeteerExtractedData.images && puppeteerExtractedData.images.length > 0) {
      console.log(`[쇼핑몰 크롤링] 🔄 Puppeteer 이미지 ${puppeteerExtractedData.images.length}개와 HTML 이미지 ${images.length}개 병합 중...`);

      // ✅ HTML에서 추출한 이미지의 baseUrl을 Set에 추가 (중복 체크용)
      const htmlImageBaseUrls = new Set<string>();
      images.forEach(img => {
        const baseUrl = img.split('?')[0].split('#')[0];
        htmlImageBaseUrls.add(baseUrl);
      });

      puppeteerExtractedData.images.forEach((puppeteerImg: string) => {
        // ✅ 중복 체크 완화: base URL과 파일명 기반으로 비교
        const baseUrl = puppeteerImg.split('?')[0].split('#')[0];

        // 파일명 추출 (더 정확한 중복 체크)
        const fileName = baseUrl.split('/').pop()?.split('?')[0] || '';
        const fileNameWithoutExt = fileName.replace(/\.(jpg|jpeg|png|gif|webp)$/i, '');

        // ✅ 중복 체크: baseUrl이 다르고, 파일명도 다르면 추가
        const isDuplicate = htmlImageBaseUrls.has(baseUrl) ||
          (fileNameWithoutExt && Array.from(htmlImageBaseUrls).some(htmlBase => {
            const htmlFileName = htmlBase.split('/').pop()?.split('?')[0] || '';
            const htmlFileNameWithoutExt = htmlFileName.replace(/\.(jpg|jpeg|png|gif|webp)$/i, '');
            return htmlFileNameWithoutExt && htmlFileNameWithoutExt === fileNameWithoutExt;
          }));

        if (!isDuplicate) {
          images.push(puppeteerImg);
          htmlImageBaseUrls.add(baseUrl);
          seenUrls.add(baseUrl);
        } else {
          console.log(`  [병합 중복 제외] ${puppeteerImg.substring(0, 80)}...`);
        }
      });

      console.log(`[쇼핑몰 크롤링] ✅ 병합 완료: 총 ${images.length}개 이미지 (Puppeteer: ${puppeteerExtractedData.images.length}개, HTML: ${images.length - puppeteerExtractedData.images.length}개)`);
    }

    console.log(`[쇼핑몰 크롤링] ✅ 최종 ${images.length}개 이미지 수집 완료`);

    if (images.length === 0) {
      try {
        const response = await fetch(finalUrl || url, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          },
        } as any);

        if ((response as any)?.ok) {
          const htmlText = await decodeResponseWithCharset(response as any);
          const cheerio = await import('cheerio');
          const $ = cheerio.load(htmlText || '');

          const base = finalUrl || url;
          const toAbs = (raw: string): string => {
            const s = String(raw || '').trim();
            if (!s) return '';
            try {
              return new URL(s, base).toString();
            } catch {
              return '';
            }
          };

          const candidates: string[] = [];

          const og = $('meta[property="og:image"]').attr('content') || '';
          const tw = $('meta[name="twitter:image"]').attr('content') || '';
          if (og) candidates.push(toAbs(og));
          if (tw) candidates.push(toAbs(tw));

          $('img').each((_, el) => {
            const src = $(el).attr('src') || $(el).attr('data-src') || $(el).attr('data-original') || '';
            const srcset = $(el).attr('srcset') || $(el).attr('data-srcset') || '';
            let picked = src;

            if (!picked && srcset) {
              const parts = srcset
                .split(',')
                .map((p) => p.trim())
                .filter(Boolean);
              const last = parts[parts.length - 1] || '';
              picked = last.split(/\s+/)[0] || '';
            }

            const abs = toAbs(picked);
            if (!abs) return;
            candidates.push(abs);
          });

          const uniq: string[] = [];
          const seen = new Set<string>();
          for (const c of candidates) {
            const u = String(c || '').trim();
            if (!u) continue;
            const baseUrl = u.split('?')[0].split('#')[0];
            if (seen.has(baseUrl)) continue;
            const lower = baseUrl.toLowerCase();
            const isBad =
              lower.includes('favicon') ||
              lower.includes('sprite') ||
              lower.includes('logo') ||
              lower.includes('icon') ||
              lower.includes('banner') ||
              lower.includes('ads') ||
              lower.includes('/ad/') ||
              lower.includes('loading') ||
              lower.endsWith('.svg');
            if (isBad) continue;
            if (!/\.(jpg|jpeg|png|gif|webp)(\?|#|$)/i.test(lower) && !lower.includes('pstatic.net')) continue;
            seen.add(baseUrl);
            uniq.push(u);
            if (uniq.length >= 30) break;
          }

          if (uniq.length > 0) {
            images.push(...uniq);
          }
        }
      } catch {
      }
    }

    // ✅ 100% 성공 보장: 이미지가 부족하면 네이버 이미지 검색 API로 폴백
    if (images.length < 10 && naverSearchAvailable(options.naverClientId, options.naverClientSecret)) {
      console.log(`[쇼핑몰 크롤링] ⚠️ 이미지 ${images.length}개로 부족! 네이버 이미지 검색 API로 추가 수집...`);

      // ✅ [2026-01-21 FIX] 폴백 검색어는 crawlFromAffiliateLink에서 정확한 제품명 추출
      let searchKeyword = title || puppeteerExtractedData?.title || '제품';

      // "네이버 브랜드 커넥트", "공식스토어" 등 잘못된 키워드 필터링
      const invalidKeywords = ['네이버 브랜드 커넥트', '공식스토어', 'NAVER', '브랜드스토어', '스마트스토어'];
      const isInvalidKeyword = invalidKeywords.some(kw => searchKeyword.includes(kw));

      if (isInvalidKeyword || searchKeyword === '제품' || searchKeyword.length < 3) {
        console.log(`[쇼핑몰 크롤링] ⚠️ 검색어 "${searchKeyword}" 부적절 → crawlFromAffiliateLink로 제품명 재추출 시도...`);

        try {
          const { crawlFromAffiliateLink } = await import('./crawler/productSpecCrawler.js');
          const productInfo = await crawlFromAffiliateLink(url);

          if (productInfo?.name && productInfo.name.length > 3 && !productInfo.name.includes('상품명을 불러올 수 없습니다')) {
            searchKeyword = productInfo.name;
            console.log(`[쇼핑몰 크롤링] ✅ crawlFromAffiliateLink 제품명 추출 성공: "${searchKeyword}"`);

            // 제품 이미지도 함께 추가
            if (productInfo.mainImage) {
              images.push(productInfo.mainImage);
            }
            if (productInfo.galleryImages?.length > 0) {
              images.push(...productInfo.galleryImages.slice(0, 5));
            }
          }
        } catch (crawlError) {
          console.warn(`[쇼핑몰 크롤링] crawlFromAffiliateLink 실패:`, (crawlError as Error).message);
        }
      }

      // 검색어 정제 (너무 길면 앞부분만 사용)
      if (searchKeyword.length > 50) {
        searchKeyword = searchKeyword.substring(0, 50);
      }

      try {
        const apiImages = await searchNaverImages(searchKeyword, (options.naverClientId ?? ''), (options.naverClientSecret ?? ''), 50 - images.length);
        if (apiImages.length > 0) {
          const newImages = apiImages.map(img => img.link).filter(link => link && !images.includes(link));
          images.push(...newImages);
          console.log(`[쇼핑몰 크롤링] ✅ 네이버 이미지 API로 ${newImages.length}개 추가 수집! 총 ${images.length}개`);
        }
      } catch (apiError) {
        console.warn(`[쇼핑몰 크롤링] 네이버 이미지 API 폴백 실패:`, (apiError as Error).message);
      }
    }

    // ✅ [2026-01-30] puppeteerExtractedData에서 images 추출
    if (puppeteerExtractedData?.images?.length > 0) {
      images.push(...puppeteerExtractedData.images.filter((img: string) => !images.includes(img)));
    }

    // ✅ 최종 제목 결정: Puppeteer 추출 > 기존 title
    const finalTitle = puppeteerExtractedData?.title || undefined;

    // ✅ [2026-01-30] Puppeteer 제목으로 네이버 쇼핑 API 추가 검색 (100% 크롤링 성공률 보장)
    if (finalTitle && naverSearchAvailable(options.naverClientId, options.naverClientSecret)) {
      console.log(`[쇼핑몰 크롤링] 🔍 Puppeteer 제목으로 네이버 API 추가 검색: "${finalTitle}"`);
      try {
        // 네이버 쇼핑 API 검색
        const shoppingResults = await searchNaverShopping(
          finalTitle,
          (options.naverClientId ?? ''),
          (options.naverClientSecret ?? ''),
          10
        );

        if (shoppingResults.length > 0) {
          const shoppingImages = shoppingResults.map(r => r.image).filter(Boolean);
          const newShoppingImages = shoppingImages.filter(img => !images.includes(img));
          images.push(...newShoppingImages);
          console.log(`[쇼핑몰 크롤링] ✅ 네이버 쇼핑 API로 ${newShoppingImages.length}개 이미지 추가!`);
        }

        // 네이버 이미지 API 검색 (추가 이미지 확보)
        if (images.length < 20) {
          const imageResults = await searchNaverImages(
            finalTitle,
            (options.naverClientId ?? ''),
            (options.naverClientSecret ?? ''),
            20 - images.length
          );

          if (imageResults.length > 0) {
            const apiImages = imageResults.map(r => r.link).filter(Boolean);
            const newApiImages = apiImages.filter(img => !images.includes(img));
            images.push(...newApiImages);
            console.log(`[쇼핑몰 크롤링] ✅ 네이버 이미지 API로 ${newApiImages.length}개 이미지 추가! 총 ${images.length}개`);
          }
        }
      } catch (apiError) {
        console.warn(`[쇼핑몰 크롤링] 네이버 API 추가 검색 실패:`, (apiError as Error).message);
      }
    }

    // ✅ [2026-01-30] 최종 결과 구성
    const result: CrawlResult = {
      images,
      title: finalTitle,
      description: productDescription || undefined,
      // ✅ [2026-01-30] 추가 정보
      spec: puppeteerExtractedData?.spec || undefined,
      price: puppeteerExtractedData?.price || undefined,
      reviews: puppeteerExtractedData?.reviewTexts || [],
      reviewImages: puppeteerExtractedData?.reviewImageUrls || [],
      productInfo: {
        name: finalTitle,
        price: puppeteerExtractedData?.price || undefined,
        description: productDescription || puppeteerExtractedData?.spec || undefined,
        brand: undefined,
        availability: undefined,
        canonicalUrl: url,
      },
      resolvedUrl: url,
      hasProductStructuredData,
    };

    // ✅ 추출 결과 로그
    console.log(`[쇼핑몰 크롤링] 📊 최종 결과:`);
    console.log(`  - 제품명: ${result.title || '없음'}`);
    console.log(`  - 가격: ${result.price || '없음'}`);
    console.log(`  - 스펙: ${result.spec ? result.spec.substring(0, 50) + '...' : '없음'}`);
    console.log(`  - 리뷰 텍스트: ${result.reviews?.length || 0}개`);
    console.log(`  - 리뷰 이미지: ${result.reviewImages?.length || 0}개`);
    console.log(`  - 제품 이미지: ${result.images.length}개`);

    // ✅ [2026-01-30] 에러 페이지 감지 강화 - 잘못된 제목으로 글 생성 방지
    const errorPagePatterns = [
      '에러', '오류', '접근', '차단', '점검', '불가', '삭제', '존재하지',
      '페이지를 찾을 수', '주소가 바르게', '서비스 접속', '판매종료',
      '품절', '일시품절', '판매중지', '상품이 없습니다', '잘못된 요청',
      'security', 'verification', 'error', 'denied', 'blocked', 'captcha',
      'maintenance', 'not found', '404', '500', 'Access Denied'
    ];

    const titleLower = (result.title || '').toLowerCase();
    const isErrorPage = !result.title ||
      result.title.length < 5 ||
      errorPagePatterns.some(pattern => titleLower.includes(pattern.toLowerCase()));

    result.pageQuality = {
      blocked: errorPagePatterns.some(pattern => ['security', 'verification', 'denied', 'blocked', 'captcha'].includes(pattern.toLowerCase()) && titleLower.includes(pattern.toLowerCase())),
      requiresLogin: titleLower.includes('login') || titleLower.includes('signin') || titleLower.includes('로그인'),
      isSoldOut: titleLower.includes('sold out') || titleLower.includes('품절') || titleLower.includes('판매종료'),
      isErrorPage,
      signals: isErrorPage ? ['error-page-title'] : [],
      warning: isErrorPage ? '상품 페이지가 정상 상품 화면이 아니거나 접근 제한/품절/오류 화면일 수 있습니다.' : undefined,
    };

    if (isErrorPage) {
      console.error(`[쇼핑몰 크롤링] ⚠️ 에러 페이지 감지! 제목: "${result.title}"`);

      // ✅ [2026-01-31] STEP 1: 모바일 API로 상품명 추출 + 범용 메타 폴백 시도
      let productNameForSearch = '';
      try {
        // 모바일 URL에서 상품 정보 가져오기
        const mobileApiUrl = url.includes('m.smartstore')
          ? url
          : url.replace('smartstore.naver.com', 'm.smartstore.naver.com');

        console.log('[API 폴백] 📱 모바일 API로 상품명 추출 시도...');
        const mobileResponse = await fetch(mobileApiUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
            'Accept': 'text/html,application/xhtml+xml'
          }
        });

        if (mobileResponse.ok) {
          const mobileHtml = await mobileResponse.text();

          // ✅ [2026-01-31] STEP 2-1: 모바일 HTML에서도 범용 메타 추출 시도
          const mobileMetaResult = extractUniversalMeta(mobileHtml);
          if (mobileMetaResult && mobileMetaResult.title && !mobileMetaResult.title.includes('에러')) {
            console.log(`[쇼핑몰 크롤링] ✅ 모바일 메타 폴백 성공! 제품: ${mobileMetaResult.title}`);
            return mobileMetaResult;
          }

          // OG 태그에서 상품명 추출 (API 검색용)
          const ogTitleMatch = mobileHtml.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
          if (ogTitleMatch && ogTitleMatch[1]) {
            productNameForSearch = ogTitleMatch[1].replace(/\s*[-|]\s*.*$/, '').trim();
            console.log(`[API 폴백] ✅ OG 태그에서 상품명 추출: "${productNameForSearch}"`);
          }
        }
      } catch (mobileError) {
        console.warn('[API 폴백] 모바일 API 실패:', (mobileError as Error).message);
      }

      // ✅ [2026-01-31] STEP 3: 네이버 쇼핑 API 폴백 시도 (상품명으로)
      console.log('[쇼핑몰 크롤링] 🔄 네이버 쇼핑 API로 폴백 시도...');
      const apiFallbackResult = await fallbackToNaverShoppingApi(
        url,
        options.naverClientId,
        options.naverClientSecret,
        productNameForSearch || undefined
      );

      if (apiFallbackResult && apiFallbackResult.title) {
        console.log(`[쇼핑몰 크롤링] ✅ API 폴백 성공! 제품: ${apiFallbackResult.title}`);
        return apiFallbackResult;
      }

      // ✅ [2026-01-31] 사용자 요청: 더미 데이터 대신 에러 throw (글 생성 중단)
      console.error(`[쇼핑몰 크롤링] ❌ 모든 크롤링 방법 실패 - 상품 정보를 찾을 수 없습니다.`);
      console.error(`[쇼핑몰 크롤링] 가능한 원인:`);
      console.error(`  1. 상품이 삭제되었거나 비공개 상태`);
      console.error(`  2. 판매자가 상품을 내렸음`);
      console.error(`  3. 제휴 링크가 만료됨`);
      console.error(`  원본 URL: ${url}`);

      throw new Error(`상품 정보를 찾을 수 없습니다. 상품이 삭제되었거나 비공개 상태일 수 있습니다. URL: ${url}`);
    }

    return result;
  } catch (error) {
    console.error(`[쇼핑몰 크롤링] ❌ 실패: ${(error as Error).message}`);

    // ✅ 100% 성공 보장: 크롤링 실패해도 네이버 이미지 검색으로 폴백
    if (naverSearchAvailable(options.naverClientId, options.naverClientSecret)) {
      console.log(`[쇼핑몰 크롤링] 🔄 크롤링 실패! 네이버 이미지 검색 API로 폴백...`);
      try {
        const productName = await extractProductNameFromUrl(url);
        const searchKeyword = productName || '제품';
        const apiImages = await searchNaverImages(searchKeyword, (options.naverClientId ?? ''), (options.naverClientSecret ?? ''), 50);
        if (apiImages.length > 0) {
          const fallbackImages = apiImages.map(img => img.link).filter(Boolean);
          console.log(`[쇼핑몰 크롤링] ✅ 네이버 이미지 API 폴백 성공! ${fallbackImages.length}개 수집`);
          return {
            images: fallbackImages,
            title: productName || '[자동 생성] 제품 정보',  // ✅ 더미 타이틀 추가
            description: `원본 URL: ${url}`
          };
        }
      } catch (fallbackError) {
        console.error(`[쇼핑몰 크롤링] 네이버 이미지 API 폴백도 실패:`, (fallbackError as Error).message);
      }
    }

    // ✅ [2026-01-31] 사용자 요청: 더미 데이터 대신 에러 throw (글 생성 중단)
    console.error(`[쇼핑몰 크롤링] ❌ 모든 크롤링 방법 실패`);
    console.error(`  원본 URL: ${url}`);
    console.error(`  오류: ${(error as Error).message}`);

    // 원래 에러를 다시 throw
    throw error;
  }
}

/**
 * ✅ [2026-03-07 FIX] 네이버 블로그 프로필/주인 소개 감지 가드
 * 블로그 글 본문이 아닌 블로그 주인 설명이 크롤링되었는지 검출
 */
function isNaverBlogProfileContent(content: string): boolean {
  if (!content || content.length < 20) return false;

  const profilePatterns = [
    /이웃추가/,
    /블로그\s*소개/,
    /구독자.*\d+.*명/,
    /방문자.*\d+/,
    /이웃.*\d+.*명/,
    /블로그\s*홈/,
    /전체\s*글\s*보기/,
    /카테고리\s*글\s*전체/,
    /프롤로그/,
    /블로거\s*정보/,
    /블로그\s*마켓/,
    /서로이웃/,
    /팬.*\d+.*명/,
    /NO YOLO.*YES YONO/i, // 특정 블로그 슬로건 패턴
    /라는\s*블로그\s*들어보셨나요/,
    /블로그에\s*오신\s*것을\s*환영합니다/,
  ];

  let matchCount = 0;
  for (const pattern of profilePatterns) {
    if (pattern.test(content)) {
      matchCount++;
    }
  }

  // 2개 이상 패턴 매치 시 프로필로 판정
  if (matchCount >= 2) {
    console.log(`[프로필 감지] ⚠️ 블로그 프로필 콘텐츠 감지됨 (${matchCount}개 패턴 매치)`);
    return true;
  }

  return false;
}

const MIN_URL_SOURCE_CHARS = 500;
const MIN_URL_SOURCE_PARAGRAPHS = 3;
const MIN_GENERIC_URL_SOURCE_CHARS = 350;
const MIN_GENERIC_URL_SOURCE_PARAGRAPHS = 2;
// [2026-08-17] 짧은 사건 단신도 제목+실본문이면 살린다 — 이 바닥 미만만 진짜 실패.
const SHALLOW_GENERIC_URL_FLOOR_CHARS = 150;

function getSourceDepth(content?: string): { chars: number; paragraphs: number } {
  const normalized = String(content || '').replace(/\s+/g, ' ').trim();
  const paragraphs = String(content || '')
    .split(/\n{2,}|(?<=[.!?。！？]|다\.|요\.|니다\.)\s+/)
    .map(part => part.replace(/\s+/g, ' ').trim())
    .filter(part => part.length >= 24);

  return {
    chars: normalized.length,
    paragraphs: paragraphs.length,
  };
}

function hasUsableSourceDepth(
  content?: string,
  options: { minChars?: number; minParagraphs?: number } = {}
): boolean {
  const depth = getSourceDepth(content);
  const minChars = options.minChars ?? MIN_URL_SOURCE_CHARS;
  const minParagraphs = options.minParagraphs ?? MIN_URL_SOURCE_PARAGRAPHS;
  return depth.chars >= minChars && depth.paragraphs >= minParagraphs;
}

export async function fetchArticleContent(url: string, options?: { naverClientId?: string; naverClientSecret?: string }): Promise<{ title?: string; content?: string; publishedAt?: string; images?: string[]; imageContexts?: Record<string, string> }> {
  if (!url) return {};

  try {
    // ✅ 스마트스토어 URL이면 네이버 API로 먼저 시도
    if (url.includes('smartstore.naver.com') && naverSearchAvailable(options?.naverClientId, options?.naverClientSecret)) {
      console.log(`[fetchArticleContent] 🛒 스마트스토어 감지 → 네이버 API로 제품 정보 검색`);

      const productName = await extractProductNameFromUrl(url);
      if (productName) {
        console.log(`[fetchArticleContent] 제품명 추출: "${productName}"`);

        try {
          const shoppingResults = await searchNaverShopping(productName, (options?.naverClientId ?? ''), (options?.naverClientSecret ?? ''), 10);

          if (shoppingResults.length > 0) {
            const product = shoppingResults[0];
            const productContent = `
제품명: ${product.title}
브랜드: ${product.brand || '정보 없음'}
카테고리: ${product.category1 || ''} > ${product.category2 || ''} > ${product.category3 || ''}
가격: ${Number(product.lprice).toLocaleString()}원
판매처: ${product.mallName || '정보 없음'}

${product.title}에 대한 상세 정보입니다. 이 제품은 ${product.category1 || ''}카테고리의 인기 상품으로, ${product.brand || '브랜드'}에서 제공합니다.
            `.trim();

            console.log(`[fetchArticleContent] ✅ 네이버 쇼핑 API 성공: ${product.title}`);
            return {
              title: product.title,
              content: productContent,
              images: product.image ? [product.image] : []
            };
          }
        } catch (apiError) {
          console.warn(`[fetchArticleContent] 네이버 API 실패, Puppeteer로 폴백: ${(apiError as Error).message}`);
        }
      }
    }

    // ✅ 쇼핑커넥트, 쿠팡파트너스 등 파트너스 링크 또는 보안이 강한 쇼핑몰 감지 (국내외 주요 쇼핑몰 모두 포함)
    const isPartnerLink = /coupa\.ng|link\.coupang\.com|shoppingconnect|adcash|adcrops|adfit|adpopcorn/i.test(url);
    const isShoppingMall = /coupang\.com|gmarket\.co\.kr|11st\.co\.kr|auction\.co\.kr|shopping\.naver\.com|smartstore\.naver\.com|brand\.naver\.com|brandconnect\.naver\.com|aliexpress\.com|amazon\.com|amazon\.co\.kr|wemakeprice\.com|tmon\.co\.kr/i.test(url);
    // ✅ 네이버 블로그도 Puppeteer 사용 (JavaScript 렌더링 대응)
    const isNaverBlog = /blog\.naver\.com/i.test(url);

    // ✅ 보안이 강한 사이트 또는 JavaScript 렌더링이 필요한 사이트는 Puppeteer 사용
    if (isPartnerLink || isShoppingMall || isNaverBlog) {
      if (isNaverBlog) {
        console.log(`[크롤링] 네이버 블로그 감지 → Puppeteer 사용: ${url}`);
      } else {
        console.log(`[크롤링] 보안이 강한 사이트 감지 → Puppeteer 사용 (텍스트만): ${url}`);
      }

      try {
        // ✅ 네이버 블로그는 전용 크롤러 먼저 시도
        if (isNaverBlog) {
          try {
            // 네이버 블로그 전용 크롤러 사용 (iframe 대응)
            const { crawlNaverBlogWithPuppeteer } = await import('./naverBlogCrawler.js');
            const blogResult = await crawlNaverBlogWithPuppeteer(url, (msg) => {
              console.log(`[네이버 블로그 크롤러] ${msg}`);
            });

            // ✅ [2026-01-30] 크롤링 결과 검증 강화 (최소 200자)
            const MIN_CONTENT_LENGTH = MIN_URL_SOURCE_CHARS;
            if (blogResult.content && hasUsableSourceDepth(blogResult.content)) {
              console.log(`[네이버 블로그 전용 크롤러] ✅ 크롤링 성공 (${blogResult.content.length}자, 이미지: ${blogResult.images?.length || 0}개)`);
              return {
                title: blogResult.title,
                content: blogResult.content,
                images: blogResult.images || [],
                ...(blogResult.imageContexts ? { imageContexts: blogResult.imageContexts } : {}),
              };
            } else {
              // ✅ 본문 부족 시 에러 throw (AI 환각 방지)
              const actualLength = blogResult.content?.trim().length || 0;
              throw new Error(`❌ 본문 내용이 부족합니다 (${actualLength}자 < ${MIN_CONTENT_LENGTH}자 필요). 이 글은 크롤링할 수 없습니다.`);
            }
          } catch (blogCrawlerError) {
            // ✅ [2026-03-07 FIX] Puppeteer 실패 시 모바일 API로 직접 폴백 (프로필 추출 방지)
            console.error(`[네이버 블로그 전용 크롤러] ❌ 크롤링 실패: ${(blogCrawlerError as Error).message}`);

            // 모바일 API 직접 폴백 시도 (iframe 없이 본문 추출 가능)
            try {
              const { fetchNaverBlogMobileApi, extractBlogParams } = await import('./naverBlogCrawler.js');
              const { blogId, logNo } = extractBlogParams(url);

              if (blogId && logNo) {
                console.log(`[fetchArticleContent] 📱 모바일 API 폴백 시도: blogId=${blogId}, logNo=${logNo}`);
                const mobileResult = await fetchNaverBlogMobileApi(blogId, logNo, (msg: string) => {
                  console.log(`[모바일 API 폴백] ${msg}`);
                });

                if (mobileResult.content && hasUsableSourceDepth(mobileResult.content) && !isNaverBlogProfileContent(mobileResult.content)) {
                  console.log(`[fetchArticleContent] ✅ 모바일 API 폴백 성공 (${mobileResult.content.length}자, 이미지: ${mobileResult.images?.length || 0}개)`);
                  return {
                    title: mobileResult.title,
                    content: mobileResult.content,
                    images: mobileResult.images || [],
                    ...(mobileResult.imageContexts ? { imageContexts: mobileResult.imageContexts } : {}),
                  };
                }
              }
            } catch (mobileApiError) {
              console.warn(`[fetchArticleContent] ❌ 모바일 API 폴백도 실패: ${(mobileApiError as Error).message}`);
            }

            // 모든 방법 실패 시 에러 전파 (AI가 빈 내용이나 프로필로 생성하지 않도록)
            throw blogCrawlerError;
          }
        }

        // ✅ 쇼핑몰 전용 크롤링 사용 (제품 설명만 추출, 이미지는 이미지 관리 탭에서 별도 수집)
        // ✅ 네이버 API 키도 전달
        const shoppingResult = await fetchShoppingImages(url, {
          imagesOnly: false,
          naverClientId: options?.naverClientId,
          naverClientSecret: options?.naverClientSecret
        });
        if (shoppingResult.title || shoppingResult.description) {
          console.log(`[쇼핑몰 크롤링] ✅ 텍스트 추출 성공: 제목="${shoppingResult.title}", 설명=${shoppingResult.description?.length || 0}자`);

          // ✅ 이미지는 반환하지 않음 (이미지 관리 탭에서 별도로 fetchShoppingImages 사용)
          return {
            title: shoppingResult.title,
            content: shoppingResult.description || shoppingResult.title || ''
          };
        }

        // 폴백: 일반 Puppeteer 크롤링
        const puppeteerResult = await fetchWithPuppeteer(url);
        if (puppeteerResult.html && puppeteerResult.html.length > 100) {
          console.log(`[Puppeteer] ✅ 크롤링 성공 (${puppeteerResult.html.length}자, 이미지: ${puppeteerResult.images?.length || 0}개)`);

          // ✅ Puppeteer로 얻은 HTML과 이미지를 사용
          const cheerio = await import('cheerio');
          const $ = cheerio.load(puppeteerResult.html);

          // 제목, 본문 추출 (아래 로직 재사용)
          const title =
            $('meta[property="og:title"]').attr('content')?.trim() ||
            $('meta[name="twitter:title"]').attr('content')?.trim() ||
            $('h1').first().text().trim() ||
            $('title').text().trim();

          // 본문 추출 (간단하게)
          const content = $('body').text().trim();

          // ✅ Puppeteer에서 추출한 이미지 반환
          return {
            title,
            content,
            images: puppeteerResult.images || []
          };
        }
      } catch (puppeteerError) {
        console.warn(`[Puppeteer] 실패, 일반 크롤링으로 폴백: ${(puppeteerError as Error).message}`);
        // 일반 크롤링으로 폴백
      }
    }

    const fetchImpl = await ensureFetch();

    const response = await fetchImpl(url, {
      redirect: 'follow', // 리디렉션 자동 따라가기
      signal: createTimeoutSignal(15000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    // ✅ 최종 리디렉션된 URL 로깅
    const finalUrl = response.url || url;
    if (finalUrl !== url) {
      console.log(`[크롤링] 리디렉션됨: ${url} → ${finalUrl}`);
      // 네이버 단축 URL인 경우 명시적으로 로깅
      if (/naver\.me/i.test(url)) {
        console.log(`[크롤링] 네이버 단축 URL 해결 완료: ${finalUrl}`);
      }
      /*
       * [2026-09-01 사장님 실측] 검색 결과가 없어 홈으로 튕긴 페이지를 그대로 긁고 있었다.
       *
       *   https://news.google.com/search?q=추석+연휴+대비:+냉장고+파먹기...
       *   → https://news.google.com/home?hl=ko&gl=KR&ceid=KR:ko
       *
       * 그 홈 화면의 오늘자 헤드라인(네팔 대홍수 · 개각 · 공소취소)이 냉장고 정리 글의
       * 자료가 됐고, 헤드라인 옆 상대 시각이 본문의 사실 수치로 둔갑했다.
       *   "46분 전 개각 보도"   -> "불과 46분 만에 성에 결정이 형성될 수 있습니다"
       * 근거 게이트로는 못 잡는다 — 그 숫자가 실제로 자료에 있기 때문이다.
       * 자료가 들어오는 이 문에서 버린다. 빈손이 오염된 자료보다 낫다.
       */
      if (isSearchRedirectedToHome(url, finalUrl)) {
        console.warn(`[크롤링] ⛔ 검색 결과 없음 → 홈으로 튕김. 자료로 쓰지 않는다: ${finalUrl}`);
        throw new Error('SEARCH_REDIRECTED_TO_HOME');
      }
    }

    // ✅ 인코딩 자동 감지 및 변환 (EUC-KR, CP949 등 한국 사이트 지원)
    // ✅ [FIX] URL 전달하여 네이버 도메인 강제 UTF-8 적용
    const html = await decodeResponseWithCharset(response, finalUrl);

    // cheerio를 사용하여 HTML 파싱
    const cheerio = await import('cheerio');
    const $ = cheerio.load(html);

    // 제목 추출 (여러 소스 시도, 우선순위 순)
    let title =
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('meta[name="twitter:title"]').attr('content')?.trim() ||
      $('h1.article-title, h1.post-title, h1.entry-title').first().text().trim() ||
      $('h1').first().text().trim() ||
      $('title').text().trim() ||
      html.match(/<title>(.*?)<\/title>/i)?.[1]?.trim();

    // 제목에서 불필요한 부분 제거 (예: " | 사이트명", " - 사이트명")
    if (title) {
      // "|"로 분리된 경우 첫 번째 부분만 사용
      if (title.includes('|')) {
        title = title.split('|')[0].trim();
      }
      // "-"로 분리된 경우, 마지막 부분이 짧으면(사이트명일 가능성) 제거
      if (title.includes(' - ')) {
        const parts = title.split(' - ');
        if (parts.length > 1 && parts[parts.length - 1].length < 20) {
          title = parts.slice(0, -1).join(' - ').trim();
        }
      }
      // [공식], [종합] 등 제거
      title = title.replace(/\s*\[.*?\]\s*/g, '').trim();

      // 최종 검증: 제목이 너무 짧거나 비어있으면 원본 유지
      if (title.length < 5) {
        title = $('meta[property="og:title"]').attr('content')?.trim() ||
          $('h1').first().text().trim() ||
          $('title').text().trim() ||
          html.match(/<title>(.*?)<\/title>/i)?.[1]?.trim();
      }
    }

    // 본문 추출 (한국 뉴스 사이트 + 쇼핑몰 특화 선택자 포함)
    const contentCandidates: Array<{ selector: string; text: string; length: number }> = [];

    const contentSelectors = [
      // ✅ 쇼핑몰 상품 상세 페이지 선택자 (최우선)
      '.prod-description', // 쿠팡 상품 설명
      '.prod-description-attribute', // 쿠팡 상품 속성
      '.prod-attr-item', // 쿠팡 상품 속성
      '.prod-buy-header__title', // 쿠팡 상품 제목
      '#productTitle', // 쿠팡 상품 제목
      '.product-detail', // 일반 쇼핑몰 상품 상세
      '.product-description', // 일반 쇼핑몰 상품 설명
      '.product-info', // 일반 쇼핑몰 상품 정보
      '.item-description', // 일반 쇼핑몰 아이템 설명
      '#prdDetail', // 네이버 쇼핑 상품 상세
      '.detail_info', // 네이버 쇼핑 상세 정보
      // 네이버 브랜드 스토어 특화 선택자
      '.product_detail', // 네이버 브랜드 스토어 상품 상세
      '.productDetail', // 네이버 브랜드 스토어 상품 상세
      '.product-detail-info', // 네이버 브랜드 스토어 상품 상세 정보
      '.product-description-area', // 네이버 브랜드 스토어 상품 설명 영역
      '.product-info-area', // 네이버 브랜드 스토어 상품 정보 영역
      '.product-content', // 네이버 브랜드 스토어 상품 콘텐츠
      '[class*="product"] [class*="detail"]', // 네이버 브랜드 스토어 상품 상세 (범용)
      '[class*="product"] [class*="description"]', // 네이버 브랜드 스토어 상품 설명 (범용)
      // 네이버 블로그 특화 선택자 (우선순위 높음)
      '#postViewArea', // 네이버 블로그 메인 컨텐츠
      '.se-main-container', // 네이버 블로그 Smart Editor
      '.se-component-content', // 네이버 블로그 Smart Editor 컴포넌트
      '.se-section-text', // 네이버 블로그 텍스트 섹션
      '#postView', // 네이버 블로그 포스트 뷰
      '.post-view', // 네이버 블로그 포스트 뷰 (일반)
      '.blog-content', // 네이버 블로그 콘텐츠
      // 일반적인 기사 본문 선택자
      'article .article-body',
      'article .article-content',
      'article .post-content',
      'article .entry-content',
      'article #articleBody',
      '.article-body',
      '.article-content',
      '.post-content',
      '.entry-content',
      '#articleBody',
      '#dic_area', // 네이버 뉴스 (현행 마크업, 2026)
      '#newsct_article', // 네이버 뉴스 (현행 컨테이너)
      '.news_end_body', // 네이버 뉴스 (구형)
      '.article_view', // 다음 뉴스
      '.article_txt', // 조선일보
      '.article-body-content', // 중앙일보
      '.article-body-text', // 동아일보
      '.article_text', // 한겨레
      '.article-content-body', // 매일경제
      '.article-body-wrapper',
      // [2026-09-17] 스타뉴스·머니투데이 계열은 id 가 하이픈이다(#article-body).
      //   위 목록에 .article-body(클래스)와 #articleBody(카멜)만 있어 매칭에 실패했고,
      //   아래 범용 'article' 로 흘러 관련기사·인기뉴스·기자정보 위젯까지 본문으로 들어왔다.
      //   실측(스타뉴스 기사 1건): #article-body 1,012자 vs article 1,835자 — 823자가 잡음.
      //   그 잡음이 생성문에 "추천 기사 제목", "1위 리센느, 2위 방탄소년단" 같은 조각으로 남았다.
      '#article-body',
      '.article_body', // 스포츠조선·일부 연예매체
      '#news-contents',
      'main article',
      'article',
      '[role="article"]',
      '.content',
      '.post',
      '.entry',
      // 더 넓은 범위
      'main',
      '#content',
      '.main-content',
    ];

    for (const selector of contentSelectors) {
      const $content = $(selector);
      if ($content.length > 0) {
        // 불필요한 요소 제거
        removeUnwantedElements($, $content);

        // 텍스트 추출
        let text = $content.text().trim();
        text = cleanText(text);

        if (text.length > 100) {
          contentCandidates.push({
            selector,
            text,
            length: text.length,
          });
        }
      }
    }

    // 가장 긴 본문 선택 (일반적으로 가장 긴 것이 실제 본문)
    let content = '';
    if (contentCandidates.length > 0) {
      contentCandidates.sort((a, b) => b.length - a.length);
      content = contentCandidates[0].text;
    }

    // 본문을 찾지 못한 경우 body에서 텍스트 추출 (최후의 수단)
    if (!content || content.length < 200) {
      // body에서 불필요한 요소 제거
      $('script, style, noscript, iframe, nav, header, footer, .nav, .navigation, .menu, .header, .footer, .sidebar, .ad, .advertisement, .ads, [class*="ad"], [id*="ad"], .social-share, .share, .comment, .comments, .related, .recommend, button, .button, .btn, form, .form, .subscribe, .newsletter, .popup, .modal').remove();

      // body에서 본문 후보 찾기
      const $body = $('body');
      const $mainSections = $body.find('main, #main, #content, .main, .content, article, .article');

      if ($mainSections.length > 0) {
        $mainSections.each((_, elem) => {
          const $elem = $(elem);
          removeUnwantedElements($, $elem);
          let text = $elem.text().trim();
          text = cleanText(text);

          if (text.length > content.length && text.length > 200) {
            content = text;
          }
        });
      }

      // 그래도 없으면 body 전체
      if (!content || content.length < 200) {
        content = cleanText($body.text());
      }
    }

    // 최종 검증: 본문이 너무 짧으면 경고
    if (content && content.length < 100) {
      console.warn(`⚠️ 추출된 본문이 너무 짧습니다 (${content.length}자). URL: ${url}`);
    }

    // 네이버 블로그 특별 처리: iframe 내부 내용 크롤링 시도
    if (/blog\.naver\.com/i.test(url) && (!content || content.length < 200)) {
      try {
        // 네이버 블로그는 실제 본문이 iframe 내부에 있음
        const iframeSrc = $('iframe#mainFrame, iframe.se-main-frame').attr('src');
        if (iframeSrc) {
          const iframeUrl = iframeSrc.startsWith('http') ? iframeSrc : `https://blog.naver.com${iframeSrc}`;
          console.log(`[네이버 블로그] iframe 크롤링 시도: ${iframeUrl}`);

          const iframeResponse = await fetchImpl(iframeUrl, {
            redirect: 'follow',
            signal: createTimeoutSignal(10000),
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
          });

          if (iframeResponse.ok) {
            const iframeHtml = await iframeResponse.text();
            const $iframe = cheerio.load(iframeHtml);

            // iframe 내부에서 본문 찾기
            const iframeContentSelectors = [
              '#postViewArea',
              '.se-main-container',
              '.se-component-content',
              '.se-section-text',
              '#postView',
              '.post-view',
            ];

            for (const selector of iframeContentSelectors) {
              const $iframeContent = $iframe(selector);
              if ($iframeContent.length > 0) {
                removeUnwantedElements($iframe, $iframeContent);
                let iframeText = $iframeContent.text().trim();
                iframeText = cleanText(iframeText);
                if (iframeText.length > (content?.length || 0) && iframeText.length > 200) {
                  content = iframeText;
                  console.log(`✅ 네이버 블로그 iframe에서 본문 추출 성공 (${content.length}자)`);
                  break;
                }
              }
            }
          }
        }
      } catch (iframeError) {
        console.warn(`⚠️ 네이버 블로그 iframe 크롤링 실패:`, (iframeError as Error).message);
      }
    }

    // ✅ 이미지 URL 추출 (뉴스 기사 및 블로그 이미지 수집)
    const imageUrls: string[] = [];

    // og:image 메타 태그에서 이미지 추출 (최우선순위)
    const ogImage = $('meta[property="og:image"]').attr('content') || $('meta[name="og:image"]').attr('content');
    if (ogImage) {
      try {
        const absoluteUrl = new URL(ogImage, url).href;
        if (absoluteUrl && !imageUrls.includes(absoluteUrl)) {
          imageUrls.unshift(absoluteUrl); // 맨 앞에 추가 (우선순위)
        }
      } catch {
        // URL 파싱 실패 시 무시
      }
    }

    // ✅ 블로그 특화 이미지 추출 (티스토리, 브런치, 벨로그 등) - 우선 실행
    const isBlogUrl = /tistory\.com|brunch\.co\.kr|velog\.io|medium\.com|blog\.daum\.net|blog\.google|wordpress\.com|blogger\.com/i.test(url);
    if (isBlogUrl) {
      const blogImageSelectors = [
        // 티스토리
        '.article-view img',
        '.article-content img',
        '#article-view img',
        '#article-content img',
        '.entry-content img',
        '.post-view img',
        // 브런치
        '.wrap_body img',
        '.article_body img',
        '.articleBody img',
        // 벨로그
        '.markdown-body img',
        '.post-content img',
        // 미디엄
        '.postArticle-content img',
        '.section-content img',
        // 일반 블로그
        'article img',
        '.post img',
        '.content img',
        '.entry img',
        '.post-content img',
        '.article-content img',
        'main img',
        '[class*="content"] img',
        '[class*="post"] img',
        '[class*="article"] img',
      ];

      blogImageSelectors.forEach(selector => {
        $(selector).each((_, elem) => {
          const $img = $(elem);
          const src = $img.attr('src') ||
            $img.attr('data-src') ||
            $img.attr('data-lazy-src') ||
            $img.attr('data-original') ||
            $img.attr('data-url') ||
            $img.attr('data-img') ||
            $img.attr('data-image');

          if (src) {
            try {
              const absoluteUrl = new URL(src, url).href;
              if (absoluteUrl && !imageUrls.includes(absoluteUrl)) {
                // 블로그 이미지는 더 관대하게 필터링 (썸네일 제외)
                if (!absoluteUrl.includes('/icon') &&
                  !absoluteUrl.includes('/logo') &&
                  !absoluteUrl.includes('/button') &&
                  !absoluteUrl.includes('/ad') &&
                  !absoluteUrl.includes('/avatar') &&
                  !absoluteUrl.includes('/profile') &&
                  (absoluteUrl.includes('photo') ||
                    absoluteUrl.includes('image') ||
                    absoluteUrl.includes('img') ||
                    /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(absoluteUrl))) {
                  imageUrls.push(absoluteUrl);
                }
              }
            } catch {
              // URL 파싱 실패 시 무시
            }
          }
        });
      });

      console.log(`[fetchArticleContent] 블로그 URL 감지: ${url} - ${imageUrls.length}개 이미지 추출 중...`);
    }

    // ✅ 네이버 브랜드 스토어 특화 이미지 추출 (우선순위 높음)
    if (/brand\.naver\.com/i.test(url)) {
      console.log(`[fetchArticleContent] 네이버 브랜드 스토어 감지: ${url} - 제품 이미지 및 리뷰 이미지 추출 중...`);

      const brandStoreImageSelectors = [
        // 제품 썸네일 (작은 이미지들)
        '.product_thumb img',
        '.thumb_area img',
        '[class*="thumb"] img',
        // 제품 메인 이미지
        '.product_img img',
        '.product_image img',
        // 상세 이미지
        '.detail_img img',
        '.detail_view img',
        '.detail_area img',
        // 갤러리 이미지
        '.gallery_img img',
        '.gallery_area img',
        // ✅ 포토/동영상 리뷰 이미지 (추가)
        '.review_photo img',
        '.review_image img',
        '.photo_review img',
        '[class*="review"] [class*="photo"] img',
        '[class*="review"] [class*="image"] img',
        '[class*="review"] img',
        // 일반 선택자
        '[class*="product"] img',
        '[class*="detail"] img',
        '[class*="gallery"] img',
        // 모든 이미지 (최후의 수단)
        'img',
      ];

      brandStoreImageSelectors.forEach(selector => {
        $(selector).each((_, elem) => {
          const $img = $(elem);
          const src = $img.attr('src') ||
            $img.attr('data-src') ||
            $img.attr('data-lazy-src') ||
            $img.attr('data-original') ||
            $img.attr('data-url');

          if (src) {
            try {
              const absoluteUrl = new URL(src, url).href;
              if (absoluteUrl && !imageUrls.includes(absoluteUrl)) {
                // UI 요소 필터링
                const isUIElement =
                  absoluteUrl.includes('/icon/') ||
                  absoluteUrl.includes('/logo/') ||
                  absoluteUrl.includes('/button/') ||
                  absoluteUrl.includes('/ad/') ||
                  absoluteUrl.includes('/banner/') ||
                  absoluteUrl.endsWith('icon.png') ||
                  absoluteUrl.endsWith('logo.png') ||
                  absoluteUrl.includes('favicon');

                if (!isUIElement && /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(absoluteUrl)) {
                  imageUrls.push(absoluteUrl);
                }
              }
            } catch {
              // URL 파싱 실패 시 무시
            }
          }
        });
      });

      console.log(`[fetchArticleContent] 네이버 브랜드 스토어에서 ${imageUrls.length}개 이미지 추출 완료 (제품 이미지 + 리뷰 이미지)`);
    }

    // 뉴스 기사 특화 이미지 추출 (네이버 스포츠 등)
    if (/sports\.naver\.com|news\.naver\.com|entertain\.naver\.com/i.test(url)) {
      // 뉴스 기사 본문 영역의 이미지 우선 추출
      const newsImageSelectors = [
        '.news_end_body img',
        '.article_view img',
        '.article_txt img',
        '.article-body-content img',
        'article img',
        '.news_end_body .img_area img',
        '.article_view .img_area img',
        '.news_end_body .photo img',
        '.article_view .photo img',
        '.news_end_body figure img',
        '.article_view figure img',
        '[class*="img"] img',
        '[class*="photo"] img',
        '[class*="image"] img',
      ];

      newsImageSelectors.forEach(selector => {
        $(selector).each((_, elem) => {
          const $img = $(elem);
          // 다양한 속성에서 이미지 URL 추출
          const src = $img.attr('src') ||
            $img.attr('data-src') ||
            $img.attr('data-lazy-src') ||
            $img.attr('data-original') ||
            $img.attr('data-url') ||
            $img.attr('data-img') ||
            $img.attr('data-image');

          if (src) {
            try {
              const absoluteUrl = new URL(src, url).href;
              if (absoluteUrl && !imageUrls.includes(absoluteUrl)) {
                // 썸네일이 아닌 실제 이미지 우선 (하지만 썸네일도 포함)
                // 네이버 스포츠/엔터는 썸네일도 실제 기사 이미지일 수 있음
                if (!absoluteUrl.includes('/icon') &&
                  !absoluteUrl.includes('/logo') &&
                  !absoluteUrl.includes('/button') &&
                  !absoluteUrl.includes('/ad') &&
                  (absoluteUrl.includes('imgnews.pstatic.net') ||
                    absoluteUrl.includes('sports.naver.com') ||
                    absoluteUrl.includes('news.naver.com') ||
                    absoluteUrl.includes('entertain.naver.com') ||
                    absoluteUrl.includes('photo') ||
                    absoluteUrl.includes('image') ||
                    /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(absoluteUrl))) {
                  imageUrls.push(absoluteUrl);
                }
              }
            } catch {
              // URL 파싱 실패 시 무시
            }
          }
        });
      });

      // 네이버 스포츠 모바일 페이지의 경우 JavaScript로 로드되는 이미지도 추출
      // data 속성이나 스타일 속성에서 이미지 URL 추출
      $('[data-img], [data-image], [data-photo], [style*="background-image"]').each((_, elem) => {
        const $elem = $(elem);
        const dataImg = $elem.attr('data-img') || $elem.attr('data-image') || $elem.attr('data-photo');
        const styleBg = $elem.attr('style')?.match(/background-image:\s*url\(['"]?([^'"]+)['"]?\)/i)?.[1];

        [dataImg, styleBg].forEach(src => {
          if (src) {
            try {
              const absoluteUrl = new URL(src, url).href;
              if (absoluteUrl && !imageUrls.includes(absoluteUrl) &&
                (absoluteUrl.includes('imgnews.pstatic.net') ||
                  absoluteUrl.includes('sports.naver.com') ||
                  absoluteUrl.includes('news.naver.com') ||
                  absoluteUrl.includes('entertain.naver.com') ||
                  /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(absoluteUrl))) {
                imageUrls.push(absoluteUrl);
              }
            } catch {
              // URL 파싱 실패 시 무시
            }
          }
        });
      });
    }

    // ✅ 일반 이미지 추출 (블로그/뉴스 특화 추출 후, 누락된 이미지 보완)
    $('img').each((_, elem) => {
      const src = $(elem).attr('src') || $(elem).attr('data-src') || $(elem).attr('data-lazy-src') || $(elem).attr('data-original');
      if (src) {
        try {
          // 상대 경로를 절대 경로로 변환
          const absoluteUrl = new URL(src, url).href;
          if (absoluteUrl && !imageUrls.includes(absoluteUrl)) {
            // 유효한 이미지 URL인지 확인 (UI 요소 제외)
            const isUIElement = absoluteUrl.includes('/icon') ||
              absoluteUrl.includes('/logo') ||
              absoluteUrl.includes('/button') ||
              absoluteUrl.includes('/ad') ||
              absoluteUrl.includes('/banner') ||
              (absoluteUrl.includes('/thumbnail') && absoluteUrl.includes('thumb')) ||
              absoluteUrl.includes('/avatar') ||
              absoluteUrl.includes('/profile');

            if (!isUIElement && (
              /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(absoluteUrl) ||
              absoluteUrl.includes('image') ||
              absoluteUrl.includes('photo') ||
              absoluteUrl.includes('img') ||
              absoluteUrl.includes('naver.net') ||
              absoluteUrl.includes('sports.naver.com') ||
              absoluteUrl.includes('entertain.naver.com')
            )) {
              imageUrls.push(absoluteUrl);
            }
          }
        } catch {
          // URL 파싱 실패 시 무시
        }
      }
    });

    // ✅ [Fix] 이미지 수집 활성화 (Shopping Connect 모드 지원)
    console.log(`[fetchArticleContent] ${url}에서 텍스트 및 이미지(${imageUrls.length}장) 추출 완료`);

    /*
     * [2026-09-01 2차] "결과 없음" 검색 페이지를 자료로 쓰지 않는다.
     *
     * 홈 리디렉션만 막았더니 다음 글에서 다른 얼굴로 나왔다. 이번에는 홈으로
     * 튕기지 않고 검색 페이지에 머물렀는데, 그 페이지가 "표시할 항목이 없습니다"
     * + 사이드바 헤드라인이었다. 모델은 그 화면을 해설하는 글을 썼다 —
     * 냉장고 정리법 대신 검색 화면 설명이 나왔다.
     *
     * URL 로 쫓으면 계속 새 얼굴이 나온다. 내용으로 판정한다.
     * 여기는 모든 크롤이 지나는 문이라, 한 번 막으면 모든 수집 경로가 함께 막힌다.
     */
    if (looksLikeEmptySearchResult(content)) {
      console.warn(`[fetchArticleContent] ⛔ 검색 결과 없음 페이지 — 자료로 쓰지 않는다: ${url}`);
      throw new Error('EMPTY_SEARCH_RESULT_PAGE');
    }

    return {
      title: title || undefined,
      content: content || undefined,
      images: imageUrls.length > 0 ? imageUrls : undefined,
    };
  } catch (error) {
    throw new Error(`기사 콘텐츠를 가져오지 못했습니다: ${(error as Error).message}`);
  }
}

async function fetchRssEntry(url: string): Promise<{ title?: string; content?: string; publishedAt?: string; images?: string[] }> {
  try {
    const feed = await rssParser.parseURL(url);
    const entry = feed.items?.[0];
    if (!entry) {
      throw new Error('RSS 피드에서 항목을 찾을 수 없습니다.');
    }
    const content = entry['content:encoded'] || entry.contentSnippet || entry.content;

    // 이미지 URL 추출 (이미지 라이브러리 기능 제거됨)
    // const imageUrls = content ? await extractImagesFromRss(content, url) : [];
    const imageUrls: string[] = [];

    return {
      title: entry.title ?? undefined,
      content: content ?? undefined,
      publishedAt: entry.isoDate ?? entry.pubDate ?? undefined,
      images: imageUrls.length > 0 ? imageUrls : undefined,
    };
  } catch (error) {
    throw new Error(`RSS를 파싱하지 못했습니다: ${(error as Error).message}`);
  }
}

function extractKeywordsFromText(text: string): string[] {
  if (!text || text.trim().length < 10) return [];

  // 간단한 키워드 추출: 2-4자 한글 단어, 3자 이상 영어 단어
  const koreanWords = text.match(/[가-힣]{2,4}/g) || [];
  const englishWords = text.match(/\b[A-Za-z]{3,}\b/g) || [];

  // 빈도수 기반으로 상위 키워드 추출
  const wordFreq: Map<string, number> = new Map();

  [...koreanWords, ...englishWords].forEach(word => {
    const lower = word.toLowerCase();
    wordFreq.set(lower, (wordFreq.get(lower) || 0) + 1);
  });

  // 빈도수 2 이상인 키워드만 반환 (최대 10개)
  return Array.from(wordFreq.entries())
    .filter(([_, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([word]) => word);
}

function calculateTopicSimilarity(keywords1: string[], keywords2: string[]): number {
  if (keywords1.length === 0 || keywords2.length === 0) return 0;

  const set1 = new Set(keywords1.map(k => k.toLowerCase()));
  const set2 = new Set(keywords2.map(k => k.toLowerCase()));

  const intersection = new Set([...set1].filter(k => set2.has(k)));
  const union = new Set([...set1, ...set2]);

  // Jaccard 유사도
  return union.size > 0 ? intersection.size / union.size : 0;
}

async function fetchSingleSource(
  url: string,
  options?: {
    naverClientId?: string;
    naverClientSecret?: string;
    includeShoppingEvidence?: boolean;
  },
): Promise<{
  title?: string;
  content?: string;
  publishedAt?: string;
  images?: string[];
  keywords?: string[];
  shoppingEvidence?: ShoppingEvidenceSnapshot;
  success: boolean;
  error?: string;
}> {
  try {
    let title: string | undefined;
    let content: string | undefined;
    let publishedAt: string | undefined;
    let images: string[] | undefined;

    // ✅ [2026-03-12 FIX] smartstore/brand.naver.com/naver.me URL → crawlFromAffiliateLink로 정확한 상품 정보 수집
    // 기존: 스토어명으로 검색 API → 같은 스토어의 엉뚱한 상품 반환 버그
    // 변경: productId 기반 직접 API 호출로 정확한 상품 매칭
    // ✅ [2026-03-22 FIX] naver.me 단축 URL → 리다이렉트 해서 실제 목적지 URL 파악 후 분기
    //   naver.me는 블로그일 수도, 스마트스토어일 수도 있으므로 먼저 확인 필요
    let resolvedUrl = url;
    const isShortUrl = url.includes('naver.me/');

    if (isShortUrl) {
      console.log(`[fetchSingleSource] 🔗 네이버 단축 URL 감지 → 리다이렉트 확인 중...`);
      try {
        const resp = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(10000) });
        resolvedUrl = resp.url || url;
        console.log(`[fetchSingleSource] 🔗 리다이렉트 결과: ${resolvedUrl}`);
      } catch (e) {
        // HEAD 실패 시 GET으로 재시도
        try {
          const resp2 = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10000) });
          resolvedUrl = resp2.url || url;
          console.log(`[fetchSingleSource] 🔗 GET 리다이렉트 결과: ${resolvedUrl}`);
        } catch (e2) {
          console.warn(`[fetchSingleSource] ⚠️ 리다이렉트 확인 실패: ${(e2 as Error).message}`);
        }
      }
    }

    const isNaverStore = resolvedUrl.includes('smartstore.naver.com') || resolvedUrl.includes('brand.naver.com')
      || resolvedUrl.includes('brandconnect.naver.com')
      || (resolvedUrl.includes('naver.me/') && !resolvedUrl.includes('blog'));
    const isCommerceUrl = isNaverStore
      || /coupa\.ng|link\.coupang\.com|coupang\.com|gmarket\.co\.kr|11st\.co\.kr|auction\.co\.kr|shopping\.naver\.com|aliexpress\.com|amazon\.com|amazon\.co\.kr|wemakeprice\.com|tmon\.co\.kr/i.test(resolvedUrl);
    const isNaverBlogFromShortUrl = isShortUrl && (resolvedUrl.includes('blog.naver.com') || resolvedUrl.includes('m.blog.naver.com'));

    // 단축 URL이 블로그로 리다이렉트되면 스마트스토어 로직 건너뛰고 블로그 로직으로 진행
    if (isNaverBlogFromShortUrl) {
      console.log(`[fetchSingleSource] 📝 naver.me → 블로그 URL로 확인됨! 블로그 크롤링 로직으로 분기: ${resolvedUrl}`);
      url = resolvedUrl; // 실제 블로그 URL로 교체하여 아래 블로그 로직에서 처리
    } else if (isNaverStore) {

      console.log(`[fetchSingleSource] 🛒 네이버 스토어 URL 감지 → crawlFromAffiliateLink로 정확한 상품 정보 수집`);

      // URL에서 스토어명과 상품번호 추출 (naver.me 단축 URL은 내부에서 리다이렉트 처리)
      const storeMatch = resolvedUrl.match(/(?:smartstore|brand)\.naver\.com\/([^\/\?]+)/);
      const productMatch = resolvedUrl.match(/products\/(\d+)/);
      const channelProductMatch = resolvedUrl.match(/channelProductNo=(\d+)/);
      const storeName = storeMatch ? storeMatch[1] : '';
      const productId = productMatch ? productMatch[1] : (channelProductMatch ? channelProductMatch[1] : '');
      const isBrandConnect = resolvedUrl.includes('brandconnect.naver.com');

      console.log(`[fetchSingleSource] 📎 스토어: "${storeName}", 상품번호: "${productId}", 단축URL: ${isShortUrl}, brandConnect: ${isBrandConnect}`);

      // ✅ [핵심] crawlFromAffiliateLink로 정확한 상품 정보 수집 (productId 기반 또는 단축 URL 리다이렉트)
      if ((storeName && productId) || isShortUrl || isBrandConnect) {
        try {
          const { crawlFromAffiliateLink } = await import('./crawler/productSpecCrawler.js');
          // [2026-08-06] 단축 URL 은 원본을 전달한다 — resolve 본(brandconnect)을 넘기면
          // 크롤러 환경에서 리다이렉트가 정지해(성인인증 상품 관찰 실측) naver.me 직접
          // 진입 경로(인증 게이트 대기 배선)에 도달하지 못한다. 중복 리다이렉트 비용은
          // HTTP HEAD 1회 수준.
          const productInfo = await crawlFromAffiliateLink(isShortUrl ? url : resolvedUrl);

          // [2026-09-03 라이브] 429 에러 페이지에서 스토어 제목("… : 네이버 스마트스토어")을 상품명으로 알고 가격 0·리뷰 0·스펙 없음인 채
          //   "성공"으로 넘어가 재료 0으로 글이 생성됐다. 빈 크롤은 결과 부족이다 — 아래 OG 폴백/실패 경로로 보낸다.
          const emptyCrawl = productInfo ? isEmptyProductCrawl({
            name: productInfo.name,
            price: productInfo.price,
            description: productInfo.description,
            specText: (productInfo as any).detailSpecText ?? (productInfo as any).specText,
            reviewTexts: productInfo.reviewTexts,
          }) : false;
          if (emptyCrawl) {
            console.warn(`[fetchSingleSource] ⚠️ 상품 정보가 비어 있음 — 상품명="${String(productInfo?.name || '').slice(0, 50)}", 가격·리뷰·스펙 없음 → 결과 부족(에러 페이지/429 가능성)`);
          }
          if (productInfo && productInfo.name && productInfo.name !== '상품명을 불러올 수 없습니다' && !emptyCrawl) {
            const productName = productInfo.name;
            const priceNum = parsePrice(productInfo.price);
            const priceLine = priceNum !== null ? `가격: ${priceNum.toLocaleString()}원\n` : '';
            const brand = productInfo.brand || storeName;
            const productDescription = productInfo.description || '';

            console.log(`[fetchSingleSource] 🎯 정확한 상품 매칭: "${productName}" (${priceNum !== null ? priceNum.toLocaleString() + '원' : '가격 미수집'})`);

            // [v2.11.135] This branch (naver.me/brandconnect entry — the URL
            // shape users actually paste) dropped the crawled reviews entirely:
            // rawText had no review section and no shoppingEvidence was
            // returned, so the P0 review guard saw 0 reviews and demoted every
            // 후기형 post to spec-analysis. Wire the same evidence snapshot the
            // general-mall branch uses.
            const crawledReviews = Array.isArray(productInfo.reviewTexts) ? productInfo.reviewTexts : [];
            const reviewSection = crawledReviews.length > 0
              ? `\n=== 실제 구매자 리뷰 (${productInfo.reviewCount ?? crawledReviews.length}건 중 발췌${productInfo.rating ? `, 평점 ${productInfo.rating}` : ''}) ===\n${crawledReviews.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n`
              : await buildCompetitorComparisonSection(productName);

            title = productName;
            content = `
상품명: ${productName}
${priceLine}브랜드: ${brand}
판매처: 네이버 스마트스토어

=== 제품 상세 정보 ===
${productDescription}
${reviewSection}`;
            images = productInfo.mainImage ? [productInfo.mainImage, ...(productInfo.galleryImages || [])] : [];

            const affiliateEvidence = buildShoppingEvidenceSnapshot({
              url,
              resolvedUrl,
              title: productName,
              description: productDescription,
              spec: '',
              price: productInfo.price != null ? String(productInfo.price) : '',
              reviews: crawledReviews,
              images,
              hasProductStructuredData: true,
            });

            console.log(`[fetchSingleSource] ✅ crawlFromAffiliateLink 성공: "${productName}" (설명 ${productDescription.length}자, 리뷰 ${crawledReviews.length}건, 이미지 ${images.length}개)`);

            return {
              title,
              content,
              publishedAt: new Date().toISOString(),
              images,
              keywords: [productName, brand].filter(Boolean),
              ...(affiliateEvidence.usable ? { shoppingEvidence: affiliateEvidence } : {}),
              success: true,
            };
          } else {
            console.warn(`[fetchSingleSource] ⚠️ crawlFromAffiliateLink 결과 부족`);
          }
        } catch (apiError) {
          console.warn(`[fetchSingleSource] ⚠️ crawlFromAffiliateLink 실패: ${(apiError as Error).message}`);
          if (apiError instanceof StoreProductGoneError) return { success: false, error: apiError.message };
        }
      }

      // ✅ [2026-03-22 FIX] crawlFromAffiliateLink 실패 시 OG 태그로 기본 정보 추출 폴백
      // 스마트스토어/브랜드스토어 URL을 넣어도 최소한 글 생성 가능하도록!
      console.warn(`[fetchSingleSource] ⚠️ crawlFromAffiliateLink 실패 → OG 태그 폴백 시도...`);
      try {
        const axios = (await import('axios')).default;
        const fallbackResp = await axios.get(resolvedUrl, {
          maxRedirects: 10,
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'ko-KR,ko;q=0.9',
          },
          validateStatus: () => true,
        });

        const html = typeof fallbackResp.data === 'string' ? fallbackResp.data : '';
        if (html.length > 100) {
          const ogTitle = (html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
            html.match(/<meta\s+content="([^"]+)"\s+property="og:title"/i))?.[1]?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").trim() || '';
          const ogDesc = (html.match(/<meta\s+property="og:description"\s+content="([^"]+)"/i) ||
            html.match(/<meta\s+name="description"\s+content="([^"]+)"/i))?.[1]?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").trim() || '';
          const ogImage = (html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) ||
            html.match(/<meta\s+content="([^"]+)"\s+property="og:image"/i))?.[1] || '';

          // JSON-LD에서 가격 정보 추출
          let price = 0;
          const jsonLdMatch = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
          if (jsonLdMatch) {
            try {
              const jsonLd = JSON.parse(jsonLdMatch[1]);
              if (jsonLd.offers?.price) price = parseInt(jsonLd.offers.price) || 0;
              else if (jsonLd.price) price = parseInt(jsonLd.price) || 0;
            } catch {}
          }

          const errorKeywords = ['에러', '오류', 'error', '차단', '캡차', '찾을 수 없', 'not found'];
          const isErrorPage = errorKeywords.some(k => ogTitle.toLowerCase().includes(k.toLowerCase()));

          if (ogTitle && ogTitle.length > 2 && !isErrorPage) {
            const storeNameFallback = (resolvedUrl.match(/(?:smartstore|brand)\.naver\.com\/([^\/\?]+)/)?.[1] || '네이버 스토어');
            console.log(`[fetchSingleSource] ✅ OG 태그 폴백 성공: "${ogTitle}" (${storeNameFallback})`);

            return {
              title: ogTitle,
              content: `
상품명: ${ogTitle}
${price > 0 ? `가격: ${price.toLocaleString()}원` : ''}
판매처: ${storeNameFallback} (네이버)

=== 상품 설명 ===
${ogDesc || `${ogTitle} 상품입니다.`}

이 제품은 ${storeNameFallback}에서 판매 중인 상품입니다.
`.trim(),
              publishedAt: new Date().toISOString(),
              images: ogImage ? [ogImage] : [],
              keywords: [ogTitle, storeNameFallback].filter(Boolean),
              success: true,
            };
          }
        }
      } catch (fallbackErr) {
        console.warn(`[fetchSingleSource] ⚠️ OG 태그 폴백도 실패: ${(fallbackErr as Error).message}`);
      }

      console.warn(`[fetchSingleSource] ❌ 스마트스토어/브랜드스토어 모든 방법 실패`);
      return { success: false, error: STORE_CRAWL_FAILED };
    }

    // 쇼핑커넥트 후기 모드에서는 도메인 허용목록에 없는 일반 쇼핑몰도
    // 구조화 상품 증거(가격/스펙/실제 구매후기)를 먼저 수집한다.
    const canProbeAsProductPage = options?.includeShoppingEvidence === true
      && !/\.xml$|\/rss/i.test(resolvedUrl)
      && !/blog\.naver\.com/i.test(resolvedUrl);
    if (canProbeAsProductPage) {
      try {
        const shoppingResult = await fetchShoppingImages(resolvedUrl, {
          imagesOnly: true,
          forceProductPage: true,
          naverClientId: options?.naverClientId,
          naverClientSecret: options?.naverClientSecret,
        });
        const shoppingEvidence = buildShoppingEvidenceSnapshot({
          url: resolvedUrl,
          resolvedUrl: shoppingResult.resolvedUrl,
          title: shoppingResult.title,
          description: shoppingResult.description,
          spec: shoppingResult.spec,
          price: shoppingResult.price,
          reviews: shoppingResult.reviews,
          images: shoppingResult.images,
          hasProductStructuredData: shoppingResult.hasProductStructuredData,
        });

        if (shoppingEvidence.usable) {
          console.log(`[fetchSingleSource] ✅ 일반 쇼핑몰 구조화 증거 수집: 후기 ${shoppingEvidence.productReviews.length}개`);
          return {
            title: shoppingEvidence.title,
            content: shoppingEvidence.rawText,
            publishedAt: new Date().toISOString(),
            images: shoppingEvidence.images,
            keywords: extractKeywordsFromText(shoppingEvidence.rawText),
            shoppingEvidence,
            success: true,
          };
        }
        console.log('[fetchSingleSource] ℹ️ 상품 증거가 부족해 일반 URL 수집 경로를 계속합니다.');
      } catch (shoppingError) {
        console.warn(`[fetchSingleSource] ⚠️ 일반 쇼핑몰 구조화 수집 실패, 일반 URL 경로 유지: ${(shoppingError as Error).message}`);
      }
    }

    // RSS 피드인 경우 기존 방식 사용
    if (/\.xml$|\/rss/i.test(url)) {
      const rssEntry = await fetchRssEntry(url);
      title = rssEntry.title;
      content = rssEntry.content;
      publishedAt = rssEntry.publishedAt;
      images = rssEntry.images;
    } else if (/blog\.naver\.com/i.test(url)) {
      // ✅ [2026-02-08] 네이버 블로그 URL은 smartCrawler 건너뛰고 직접 fetchArticleContent 사용
      // 이유: 네이버 블로그는 iframe 기반 CSR이라 일반 fetch/Puppeteer로 본문 추출 불가능
      // smartCrawler가 실패 → 검색 API 폴백 → URL 키워드로 *다른 글*을 소스로 사용하는 버그 방지
      console.log(`[fetchSingleSource] 📝 네이버 블로그 URL 감지 → fetchArticleContent 직접 사용 (smartCrawler 건너뜀)`);
      try {
        const article = await fetchArticleContent(url, options);
        title = article.title;
        content = article.content;
        publishedAt = article.publishedAt;
        images = article.images;

        // ✅ [2026-03-07 FIX] 프로필 콘텐츠 감지 → 거절
        if (content && isNaverBlogProfileContent(content)) {
          console.warn(`[fetchSingleSource] ⚠️ 블로그 프로필 콘텐츠 감지 → 거절 (본문이 아닌 블로그 소개)`);
          content = undefined;
        }

        // ✅ [2026-03-07 FIX] 임계값 200자로 상향 (프로필 텍스트 통과 방지)
        if (content && hasUsableSourceDepth(content)) {
          console.log(`[fetchSingleSource] ✅ 네이버 블로그 크롤링 성공: ${content.length}자, 이미지 ${images?.length || 0}개`);
        } else {
          console.log(`[fetchSingleSource] ⚠️ 네이버 블로그 본문이 짧음 (${content?.length || 0}자) → 모바일 API 폴백 시도`);
          // ✅ [2026-03-07 FIX] fetchWithPuppeteer 대신 모바일 API 사용 (iframe 미접근 → 프로필 추출 방지)
          try {
            const { fetchNaverBlogMobileApi, extractBlogParams } = await import('./naverBlogCrawler.js');
            const { blogId, logNo } = extractBlogParams(url);

            if (blogId && logNo) {
              console.log(`[fetchSingleSource] 📱 모바일 API 폴백: blogId=${blogId}, logNo=${logNo}`);
              const mobileResult = await fetchNaverBlogMobileApi(blogId, logNo, (msg: string) => {
                console.log(`[fetchSingleSource 모바일 API] ${msg}`);
              });

              if (mobileResult.content && hasUsableSourceDepth(mobileResult.content) && mobileResult.content.length > (content?.length || 0) && !isNaverBlogProfileContent(mobileResult.content)) {
                title = mobileResult.title || title;
                content = mobileResult.content;
                images = mobileResult.images || images;
                console.log(`[fetchSingleSource] ✅ 모바일 API 폴백 성공: ${content.length}자`);
              }
            }
          } catch (mobileError) {
            console.warn(`[fetchSingleSource] ⚠️ 모바일 API 폴백도 실패: ${(mobileError as Error).message}`);
          }
        }
      } catch (blogError) {
        console.error(`[fetchSingleSource] ❌ 네이버 블로그 크롤링 실패: ${(blogError as Error).message}`);
        // ✅ [2026-03-07 FIX] smartCrawler 대신 모바일 API 직접 시도 (프로필 추출 방지)
        try {
          const { fetchNaverBlogMobileApi, extractBlogParams } = await import('./naverBlogCrawler.js');
          const { blogId, logNo } = extractBlogParams(url);

          if (blogId && logNo) {
            console.log(`[fetchSingleSource] 📱 최후 모바일 API 시도: blogId=${blogId}, logNo=${logNo}`);
            const mobileResult = await fetchNaverBlogMobileApi(blogId, logNo, (msg: string) => {
              console.log(`[fetchSingleSource 최후 모바일 API] ${msg}`);
            });

            if (mobileResult.content && hasUsableSourceDepth(mobileResult.content) && !isNaverBlogProfileContent(mobileResult.content)) {
              title = mobileResult.title;
              content = mobileResult.content;
              images = mobileResult.images;
              console.log(`[fetchSingleSource] ✅ 최후 모바일 API 성공: ${content.length}자`);
            }
          }
        } catch (e) {
          console.warn(`[fetchSingleSource] ⚠️ 최후 모바일 API도 실패`);
        }
      }
    } else {
      // ✅ 일반 URL: smartCrawler 우선 사용 (쇼핑 API + 검색 API 폴백 포함!)
      try {
        console.log(`[fetchSingleSource] smartCrawler로 크롤링 시도: ${url}`);
        const crawlResult = await smartCrawler.crawl(url, {
          mode: 'auto',
          maxLength: 15000,
          extractImages: true,
          timeout: 20000,
        });

        // [2026-08-17] 성공한 크롤을 깊이 미달로 통째 폐기하지 않는다.
        //   실측(강원일보 338자 단신): 350자 게이트에 12자 미달 → 제목까지 버려져
        //   폴백이 전부 막히고 "URL 문자열 88자"만 AI에 투입 → 무관한 주제 환각.
        //   짧아도 제목+실본문이 있으면 유지 — 아래 "본문<500자 → 제목 기반 검색 보강"
        //   파이프가 정상 쿼리로 살을 붙인다.
        const crawledChars = crawlResult.content?.length || 0;
        if (crawlResult.content && crawledChars >= SHALLOW_GENERIC_URL_FLOOR_CHARS && crawlResult.title) {
          title = crawlResult.title;
          content = crawlResult.content;
          images = crawlResult.images;
          const deepEnough = hasUsableSourceDepth(content, { minChars: MIN_GENERIC_URL_SOURCE_CHARS, minParagraphs: MIN_GENERIC_URL_SOURCE_PARAGRAPHS });
          console.log(`[fetchSingleSource] ${deepEnough ? '✅' : '⚠️ 얕지만 유지 —'} smartCrawler ${content.length}자 (모드: ${crawlResult.mode})${deepEnough ? '' : ' → 제목 기반 검색 보강 경로로 계속'}`);
        } else {
          throw new Error(`smartCrawler 결과가 부족합니다 (${crawledChars}자)`);
        }
      } catch (smartCrawlerError) {
        // smartCrawler 실패 시 기존 fetchArticleContent로 폴백
        console.log(`[fetchSingleSource] ⚠️ smartCrawler 실패, fetchArticleContent로 폴백: ${(smartCrawlerError as Error).message}`);
        const article = await fetchArticleContent(url, options);
        title = article.title;
        content = article.content;
        publishedAt = article.publishedAt;
        images = article.images;
      }
    }

    // 키워드 추출
    const requiresArticleDepth = !isCommerceUrl && !/\.xml$|\/rss/i.test(resolvedUrl);
    if (requiresArticleDepth) {
      const isNaverBlogSource = /blog\.naver\.com|m\.blog\.naver\.com/i.test(resolvedUrl);
      const minChars = isNaverBlogSource ? MIN_URL_SOURCE_CHARS : MIN_GENERIC_URL_SOURCE_CHARS;
      const minParagraphs = isNaverBlogSource ? MIN_URL_SOURCE_PARAGRAPHS : MIN_GENERIC_URL_SOURCE_PARAGRAPHS;
      if (!hasUsableSourceDepth(content, { minChars, minParagraphs })) {
        const depth = getSourceDepth(content);
        // [2026-08-17] 일반 URL: 제목이 있고 최소 바닥(150자)을 넘는 실본문이면 throw 대신
        // 경고 후 계속 — 하류의 검색 보강이 제목("70대 몰던 승합차…")으로 재료를 채운다.
        // 바닥 미만이거나 제목이 없으면 기존대로 실패 처리 (쓰레기 추출 차단 유지).
        if (!isNaverBlogSource && title && depth.chars >= SHALLOW_GENERIC_URL_FLOOR_CHARS) {
          console.warn(`[fetchSingleSource] ⚠️ 얕은 본문 유지 (${depth.chars}자, ${depth.paragraphs}문단) — 검색 보강 경로로 진행`);
        } else {
          throw new Error(`URL 본문 수집이 너무 얕습니다 (${depth.chars}자, ${depth.paragraphs}문단). 다른 수집 경로가 필요합니다.`);
        }
      }
    }

    const fullText = `${title || ''} ${content || ''}`;
    const keywords = extractKeywordsFromText(fullText);

    return {
      title,
      content,
      publishedAt,
      images,
      keywords,
      success: true,
    };
  } catch (error) {
    return {
      success: false,
      error: (error as Error).message,
    };
  }
}

// [v2.11.135] Mobile unified-search shopping-block parser. shop.json dies on
// 2026-07-31 (notice 32564, no replacement); the mobile search page is SSR
// HTML, needs no API key, and was verified reachable live. Titles may carry
// small glued fragments (view counts) — acceptable for context-only material.
// Pure function, exported for tests.
export function parseMobileShoppingMarketItems(html: string): Array<{ title: string; price: number; mall?: string }> {
  // Inline emphasis tags (<mark> around the search term) must NOT split a
  // title, so they are stripped first. Every OTHER tag boundary becomes ';'
  // (already a list separator here) so text from unrelated elements can never
  // glue into a bogus product name.
  const text = (html || '')
    .replace(/<\/?(?:mark|b|strong|em)[^>]*>/gi, '')
    .replace(/<[^>]*>/g, ';')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'");
  const items: Array<{ title: string; price: number; mall?: string }> = [];
  const seen = new Set<string>();
  const priceRegex = /(\d{1,3}(?:,\d{3})+)원/g;
  let match: RegExpExecArray | null;
  while ((match = priceRegex.exec(text)) !== null && items.length < 12) {
    const price = Number(match[1].replace(/,/g, ''));
    if (!Number.isFinite(price) || price < 1000) continue;
    const before = text.slice(Math.max(0, match.index - 120), match.index);
    const namePart = before.split(/[;|]/).filter((segment) => segment.trim()).pop() || '';
    const title = namePart
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\d{4,}$/, '') // 조회수 등 붙어버린 숫자 꼬리 제거
      .trim()
      .substring(0, 60);
    if (title.length < 6 || /원$|무료배송|리뷰|찜하기|광고/.test(title)) continue;
    // Script/URL fragments (e.g. "site%3A...&where=m_web") are not products.
    if (/%[0-9A-Fa-f]{2}|https?:|www\.|[="{}\\]/.test(title)) continue;
    if (!/[가-힣]{2}/.test(title.replace(/\s/g, ''))) continue;
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 40);
    const mallMatch = after.match(/·\s*([^;|]{1,24})/);
    const key = `${title}:${price}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ title, price, ...(mallMatch ? { mall: mallMatch[1].trim() } : {}) });
  }
  return items;
}

async function fetchMobileShoppingMarketItems(query: string): Promise<Array<{ title: string; price: number; mall?: string }>> {
  try {
    const fetchImpl = await ensureFetch();
    const resp = await fetchImpl(
      `https://m.search.naver.com/search.naver?where=m&query=${encodeURIComponent(query)}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
          'Accept-Language': 'ko-KR,ko;q=0.9',
        },
        signal: AbortSignal.timeout?.(12000),
      },
    );
    if (!resp.ok) return [];
    return parseMobileShoppingMarketItems(await resp.text());
  } catch {
    return [];
  }
}

// [v2.11.133] Review-less affiliate posts degrade into spec re-listing. Feed the
// model market context (price band + similar listings) so it can write
// comparison-criteria content instead. The block is labeled context-only:
// swapping the subject product from search results was a past bug
// (contentGenerator.ts "다른 제품 rawText 대체" regression) — never let these
// items become the post subject. Failures are silently non-fatal.
// [v2.11.135] Source chain: shop.json API first (works until 2026-07-31) →
// mobile-search HTML parse afterwards, so this feature survives the sunset.
export async function buildCompetitorComparisonSection(productName: string): Promise<string> {
  try {
    const query = (productName || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ');
    if (!query) return '';

    let entries: Array<{ title: string; price: number; mall?: string }> = [];
    try {
      const { searchShopping, stripHtmlTags } = await import('./naverSearchApi.js');
      const result = await searchShopping({ query, display: 10, sort: 'sim' });
      entries = (result?.items || [])
        .filter((it) => it?.title && it?.lprice)
        .map((it) => ({
          title: stripHtmlTags(String(it.title)).substring(0, 60),
          price: Number(it.lprice),
          ...(it.mallName ? { mall: it.mallName } : {}),
        }));
    } catch {
      // searchShopping never throws today, but keep this branch airtight.
    }

    if (entries.filter((e) => Number.isFinite(e.price) && e.price > 0).length < 3) {
      entries = await fetchMobileShoppingMarketItems(query);
    }
    const usable = entries.filter((e) => e.title && Number.isFinite(e.price) && e.price > 0);
    if (usable.length < 3) return '';

    const prices = usable.map((e) => e.price);
    const band = `유사 상품 가격대: ${Math.min(...prices).toLocaleString()}원 ~ ${Math.max(...prices).toLocaleString()}원\n`;
    const lines = usable.slice(0, 8).map((e, i) =>
      `${i + 1}. ${e.title} — ${e.price.toLocaleString()}원${e.mall ? ` (${e.mall})` : ''}`);
    console.log(`[sourceAssembler] 🛒 리뷰 0건 → 유사 상품 비교 재료 ${lines.length}건 주입 ("${query}")`);
    return `\n=== 유사 상품 시장 맥락 (비교 기준용 참고 자료) ===\n`
      + `⚠️ 아래는 비교 기준을 세우기 위한 시장 맥락입니다. 글의 주제 상품을 바꾸거나 아래 상품을 주인공으로 쓰지 마세요. 아래 가격을 주제 상품의 가격으로 쓰지 마세요.\n`
      + band + lines.join('\n') + '\n';
  } catch (error) {
    console.warn(`[sourceAssembler] 유사 상품 비교 재료 수집 실패 (무시): ${(error as Error).message}`);
    return '';
  }
}

export async function assembleContentSource(input: SourceAssemblyInput): Promise<AssembledSource> {
  const warnings: string[] = [];

  // keywords가 array인지 확인하고 안전하게 처리
  let keywords: string[] = [];
  try {
    const rawKeywords = input.keywords as any; // 타입 단언으로 안전하게 처리

    if (Array.isArray(rawKeywords)) {
      keywords = rawKeywords.map((keyword: string) => keyword.trim()).filter(Boolean);
    } else if (typeof rawKeywords === 'string') {
      // string인 경우 콤마나 공백으로 분리
      keywords = rawKeywords.split(/[,;\s]+/).map((k: string) => k.trim()).filter(Boolean);
    } else if (rawKeywords != null && rawKeywords !== undefined && rawKeywords !== '') {
      // 다른 타입인 경우 string으로 변환 후 분리
      keywords = String(rawKeywords).split(/[,;\s]+/).map((k: string) => k.trim()).filter(Boolean);
    }
  } catch (error) {
    console.warn('[Keywords] 키워드 파싱 오류:', error);
    keywords = [];
  }
  const draft = input.draftText?.trim() || '';
  const baseText = input.baseText?.trim() || '';
  // rssUrl이 배열일 수도 있고 문자열일 수도 있음
  let rssUrlInput = '';
  if (Array.isArray(input.rssUrl)) {
    rssUrlInput = input.rssUrl[0]?.trim() || '';
  } else if (typeof input.rssUrl === 'string') {
    rssUrlInput = input.rssUrl.trim();
  }

  // ✅ 네이버 API 키 확인
  const naverClientId = input.naverClientId || process.env.NAVER_CLIENT_ID;
  const naverClientSecret = input.naverClientSecret || process.env.NAVER_CLIENT_SECRET;
  const hasNaverApi = naverSearchAvailable(naverClientId, naverClientSecret);

  // [2026-12-29] Coupang and Toss close their product pages to the app, so their links are never opened (crawler/coupangLink).
  const { coupang: coupangLinks, others: otherLinks } = splitCoupangLinks(rssUrlInput);
  const closedShop = nameLedShop(coupangLinks[0]) || '쿠팡';
  if (coupangLinks.length > 0 && !otherLinks) {
    // [2026-12-30] 「쿠팡 화면 가져오기」: the page the owner copied names the product itself.
    const copied = findCoupangPage(coupangLinks[0]);
    return buildCoupangSource({
      url: coupangLinks[0],
      copied,
      name: copied?.page.name ?? requireCoupangProductName({
        keywords: input.keywords,
        titles: [(input as any).manualTitleOverride, (input as any).title, baseText],
        personalExperience: input.personalExperience,
        shop: closedShop,
      }),
      personalExperience: input.personalExperience,
      draftText: draft,
      generator: input.generator,
      articleType: input.articleType,
      targetAge: input.targetAge,
    }, {
      research: (source, keyword) => withProductResearch(source, 'affiliate', naverClientId, naverClientSecret, keyword),
      comparison: buildCompetitorComparisonSection,
      canSearch: hasNaverApi,
    });
  }
  if (coupangLinks.length > 0) {
    rssUrlInput = otherLinks;
    warnings.push(`${closedShop} 링크는 앱에서 열리지 않아 함께 넣은 다른 링크로 자료를 모읍니다.`);
  }

  // ✅ [2026-03-15 FIX] naver.me, brandconnect.naver.com 단축 URL도 스마트스토어로 간주
  // 단축 URL이면 isNaverStoreUrl=false가 되어 검색 API 폴백 차단이 전부 우회되는 치명적 버그 수정
  const isNaverStoreUrl = rssUrlInput.includes('smartstore.naver.com') || rssUrlInput.includes('brand.naver.com') || rssUrlInput.includes('naver.me') || rssUrlInput.includes('brandconnect.naver.com');

  // ✅ 디버그 로그 (항상 출력)
  console.log(`\n📋 [assembleContentSource] 입력 분석:`);
  console.log(`   - rssUrlInput: "${rssUrlInput.substring(0, 60)}${rssUrlInput.length > 60 ? '...' : ''}"`);
  console.log(`   - isNaverStoreUrl: ${isNaverStoreUrl}`);
  console.log(`   - hasNaverApi: ${hasNaverApi} (clientId: ${!!naverClientId}, secret: ${!!naverClientSecret})`);

  if (isNaverStoreUrl) {
    console.log(`\n🛒 [스마트스토어 감지] crawlFromAffiliateLink로 직접 상품 정보 수집!`);
    console.log(`   URL: ${rssUrlInput.substring(0, 80)}...`);

    // URL에서 스토어명과 상품번호 추출
    const storeMatch = rssUrlInput.match(/(?:smartstore|brand)\.naver\.com\/([^\/\?]+)/);
    const productMatch = rssUrlInput.match(/products\/(\d+)/);
    const storeName = storeMatch ? storeMatch[1] : '';
    const productId = productMatch ? productMatch[1] : '';

    console.log(`   📎 스토어: "${storeName}", 상품번호: "${productId}"`);

    if (storeName && productId) {
      try {
        // ✅ [핵심 수정] crawlFromAffiliateLink로 직접 상품 정보 수집!
        // 검색 API는 상품번호로 검색하면 엉뚱한 상품이 나옴
        console.log(`[crawlFromAffiliateLink] 직접 API 호출로 상품 정보 수집!`);
        const { crawlFromAffiliateLink } = await import('./crawler/productSpecCrawler.js');
        const productInfo = await crawlFromAffiliateLink(rssUrlInput);

        if (productInfo && productInfo.name && productInfo.name !== '상품명을 불러올 수 없습니다') {
          const productName = productInfo.name;
          const priceNum = parsePrice(productInfo.price);
          const priceLine = priceNum !== null ? `가격: ${priceNum.toLocaleString()}원\n` : '';
          const brand = productInfo.brand || storeName;
          const category = 'shopping'; // crawlFromAffiliateLink는 카테고리 정보 없음

          console.log(`   🎯 직접 API 수집 성공: "${productName}" (${priceNum !== null ? priceNum.toLocaleString() + '원' : '가격 미수집'})`);

          // ✅ [2026-01-21 100점 수정] 제품 설명 포함!
          const productDescription = productInfo.description || '';
          console.log(`   📝 제품 설명: ${productDescription.length}자`);

          // [2026-06-12] JSON-LD 리뷰 → P0 리뷰 가드(SPEC-REVIEW-001) 입력 배선.
          // productReviews/productSpec/productPrice 필드는 2026-01-30 설계 후
          // 생산자가 0곳이라 가드가 항상 reviews=0으로 발동, 글이 2섹션으로
          // 축소되던 dead-wiring (라이브 실측).
          const crawledReviews = Array.isArray(productInfo.reviewTexts) ? productInfo.reviewTexts : [];
          const reviewSection = crawledReviews.length > 0
            ? `\n=== 실제 구매자 리뷰 (${productInfo.reviewCount ?? crawledReviews.length}건 중 발췌${productInfo.rating ? `, 평점 ${productInfo.rating}` : ''}) ===\n${crawledReviews.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n`
            // [v2.11.133] No reviews -> inject market context so the post can
            // pivot to comparison criteria instead of re-listing specs.
            : await buildCompetitorComparisonSection(productName);

          // 즉시 source 객체 반환 (크롤링 없이!)
          const source: ContentSource = {
            sourceType: 'custom_text',
            url: rssUrlInput,
            title: productName,
            // ✅ [핵심] rawText에 실제 제품 설명 포함!
            rawText: `
상품명: ${productName}
${priceLine}브랜드: ${brand}
판매처: 네이버 스마트스토어

=== 제품 상세 정보 ===
${productDescription}
${reviewSection}
`,
            productPrice: priceNum !== null ? `${priceNum.toLocaleString()}원` : undefined,
            productSpec: productDescription.length >= 80 ? productDescription : undefined,
            productReviews: crawledReviews.length > 0 ? crawledReviews : undefined,
            crawledTime: new Date().toISOString(),
            categoryHint: 'shopping_review',
            metadata: {
              keywords: [productName, brand].filter(Boolean),
              // ✅ [v1.4.77 P1] Zod 스키마 대체 경량 validator 경유 — 0/NaN/"0원" 원천 차단
              productInfo: validateProductInfo({
                name: productName,
                price: priceNum,
                brand,
                description: productDescription,
              }).data,
            },
            generator: input.generator ?? 'gemini',
            articleType: (input as any).articleType || 'shopping_review',
            targetTraffic: 'viral',
            targetAge: input.targetAge ?? 'all',
            isReviewType: true,
            personalExperience: input.personalExperience,
            images: productInfo.mainImage ? [productInfo.mainImage, ...(productInfo.galleryImages || [])] : [],
            // ✅ [2026-02-01 FIX] collectedImages에도 저장하여 renderer에서 중복 크롤링 방지
            collectedImages: productInfo.mainImage ? [productInfo.mainImage, ...(productInfo.galleryImages || [])] : [],
          };

          const enriched = await withProductResearch(source, (input as any).contentMode, naverClientId, naverClientSecret, keywords[0]);

          console.log(`   ✅ crawlFromAffiliateLink 상품 정보 수집 완료! 이미지: ${source.images?.length || 0}개, 설명: ${productDescription.length}자`);

          return {
            source: enriched,
            // [v2.11.134] Surface the review-evidence tier in the user-visible
            // log so review-less(=spec-analysis) publishes are identifiable.
            warnings: [`✅ 직접 API로 "${productName}" 정보 수집 완료! (설명 ${productDescription.length}자, 구매자 리뷰 ${crawledReviews.length}건${crawledReviews.length === 0 ? ' — 스펙 분석 모드로 진행' : ''})`],
          };
        } else {
          // ✅ [2026-03-15 FIX] 1회 재시도 - 간헐적 크롤링 실패 대응
          console.log(`   ⚠️ crawlFromAffiliateLink 1차 실패 - 2초 후 재시도...`);
          await new Promise(r => setTimeout(r, 2000));
          try {
            const retryInfo = await crawlFromAffiliateLink(rssUrlInput);
            if (retryInfo && retryInfo.name && retryInfo.name !== '상품명을 불러올 수 없습니다') {
              const retryName = retryInfo.name;
              const retryPriceNum = parsePrice(retryInfo.price);
              const retryPriceLine = retryPriceNum !== null ? `가격: ${retryPriceNum.toLocaleString()}원\n` : '';
              const retryDesc = retryInfo.description || '';
              const retryBrand = retryInfo.brand || storeName;
              console.log(`   🎯 재시도 성공: "${retryName}" (${retryPriceNum !== null ? retryPriceNum.toLocaleString() + '원' : '가격 미수집'})`);
              const retryReviews = Array.isArray(retryInfo.reviewTexts) ? retryInfo.reviewTexts : [];
              const retrySource: ContentSource = {
                sourceType: 'custom_text',
                url: rssUrlInput,
                title: retryName,
                rawText: `\n상품명: ${retryName}\n${retryPriceLine}브랜드: ${retryBrand}\n판매처: 네이버 스마트스토어\n\n=== 제품 상세 정보 ===\n${retryDesc}\n${retryReviews.length > 0 ? `\n=== 실제 구매자 리뷰 (발췌) ===\n${retryReviews.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n` : await buildCompetitorComparisonSection(retryName)}`,
                productPrice: retryPriceNum !== null ? `${retryPriceNum.toLocaleString()}원` : undefined,
                productSpec: retryDesc.length >= 80 ? retryDesc : undefined,
                productReviews: retryReviews.length > 0 ? retryReviews : undefined,
                crawledTime: new Date().toISOString(),
                categoryHint: 'shopping_review',
                metadata: { keywords: [retryName, retryBrand].filter(Boolean), productInfo: { name: retryName, price: retryPriceNum ?? 0, brand: retryBrand, description: retryDesc } },
                generator: input.generator ?? 'gemini',
                articleType: (input as any).articleType || 'shopping_review',
                targetTraffic: 'viral',
                targetAge: input.targetAge ?? 'all',
                isReviewType: true,
                personalExperience: input.personalExperience,
                images: retryInfo.mainImage ? [retryInfo.mainImage, ...(retryInfo.galleryImages || [])] : [],
                collectedImages: retryInfo.mainImage ? [retryInfo.mainImage, ...(retryInfo.galleryImages || [])] : [],
              };
              const enriched = await withProductResearch(retrySource, (input as any).contentMode, naverClientId, naverClientSecret, keywords[0]);
              return { source: enriched, warnings: [`✅ 재시도로 "${retryName}" 정보 수집 완료! (구매자 리뷰 ${retryReviews.length}건${retryReviews.length === 0 ? ' — 스펙 분석 모드로 진행' : ''})`] };
            } else {
              console.log(`   ⚠️ crawlFromAffiliateLink 재시도도 실패 - 폴백 진행`);
            }
          } catch (retryErr) {
            if (retryErr instanceof StoreProductGoneError) throw retryErr;
            console.warn(`   ⚠️ crawlFromAffiliateLink 재시도 실패: ${(retryErr as Error).message}`);
          }
        }
      } catch (apiError) {
        if (apiError instanceof StoreProductGoneError) throw apiError; // a second look shows the same page
        // ✅ [2026-03-15 FIX] 1회 재시도 - 간헐적 크롤링 실패 대응
        console.warn(`   ⚠️ crawlFromAffiliateLink 1차 실패: ${(apiError as Error).message} → 2초 후 재시도...`);
        await new Promise(r => setTimeout(r, 2000));
        try {
          const { crawlFromAffiliateLink: retryCrawl } = await import('./crawler/productSpecCrawler.js');
          const retryInfo = await retryCrawl(rssUrlInput);
          if (retryInfo && retryInfo.name && retryInfo.name !== '상품명을 불러올 수 없습니다') {
            const retryName = retryInfo.name;
            const retryPriceNum = parsePrice(retryInfo.price);
            const retryPriceLine = retryPriceNum !== null ? `가격: ${retryPriceNum.toLocaleString()}원\n` : '';
            const retryDesc = retryInfo.description || '';
            const retryBrand = retryInfo.brand || storeName;
            const retryReviews = Array.isArray(retryInfo.reviewTexts) ? retryInfo.reviewTexts : [];
            console.log(`   🎯 재시도 성공: "${retryName}" (${retryPriceNum !== null ? retryPriceNum.toLocaleString() + '원' : '가격 미수집'})`);
            const retrySource: ContentSource = {
              sourceType: 'custom_text',
              url: rssUrlInput,
              title: retryName,
              rawText: `\n상품명: ${retryName}\n${retryPriceLine}브랜드: ${retryBrand}\n판매처: 네이버 스마트스토어\n\n=== 제품 상세 정보 ===\n${retryDesc}\n${retryReviews.length > 0 ? `\n=== 실제 구매자 리뷰 (발췌) ===\n${retryReviews.map((r, i) => `${i + 1}. ${r}`).join('\n')}\n` : ''}`,
              productPrice: retryPriceNum !== null ? `${retryPriceNum.toLocaleString()}원` : undefined,
              productSpec: retryDesc.length >= 80 ? retryDesc : undefined,
              productReviews: retryReviews.length > 0 ? retryReviews : undefined,
              crawledTime: new Date().toISOString(),
              categoryHint: 'shopping_review',
              metadata: { keywords: [retryName, retryBrand].filter(Boolean), productInfo: { name: retryName, price: retryPriceNum, brand: retryBrand, description: retryDesc } },
              generator: input.generator ?? 'gemini',
              articleType: (input as any).articleType || 'shopping_review',
              targetTraffic: 'viral',
              targetAge: input.targetAge ?? 'all',
              isReviewType: true,
              personalExperience: input.personalExperience,
              images: retryInfo.mainImage ? [retryInfo.mainImage, ...(retryInfo.galleryImages || [])] : [],
              collectedImages: retryInfo.mainImage ? [retryInfo.mainImage, ...(retryInfo.galleryImages || [])] : [],
            };
            const enriched = await withProductResearch(retrySource, (input as any).contentMode, naverClientId, naverClientSecret, keywords[0]);
            return { source: enriched, warnings: [`✅ 재시도로 "${retryName}" 정보 수집 완료!`] };
          }
        } catch (retryErr2) {
          console.warn(`   ⚠️ crawlFromAffiliateLink 재시도도 실패: ${(retryErr2 as Error).message}`);
        }
        // 재시도도 실패 시 기존 로직으로 폴백
      }
    }
  }

  // ✅✅✅ 네이버 API 우선 사용 (빠르고 안정적!) ✅✅✅
  // ✅ [2026-03-08 FIX] 네이버 블로그 URL이 있으면 검색 API 우선 수집 건너뜀 (엉뚱한 콘텐츠 방지)
  // ✅ [2026-03-15 FIX] 스마트스토어 URL이면 검색 API 우선 수집 건너뜀 (다른 제품 콘텐츠 주입 방지)
  // ✅ [2026-03-25 FIX] 명시적 URL 입력 시 검색 API 우선 수집 건너뜀 (노이즈 오염 방지)
  let naverApiContent = '';
  const searchQuery = (baseText && baseText.length > 0 && baseText.length < 200 ? baseText : '') || (keywords.length > 0 ? keywords.slice(0, 5).join(' ') : '');
  const hasExplicitNaverBlogUrlGlobal = /blog\.naver\.com/i.test(rssUrlInput);
  // ✅ [2026-03-25 FIX] URL이 명시적으로 입력된 경우 → 해당 URL 크롤링 결과를 우선 사용
  // 검색 API가 URL과 무관한 키워드 기반 콘텐츠를 가져와 baseBody를 덮어씌우는 문제 방지
  const hasExplicitUrl = rssUrlInput.length > 0 && /^https?:\/\//i.test(rssUrlInput);

  if (hasNaverApi && searchQuery && !hasExplicitNaverBlogUrlGlobal && !isNaverStoreUrl && !hasExplicitUrl) {
    console.log(`\n🚀 [네이버 API 우선] 빠른 콘텐츠 수집 시작! 검색어: "${searchQuery}"`);
    const startTime = Date.now();

    try {
      const contentMode = (input as any).contentMode;
      // Started first so it runs beside the searches and article reading.
      const transcripts = transcriptsFor(searchQuery, contentMode === 'business' || contentMode === 'custom');
      const naverResult = await collectNaverSearchContent(searchQuery, naverClientId!, naverClientSecret!);

      // [2026-12-26] A thin search result used to throw away what the videos about the keyword had said.
      if (naverResult.content.length > 1000 || (await transcripts).length > 0) {
        // [2026-08-28] 스니펙만으로는 답이 안 된다.
        //   검색 API 가 주는 description 은 100~200자 미리보기라, 기사 속
        //   "오는 29일" 처럼 **월이 빠진 날짜**와 잘린 고유명사만 남는다.
        //   실측(스트레이 키즈): 재료에 "8월 29일"은 없고 "오는 29일"만 있어
        //   세 엔진이 모두 월 없는 날짜를 그대로 옮겼다.
        //   collectContentFromPlatforms 는 이미 상위글 본문을 함께 쓰고 있었는데
        //   이 경로만 스니펙에 멈춰 있었다. 같은 병합 방식을 그대로 가져온다.
        //   본문을 앞에 둔다 — 뒤에서 잘리면 사실이 아니라 스니펙이 잘려야 한다.
        //   크롤링이라 API 과금은 없고, 시간 예산(20초)은 함수 안에 박혀 있다.
        //   실패하면 기존 스니펙 동작 그대로다.
        let mergedContent = naverResult.content;
        let fullTextCount = 0;
        try {
          const fullTextDeadline = Date.now() + FULLTEXT_COLLECT_BUDGET_MS;
          const articles = contentMode === 'business' ? EMPTY_FULL_TEXTS : await collectTopArticleFullTexts(
            searchQuery, naverClientId!, naverClientSecret!, console.log, fullTextDeadline,
          );
          const fullTexts = appendTranscripts(articles, await transcripts);
          if (fullTexts.text) {
            mergedContent = `${fullTexts.text}

=== 검색 결과 스니펙 (맥락 참고용) ===
${naverResult.content}`;
            fullTextCount = fullTexts.count;
          }
        } catch (fullTextError) {
          console.warn(`⚠️ [상위글 본문] 수집 실패 — 스니펙만 사용: ${(fullTextError as Error).message}`);
        }

        naverApiContent = mergedContent;
        const fullTextNote = fullTextCount > 0 ? ` + 상위글 본문 ${fullTextCount}건` : '';
        warnings.push(`✅ 네이버 API로 ${naverResult.totalChars}자${fullTextNote} 수집 완료! (${Date.now() - startTime}ms)`);
        console.log(`✅ [네이버 API] ${naverResult.totalChars}자${fullTextNote} 수집 성공! (${Date.now() - startTime}ms)`);
      } else {
        console.log(`⚠️ [네이버 API] 결과가 부족합니다 (${naverResult.content.length}자). 크롤링으로 보충...`);
      }
    } catch (error) {
      console.warn(`⚠️ [네이버 API] 실패: ${(error as Error).message}`);
    }
  } else if (hasExplicitUrl && hasNaverApi) {
    // ✅ [2026-03-25 FIX] 명시적 URL 입력 시 검색 API 우선 수집 건너뜀
    console.log(`[네이버 API 우선] ⛔ 명시적 URL 입력 감지 (${rssUrlInput.substring(0, 50)}...) → 검색 API 우선 수집 건너뜀 (URL 크롤링 결과 우선)`);
  } else if (hasExplicitNaverBlogUrlGlobal && hasNaverApi) {
    console.log(`[네이버 API 우선] ⛔ 네이버 블로그 URL 감지 → 검색 API 우선 수집 건너뜀 (엉뚱한 콘텐츠 방지)`);
  } else if (isNaverStoreUrl && hasNaverApi) {
    // ✅ [2026-03-15 FIX] 스마트스토어 URL일 때 검색 API로 다른 제품 정보 가져오는 것 방지
    console.log(`[네이버 API 우선] ⛔ 스마트스토어 URL 감지 → 검색 API 우선 수집 건너뜀 (다른 제품 콘텐츠 주입 방지)`);
  }

  // 수동 제목 입력 시 자동 RSS 검색 (네이버 API 결과가 부족할 때만)
  if (!rssUrlInput && baseText && baseText.length > 0 && baseText.length < 200 && naverApiContent.length < 2000) {
    // baseText가 짧으면 제목으로 간주하고 RSS 자동 검색
    console.log(`[자동 RSS 검색] 제목 "${baseText}"로 RSS 검색 시작...`);
    try {
      const { searchAllRssSources } = await import('./rssSearcher.js');
      const searchedUrls = await searchAllRssSources(baseText, {
        maxPerSource: 5, // ✅ 네이버 API가 있으면 RSS는 보조 역할
        // ✅ [2026-02-08] sources 생략 → 기본값 9개 소스 전체 검색
      });

      if (searchedUrls.length > 0) {
        // 최대 10개 URL만 사용 (네이버 API가 메인이므로 축소)
        const selectedUrls = searchedUrls.slice(0, 10);
        rssUrlInput = selectedUrls.join('\n');
        warnings.push(`✅ RSS 보조 검색: ${selectedUrls.length}개 URL 발견`);
        console.log(`[자동 RSS 검색] ${selectedUrls.length}개의 URL을 보조로 수집`);
      }
    } catch (error) {
      console.error(`[자동 RSS 검색] 오류:`, (error as Error).message);
    }
  }

  // 여러 URL 파싱 (줄바꿈, 쉼표, 세미콜론으로 구분)
  const urlPatterns = rssUrlInput
    .split(/[\n\r,;]+/)
    .map(url => url.trim())
    .filter(url => url.length > 0 && /^https?:\/\//i.test(url));

  let baseTitle = baseText.length < 100 ? baseText : '';  // 짧으면 제목으로 사용
  let baseBody = baseText.length >= 100 ? baseText : '';  // 길면 본문으로 사용
  let published = '';
  const extractedImages: string[] = [];
  const allUrls: string[] = [];
  let shoppingEvidence: ShoppingEvidenceSnapshot | undefined;
  let crawledOk = false;

  // ✅ 네이버 API 결과를 우선 적용 (빠르고 안정적!)
  if (naverApiContent.length > 500) {
    baseBody = naverApiContent;
    console.log(`✅ [네이버 API] 기본 본문으로 ${naverApiContent.length}자 설정`);
  }

  if (urlPatterns.length > 0) {
    console.log(`[다중 소스 크롤링] ${urlPatterns.length}개의 URL을 크롤링합니다...`);

    // ✅ 쇼핑커넥트 후기 모드는 고정 도메인 목록 밖의 상품 페이지도
    // 가격/스펙/실제 구매후기 구조를 보존해서 수집한다.
    const includeShoppingEvidence = input.isReviewType === true
      || input.articleType === 'shopping_review'
      || input.articleType === 'shopping_expert_review'
      || input.articleType === 'product_review';
    const crawlOptions = {
      ...(hasNaverApi ? { naverClientId: naverClientId!, naverClientSecret: naverClientSecret! } : {}),
      includeShoppingEvidence,
    };

    // 여러 소스를 병렬로 크롤링 (✅ 네이버 API 키 전달)
    const crawlResults = await Promise.allSettled(
      urlPatterns.map(url => fetchSingleSource(url, crawlOptions))
    );

    const successfulSources: Array<{ title?: string; content?: string; publishedAt?: string; images?: string[]; keywords?: string[]; shoppingEvidence?: ShoppingEvidenceSnapshot; url: string; relevanceScore?: number }> = [];

    crawlResults.forEach((result, index) => {
      const url = urlPatterns[index];
      allUrls.push(url);

      if (result.status === 'fulfilled' && result.value.success) {
        const source = result.value;
        successfulSources.push({
          title: source.title,
          content: source.content,
          publishedAt: source.publishedAt,
          images: source.images,
          keywords: source.keywords,
          shoppingEvidence: source.shoppingEvidence,
          url,
        });

        if (!shoppingEvidence && source.shoppingEvidence?.usable) {
          shoppingEvidence = source.shoppingEvidence;
          warnings.push(
            source.shoppingEvidence.productReviews.length > 0
              ? `✅ 실제 구매자 후기 ${source.shoppingEvidence.productReviews.length}건을 글 생성 근거로 연결했습니다.`
              : 'ℹ️ 구매자 후기 본문을 수집하지 못해 확인된 상품 정보만 사용합니다. 없는 사용 경험은 만들지 않습니다.',
          );
        }

        // 이미지 수집
        if (source.images && source.images.length > 0) {
          extractedImages.push(...source.images);
        }
      } else {
        const errorMsg = result.status === 'fulfilled'
          ? result.value.error
          : (result.reason as Error).message;
        warnings.push(`URL 크롤링 실패 (${url}): ${errorMsg}`);
        console.warn(`[크롤링 실패] ${url}:`, errorMsg);
      }
    });

    // 주제 관련성 검사 (여러 소스가 있을 때)
    if (successfulSources.length > 1) {
      const firstSourceKeywords = successfulSources[0]?.keywords || [];

      successfulSources.forEach((source, index) => {
        if (index === 0) {
          source.relevanceScore = 1.0; // 첫 번째 소스는 기준
          return;
        }

        const sourceKeywords = source.keywords || [];
        const similarity = calculateTopicSimilarity(firstSourceKeywords, sourceKeywords);
        source.relevanceScore = similarity;

        // 관련성 낮은 소스 경고
        if (similarity < 0.2) {
          const sourceTitle = source.title || `소스 ${index + 1}`;
          warnings.push(`⚠️ 주제 불일치: "${sourceTitle}" (${urlPatterns[index]})는 첫 번째 소스와 주제가 다릅니다. (유사도: ${Math.round(similarity * 100)}%)`);
          console.warn(`[주제 불일치] ${sourceTitle}: 유사도 ${Math.round(similarity * 100)}%`);
        } else if (similarity < 0.5) {
          const sourceTitle = source.title || `소스 ${index + 1}`;
          warnings.push(`⚠️ 주제 관련성 낮음: "${sourceTitle}" (${urlPatterns[index]})는 첫 번째 소스와 약간 다른 주제일 수 있습니다. (유사도: ${Math.round(similarity * 100)}%)`);
          console.warn(`[주제 관련성 낮음] ${sourceTitle}: 유사도 ${Math.round(similarity * 100)}%`);
        }
      });
    }

    if (successfulSources.length > 0) {
      crawledOk = true;
      console.log(`[다중 소스 크롤링 완료] ${successfulSources.length}/${urlPatterns.length}개 성공`);

      // 여러 소스의 제목 통합 (첫 번째 제목을 기본으로, 나머지는 참고용)
      const titles = successfulSources
        .map(s => s.title)
        .filter((t): t is string => !!t && t.trim().length > 0);

      if (titles.length > 0) {
        baseTitle = titles[0];
        if (titles.length > 1) {
          // 여러 제목이 있으면 첫 번째를 기본으로, 나머지는 본문에 참고 정보로 포함
          console.log(`[제목 통합] ${titles.length}개의 제목 발견: ${titles.join(', ')}`);
        }
      }

      // 여러 소스의 본문 통합
      const contents = successfulSources
        .map(s => s.content)
        .filter((c): c is string => !!c && c.trim().length > 0);

      if (contents.length > 0) {
        // 중복 제거 및 통합
        const uniqueContents: string[] = [];
        const seenContent = new Set<string>();

        for (const content of contents) {
          // 내용의 해시를 생성하여 중복 제거 (간단한 방법: 첫 100자 기준)
          const contentHash = content.substring(0, 100).trim();
          if (!seenContent.has(contentHash) && content.length > 50) {
            seenContent.add(contentHash);
            uniqueContents.push(content);
          }
        }

        // 여러 소스의 내용을 구분자와 함께 통합
        if (uniqueContents.length === 1) {
          baseBody = uniqueContents[0];
        } else if (uniqueContents.length > 1) {
          // 관련성 점수에 따라 정렬 (높은 관련성 우선)
          const contentWithRelevance = uniqueContents.map((content, idx) => ({
            content,
            relevance: successfulSources[idx]?.relevanceScore ?? 1.0,
            title: successfulSources[idx]?.title || `소스 ${idx + 1}`,
            url: successfulSources[idx]?.url || '',
          }));

          // 관련성 점수로 정렬 (높은 것부터)
          contentWithRelevance.sort((a, b) => b.relevance - a.relevance);

          // 관련성 매우 낮은 소스(0.2 미만)는 별도 섹션으로 분리
          const relevantContents = contentWithRelevance.filter(c => c.relevance >= 0.2);
          const irrelevantContents = contentWithRelevance.filter(c => c.relevance < 0.2);

          if (relevantContents.length > 0) {
            baseBody = relevantContents
              .map((item) => {
                const relevanceNote = item.relevance < 0.5 && item.relevance >= 0.2
                  ? ` (참고: 관련성 ${Math.round(item.relevance * 100)}%)`
                  : '';
                return `[${item.title}${relevanceNote}]\n${item.content}`;
              })
              .join('\n\n---\n\n');

            // 관련성 낮은 소스가 있으면 별도 섹션으로 추가
            if (irrelevantContents.length > 0) {
              // [2026-09-15] The per-item label used to carry a diagnostic ("주제 불일치 (유사도 5%)").
              //   The model copied it into the post's summary table as if it were a fact ("화면 표기 | Google News 주제 불일치 유사도 5%").
              //   The section header below already tells the model these sources are less relevant; the number is ours, not the reader's.
              baseBody += '\n\n=== 관련성 낮은 추가 정보 ===\n\n';
              baseBody += irrelevantContents
                .map((item) => {
                  return `[${item.title}]\n${item.content}`;
                })
                .join('\n\n---\n\n');

              warnings.push(`⚠️ ${irrelevantContents.length}개의 소스가 첫 번째 소스와 주제가 다릅니다. "관련성 낮은 추가 정보" 섹션으로 분리되었습니다.`);
            }
          } else {
            // 모든 소스가 관련성 낮은 경우 그냥 통합
            baseBody = contentWithRelevance
              .map((item) => {
                // [2026-09-15] 위와 같은 이유로 진단값을 라벨에 붙이지 않는다 — 모델이 표 칸에 옮겨 적었다
                return `[${item.title}]\n${item.content}`;
              })
              .join('\n\n---\n\n');

            warnings.push(`⚠️ 모든 소스가 서로 다른 주제입니다. 통합 시 주의가 필요합니다.`);
          }

          console.log(`[본문 통합] ${uniqueContents.length}개의 소스 내용을 통합했습니다. (관련성 높은 소스: ${relevantContents.length}개, 낮은 소스: ${irrelevantContents.length}개)`);
        }
      }

      // 발행일은 가장 최근 것으로 선택
      const publishedDates = successfulSources
        .map(s => s.publishedAt)
        .filter((d): d is string => !!d);

      if (publishedDates.length > 0) {
        published = publishedDates.sort().reverse()[0]; // 가장 최근 날짜
      }

      // 이미지 자동 수집 (백그라운드)
      if (extractedImages.length > 0) {
        // 중복 이미지 URL 제거
        const uniqueImages = Array.from(new Set(extractedImages));
        const category = baseTitle ? baseTitle.substring(0, 20) : 'uncategorized';

        console.log(`[이미지 수집 시작] ${uniqueImages.length}개의 고유 이미지를 라이브러리에 수집합니다...`);
        // 이미지 라이브러리 기능 제거됨
        /*
        collectImages(uniqueImages, allUrls.join(', '), baseTitle, category)
          .then((collectedItems: any) => {
            console.log(`[이미지 수집 완료] ${collectedItems.length}개의 이미지를 라이브러리에 추가했습니다.`);
          })
          .catch((error: any) => {
            console.error('[이미지 수집 실패]:', (error as Error).message);
          });
        */
      }

      if (successfulSources.length < urlPatterns.length) {
        warnings.push(`${urlPatterns.length - successfulSources.length}개의 URL 크롤링에 실패했지만, 성공한 소스로 콘텐츠를 생성합니다.`);
      }
    } else {
      // ✅ [2026-03-08 FIX] 네이버 블로그 URL이 포함된 경우 검색 API 폴백 차단
      // ✅ [2026-03-15 FIX] 스마트스토어 URL도 검색 API 폴백 차단 (다른 제품 콘텐츠 주입 방지)
      // 검색 API는 키워드 기반이므로 원본 글/제품과 완전히 다른 콘텐츠를 반환할 수 있음
      const hasExplicitNaverBlogUrl = urlPatterns.some(u => /blog\.naver\.com/i.test(u));

      if (hasExplicitNaverBlogUrl || isNaverStoreUrl) {
        // 네이버 블로그/스마트스토어 URL을 직접 지정했는데 크롤링 실패 → 검색 API로 대체하면 엉뚱한 글이 됨
        warnings.push('⚠️ 크롤링에 실패했습니다. 다른 글로 대체하지 않습니다.');
        console.warn(`[폴백 차단] ${isNaverStoreUrl ? '스마트스토어' : '네이버 블로그'} URL 크롤링 실패 → 검색 API 폴백을 건너뜁니다 (엉뚱한 콘텐츠 방지)`);
      } else {
        // ✅ 네이버 블로그가 아닌 일반 URL만 검색 API 폴백 허용
        warnings.push('모든 URL 크롤링에 실패했습니다. 네이버 검색 API로 관련 콘텐츠를 수집합니다.');

        // 네이버 API 키 확인 (설정에서 가져오기)
        const naverClientId = input.naverClientId || process.env.NAVER_CLIENT_ID;
        const naverClientSecret = input.naverClientSecret || process.env.NAVER_CLIENT_SECRET;

        if (naverSearchAvailable(naverClientId, naverClientSecret) && baseTitle) {
          console.log('[폴백] 네이버 검색 API로 콘텐츠 보충 시도...');
          const fallbackResult = await fetchContentWithNaverFallback(
            urlPatterns[0] || '',
            baseTitle,
            naverClientId,
            naverClientSecret
          );

          if (fallbackResult.content && fallbackResult.content.length > 200) {
            baseBody = fallbackResult.content;
            warnings.push(`✅ 네이버 검색 API로 ${fallbackResult.content.length}자 수집 성공!`);
            console.log(`[폴백] ✅ 네이버 검색 API로 ${fallbackResult.content.length}자 수집`);
          }
        }
      }
    }
  }

  if (draft) {
    baseBody = baseBody ? `${draft}\n\n---\n\n${baseBody}` : draft;
  }

  // A link also gets related news and videos behind the original, whatever its length
  // (v2.11.136 did this only for 500-1500 characters). Stores get same-product material instead.
  const originalBody = baseBody;
  const contentModeForSupplement = (input as any).contentMode;
  const mayResearch = urlPatterns.length > 0 && crawledOk && Boolean(baseBody)
    && contentModeForSupplement !== 'business' && contentModeForSupplement !== 'custom';
  const hasSupplementableUrl = mayResearch && !shoppingEvidence && !isNaverStoreUrl && !urlPatterns.some(isCommerceLink);
  if (hasSupplementableUrl && hasNaverApi) {
    const supplement = await supplementLinkSource({
      title: baseTitle,
      body: originalBody,
      urls: urlPatterns,
      keywords,
      collectArticles: (query, options) => collectTopArticleFullTexts(
        query, naverClientId ?? '', naverClientSecret ?? '', console.log, options.deadlineAt,
        { newsOnly: options.newsOnly, excludeUrls: options.excludeUrls, maxSuccess: 9, skipResearch: true },
      ),
      // Broadcasters title videos with two words at most; the full headline query found none.
      collectTranscripts: (query, deadlineAt) => collectYoutubeTranscripts(query.split(' ').slice(0, 2).join(' '), { deadlineAt }),
    }).catch((error: Error) => {
      console.warn('[링크 보강] 실패 (무시하고 원본으로 진행):', error.message);
      return { text: '', count: 0 };
    });
    if (supplement.text) {
      baseBody = `${originalBody}\n\n${supplement.text}`;
      warnings.push(`✅ 관련 자료 ${supplement.count}건(${supplement.text.length}자)을 원본 뒤에 붙였습니다. (원본이 주 근거, 보충은 배경/맥락용)`);
    }
  } else if (mayResearch && isNaverStoreUrl && urlPatterns.length === 1 && /^\s*상품명:/m.test(baseBody)) {
    const enriched = await withProductResearch(
      { title: baseTitle, rawText: baseBody } as ContentSource, contentModeForSupplement, naverClientId, naverClientSecret, keywords[0],
    );
    baseBody = enriched.rawText;
  }

  // URL 크롤링이 성공했지만 본문이 없는 경우 처리
  if (!baseBody && urlPatterns.length > 0) {
    // ✅ [2026-03-08 FIX] 네이버 블로그 URL이면 검색 API 폴백 차단 (엉뚱한 콘텐츠 방지)
    // ✅ [2026-03-15 FIX] 스마트스토어 URL도 검색 API 폴백 차단 (다른 제품 콘텐츠 주입 방지)
    const hasExplicitNaverBlogUrl2 = urlPatterns.some(u => /blog\.naver\.com/i.test(u));

    if (!hasExplicitNaverBlogUrl2 && !isNaverStoreUrl) {
      // 네이버 블로그가 아닌 경우에만 검색 API 폴백 허용
      const naverClientId = input.naverClientId || process.env.NAVER_CLIENT_ID;
      const naverClientSecret = input.naverClientSecret || process.env.NAVER_CLIENT_SECRET;

      if (naverSearchAvailable(naverClientId, naverClientSecret) && baseTitle) {
        console.log('[폴백] 본문 없음 - 네이버 검색 API로 콘텐츠 수집 시도...');
        const fallbackResult = await fetchContentWithNaverFallback(
          urlPatterns[0] || '',
          baseTitle,
          naverClientId,
          naverClientSecret
        );

        if (fallbackResult.content && fallbackResult.content.length > 100) {
          baseBody = fallbackResult.content;
          warnings.push(`✅ 네이버 검색 API로 ${fallbackResult.content.length}자 수집 성공!`);
        }
      }
    } else {
      console.warn('[폴백 차단] 네이버 블로그 URL 본문 없음 → 검색 API 폴백 건너뜀 (엉뚱한 콘텐츠 방지)');
    }

    // 크롤링을 시도했지만 본문 추출에 실패한 경우
    const isNaverBlog = urlPatterns.some(url => /blog\.naver\.com/i.test(url));

    if (!baseBody && isNaverBlog) {
      // 네이버 블로그는 Puppeteer를 사용하여 크롤링했음에도 실패한 경우
      // 하지만 제목이라도 있으면 경고만 하고 계속 진행
      const failedUrls = urlPatterns.filter(url => /blog\.naver\.com/i.test(url));

      // ✅ [v1.4.7] throw 제거 — 폴백 체인으로 우회
      // baseTitle 있으면 제목 기반, 없으면 키워드/URL 폴백 (아래 5단계 폴백에서 처리)
      if (baseTitle && baseTitle.trim().length > 0) {
        warnings.push(
          `⚠️ 네이버 블로그 URL 크롤링에 실패했습니다 (${failedUrls.join(', ')}).\n` +
          `제목("${baseTitle}")을 기반으로 콘텐츠를 생성합니다.`
        );
        baseBody = `${baseTitle}에 대한 상세한 내용을 작성합니다.`;
      } else {
        warnings.push(
          `⚠️ 네이버 블로그 URL 크롤링 실패 (${failedUrls.join(', ')}). 키워드/제목/draftText 폴백 시도.`
        );
        // baseBody 비워둠 → 아래 5단계 폴백에서 처리
      }
    }

    if (baseTitle) {
      warnings.push(`⚠️ URL에서 본문을 추출하지 못했습니다. 제목("${baseTitle}")을 기반으로 콘텐츠를 생성합니다.`);
      baseBody = `${baseTitle}에 대한 상세한 내용을 작성합니다.`;
    } else {
      // ✅ [v1.4.7] throw 제거 — 5단계 폴백 체인으로 우회
      warnings.push(
        `⚠️ URL 크롤링 실패 (${urlPatterns.join(', ')}). 키워드/draftText 폴백 시도.`
      );
      // baseBody 비워둠 → 아래 5단계 폴백에서 처리
    }
  }

  // ✅ [2026-04-08 FIX v3] 완전한 폴백 체인 — 어떤 상황에서도 에러를 던지지 않음
  // 우선순위: baseBody(크롤링) → keywords → draft → baseText → baseTitle → 최종 안전망
  if (!baseBody) {
    baseBody = keywords.length ? keywords.join(', ') : '';
  }
  if (!baseBody.trim() && draft) {
    baseBody = draft;
    console.log(`[assembleContentSource] 폴백 1: draftText 사용 (${draft.length}자)`);
  }
  if (!baseBody.trim() && baseText) {
    baseBody = baseText;
    console.log(`[assembleContentSource] 폴백 2: baseText 사용 (${baseText.length}자)`);
  }
  if (!baseBody.trim() && baseTitle && baseTitle.trim().length > 0) {
    baseBody = `${baseTitle.trim()}에 대한 상세한 내용을 작성합니다.`;
    warnings.push(`ℹ️ 제목("${baseTitle}")을 기반으로 콘텐츠를 생성합니다.`);
    console.log(`[assembleContentSource] 폴백 3: baseTitle 기반 생성 ("${baseTitle.substring(0, 30)}")`);
  }
  if (!baseBody.trim() && urlPatterns.length > 0) {
    // URL은 있지만 크롤링이 전부 실패한 경우 — URL 자체를 힌트로 사용
    baseBody = `다음 URL의 내용을 참고하여 글을 작성합니다: ${urlPatterns.join(', ')}`;
    warnings.push(`⚠️ URL 크롤링에 실패했습니다. URL을 참고하여 AI가 직접 작성합니다.`);
    console.log(`[assembleContentSource] 폴백 4: URL 힌트 사용 (${urlPatterns.length}개)`);
  }
  if (!baseBody.trim()) {
    // 최종 안전망: 모든 입력이 비어있어도 AI에게 자유 작성 요청
    baseBody = '블로그 글을 작성합니다.';
    warnings.push(`⚠️ 입력 정보가 없어 AI가 자유 주제로 작성합니다. 키워드나 URL을 입력하면 더 정확한 글이 생성됩니다.`);
    console.log(`[assembleContentSource] 폴백 5: 최종 안전망 (자유 작성)`);
  }

  console.log(`[assembleContentSource] 최종 상태: baseBody=${baseBody.length}자, baseTitle="${(baseTitle || '').substring(0, 30)}", keywords=${keywords.length}개, draft=${draft.length}자, urlPatterns=${urlPatterns.length}개`);

  // ✅ [2026-02-08] Perplexity 엔진 선택 시: 네이버 보충 건너뛰고 바로 Perplexity 리서치
  // Perplexity는 팩트 기반 실시간 웹 검색이므로 네이버 2차/3차 보충보다 훨씬 신뢰성이 높음
  const isPerplexityEngine = (input.generator || '').toLowerCase() === 'perplexity';
  // [2026-09-22] grounding truth for the run meta / honest UI: requested when a grounded research
  //   step is attempted, used when it actually returned material.
  let researchGroundingRequested = false;
  let researchGroundingUsed = false;
  // ✅ [2026-03-29 FIX] custom 모드(페러프레이징 등)에서는 외부 보충 차단 (원문 오염 방지)
  const isCustomMode = (input as any).contentMode === 'custom';

  if (isPerplexityEngine && !isCustomMode && (!baseBody || baseBody.length < 500) && (keywords.length > 0 || baseTitle)) {
    const searchKeyword = baseTitle || keywords.slice(0, 5).join(' ');
    console.log(`\n🔍 [Perplexity 엔진] 네이버 소스 부족 (${baseBody?.length || 0}자) → Perplexity 팩트 기반 리서치 우선 실행`);
    console.log(`   검색 키워드: "${searchKeyword}"`);

    try {
      const { researchWithPerplexity } = await import('./contentGenerator.js');
      researchGroundingRequested = true;
      const perplexityResult = await researchWithPerplexity(searchKeyword);

      if (perplexityResult.success && perplexityResult.content.length > 500) {
        researchGroundingUsed = true;
        if (baseBody && baseBody.length > 100) {
          baseBody = `${baseBody}\n\n--- Perplexity 팩트 기반 리서치 ---\n\n${perplexityResult.content}`;
        } else {
          baseBody = perplexityResult.content;
        }

        if (!baseTitle && perplexityResult.title) {
          baseTitle = perplexityResult.title;
        }

        warnings.push(`✅ Perplexity 팩트 기반 웹 리서치로 ${perplexityResult.content.length}자 수집!`);
        console.log(`✅ [Perplexity 엔진] 팩트 리서치 성공: ${perplexityResult.content.length}자, 총 본문 ${baseBody.length}자`);
      } else {
        console.log(`⚠️ [Perplexity 엔진] 리서치 결과 부족 → 네이버 API 보충으로 전환`);
      }
    } catch (error) {
      console.warn(`⚠️ [Perplexity 엔진] 리서치 실패: ${(error as Error).message} → 네이버 API 보충으로 전환`);
    }
  }

  // ✅ 본문이 너무 짧거나 의미 없는 경우 네이버 검색 API로 보충
  // (Perplexity 엔진이 아니거나, Perplexity 리서치로도 부족한 경우)
  // ✅ [2026-03-29 FIX] custom 모드(페러프레이징 등)에서는 보충 차단 (원문 오염 방지)
  if (baseBody && baseBody.length < 500 && !isCustomMode) {
    // ✅ [2026-03-08 FIX] 네이버 블로그 URL이면 검색 API 보충도 차단 (다른 글 혼입 방지)
    const hasExplicitNaverBlogUrl3 = urlPatterns.some(u => /blog\.naver\.com/i.test(u));

    if (hasExplicitNaverBlogUrl3 || isNaverStoreUrl) {
      // 네이버 블로그/스마트스토어 크롤링 결과가 짧더라도 검색 API로 보충하지 않음 (다른 글/제품 혼입 방지)
      warnings.push(`⚠️ 크롤링 결과가 짧습니다 (${baseBody.length}자). 다른 글로 보충하지 않고 원본 내용만 사용합니다.`);
      console.warn(`[보충 차단] ${isNaverStoreUrl ? '스마트스토어' : '네이버 블로그'} URL → 검색 API 보충 건너뜀 (${baseBody.length}자, 다른 글/제품 혼입 방지)`);
    } else {
      warnings.push(`⚠️ 추출된 본문이 매우 짧습니다 (${baseBody.length}자). 네이버 검색 API로 콘텐츠를 보충합니다.`);

      const naverClientId = input.naverClientId || process.env.NAVER_CLIENT_ID;
      const naverClientSecret = input.naverClientSecret || process.env.NAVER_CLIENT_SECRET;

      // 검색어: 제목 > 키워드 > 기존 본문
      const searchQuery = baseTitle || (keywords.length > 0 ? keywords.slice(0, 3).join(' ') : baseBody.slice(0, 50));

      if (naverSearchAvailable(naverClientId, naverClientSecret) && searchQuery) {
        console.log(`[보충] 네이버 검색 API로 콘텐츠 보충 시도... 검색어: "${searchQuery}"`);
        try {
          const supplementResult = await fetchContentWithNaverFallback(
            urlPatterns[0] || '',
            searchQuery,
            naverClientId,
            naverClientSecret
          );

          if (supplementResult.content && supplementResult.content.length > 100) {
            // 기존 본문 + 보충 콘텐츠 합치기
            baseBody = `${baseBody}\n\n--- 참고 자료 ---\n\n${supplementResult.content}`;
            warnings.push(`✅ 네이버 검색 API로 ${supplementResult.content.length}자 보충 완료! (출처: ${supplementResult.source})`);
            console.log(`[보충] ✅ ${supplementResult.content.length}자 추가됨`);
          }
        } catch (error) {
          console.warn('[보충] 네이버 검색 API 실패:', (error as Error).message);
        }
      }
    }
  }

  // ✅ 키워드/제목만 있을 때 네이버 검색 API로 콘텐츠 수집
  // ✅ [2026-03-08 FIX] 네이버 블로그 URL이 있으면 검색 API 폴백 차단
  // ✅ [2026-03-29 FIX] custom 모드(페러프레이징 등)에서는 수집 차단 (원문 오염 방지)
  if ((!baseBody || baseBody.length < 200) && (keywords.length > 0 || baseTitle) && !hasExplicitNaverBlogUrlGlobal && !isNaverStoreUrl && !isCustomMode && !shoppingEvidence) {
    const naverClientId = input.naverClientId || process.env.NAVER_CLIENT_ID;
    const naverClientSecret = input.naverClientSecret || process.env.NAVER_CLIENT_SECRET;

    const searchQuery = baseTitle || keywords.slice(0, 3).join(' ');

    if (naverSearchAvailable(naverClientId, naverClientSecret) && searchQuery) {
      console.log(`[키워드/제목] 네이버 검색 API로 콘텐츠 수집... 검색어: "${searchQuery}"`);
      try {
        const keywordResult = await fetchContentWithNaverFallback(
          '',
          searchQuery,
          naverClientId,
          naverClientSecret
        );

        if (keywordResult.content && keywordResult.content.length > 200) {
          baseBody = keywordResult.content;
          warnings.push(`✅ 키워드/제목 기반 네이버 검색으로 ${keywordResult.content.length}자 수집!`);
          console.log(`[키워드/제목] ✅ ${keywordResult.content.length}자 수집됨`);
        }
      } catch (error) {
        console.warn('[키워드/제목] 네이버 검색 API 실패:', (error as Error).message);
      }
    }
  } else if ((hasExplicitNaverBlogUrlGlobal || isNaverStoreUrl) && (!baseBody || baseBody.length < 200)) {
    console.warn(`[키워드/제목] ⛔ ${isNaverStoreUrl ? '스마트스토어' : '네이버 블로그'} URL 감지 → 검색 API 콘텐츠 수집 차단 (엉뚱한 콘텐츠 방지)`);
  }

  // ✅ [2026-02-08] 최종 폴백: Perplexity → Gemini Grounding 이중 체인
  // 네이버 API가 없거나 모든 소스 수집이 실패해도 키워드 기반 글 생성 가능!
  // ✅ [2026-03-08 FIX] 네이버 블로그 URL이 있으면 웹 검색 리서치도 차단 (엉뚱한 콘텐츠 혼입 방지)
  // ✅ [2026-03-15 FIX] 스마트스토어 URL이면 웹 검색 리서치도 차단 (다른 제품 콘텐츠 주입 방지)
  if ((!baseBody || baseBody.length < 500) && (keywords.length > 0 || baseTitle) && !hasExplicitNaverBlogUrlGlobal && !isNaverStoreUrl && !shoppingEvidence) {
    const searchKeyword = baseTitle || keywords.slice(0, 5).join(' ');
    console.log(`\n🌐 [최종 폴백] 네이버 소스 부족 (${baseBody?.length || 0}자) → 웹 검색 리서치 시도`);
    console.log(`   검색 키워드: "${searchKeyword}"`);

    let webResearchDone = false;

    // 🔍 1순위: Perplexity Sonar (실시간 웹 검색, 빠르고 가벼움)
    // (이미 Perplexity 엔진으로 시도한 경우 건너뜀)
    if (!isPerplexityEngine) {
      try {
        const { researchWithPerplexity } = await import('./contentGenerator.js');
        researchGroundingRequested = true;
        const perplexityResult = await researchWithPerplexity(searchKeyword);

        if (perplexityResult.success && perplexityResult.content.length > 500) {
          researchGroundingUsed = true;
          if (baseBody && baseBody.length > 100) {
            baseBody = `${baseBody}\n\n--- Perplexity 웹 검색 추가 자료 ---\n\n${perplexityResult.content}`;
          } else {
            baseBody = perplexityResult.content;
          }

          if (!baseTitle && perplexityResult.title) {
            baseTitle = perplexityResult.title;
          }

          warnings.push(`✅ Perplexity 웹 검색으로 ${perplexityResult.content.length}자 수집!`);
          console.log(`✅ [Perplexity] 웹 리서치 성공: ${perplexityResult.content.length}자, 총 본문 ${baseBody.length}자`);
          webResearchDone = true;
        }
      } catch (error) {
        console.warn(`⚠️ [Perplexity] 웹 리서치 실패: ${(error as Error).message}`);
      }
    }

    // 🔍 2순위: Gemini Google Search Grounding (Perplexity 실패 시)
    if (!webResearchDone && (!baseBody || baseBody.length < 500)) {
      try {
        const { researchWithGeminiGrounding } = await import('./contentGenerator.js');
        researchGroundingRequested = true;
        const groundingResult = await researchWithGeminiGrounding(searchKeyword);

        if (groundingResult.success && groundingResult.content.length > 500) {
          researchGroundingUsed = true;
          if (baseBody && baseBody.length > 100) {
            baseBody = `${baseBody}\n\n--- Google 검색 기반 추가 자료 ---\n\n${groundingResult.content}`;
          } else {
            baseBody = groundingResult.content;
          }

          if (!baseTitle && groundingResult.title) {
            baseTitle = groundingResult.title;
          }

          const sourceInfo = groundingResult.sources.length > 0
            ? ` (출처: ${groundingResult.sources.slice(0, 3).join(', ')})`
            : '';
          warnings.push(`✅ Google 검색 기반 웹 리서치로 ${groundingResult.content.length}자 수집!${sourceInfo}`);
          console.log(`✅ [Gemini Grounding] 웹 리서치 성공: ${groundingResult.content.length}자, 총 본문 ${baseBody.length}자`);
        } else {
          console.log(`⚠️ [Gemini Grounding] 리서치 결과 부족 (${groundingResult.content?.length || 0}자)`);
        }
      } catch (error) {
        console.warn(`⚠️ [Gemini Grounding] 웹 리서치 실패: ${(error as Error).message}`);
      }
    }
  }

  const inferArticleType = (): ArticleType => {
    // ✅ 1순위: 쇼핑몰 URL 감지 (가장 우선)
    const isShoppingMallUrl = urlPatterns.some(url =>
      /coupang\.com|coupa\.ng|gmarket\.co\.kr|11st\.co\.kr|auction\.co\.kr|shopping\.naver\.com|smartstore\.naver\.com|brand\.naver\.com|brandconnect\.naver\.com|aliexpress\.com|amazon\.com|amazon\.co\.kr|wemakeprice\.com|tmon\.co\.kr/i.test(url)
    );

    if (isShoppingMallUrl) {
      console.log('[ArticleType] 쇼핑몰 URL 감지 → shopping_review');
      return (input as any).articleType || 'shopping_review';
    }

    // ✅ 2순위: 제목에서 키워드 감지
    const lowered = baseTitle.toLowerCase();
    const lowerBody = (originalBody || baseBody).toLowerCase();

    // [2026-08-29] 공공정보 글은 리뷰로 보지 않는다.
    //   실측: "4차 민생지원금" 재료에 "상품"이 11건 있었다 — 전부 지역사랑상품권·
       //   온누리상품권이다. 그것만으로 shopping_review 로 분류돼
       //   지원금 글이 쇼핑 리뷰 프롬프트로 쓰였고, 더 나쁜 건 finalize 의
       //   제품명 조기반환에 걸려 **후처리 검사(제목응답·사실검증)가 통째로 스킵**됐다.
    const publicInfoSignal = isPublicInfoTopic({
      title: baseTitle,
      keyword: keywords.join(' '),
    });

    // 제품 리뷰 키워드 감지 (제목 + 본문)
    //   본문 신호는 '상품권' 같은 부분 일치를 제외한다.
    const bodyProductSignal = /구매|제품|상품(?!권)/.test(lowerBody);
    if (!publicInfoSignal && (
      lowered.includes('리뷰') || lowered.includes('사용기') || lowered.includes('후기') ||
      lowered.includes('추천') || lowered.includes('장단점') || lowered.includes('솔직') ||
      bodyProductSignal)) {
      console.log('[ArticleType] 리뷰 키워드 감지 → shopping_review');
      return (input as any).articleType || 'shopping_review';
    }
    if (publicInfoSignal) {
      console.log('[ArticleType] 공공정보 주제 — 리뷰 분류 제외');
    }

    if (lowered.includes('it') || lowered.includes('노트북') || lowered.includes('스마트폰')) {
      return 'it_review';
    }
    if (lowered.includes('재테크') || lowered.includes('투자') || lowered.includes('금리')) {
      return 'finance';
    }
    if (lowered.includes('건강') || lowered.includes('운동')) {
      return 'health';
    }
    if (urlPatterns.length > 0) {
      return 'news';
    }
    return 'general';
  };

  const assembledProductPrice = shoppingEvidence?.productPrice
    ?? (isNaverStoreUrl ? extractLabeledPrice(baseBody) ?? undefined : undefined);

  const source: ContentSource = {
    sourceType: shoppingEvidence ? 'custom_text' : (urlPatterns.length > 0 ? 'naver_news' : 'custom_text'),
    url: allUrls.length > 0 ? (allUrls.length === 1 ? allUrls[0] : allUrls.join(', ')) : undefined,
    // [2026-09-03 self-run 08:46] `${keyword} 관련 콘텐츠` was a placeholder, but every consumer treats
    //   source.title as a real title: the title prompt's originalTitle, the upgrade analysis
    //   (which copied it back as the main keyword), the '원본 제목 활용 지침'. A keyword post has no title.
    title: baseTitle || undefined,
    rawText: baseBody,
    crawledTime: published || new Date().toISOString(),
    categoryHint: keywords.length ? keywords[0] : undefined,
    metadata: {
      keywords,
      draft,
      rssUrl: allUrls.length > 0 ? allUrls.join(', ') : undefined,
      sourceCount: urlPatterns.length,
      successfulSourceCount: urlPatterns.length - warnings.filter(w => w.includes('크롤링 실패')).length,
      warnings,
      shoppingEvidenceMode: shoppingEvidence?.evidenceMode,
      // [2026-09-22 audit P0] structured sources, search status, grounding truth — consumed by
      //   contentGenerator's source pipeline, the integrity gate and the run meta.
      sourceDocuments: Array.isArray(input.sourceDocuments) ? input.sourceDocuments : undefined,
      searchStatus: input.searchStatus,
      useRealTimeInfo: input.useRealTimeInfo === true,
      realtimeCrawlRequested: input.realtimeCrawlRequested === true,
      researchGroundingRequested,
      researchGroundingUsed,
    },
    generator: input.generator ?? 'gemini',
    articleType: input.articleType ?? inferArticleType(),
    targetTraffic: 'viral',
    targetAge: input.targetAge ?? 'all',
    isReviewType: input.isReviewType ?? false, // ✅ 리뷰형 여부 전달
    personalExperience: input.personalExperience,
    customPrompt: input.customPrompt, // ✅ 사용자 정의 프롬프트 전달
    images: extractedImages.length > 0 ? extractedImages : undefined, // ✅ 수집된 이미지 목록 전달
    ...(shoppingEvidence ? {
      productPrice: shoppingEvidence.productPrice,
      productSpec: shoppingEvidence.productSpec,
      productReviews: shoppingEvidence.productReviews,
    } : {
      productPrice: assembledProductPrice,
    }),
    previousTitles: input.previousTitles, // ✅ [2026-02-09 v2] 이전 생성 제목 전달 (연속발행 중복 방지)
    /*
     * [2026-09-11] 설계도 전용 재료 — 자르기 전 원본.
     *
     * rawText 는 본문 프롬프트에 실리므로 10,000자로 잘려 온다(렌더러). 그런데 설계도는
     * 30,000자를 받을 수 있고, 재료가 얇으면 인용이 0개로 나온다(실측: 스니펫에는 당사자
     * 발언이 거의 없다). 본문 호출을 키우지 않으면서 설계도에만 긴 재료를 주려고 따로 싣는다.
     */
    blueprintMaterial: input.baseText?.trim() || undefined,
  };

  return { source, warnings };
}

/**
 * 키워드/제품명으로 여러 플랫폼에서 콘텐츠 수집 (할루시네이션 방지)
 * 네이버 블로그, 카페, 구글, 다음, 티스토리, 워드프레스, 블로그스팟 등에서 관련 글 수집
 */
export async function collectContentFromPlatforms(
  keyword: string,
  options: {
    maxPerSource?: number;
    clientId?: string;
    clientSecret?: string;
    logger?: (message: string) => void;
    targetDate?: string; // ✅ 발행 날짜 기준 크롤링 (YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm 형식)
    /**
     * [2026-07-30] Gemini 그라운딩(유료 Google 검색)을 폴백으로 쓸지 여부.
     * 기본 false — UI가 "그라운딩은 비용이 높아 자동 폴백에서 제외, 필요할 때만
     * 직접 선택"이라고 약속하는데 이 수집 경로만 그 약속을 지키지 않아 사용자가
     * 고른 저비용 설정과 무관하게 과금됐다. 명시적 옵트인일 때만 호출한다.
     */
    allowGroundingFallback?: boolean;
    /** [2026-11-05] Business mode: do not fetch other blogs' bodies as material (see collectTopArticleFullTextsFor). */
    skipBlogBodies?: boolean;
  } = {}
): Promise<{
  collectedText: string;
  sourceCount: number;
  urls: string[];
  success: boolean;
  message?: string;
  /** [2026-09-22] Structured documents (full texts) for the writer — string transport stays for compatibility. */
  sourceDocuments?: SourceDocument[];
  /** [2026-09-22] Honest per-source search status; overall is never 'OK' when nothing was found. */
  searchStatus?: { overall: string; summary: string; perSource: SourceSearchResult[] };
}> {
  const { maxPerSource = 10, clientId, clientSecret, logger = console.log } = options;
  const allowGroundingFallback = options.allowGroundingFallback === true;
  resetSearchStatusLedger();
  const buildSearchStatus = () => {
    const perSource = readSearchStatusLedger();
    const agg = aggregateSearchStatus(perSource);
    logger(`[SearchStatus] overall=${agg.overall} · ${agg.summary || '(호출 없음)'}`);
    return { overall: agg.overall, summary: agg.summary, perSource };
  };

  try {
    logger(`[플랫폼 콘텐츠 수집] 키워드 "${keyword}"로 여러 플랫폼에서 콘텐츠 수집 시작...`);

    // ✅ [1순위] 네이버 검색 API 직접 호출 (가장 빠르고 안정적!)
    // - URL 크롤링 없이 검색 결과의 제목+설명을 직접 사용
    // - 크롤링 실패 가능성 0%, 0.5초 이내 완료
    if (naverSearchAvailable(clientId, clientSecret)) {
      logger(`[플랫폼 콘텐츠 수집] ⚡ 네이버 검색 API 우선 호출 (빠르고 안정적)...`);

      try {
        /*
         * [2026-09-01] 문장형 키워드로는 어느 검색엔진도 결과를 내지 못한다.
         *
         * 사장님 실측 키워드가 "추석 연휴 대비: 냉장고 파먹기 식재료 정리 및 성에 제거" 였다.
         * 이건 검색어가 아니라 문장이다. 네이버 API 가 383자만 내놓았고, 부족하다며
         * 구글 뉴스로 넘어갔는데 거기서도 0건이라 "표시할 항목이 없습니다" 화면을 긁었다.
         * 그 화면의 뉴스 헤드라인이 자료가 됐고, 그 숫자가 냉장고 사실로 둔갑했다.
         *
         * 뿌리는 크롤러가 아니라 질의였다. 원문으로 먼저 시도하고(그게 되면 가장 정확하다),
         * 모자라면 콜론 뒤 본체 · 접속어로 갈린 조각 순으로 좁혀 다시 찾는다.
         * 사장님 말대로 답은 생성을 멈추는 것이 아니라 자료를 제대로 찾는 것이다.
         */
        const transcripts = transcriptsFor(keyword, options.skipBlogBodies === true, logger);
        let apiResult = await collectNaverSearchContent(keyword, (clientId ?? ''), (clientSecret ?? ''));
        /*
         * [2026-09-01 실측] 좁힘을 "500자 미만일 때만" 돌렸더니 큰 이득을 놓치고 있었다.
         *
         *   "여름 에어컨 가을 보관 전 필수: 필터 청소 및 내부 건조"
         *     →  2,254자 (뉴스 3, 웹문서 10, 블로그 0)   ← 문장이라 블로그가 하나도 안 걸린다
         *   "에어컨 보관 필터 청소"
         *     → 10,895자 (블로그 30, 뉴스 20, 웹문서 10)
         *
         * 4.8배다. 그런데 원문이 2,254자로 500자를 넘겼기 때문에 좁힘이 돌지 않았다.
         * "부족하면 좁힌다" 가 아니라 "문장형이면 좁힌 것도 해보고 나은 쪽을 쓴다" 가 맞다.
         * 네이버 검색 API 는 하루 25,000건 무료라 한 번 더 부르는 비용이 없다.
         */
        for (const narrowed of narrowSearchQueries(keyword).slice(1)) {
          if ((apiResult.content?.length || 0) > 8000) break;
          logger(`[플랫폼 콘텐츠 수집] 🔎 검색어를 좁혀 함께 시도: "${narrowed}"`);
          const retry = await collectNaverSearchContent(narrowed, (clientId ?? ''), (clientSecret ?? ''));
          if (retry.content && retry.content.length > (apiResult.content?.length || 0)) {
            logger(`[플랫폼 콘텐츠 수집] ✅ 좁힌 검색어가 더 많이 물었습니다: ${apiResult.content?.length || 0}자 → ${retry.content.length}자`);
            apiResult = retry;
          }
        }

        if ((apiResult.content?.length || 0) > 500 || (await transcripts).length > 0) {
          logger(`[플랫폼 콘텐츠 수집] ✅ 네이버 API 성공: ${apiResult.content.length}자 (${apiResult.sources.join(', ')})`);

          // [v2.11.133] Snippets alone are 80-160 char previews with no usable
          // facts. Merge full texts of top-ranked posts (density source) with
          // the snippets (breadth map). Full texts go FIRST so any downstream
          // truncation trims snippets, not facts. Fetch failure keeps the
          // previous snippet-only behavior.
          //
          // [2026-08-11] 시간 예산을 넘긴다. 렌더러가 이 호출 전체를 30초로 감싸는데
          //   (contentGeneration.ts:1051) 부분 결과 경로가 없어, 본문 한 편이 늦어지면
          //   **스니펫까지 포함해 수집 결과 전부가 폐기**되고 근거 0 상태로 글이 나갔다.
          //   렌더러 상한보다 넉넉히 앞서 끝내 확보한 만큼은 반드시 돌려준다.
          const fullTextDeadline = Date.now() + FULLTEXT_COLLECT_BUDGET_MS;
          const articles = options.skipBlogBodies === true ? EMPTY_FULL_TEXTS : await collectTopArticleFullTexts(
            keyword, (clientId ?? ''), (clientSecret ?? ''), logger, fullTextDeadline,
          );
          const videos = await transcripts;
          const fullTexts = appendTranscripts(articles, videos);
          const collectedText = fullTexts.text
            ? `${fullTexts.text}\n\n=== 검색 결과 스니펫 (맥락 참고용) ===\n${apiResult.content}`
            : apiResult.content;

          return {
            collectedText,
            sourceCount: apiResult.sources.length + fullTexts.count,
            urls: fullTexts.urls,
            success: true,
            message: `네이버 검색 API로 ${apiResult.totalChars}자${articles.count > 0 ? ` + 상위글 본문 ${articles.count}건` : ''}${videos.length > 0 ? ` + 유튜브 ${videos.length}개` : ''} 수집 완료 (${apiResult.sources.join(', ')})`,
            sourceDocuments: fullTexts.documents,
            searchStatus: buildSearchStatus(),
          };
        } else {
          logger(`[플랫폼 콘텐츠 수집] ⚠️ 네이버 API 결과 부족 (${apiResult.content?.length || 0}자), URL 크롤링으로 보충...`);
        }
      } catch (apiError) {
        logger(`[플랫폼 콘텐츠 수집] ⚠️ 네이버 API 실패: ${(apiError as Error).message}, URL 크롤링으로 대체...`);
      }
    }

    // ✅ [1.5순위] 네이버 모바일 검색 HTML 직접 파싱 (API 키 불필요, Gemini 불필요)
    // API 키 없을 때 가장 안정적인 방법: 네이버 검색 결과 페이지를 직접 fetch하여 파싱
    // [2026-11-07] Keys present but rejected (401/403): treat them as absent for the rest of this run,
    //   otherwise every keyless path is skipped and the article is written from 0 chars of material.
    const naverKeysRejected = hasRejectedNaverKeys(readSearchStatusLedger());
    if (naverKeysRejected) {
      logger('[플랫폼 콘텐츠 수집] ⛔ 네이버 검색 키가 거부됐습니다(401/403) — 키 없는 수집 길로 이어갑니다. 설정에서 네이버 키를 확인하세요.');
    }
    if (!naverSearchAvailable(clientId, clientSecret) || naverKeysRejected) {
      try {
        logger(`[플랫폼 콘텐츠 수집] 🔍 네이버 API 키 없음 → 네이버 모바일 검색 직접 파싱...`);
        const fetchImpl = await ensureFetch();

        const searchUrls = [
          `https://m.search.naver.com/search.naver?where=m_blog&query=${encodeURIComponent(keyword)}&sm=mtb_viw.blog`,
          `https://m.search.naver.com/search.naver?where=m_news&query=${encodeURIComponent(keyword)}&sm=mtb_viw.news`,
        ];

        const contentParts: string[] = [];

        for (const searchUrl of searchUrls) {
          try {
            const resp = await fetchImpl(searchUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
                'Accept-Language': 'ko-KR,ko;q=0.9',
              },
              signal: AbortSignal.timeout?.(10000),
            });

            if (resp.ok) {
              const html = await resp.text();

              // [2026-11-07] Legacy api_txt_lines markup is gone; the parser reads both old and new markup.
              for (const { title, description } of parseNaverMobileSearchSnippets(html)) {
                contentParts.push(title ? `【${title}】\n${description}` : description);
              }
            }
          } catch (singleErr) {
            // 개별 URL 실패는 무시
          }
        }

        if (contentParts.length > 0) {
          const combinedContent = contentParts.join('\n\n');
          logger(`[플랫폼 콘텐츠 수집] ✅ 네이버 모바일 검색 파싱 성공: ${combinedContent.length}자 (${contentParts.length}개 결과)`);

          if (combinedContent.length > 300) {
            return {
              collectedText: combinedContent,
              sourceCount: contentParts.length,
              urls: [],
              success: true,
              message: `네이버 모바일 검색에서 ${combinedContent.length}자 수집 완료 (${contentParts.length}개)`,
            };
          }
        }
        logger(`[플랫폼 콘텐츠 수집] ⚠️ 네이버 모바일 검색 파싱 결과 부족, Gemini Grounding 시도...`);
      } catch (mobileError) {
        logger(`[플랫폼 콘텐츠 수집] ⚠️ 네이버 모바일 검색 파싱 실패: ${(mobileError as Error).message}`);
      }

      // ✅ [1.7순위] Gemini Grounding Search (Gemini API 키만 필요)
      // [2026-07-30] 명시적 옵트인 전용 — 기본 폴백에서 제외 (비용 보호).
      if (!allowGroundingFallback) {
        logger('[플랫폼 콘텐츠 수집] ⏭️ Gemini 그라운딩 폴백 생략 (비용 보호 — 팩트체크 엔진에서 직접 선택 시에만 사용)');
      } else try {
        logger(`[플랫폼 콘텐츠 수집] 🔍 Gemini Grounding 리서치 시도...`);
        const { researchWithGeminiGrounding } = await import('./contentGenerator.js');
        const groundingResult = await researchWithGeminiGrounding(keyword);

        if (groundingResult.success && groundingResult.content && groundingResult.content.length > 300) {
          logger(`[플랫폼 콘텐츠 수집] ✅ Gemini Grounding 성공: ${groundingResult.content.length}자`);
          return {
            collectedText: groundingResult.content,
            sourceCount: groundingResult.sources.length,
            urls: [],
            success: true,
            message: `Gemini Grounding으로 ${groundingResult.content.length}자 수집 완료`,
          };
        }
      } catch (groundingError) {
        logger(`[플랫폼 콘텐츠 수집] ⚠️ Gemini Grounding 실패: ${(groundingError as Error).message}`);
      }
    }

    // ✅ [2순위] URL 검색 및 크롤링 (API 실패 시 또는 API 키 없을 때)
    const { searchAllRssSources } = await import('./rssSearcher.js');

    // ✅ [2026-02-08] 9개 소스 전체 검색 (구글 웹, 다음 블로그/카페/뉴스, 지식iN 포함)
    const urls = await searchAllRssSources(keyword, {
      maxPerSource,
      // sources 생략 → 기본값 9개 소스 전체
      clientId: naverKeysRejected ? undefined : clientId,
      clientSecret: naverKeysRejected ? undefined : clientSecret,
      targetDate: options.targetDate,
    });

    if (urls.length === 0) {
      // API도 실패하고 URL도 없으면 키워드만으로 반환
      // [2026-09-22 audit P0-2] This is NOT success. The caller decides what to do with an empty
      //   result; reporting success:true here hid 0-result / 429 / blocked searches behind
      //   "키워드 기반으로 AI가 콘텐츠 생성" and the article was written from model memory.
      const searchStatus = buildSearchStatus();
      logger(`[플랫폼 콘텐츠 수집] ⛔ 자료 0건 (${searchStatus.overall}) — 검색 결과가 없습니다`);
      return {
        collectedText: '',
        sourceCount: 0,
        urls: [],
        success: false,
        message: `검색 결과 없음 (${searchStatus.overall}): ${searchStatus.summary || '호출된 소스 없음'}`,
        sourceDocuments: [],
        searchStatus,
      };
    }

    logger(`[플랫폼 콘텐츠 수집] ${urls.length}개의 URL 발견, 콘텐츠 추출 시작...`);

    // 2. 각 URL에서 콘텐츠 추출 (최대 8개만 처리 - 속도 최적화)
    const maxUrls = Math.min(8, urls.length);
    const contentParts: string[] = [];
    let successCount = 0;

    for (let i = 0; i < maxUrls; i++) {
      const url = urls[i];
      try {
        logger(`[플랫폼 콘텐츠 수집] (${i + 1}/${maxUrls}) ${url}`);

        const article = await fetchArticleContent(url);

        if (article.content && article.content.trim().length > 100) {
          // 제목과 본문을 합쳐서 추가
          const combinedContent = article.title
            ? `[${article.title}]\n\n${article.content}`
            : article.content;

          /*
           * [2026-09-01] 출구 게이트 — 주제어가 없는 자료는 여기서 버린다.
           *
           * 그동안 들어오는 문을 하나씩 막았다(홈 리디렉션 → 결과 없음 페이지 → 질의 좁힘).
           * 막을 때마다 다른 문으로 들어왔다. 실측만 넷이다.
           *   구글 뉴스 홈 헤드라인 → "46분 전 개각" 이 "46분 만에 성에" 로 둔갑
           *   검색 결과 없음 화면   → 그 화면을 해설하는 글이 나옴
           *   일반어로 좁힌 질의    → 에어컨 글에 담배 신제품 가격이 실림
           *   사이트 루트 크롤      → 에어컨 글에 날씨 예보가 들어옴
           *
           * 입구가 몇 개인지 모르는 채로 하나씩 막는 것은 끝이 없다.
           * 어느 문으로 들어왔든 나갈 때 주제어가 없으면 버린다.
           *
           * 이게 이 도구의 존재 이유와 직결된다. 자료를 넣는 것이 강점인데
           * 그 자료가 주제와 무관하면, 자료를 안 넣는 LLM 보다 못한 글이 나온다.
           */
          if (!isOnTopicForKeyword(combinedContent, keyword)) {
            logger(`[플랫폼 콘텐츠 수집] ⛔ (${i + 1}/${maxUrls}) 주제와 무관한 자료 — 버립니다`);
            continue;
          }

          contentParts.push(combinedContent);
          successCount++;

          logger(`[플랫폼 콘텐츠 수집] ✅ (${i + 1}/${maxUrls}) 성공: ${article.content.length}자`);
        } else {
          logger(`[플랫폼 콘텐츠 수집] ⚠️ (${i + 1}/${maxUrls}) 콘텐츠가 너무 짧거나 없음`);
        }

        // 충분한 콘텐츠가 모이면 중단 (약 5000자 이상)
        if (contentParts.join('\n\n---\n\n').length > 5000) {
          logger(`[플랫폼 콘텐츠 수집] 충분한 콘텐츠 수집 완료 (${contentParts.length}개 소스)`);
          break;
        }

        // 각 요청 사이에 약간의 딜레이 (서버 부하 방지)
        await new Promise(resolve => setTimeout(resolve, 500));
      } catch (error) {
        logger(`[플랫폼 콘텐츠 수집] ❌ (${i + 1}/${maxUrls}) 실패: ${(error as Error).message}`);
        // 실패해도 계속 진행
      }
    }

    if (contentParts.length === 0) {
      // ✅ 크롤링 실패 시 네이버 검색 API로 폴백 (키가 이미 거부됐으면 다시 부르지 않는다)
      if (!naverKeysRejected && naverSearchAvailable(clientId, clientSecret)) {
        logger(`[플랫폼 콘텐츠 수집] ⚠️ 크롤링 실패 → 네이버 검색 API로 폴백 시도...`);

        try {
          const apiResult = await collectNaverSearchContent(keyword, (clientId ?? ''), (clientSecret ?? ''));

          if (apiResult.content && apiResult.content.length > 200) {
            logger(`[플랫폼 콘텐츠 수집] ✅ 네이버 API 폴백 성공: ${apiResult.content.length}자 (${apiResult.sources.join(', ')})`);

            return {
              collectedText: apiResult.content,
              sourceCount: apiResult.sources.length,
              urls,
              success: true,
              message: `크롤링 실패 후 네이버 API로 ${apiResult.totalChars}자 수집 성공`,
            };
          }
        } catch (apiError) {
          logger(`[플랫폼 콘텐츠 수집] ❌ 네이버 API 폴백도 실패: ${(apiError as Error).message}`);
        }
      }

      // ✅ [신규] 모든 수집 실패 시 키워드만으로 최소 정보 제공 (AI가 자체 지식으로 생성 가능)
      logger(`[플랫폼 콘텐츠 수집] ⚠️ 모든 크롤링 실패 → 재료 없이 진행 (모델 지식으로 생성)`);
      /**
       * [2026-09-15 사장님 실측] 이 자리가 발행글의 깨진 표를 만들었다.
       *   표: "검색 상태 | 검색 결과를 수집하지 못했습니다." · "화면 표기 | Google News 주제 불일치 유사도 5%"
       * 크롤링이 전부 실패하면 **이 안내문이 유일한 재료**가 되고, 모델은 쓸 사실이 없으니
       * 재료(=실패 메시지)와 프롬프트 규칙을 요약표로 옮겨 적었다.
       * 안내문은 주제에 대한 사실이 아니다. 재료가 없으면 없다고 하는 것이 맞다 — 빈 문자열로 돌려준다.
       * 생성은 그대로 진행한다(success 유지) — 모델 지식으로 쓰는 기존 결정은 바꾸지 않는다.
       */
      // [2026-09-22 audit P0-2] Every crawl failed: report it as a failure with the status, not as success.
      const searchStatus = buildSearchStatus();
      logger(`[플랫폼 콘텐츠 수집] ⛔ 크롤링 전부 실패 (${searchStatus.overall}) — 자료 없이 진행하려면 사용자가 알아야 한다`);
      return {
        collectedText: '',
        sourceCount: 0,
        urls,
        success: false,
        message: `크롤링 실패 (${searchStatus.overall}): URL ${urls.length}개 중 본문 확보 0건`
          + (naverKeysRejected ? ' — 네이버 검색 키가 거부됐습니다(401/403). 설정에서 네이버 키를 확인하세요.' : ''),
        sourceDocuments: [],
        searchStatus,
      };
    }

    // 3. 모든 콘텐츠를 합치기
    const collectedText = contentParts.join('\n\n---\n\n');

    logger(`[플랫폼 콘텐츠 수집] ✅ 완료: ${successCount}개 소스에서 ${collectedText.length}자 수집`);

    return {
      collectedText,
      sourceCount: successCount,
      urls: urls.slice(0, successCount),
      success: true,
      message: `${successCount}개 소스에서 콘텐츠를 수집했습니다.`,
    };
  } catch (error) {
    logger(`[플랫폼 콘텐츠 수집] ❌ 오류: ${(error as Error).message}`);
    return {
      collectedText: '',
      sourceCount: 0,
      urls: [],
      success: false,
      message: `콘텐츠 수집 중 오류 발생: ${(error as Error).message}`,
    };
  }
}

