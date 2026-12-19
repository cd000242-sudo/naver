import * as crypto from 'crypto';
import { isMaskedSecretValue } from '../security/secretValueUtils.js';

// The caller supplies the active account. Never fill individual blanks from
// process.env, which may still contain values from a previously active account.
export function searchAdCredentials(apiKey?: string, secretKey?: string, customerId?: string) {
  const clean = (value?: string) => typeof value === 'string'
    ? value.replace(/[\u200B-\u200D\uFEFF]/g, '').trim() : '';
  const credentials = { apiKey: clean(apiKey), secretKey: clean(secretKey), customerId: clean(customerId) };
  const valid = (value: string) => /^[!-~]+$/.test(value)
    && !isMaskedSecretValue(value) && !value.startsWith('enc:');
  return valid(credentials.apiKey) && valid(credentials.secretKey) && /^\d+$/.test(credentials.customerId)
    ? credentials : undefined;
}

function generateNaverAdSignature(timestamp: string, method: string, uri: string, secretKey: string): string {
  const message = `${timestamp}.${method}.${uri}`;
  const hmac = crypto.createHmac('sha256', secretKey);
  hmac.update(message);
  return hmac.digest('base64');
}

function parseSearchCount(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/[,\s]/g, '');
  if (/^\d+$/.test(text)) return Number(text);
  // Preserve the existing midpoint estimate for suppressed low-volume ranges.
  if (/^<\d+$/.test(text)) return Math.max(1, Number(text.slice(1)) / 2);
  const range = /^(\d+)~(\d+)$/.exec(text);
  return range ? Math.round((Number(range[1]) + Number(range[2])) / 2) : undefined;
}

export async function lookupSearchAdKeyword(
  keyword: string,
  credentials: NonNullable<ReturnType<typeof searchAdCredentials>>,
) {
  try {
    const cleanKeyword = keyword.replace(/\s+/g, '');
    if (!cleanKeyword) return null;
    const timestamp = String(Date.now());
    const method = 'GET';
    const uri = '/keywordstool';
    const signature = generateNaverAdSignature(timestamp, method, uri, credentials.secretKey);

    console.log(`[SearchAd] 검색량 조회: "${keyword}" → "${cleanKeyword}"`);

    const response = await fetch(
      `https://api.searchad.naver.com${uri}?hintKeywords=${encodeURIComponent(cleanKeyword)}&showDetail=1`,
      {
        method,
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
        headers: {
          'X-Timestamp': timestamp,
          'X-API-KEY': credentials.apiKey,
          'X-Customer': credentials.customerId,
          'X-Signature': signature,
          'Content-Type': 'application/json'
        }
      }
    );

    if (!response.ok) {
      const message = [401, 403].includes(response.status)
        ? '검색광고 API 키·비밀키·고객 ID가 같은 계정인지와 PC 시간을 확인해 주세요.'
        : '검색량을 확인하지 못했습니다.';
      console.warn(`[SearchAd] 검색광고 API HTTP ${response.status} — ${message}`);
      return null;
    }

    const data = await response.json();
    if (!Array.isArray(data?.keywordList)) return null;
    const match = data.keywordList.find((item: { relKeyword?: unknown }) =>
      typeof item?.relKeyword === 'string' && item.relKeyword.replace(/\s+/g, '').toLowerCase() === cleanKeyword.toLowerCase());
    if (!match) return null;
    const pcCount = parseSearchCount(match.monthlyPcQcCnt);
    const mobileCount = parseSearchCount(match.monthlyMobileQcCnt);
    if (pcCount === undefined || mobileCount === undefined || !Number.isFinite(pcCount + mobileCount)) return null;
    return {
      monthlyPcQcCnt: pcCount,
      monthlyMobileQcCnt: mobileCount,
      monthlyAvePcClkCnt: parseFloat(match.monthlyAvePcClkCnt) || 0,
      monthlyAveMobileClkCnt: parseFloat(match.monthlyAveMobileClkCnt) || 0,
      monthlyAvePcCtr: parseFloat(match.monthlyAvePcCtr) || 0,
      monthlyAveMobileCtr: parseFloat(match.monthlyAveMobileCtr) || 0,
      plAvgDepth: parseInt(match.plAvgDepth, 10) || 0,
      compIdx: typeof match.compIdx === 'string' ? match.compIdx : '미확인',
    };
  } catch {
    console.warn('[SearchAd] 검색광고 연결 또는 응답을 확인하지 못했습니다.');
    return null;
  }
}
