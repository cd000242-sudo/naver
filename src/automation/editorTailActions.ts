import { Page } from 'puppeteer';
import { PREV_POST_HOOKS } from './ctaHelpers.js';
import { pickPreviousPostHook } from './previousPostHookPhrases.js';
import { safeKeyboardType } from './typingUtils.js';
import { ensureTailTypingReady } from './richTextPaste.js';
import { getHashtagGapEnterCount, resolvePreviousPostCardList } from './editorTailPlan.js';
import { refocusPreviousPostTail, runPreviousPostCardsLayoutHook } from './previousPostTailHelpers.js';
import { alignActive, blankTailAfterCard, finishCardTail, formatTailCard, needsAddressRecovery, insertPreviewDialog, readCardTail, resolveTailCard, waitForTailCard } from './previousPostNative.js';
import { parsePreviousPostUrl } from '../shared/previousPostPolicy.js';
import { placeNativeTailCard } from './tailNativeCard.js';
import { PARAGRAPH_ALIGN, PARAGRAPH_ALIGN_LABEL } from './paragraphAlign.js';

function emitTailDebug(stage: string, payload: Record<string, unknown>): void {
  try {
    console.warn(`[TailDebug] ${JSON.stringify({ stage, ...payload })}`);
  } catch (error) {
    console.warn('[TailDebug] emit failed', (error as Error).message);
  }
}

type ResolvedRunOptions = any;
type TailCtaLike = { link?: string; text?: string };

export const PREVIOUS_POST_SEPARATOR = '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━';

