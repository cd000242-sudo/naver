// src/automation/businessCardTail.ts
// [2026-12-30] Puts the shop's card into its article: under the last words, and [2027-01-01, owner] once more halfway.
//
// It stood after the last heading, above the closing, and in fact never stood anywhere: the shop form was dropped on the way to the editor
// (BlogExecutor and resolveNaverRunOptions list their fields one by one), so the card was never drawn.
import { businessCardOf, type BusinessCard, type CardPlace } from '../image/businessCard.js';

export interface BusinessCardEditor {
  log(line: string): void;
  delay(ms: number): Promise<unknown>;
  insertBase64ImageAtCursor(filePath: string): Promise<unknown>;
}
interface CardPage { readonly keyboard: { press(key: 'Enter'): Promise<unknown> } }
/** businessInfo travels only with an article about the shop itself: the publishing screens leave it out of every other one. */
interface CardArticle { readonly businessInfo?: unknown }
interface CardContent { readonly _contentQualityV3Required?: unknown }

const WHERE: Readonly<Record<CardPlace, string>> = { middle: '글 가운데', end: '글 끝' };

/** True when the card was put in. A card that cannot be drawn never stops the article from going out. */
export async function insertBusinessCard(
  editor: BusinessCardEditor,
  page: CardPage,
  article: CardArticle,
  content: CardContent | null | undefined,
  place: CardPlace = 'end',
  draw?: (card: BusinessCard, place: CardPlace) => Promise<string>,
): Promise<boolean> {
  if (!article.businessInfo) return false;
  // The strict text-only contract allows no picture at all.
  if (content?._contentQualityV3Required === true) return false;
  const card = businessCardOf(article.businessInfo);
  if (!card) {
    if (place === 'end') editor.log('   ℹ️ [업체 명함] 업체 정보에 전화번호나 카카오톡이 없어 명함을 넣지 않습니다.');
    return false;
  }
  try {
    editor.log(`   📇 [업체 명함] ${WHERE[place]}에 넣을 명함을 만드는 중...`);
    const drawCard = draw ?? (await import('../image/tableImageGenerator.js')).generateBusinessCardImage;
    const picture = await drawCard(card, place);
    await page.keyboard.press('Enter');
    await editor.delay(300);
    await editor.insertBase64ImageAtCursor(picture);
    await editor.delay(1000);
    editor.log(`   ✅ [업체 명함] ${WHERE[place]}에 명함을 넣었습니다 (${card.rows.map((row) => row.label).join(' · ')})`);
    return true;
  } catch (error) {
    editor.log(`   ⚠️ [업체 명함] 명함을 넣지 못했습니다(발행은 계속): ${(error as Error).message}`);
    return false;
  }
}
