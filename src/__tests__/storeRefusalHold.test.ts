import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { holdStoreRefusal } from '../crawler/storeRefusalHold';

/** [2026-12-29 사장님] "한번 더 요청 안 시키면 되지 않나" — 거절된 재요청의 답을 페이지에 넘기지 않아 상품 화면이 그대로 남는다. */
const STORE = 'https://smartstore.naver.com/gb-company/products/11821085353';
const AGAIN = 'https://smartstore.naver.com/i/v2/channels/c/products/11821085353?withWindow=false';

function fakePage(firstPageHasProduct = true) {
  const sent: Array<{ method: string; params: any }> = [];
  let paused: (event: unknown) => void = () => undefined;
  const session = {
    send: async (method: string, params: any) => { sent.push({ method, params }); },
    on: (_: string, listen: (event: unknown) => void) => { paused = listen; },
  };
  const page = { url: () => STORE, context: () => ({ newCDPSession: async () => session }) };
  const firstPage = { read: vi.fn(async () => (firstPageHasProduct ? ({ name: '상품' } as any) : null)) };
  const answer = async (requestId: string, url: string, responseStatusCode?: number) => {
    paused({ requestId, request: { url }, responseStatusCode });
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const handedOver = () => sent.filter((one) => one.method === 'Fetch.continueRequest').map((one) => one.params.requestId);
  return { page, firstPage, answer, handedOver, sent };
}

describe('거절된 상품 재요청을 페이지에 넘기지 않기', () => {
  it('거절이고 처음 온 페이지에 상품이 있으면 넘기지 않고, 거절됐다고 알린다', async () => {
    const { page, firstPage, answer, handedOver } = fakePage();
    const hold = await holdStoreRefusal(page, firstPage);
    await answer('r1', AGAIN, 429);
    expect(handedOver()).toEqual([]);
    expect(await hold.refused(0)).toBe(true);
  });

  it('정상으로 답하면 그대로 넘긴다 — 후기까지 읽는 상점은 예전과 같다', async () => {
    const { page, firstPage, answer, handedOver } = fakePage();
    const hold = await holdStoreRefusal(page, firstPage);
    await answer('r1', AGAIN, 200);
    expect(handedOver()).toEqual(['r1']);
    expect(await hold.refused(1000)).toBe(false);
    expect(firstPage.read).not.toHaveBeenCalled();
  });

  it('처음 온 페이지에도 상품이 없으면 거절을 그대로 넘겨 페이지가 하던 대로 둔다', async () => {
    const { page, firstPage, answer, handedOver } = fakePage(false);
    const hold = await holdStoreRefusal(page, firstPage);
    await answer('r1', AGAIN, 429);
    expect(handedOver()).toEqual(['r1']);
    expect(await hold.refused(0)).toBe(false);
  });

  it('상품 요청이 아닌 것은 거절이어도 건드리지 않는다', async () => {
    const { page, firstPage, answer, handedOver } = fakePage();
    const hold = await holdStoreRefusal(page, firstPage);
    await answer('r1', 'https://smartstore.naver.com/i/v2/channels/c/products/11821085353/verticals', 429);
    await answer('r2', 'https://brand.naver.com/n/v2/channels/c/products/11821085353', 503);
    expect(handedOver()).toEqual(['r1', 'r2']);
    expect(await hold.refused(0)).toBe(false);
  });

  it('답이 늦으면 기다렸다가 알리고, 끝내 없으면 정한 시간에 그만 기다린다', async () => {
    const { page, firstPage, answer } = fakePage();
    const hold = await holdStoreRefusal(page, firstPage);
    const waiting = hold.refused(2000);
    await answer('r1', AGAIN, 429);
    expect(await waiting).toBe(true);

    const silent = await holdStoreRefusal(fakePage().page, firstPage);
    expect(await silent.refused(20)).toBe(false);
  });

  it('페이지를 다시 열어 답이 바뀌면 마지막 답을 따른다', async () => {
    const { page, firstPage, answer } = fakePage(false);
    const hold = await holdStoreRefusal(page, firstPage);
    await answer('r1', AGAIN, 429);
    expect(await hold.refused(0)).toBe(false);
    firstPage.read.mockResolvedValue({ name: '상품' });
    await answer('r2', AGAIN, 429);
    expect(await hold.refused(0)).toBe(true);
    await answer('r3', AGAIN, 200);
    expect(await hold.refused(0)).toBe(false);
  });

  it('창이 이 기능을 못 쓰면 조용히 예전 길로 간다', async () => {
    const page = { url: () => STORE, context: () => ({ newCDPSession: async () => { throw new Error('no cdp'); } }) };
    const hold = await holdStoreRefusal(page as any, { read: async () => null });
    expect(await hold.refused(5000)).toBe(false);
  });

  it('새 요청을 만들거나 거절된 요청을 다시 보내지 않는다', async () => {
    const { page, firstPage, answer, sent } = fakePage();
    await holdStoreRefusal(page, firstPage);
    await answer('r1', AGAIN, 429);
    await answer('r2', AGAIN, 200);
    expect(sent.map((one) => one.method)).toEqual(['Fetch.enable', 'Fetch.continueRequest']);
    expect(sent[0].params.patterns.every((one: any) => one.requestStage === 'Response')).toBe(true);
  });
});

it('상품을 읽는 두 길 모두 창을 열기 전에 잇고, 거절이면 처음 온 페이지에서 읽는다', () => {
  const source = readFileSync(path.resolve(__dirname, '../crawler/productSpecCrawler.ts'), 'utf8').replace(/\r\n/g, '\n');
  const flow = source.slice(source.indexOf('export async function crawlFromAffiliateLink'));
  for (const [hold, open] of [['holdStoreRefusal(bcPage, firstPage)', 'bcPage.goto(resolvedUrl'], ['holdStoreRefusal(page, firstPage)', 'navigateWithRetry(page, resolvedUrl)']]) {
    expect(flow.indexOf(hold), hold).toBeGreaterThan(-1);
    expect(flow.indexOf(hold), hold).toBeLessThan(flow.indexOf(open));
  }
  // Once before the wait for the product name (so a refusal ends it at once), once after it (for an answer that came late).
  expect(flow.match(/if \(await refusal\.refused\(STORE_ANSWER_WAIT_MS\)\) throw new StoreProductGoneError\(\);\n\s+if \(await waitForStoreProduct\(/g)).toHaveLength(2);
  expect(flow.match(/if \(await refusal\.refused\(0\)\) throw new StoreProductGoneError\(\);/g)).toHaveLength(2);
});
