/** The clothes as the writer reads them, and how they may be told (2027-01-02; where they come from: outfitSource.ts). */
import type { Offer, OutfitFinds, OutfitPiece } from './outfitTypes.js';

export const OUTFIT_HEAD = '=== 이 옷을 사려면 ===';

export const won = (offer: Pick<Offer, 'price' | 'from'>): string => `${offer.price.toLocaleString('ko-KR')}원${offer.from ? '부터' : ''}`;
const seller = (offer: Offer): string => `${offer.place || '네이버 쇼핑'}${offer.oversea ? '(해외에서 사다 주는 상품)' : ''}`;
const offerLine = (offer: Offer): string => `   · ${offer.name} / ${won(offer)} / ${seller(offer)}`;
/** "프라다 리나일론 블루종 재킷", or what the material calls it when nobody named the product. */
export const calledName = (piece: OutfitPiece): string => {
  const name = piece.name || piece.what;
  return piece.brand && !name.includes(piece.brand) ? `${piece.brand} ${name}` : name;
};

const pieceLines = (piece: OutfitPiece, at: number, worn: boolean): string => [
  `${at + 1}. ${piece.part}: ${calledName(piece)}${piece.brand ? '' : worn ? ' (어느 브랜드인지 자료에 없다)' : ''}`,
  piece.price && `   기사에 적힌 값: ${piece.price}${piece.place ? `, 파는 곳: ${piece.place}` : ''}`,
  piece.same.length > 0 && `   이 제품을 파는 곳\n${piece.same.map(offerLine).join('\n')}`,
  piece.alike.length > 0 && `   ${worn ? '비슷하게 입으려면 (다른 제품이다)' : '살 수 있는 것'}\n${[...piece.alike].sort((a, b) => a.price - b.price).map(offerLine).join('\n')}`,
].filter(Boolean).join('\n');

/** The long instruction has no block of its own for this, so the one rule that must not be broken stands right here. */
export function outfitMaterial(finds: OutfitFinds | null | undefined): string {
  if (!finds?.pieces.length) return '';
  const worn = finds.look !== '';
  return [
    OUTFIT_HEAD,
    `${finds.readOn} 네이버 쇼핑에 적힌 이름과 값이다.${worn ? ` ${finds.look} 때의 차림이다. '비슷하게 입으려면'에 적힌 옷은 그 사람이 입은 옷이 아니다.` : ''} 옷을 말할 때 이름, 값, 파는 곳을 같이 알려 준다.`,
    ...finds.pieces.map((piece, at) => pieceLines(piece, at, worn)),
  ].join('\n');
}

const WORN_RULES = `- 그 사람이 입은 것과 비슷한 옷을 섞지 않는다. '비슷하게 입으려면'에 적힌 것은 "이런 느낌으로 입고 싶으면" 하고 따로 꺼낸다.
- 브랜드가 적혀 있지 않은 옷은 어느 브랜드인지 모른다는 말을 하지 말고 생김새로만 부르고, 비슷한 옷으로 넘어간다.
- 값이 센 옷은 값을 말한 바로 다음에 비슷하게 입을 수 있는 옷과 그 값을 붙인다. 읽는 사람이 "나도 저건 사겠다" 하는 자리가 여기다.`;
const KIND_RULES = `- 싼 것, 가운데 것, 비싼 것이 누구에게 맞는지로 갈라 준다. 셋을 똑같이 칭찬하지 않는다.
- 상품 이름에 적힌 것 말고는 모르는 옷이다. 입어 본 것처럼 촉감이나 핏을 말하지 않는다.`;

/** For the one-page instruction. */
export function buildOutfitBlock(finds: OutfitFinds | null | undefined): string {
  if (!finds?.pieces.length) return '';
  return `[옷을 말하는 법 — 자료 맨 끝의 ${OUTFIT_HEAD} 를 쓴다]
이 글을 누른 사람은 "저거 어디 거야, 얼마야"가 궁금하다. 생김새만 그려 주고 끝내면 그 사람은 다시 검색하러 나간다.
- 옷 하나를 꺼내는 그 자리에서 제품 이름과 값과 파는 곳을 말로 풀어 바로 알려 준다("재킷은 프라다 리나일론 블루종이에요. 롯데ON에 165만 원대로 올라와 있더라고요"). 눈에 띄는 것 둘이나 셋이면 된다.
- 값은 적힌 대로 쓰거나 "만 원대"로 끊어 말한다. 더하거나 깎지 않는다. 상품 이름은 사람이 부르는 만큼만 줄여 부르고 상품 번호는 옮기지 않는다.
${finds.look ? `- 옷 이야기는 ${finds.look} 때의 차림으로 한다. 다른 날의 옷과 섞지 않는다.\n${WORN_RULES}` : KIND_RULES}
- 옷 이야기는 소제목 안에서 다 끝낸다. 끝말에서 새 옷을 꺼내지 않는다(사진은 소제목에만 붙는다).
- 찾지 못한 것은 못 찾았다고 알리지 않고 지나간다. 값을 본 날짜는 많아야 한 번 말한다.
- 이름, 값, 파는 곳을 한데 모은 정리는 글이 끝난 뒤 앱이 맨 밑에 붙인다. 본문에서 모아 적거나 줄로 늘어놓지 않고, "아래에 정리했어요"라고도 하지 않는다.`;
}
