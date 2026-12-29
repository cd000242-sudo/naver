/**
 * [2026-12-29 live] The store page draws the product, asks for the same product once more by itself, and when NAVER
 * answers that second request with 429 it wipes the product and shows "상품이 존재하지 않습니다". Blocking the request
 * outright would lose the buyer reviews of stores that answer it, so only a refusal is kept from the page, and only
 * when the first page already carried the product. Nothing is sent again and no request is added.
 */
import type { StoreFirstPageProduct } from './storeFirstPage.js';

const PRODUCT_AGAIN = /^https:\/\/(?:m\.)?(?:smartstore|brand)\.naver\.com\/[a-z]\/v2\/channels\/[^/?#]+\/products\/\d+(?:[?#]|$)/;
const REFUSED = 429;

/** How long a caller waits for the answer to that second request. It came within about a second on 2026-12-29. */
export const STORE_ANSWER_WAIT_MS = 5000;

interface PausedAnswer {
  readonly requestId: string;
  readonly request: { readonly url: string };
  readonly responseStatusCode?: number;
}

interface Session {
  send(method: string, params?: object): Promise<unknown>;
  on(event: string, listener: (paused: PausedAnswer) => void): unknown;
}

interface HeldPage {
  url(): string;
  context(): { newCDPSession(page: any): Promise<Session> };
}

export interface StoreRefusalHold {
  /** True when the second request was refused and the page kept the product. Waits for the answer up to `waitMs`. */
  refused(waitMs: number): Promise<boolean>;
}

const NOT_HELD: StoreRefusalHold = { refused: async () => false };

/** Call before the page is opened. */
export async function holdStoreRefusal(
  page: HeldPage,
  firstPage: { read(url: string): Promise<StoreFirstPageProduct | null> },
): Promise<StoreRefusalHold> {
  // The latest answer counts: a retry opens the page again and may be answered differently.
  let held = false;
  let firstAnswer: () => void = () => undefined;
  const answered = new Promise<void>((resolve) => { firstAnswer = resolve; });
  const settle = (refused: boolean) => { held = refused; firstAnswer(); };
  try {
    const session = await page.context().newCDPSession(page);
    session.on('Fetch.requestPaused', (paused) => {
      const handOver = () => session.send('Fetch.continueRequest', { requestId: paused.requestId }).catch(() => undefined);
      if (!PRODUCT_AGAIN.test(paused.request.url)) return void handOver();
      if (paused.responseStatusCode !== REFUSED) {
        settle(false);
        return void handOver();
      }
      void firstPage.read(page.url()).catch(() => null).then((product) => {
        settle(Boolean(product));
        return product ? undefined : handOver();
      });
    });
    await session.send('Fetch.enable', {
      patterns: ['smartstore', 'brand'].map((store) => ({ urlPattern: `*://*${store}.naver.com/*/v2/channels/*/products/*`, requestStage: 'Response' })),
    });
  } catch (error) {
    console.log(`[AffiliateCrawler] ⚠️ 상품 재요청 지켜보기를 켜지 못해 예전 방식으로 읽습니다: ${(error as Error).message.slice(0, 80)}`);
    return NOT_HELD;
  }
  return {
    refused: async (waitMs) => {
      let timer: NodeJS.Timeout | undefined;
      const giveUp = new Promise<void>((resolve) => { timer = setTimeout(resolve, waitMs); });
      await Promise.race([answered, giveUp]).finally(() => clearTimeout(timer));
      return held;
    },
  };
}