export async function insertPreviousPostTailBlock(
  self: any,
  page: Page,
  resolved: ResolvedRunOptions,
  _effectiveCtas: TailCtaLike[] = [],
  context = 'tail'
): Promise<{ inserted: boolean; cardReady: boolean; cardCount?: number; cardUrls?: string[] }> {
  const previousPostUrl = String(resolved.previousPostUrl || '').trim();
  emitTailDebug('previous-post-tail-start', {
    hasPreviousPostUrl: previousPostUrl.length > 0,
    context,
  });
  if (!previousPostUrl) {
    return { inserted: false, cardReady: false };
  }

  const cards = resolvePreviousPostCardList({ ...resolved, ctas: _effectiveCtas });
  if (cards.length === 0) {
    emitTailDebug('previous-post-tail-skip-duplicate-cta', {
      previousPostUrl,
    });
    self.log(`   ⚠️ [이전글] CTA 링크와 동일 URL → 중복 삽입 건너뜀`);
    return { inserted: false, cardReady: false };
  }
  // A timed-out URL may be the only visible link. Keep it until its own preview exists.
  const multiCard = cards.length > 1;

  // [2026-12-01] Homefeed: hook in the body's own register without emoji (lecture 1탄 97~98); other modes keep the legacy list.
  const randomPrevHook = pickPreviousPostHook(
    {
      contentMode: resolved.contentMode, register: resolved.structuredContent?.previousPostHookRegister,
      nouns: [resolved.keyword, ...(resolved.hashtags ?? [])], cardTitles: cards.map((card) => card.title),
    },
    PREV_POST_HOOKS,
  );
  const previousPostTitle = String(resolved.previousPostTitle || '이전 글 보기').trim();
  const hook = randomPrevHook || previousPostTitle;
  const controls = { delay: (ms:number)=>self.delay(ms), check:()=>self.ensureNotCancelled?.() };
  self.log(`   📖 [이전글] 리치 본문 뒤 이전글 연결 (${context}, 카드 ${cards.length}개)`);
  const frame = typeof self.getAttachedFrame === 'function' ? await self.getAttachedFrame() : null;
  if (!frame) throw new Error('POST_TAIL_INCOMPLETE: 이전글 입력 프레임이 없습니다.');
  const readyAtTail = await ensureTailTypingReady(page,frame,(m:string)=>self.log(m));
  const editor: import('puppeteer').Frame | undefined = frame.evaluate && frame.$$ ? frame : undefined;
  if (editor && !readyAtTail) throw new Error('POST_TAIL_INCOMPLETE: 이전글 입력 위치를 확인할 수 없습니다.');
  await page.keyboard.press('Enter');
  if (editor && !await alignActive(editor,'center',controls)) self.log('   ⚠️ 이전글 안내문 정렬 버튼이 보이지 않습니다.');
  await safeKeyboardType(page, PREVIOUS_POST_SEPARATOR, { delay: 5 });
  await page.keyboard.press('Enter');
  await safeKeyboardType(page, hook, { delay: 10 });

  let placedUrls: string[] = [];
  let lastCardReady = false;
  for (const card of cards) {
    const previousPostUrl = card.url;
    await page.keyboard.press('Enter');
    const native = editor && parsePreviousPostUrl(previousPostUrl) ? editor : undefined;
    if (native && !await alignActive(native,'center',controls)) self.log('   ⚠️ 이전글 정렬 버튼이 보이지 않습니다.');
    const direct = native && await insertPreviewDialog(native,page,previousPostUrl,controls);
    if (!direct && (!native || needsAddressRecovery(await native.evaluate(readCardTail,hook),previousPostUrl))) {
      if (native && !await refocusPreviousPostTail(self,page)) {
        throw new Error('POST_TAIL_INCOMPLETE: 링크 창을 닫은 뒤 입력 위치를 확인할 수 없습니다.');
      }
      await safeKeyboardType(page, previousPostUrl, { delay: 10 });
      await self.delay(600);
      await page.keyboard.press('Enter');
    }
    let cardReady = native ? await waitForTailCard(native,hook,previousPostUrl,controls) : typeof self.waitForLinkCard === 'function'
      ? await self.waitForLinkCard(15000, 500)
      : false;
    if (native && direct && !cardReady) {
      if (!await refocusPreviousPostTail(self,page)) throw new Error('POST_TAIL_INCOMPLETE: 링크 입력 위치를 확인할 수 없습니다.');
      const snapshot = await native.evaluate(readCardTail,hook);
      if (needsAddressRecovery(snapshot,previousPostUrl)) {
        await page.keyboard.press('Enter');
        await safeKeyboardType(page,previousPostUrl,{ delay:10 });
        await page.keyboard.press('Enter');
        cardReady = await waitForTailCard(native,hook,previousPostUrl,controls);
      } else {
        cardReady = !!resolveTailCard(snapshot,previousPostUrl);
        if (!snapshot.rows.length) throw new Error('POST_TAIL_INCOMPLETE: 이전글 링크 추가 결과를 확인할 수 없습니다.');
      }
    }
    lastCardReady = cardReady;
    emitTailDebug('previous-post-card-check', {
      cardReady,
      waitMs: 15000,
      previousPostTitle: card.title || previousPostTitle,
      previousPostUrl,
    });

    if (cardReady && native) {
      const result = await formatTailCard(native,page,hook,previousPostUrl,controls).catch(()=>null);
      if (!result?.centered || result.leftover) self.log('   ⚠️ 이전글 카드의 가운데 정렬 또는 주소 정리를 확인하지 못했습니다.');
      else self.log('   ✅ 이전글 카드 가운데 정렬 및 URL 정리 확인');
    } else if (cardReady && typeof self.removeBareUrlTextAfterLinkCard === 'function') {
      await self.removeBareUrlTextAfterLinkCard(previousPostUrl);
    }
    if (cardReady || (!multiCard && !direct)) placedUrls = [...placedUrls,previousPostUrl];
    if (!cardReady) self.log('   ⚠️ 이전글 카드가 확인되지 않아 주소 정리를 건너뜁니다.');
    if (cardReady || multiCard || direct) {
      const ready = await refocusPreviousPostTail(self,page);
      if (editor && !ready) throw new Error('POST_TAIL_INCOMPLETE: 이전글 카드 뒤 커서를 확인할 수 없습니다.');
    }
  }
  if (editor) {
    const urls=cards.map(c=>c.url).filter(url=>parsePreviousPostUrl(url));
    const final=await finishCardTail(editor,page,hook,urls,controls);
    if (final.touched && !await refocusPreviousPostTail(self,page)) {
      throw new Error('POST_TAIL_INCOMPLETE: 이전글 정리 후 커서를 확인할 수 없습니다.');
    }
    if (!final.hookCentered || final.unresolved.length) {
      self.log(`   ⚠️ 이전글 정렬과 주소 정리를 확인해 주세요 (안내문 ${final.hookCentered?'정상':'미확인'}, 카드 ${final.unresolved.length}개 미확인).`);
    }
    // Only count a native card that still exists exactly once in the final editor snapshot.
    placedUrls=cards.map(c=>c.url).filter(url=>parsePreviousPostUrl(url) ? final.confirmed.includes(url) : placedUrls.includes(url));
    lastCardReady=placedUrls.includes(cards[cards.length-1].url);
    if (multiCard && urls.length===cards.length && placedUrls.length!==cards.length) {
      throw new Error('POST_TAIL_INCOMPLETE: 추천글 카드 '+placedUrls.length+'/'+cards.length+'개만 확인되어 발행을 멈췄습니다.');
    }
  }
  self.__previousPostCardsAttached = [...placedUrls];

  const cardReady = multiCard ? placedUrls.length > 0 : lastCardReady;
  if (cardReady) await runPreviousPostCardsLayoutHook(self, page, placedUrls);
  if (editor && await editor.evaluate(blankTailAfterCard) && !await alignActive(editor,PARAGRAPH_ALIGN,controls)) {
    self.log(`   ⚠️ 다음 문단 ${PARAGRAPH_ALIGN_LABEL} 버튼이 보이지 않습니다.`);
  }
  if (!cardReady) {
    emitTailDebug('previous-post-tail-refocus-skipped', {
      reason: 'card-timeout',
      previousPostUrl,
    });
    self.log('   ⚠️ 이전글 카드가 제한 시간 안에 확인되지 않아 추가 tail 포커스 검증 없이 해시태그 단계로 넘깁니다.');
  }
  await self.delay(200);
  self.log(`   ✅ 이전글 연결 완료 (후킹: ${randomPrevHook}, 카드: ${multiCard ? `${placedUrls.length}/${cards.length}` : (cardReady ? '감지' : '대기 초과')})`);

  emitTailDebug('previous-post-tail-complete', {
    inserted: true,
    cardReady,
    cardCount: placedUrls.length,
  });
  return multiCard
    ? { inserted: true, cardReady, cardCount: placedUrls.length, cardUrls: [...placedUrls] }
    : { inserted: true, cardReady };
}

