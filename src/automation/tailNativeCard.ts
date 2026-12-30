/**
 * One link card at the end of the post, placed through the editor's own link window.
 *
 * [2026-12-29 owner] "My issued link goes in, the card appears, then the address goes away." The window keeps the address out of the
 * body altogether. Where the window is missing the address is typed, and deleted with real keys once its card exists: deleting it by
 * script only cleared the screen, and the published post still showed "👉 https://naver.me/…" above the card.
 */
import type { Frame, Page } from 'puppeteer';
import { safeKeyboardType } from './typingUtils.js';
import { refocusPreviousPostTail } from './previousPostTailHelpers.js';
import { PARAGRAPH_ALIGN } from './paragraphAlign.js';
import {
  alignActive, blankTailAfterCard, formatTailCard, insertPreviewDialog, needsAddressRecovery, readCardTail, waitForTailCard,
} from './previousPostNative.js';

export interface NativeTailCardInput {
  readonly self: any;
  readonly page: Page;
  readonly frame: Frame;
  /** The line typed just above; the card is looked for below it. */
  readonly hook: string;
  readonly url: string;
}

/** Returns whether the card is really in the document. When no card appears the address stays as text, so the reader still has the link. */
export async function placeNativeTailCard({ self, page, frame, hook, url }: NativeTailCardInput): Promise<boolean> {
  const controls = { delay: (ms: number) => self.delay(ms), check: () => self.ensureNotCancelled?.() };
  const typeAddress = async (): Promise<void> => {
    await refocusPreviousPostTail(self, page);
    await safeKeyboardType(page, url, { delay: 10 });
    await self.delay(600);
    await page.keyboard.press('Enter');
  };

  await page.keyboard.press('Enter');
  if (!await alignActive(frame, 'center', controls)) self.log('   ⚠️ 링크 카드 정렬 버튼이 보이지 않습니다.');
  const direct = await insertPreviewDialog(frame, page, url, controls);
  if (!direct) await typeAddress();

  let ready = await waitForTailCard(frame, hook, url, controls);
  if (direct && !ready && needsAddressRecovery(await frame.evaluate(readCardTail, hook), url)) {
    await typeAddress();
    ready = await waitForTailCard(frame, hook, url, controls);
  }

  if (ready) {
    const result = await formatTailCard(frame, page, hook, url, controls).catch(() => null);
    self.log(result && !result.leftover
      ? '   ✅ 링크 카드 확인, 주소 글자는 남기지 않았습니다.'
      : '   ⚠️ 링크 카드는 들어갔지만 주소 글자가 지워졌는지 확인하지 못했습니다.');
  } else {
    self.log('   ⚠️ 링크 카드가 제한 시간 안에 나타나지 않아 주소를 그대로 둡니다.');
  }
  await refocusPreviousPostTail(self, page);
  if (await frame.evaluate(blankTailAfterCard)) await alignActive(frame, PARAGRAPH_ALIGN, controls);
  return ready;
}
