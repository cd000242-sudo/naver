/**
 * The end of a shop's photo post: where a reader becomes a customer, or leaves (2026-12-30).
 *
 * The article used to stop with "한결타일 051-000-1234". Somebody who has read that far still does not know whether his case is one for this
 * shop and what to say on the phone, and that is the call that never happens. So the last lines name the reader who should call, what he
 * should tell or photograph, and what he gets told in return - never a promise the shop did not make. Code checks both, and puts the phone
 * number back when the engine forgot it.
 */
import type { BusinessInfoPromptInput } from '../../content/businessInfoPromptBlock.js';
import type { PhotoLine, PhotoTell } from './photoTells.js';

export const FIRM_PHONE = /\b0\d{1,2}[-.)\s]{1,2}\d{3,4}[-.\s]\d{4}\b|\b1[568]\d{2}[-.]\d{4}\b|\b01[016789]\d{7,8}\b/u;
const MOBILE = /\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/u;
const KAKAO = /카카오톡|카톡|kakao/iu;
const CONTACT_ROW = /^(?:☎|📞|전화|문자|카카오톡|카톡|주소|위치|오시는\s*길|영업|운영|홈페이지|https?:)/u;
/** What the reader is asked to do, and with what. */
const ASKS = /보내|말(?:해|씀)|알려|찍어|들려/u;
const WHAT = /사진|언제|어디|어느|며칠|증상|평수|몇\s|자리|몇층|층수|얼마나|모델|크기|연식/u;
const PROMISE = /무료|무상|당일|즉시|24\s*시간|평생|보증|보장|할인|책임지|A\/?S|최저가/iu;

/** "안내해 드릴게요": a reader who does not know what he will hear does not call. */
const VAGUE = /(?:안내|상담|답변|설명)(?:을|를)?\s*(?:해\s*)?드(?:릴|려|립)|바탕으로|관해\s|(?:부분|점|방법|내용)(?:을|를)?\s*(?:말씀|알려|안내)\s*드/u;
const TOLD_WHAT = /[가-힣](?:지|지를|지도)\s*(?:먼저\s*|바로\s*)?(?:안내|상담|답변|설명|말씀|알려)/u;

type Way = 'photo' | 'call' | 'none';

/** A landline takes no pictures. */
export function contactWay(given: string): Way {
  if (KAKAO.test(given) || MOBILE.test(given)) return 'photo';
  return FIRM_PHONE.test(given) ? 'call' : 'none';
}

const WAY_LINES: Record<Way, string> = {
  photo: '사진을 받을 수 있다. 무엇을 찍어 보내면 되는지 한 가지로 말한다.',
  call: '전화뿐이다. 사진을 보내 달라고 하지 않는다. 전화로 무엇을 말해 주면 되는지 말한다.',
  none: '적어 준 연락처가 없다. 연락하라는 말을 하지 않고, 손님이 집에서 지금 볼 것 하나로 맺는다.',
};

/** Only a way that was given: "문자나 카카오톡으로" stood under a shop without KakaoTalk. */
const photoWays = (given: string): string => [MOBILE.test(given) && '문자', KAKAO.test(given) && '카카오톡'].filter(Boolean).join(', ');

export function closingBlock(given: string): string {
  const way = contactWay(given);
  return `[마무리에서 부탁할 것]\n${WAY_LINES[way]}${way === 'photo' ? ` 받는 길: ${photoWays(given)}. 이 밖의 길은 말하지 않는다.` : ''}`;
}

const isContactRow = (row: string): boolean => !ASKS.test(row) && (FIRM_PHONE.test(row) || MOBILE.test(row) || CONTACT_ROW.test(row));

/** The closing without its contact lines. */
export const closingWords = (closing: string): string => closing.split('\n').map((row) => row.trim()).filter((row) => row && !isContactRow(row)).join('\n');

export function findWeakClosing(lines: readonly PhotoLine[], given: string): PhotoTell[] {
  const end = lines.find(({ key }) => key === 'end');
  const way = contactWay(given);
  if (!end || way === 'none') return [];
  const said = closingWords(end.text);
  const own = given.replace(/\s+/gu, '');
  const promise = PROMISE.exec(said)?.[0];
  const why = [
    !(ASKS.test(said) && WHAT.test(said)) && `연락처만 있고 연락할 까닭이 없다. 연락처 줄 앞에 한두 문장을 둔다: 어떤 손님이면(집에서 지금 보고 있을 것 하나) 무엇을 ${way === 'photo' ? '찍어 보내' : '전화로 말해'} 주면 되는지, 그러면 우리가 무엇부터 말해 줄 수 있는지. 연락처 줄은 한 글자도 바꾸지 않고 줄을 바꿔 그 아래에 그대로 둔다`,
    VAGUE.test(said) && !TOLD_WHAT.test(said) && '무엇을 말해 줄지 뭉뚱그렸다. 듣고 나서 말해 줄 것을 이 일에 맞게 하나로 말한다: 어디까지 손대야 하는지, 아직 안 해도 되는 일인지',
    way === 'call' && /(?:사진|찍어)[^.\n]{0,20}보내/u.test(said) && '사진을 받을 번호가 없다. 전화로 말해 달라고 한다',
    promise && !own.includes(promise.replace(/\s+/gu, '')) && `적어 주지 않은 약속이다 ("${promise}"). 뺀다`,
  ].filter(Boolean);
  return why.length > 0 ? [{ key: 'end', grow: true, why: why.join('. ') }] : [];
}

const digitsOf = (text: string): string => text.replace(/\D/gu, '');

/** An article nobody can answer to is a wasted one. */
export function keepContact(closing: string, info: BusinessInfoPromptInput | undefined): string {
  const [name, phone, kakao] = [info?.name, info?.phone, info?.kakao].map((value) => String(value ?? '').trim());
  const missing = [
    phone && digitsOf(phone).length >= 8 && !digitsOf(closing).includes(digitsOf(phone)) && [name, phone].filter(Boolean).join(' '),
    kakao && !closing.includes(kakao) && `카카오톡 ${kakao}`,
  ].filter(Boolean);
  return [closing.trim(), ...missing].filter(Boolean).join('\n');
}