export async function applyTailHashtagsAfterCards(input: {
  self: any;
  page: Page;
  previousPostTailInserted: boolean;
  previousPostCardReady: boolean;
  tailLinkCardInserted?: boolean;
  tailLinkCardReady?: boolean;
  hashtagsToApply: readonly string[];
}): Promise<void> {
  const {
    self,
    page,
    previousPostTailInserted,
    previousPostCardReady,
    tailLinkCardInserted = false,
    tailLinkCardReady = false,
    hashtagsToApply,
  } = input;

  const linkCardInsertedBeforeHashtags = previousPostTailInserted || tailLinkCardInserted;

  emitTailDebug('tail-hashtag-start', {
    previousPostTailInserted,
    previousPostCardReady,
    tailLinkCardInserted,
    tailLinkCardReady,
    hashtagsToApply,
  });

  const allInsertedTailCardsReady = (!previousPostTailInserted || previousPostCardReady) &&
    (!tailLinkCardInserted || tailLinkCardReady);
  const anyTailCardReady = previousPostCardReady || tailLinkCardReady;
  const confirmedTailLinkCardReady = allInsertedTailCardsReady;

  if (linkCardInsertedBeforeHashtags && !confirmedTailLinkCardReady) {
    emitTailDebug('tail-hashtag-card-timeout-continue', {
      previousPostTailInserted,
      previousPostCardReady,
      tailLinkCardInserted,
      tailLinkCardReady,
      confirmedTailLinkCardReady,
      anyTailCardReady,
      hashtagsToApply,
    });
    self.log('   ⚠️ 링크 카드 일부가 제한 시간 안에 확인되지 않았습니다. 추가 재대기 없이 5줄 공백을 확보하고 해시태그를 계속 입력합니다.');
  }

  if (hashtagsToApply.length === 0) {
    emitTailDebug('tail-hashtag-skipped-empty', {
      previousPostTailInserted,
      confirmedTailLinkCardReady,
    });
    return;
  }

  const shouldVerifyHashtagTail = !linkCardInsertedBeforeHashtags || confirmedTailLinkCardReady;
  self.log('   → 커서를 에디터 맨 끝으로 이동 (해시태그 영역 준비)');
  let tailCursorVerified = true;
  if (shouldVerifyHashtagTail) {
    try {
      const hashtagFrame = await self.getAttachedFrame();
      if (!hashtagFrame) {
        throw new Error('POST_TAIL_INCOMPLETE: 해시태그 입력 전 네이버 글쓰기 프레임을 찾지 못했습니다.');
      }
      if (hashtagFrame) {
        const ready = await ensureTailTypingReady(page, hashtagFrame, (m: string) => self.log(m), {
          allowEmptyParagraph: linkCardInsertedBeforeHashtags,
        });
        if (!ready) {
          emitTailDebug('tail-hashtag-ready-best-effort', {
            previousPostTailInserted,
            tailLinkCardInserted,
            confirmedTailLinkCardReady,
            reason: 'ensureTailTypingReady returned false',
          });
          tailCursorVerified = false;
          self.log('   ⚠️ tail 커서 검증이 불안정합니다. 해시태그 입력 단계에서 5줄 공백과 tail 포커스를 다시 확보합니다.');
        }
      }
    } catch (error) {
      if ((error as Error).message.includes('POST_TAIL_INCOMPLETE')) throw error;
      throw new Error(`POST_TAIL_INCOMPLETE: 해시태그 입력 전 본문 tail 준비에 실패했습니다. 원인: ${(error as Error).message}`);
    }
  } else {
    tailCursorVerified = false;
    emitTailDebug('tail-hashtag-preflight-skipped', {
      reason: 'card-timeout',
      previousPostTailInserted,
      previousPostCardReady,
      tailLinkCardInserted,
      tailLinkCardReady,
      confirmedTailLinkCardReady,
    });
    self.log('   ⚠️ 링크 카드 timeout 흐름 — 추가 프레임 검증 없이 5줄 공백 후 해시태그를 바로 입력합니다.');
  }

  const hashtagGapEnterCount = getHashtagGapEnterCount(linkCardInsertedBeforeHashtags);
  emitTailDebug('tail-hashtag-gap', {
    hashtagGapEnterCount,
    previousPostTailInserted,
    tailLinkCardInserted,
    confirmedTailLinkCardReady,
  });
  self.log(`   🔎 해시태그 공백 ${hashtagGapEnterCount}줄은 tail 검증 함수 안에서 처리합니다.`);
  // The hashtag gap is now owned by applyHashtagsInBody so every Enter can be
  // followed by SmartEditor panel dismissal and a fresh tail-cursor check.

  const cardStabilizeDelay = linkCardInsertedBeforeHashtags
    ? (confirmedTailLinkCardReady || anyTailCardReady ? 1000 : 3000)
    : 300;
  self.log(`   ⏳ 링크 카드 안정화 대기(${Math.round(cardStabilizeDelay / 1000)}초)...`);
  await self.delay(cardStabilizeDelay);
  self.log('   ✅ 링크 카드 안정화 완료');

  if (hashtagsToApply.length > 0) {
    self.log(`   → 해시태그 ${hashtagsToApply.length}개 입력 중...`);
    const strictHashtagTail = linkCardInsertedBeforeHashtags &&
      confirmedTailLinkCardReady &&
      tailCursorVerified;
    await self.applyHashtagsInBody([...hashtagsToApply], {
      ensureTailReady: shouldVerifyHashtagTail,
      leadingEnterCount: hashtagGapEnterCount,
      previousPostTailInserted: strictHashtagTail,
    });
    await self.delay(self.DELAYS.MEDIUM);
    emitTailDebug('tail-hashtag-typed', {
      hashtagsToApply,
      previousPostTailInserted,
      tailLinkCardInserted,
      confirmedTailLinkCardReady,
      tailCursorVerified,
    });
    self.log(`   ✅ 해시태그 입력 완료`);
  }
}

