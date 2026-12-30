/**
 * Does this shop come to the customer, and how far (2026-12-30, owner: "the end has to pull them in: if you have this problem we come
 * running, wherever you are - just ask below").
 *
 * The line stands at the end of a work-photo post and on the card under it, so both say the same. How far is what the shop form says: a
 * region the owner did not write is a promise the shop did not make. A clinic, a law office or a restaurant is a place people go to.
 */
import { resolveBusinessIndustry } from './businessIndustryDetector.js';
import type { BusinessInfoPromptInput } from './businessInfoPromptBlock.js';

/** Written in the form, these say it outright. */
const SAYS_VISIT = /출장|(?:찾아|달려)\s?(?:가|갑|뵙)|방문\s?(?:시공|설치|수리|점검|견적|상담|청소)/u;
const TRADES = /시공|인테리어|리모델링|도배|장판|타일|줄눈|방수|누수|배관|설비|보일러|난방|하수구|변기|싱크대|수전|철거|미장|목공|페인트|도색|샷시|샤시|창호|방충망|유리\s?(?:교체|공사)|전기\s?(?:공사|배선)|에어컨|청소|방역|해충|이사(?:짐|업체|센터)|포장\s?이사|용달|폐기물|열쇠|도어락|간판|설치|수리|조경|코킹|단열|결로|지붕|외벽|태양광|CCTV/iu;
/** The customer brings it along. */
const BRINGS_IT = /자동차|차량|카센터|정비소|공업사|썬팅|세차|휴대폰|핸드폰|아이폰|노트북|컴퓨터|시계|신발|구두|가방|옷(?!장)|수선|세탁(?!기)|안경|악기/u;

export function visitsCustomers(info: BusinessInfoPromptInput | null | undefined, workPhotos = false): boolean {
  const [industry, name, ...told] = [info?.industry, info?.name, info?.extra, info?.faq, info?.price, info?.aftercare].map((text) => String(text ?? '').trim());
  if (SAYS_VISIT.test([industry, name, ...told].join(' '))) return true;
  const trade = industry || name || '';
  if (BRINGS_IT.test(trade)) return false;
  if (TRADES.test(trade)) return true;
  // Photos of a finished job and a form that names no trade: it was done at somebody's place, unless the name is a clinic or a cafe.
  return workPhotos && !industry && resolveBusinessIndustry(name) === null;
}

/** "부산 어디든", "전국 어디든"; '' when the form does not say how far. */
export function visitArea(info: BusinessInfoPromptInput | null | undefined): string {
  if (info?.serviceArea === 'nationwide') return '전국 어디든';
  const region = String(info?.region ?? '').split(/[,/·、]+/u).map((one) => one.trim()).filter(Boolean).slice(0, 3).join(' · ');
  return region ? `${region} 어디든` : '';
}