/**
 * [2026-10-13] A bottom CTA without a link (e.g. "댓글로 문의 주세요") used to be skipped silently in SEO mode.
 * It is plain text, so no link card is awaited: separator, label, blank line.
 */
export async function insertTailTextBlock(input: { self: any; page: Page; label: string }): Promise<void> {
  const { self, page, label } = input;
  await page.keyboard.press('Enter');
  await safeKeyboardType(page, PREVIOUS_POST_SEPARATOR, { delay: 5 });
  await page.keyboard.press('Enter');
  await safeKeyboardType(page, label, { delay: 10 });
  await page.keyboard.press('Enter');
  await self.delay?.(300);
}

export async function insertTailLinkCardBlock(input: {
  self: any;
  page: Page;
  label: string;
  url: string;
}): Promise<{ cardReady: boolean }> {
  const { self, page, label, url } = input;
  const frame = typeof self.getAttachedFrame === 'function' ? await self.getAttachedFrame() : null;
  // Without a verified caret nothing below may click around in the editor; the plain typing path stays as it was.
  const native = frame?.evaluate && frame.$$ && await ensureTailTypingReady(page, frame, (m: string) => self.log(m));

  await page.keyboard.press('Enter');
  await safeKeyboardType(page, PREVIOUS_POST_SEPARATOR, { delay: 5 });
  await page.keyboard.press('Enter');
  await safeKeyboardType(page, label, { delay: 10 });
  if (native) return { cardReady: await placeNativeTailCard({ self, page, frame, hook: label, url }) };
  await page.keyboard.press('Enter');
  // Keep the URL bare. Naver SmartEditor reliably converts a plain URL into
  // a link card; prefixing it with emoji/text can leave it as raw text and
  // make following hashtags attach to the URL line.
  await safeKeyboardType(page, url, { delay: 10 });
  await self.delay?.(600);
  await page.keyboard.press('Enter');

  const cardReady = typeof self.waitForLinkCard === 'function'
    ? await self.waitForLinkCard(15000, 500)
    : false;

  if (cardReady && typeof self.removeBareUrlTextAfterLinkCard === 'function') {
    await self.removeBareUrlTextAfterLinkCard(url);
  }

  return { cardReady };
}
