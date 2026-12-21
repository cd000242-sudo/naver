/**
 * The storyboard ("미리보기 장면 묶음") of a clip: the watch page's spec string is read without playing the video,
 * the 160-wide level is chosen and each small cell gets its own second. Network-free: the sheets are made with sharp.
 */
import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import {
  chooseStoryboardLevel, fetchStoryboardCells, parseStoryboardSpec, readStoryboardSpec,
} from '../crawler/issueHarness/sources/youtubeSceneStoryboard';

// The real spec of SBS DALI's 1106 s episode clip (2026-12-02 watch page).
const SPEC = 'https://i.ytimg.com/sb/n4YjKF44tBU/storyboard3_L$L/$N.jpg?sqp=-oaymwENSDfyq4qpAwVwAcABBqLzl_8DBgiYrMaoBg=='
  + '|48#27#100#10#10#0#default#rs$AOn4CLBeHaebEdCGqBWDJpSNbcGMcXU3HQ'
  + '|80#45#112#10#10#10000#M$M#rs$AOn4CLDB3kkp1RM2pgcfYQ9xQAPB5DbUgA'
  + '|160#90#112#5#5#10000#M$M#rs$AOn4CLCFpc0u3uhw1pGdR8KSLJCLKeZKaw'
  + '|320#180#112#3#3#10000#M$M#rs$AOn4CLD2xJYBDqThDUGNmxt-hSY3-8LUsg';

describe('storyboard spec', () => {
  it('reads every level with its sheet address', () => {
    const levels = parseStoryboardSpec(SPEC, 1106);
    expect(levels.map((l) => [l.level, l.width, l.height, l.count, l.cols, l.rows])).toEqual([
      [0, 48, 27, 100, 10, 10], [1, 80, 45, 112, 10, 10], [2, 160, 90, 112, 5, 5], [3, 320, 180, 112, 3, 3],
    ]);
    const l2 = levels[2];
    expect(l2.intervalSec).toBe(10);
    expect(l2.sheetUrl(1)).toBe('https://i.ytimg.com/sb/n4YjKF44tBU/storyboard3_L2/M1.jpg?sqp=-oaymwENSDfyq4qpAwVwAcABBqLzl_8DBgiYrMaoBg=='
      + '&sigh=rs$AOn4CLCFpc0u3uhw1pGdR8KSLJCLKeZKaw');
    // Level 0 has no interval: spread over the clip length.
    expect(levels[0].intervalSec).toBeCloseTo(11.06, 2);
  });

  it('chooses the 160-wide level (readable cells, few sheets)', () => {
    expect(chooseStoryboardLevel(parseStoryboardSpec(SPEC, 1106))?.level).toBe(2);
    expect(chooseStoryboardLevel(parseStoryboardSpec(SPEC.split('|').slice(0, 3).join('|'), 1106))).toBeNull();
  });

  it('ignores broken specs', () => {
    expect(parseStoryboardSpec('', 100)).toEqual([]);
    expect(parseStoryboardSpec('https://x/$L/$N.jpg|160#90#zz', 100)).toEqual([]);
  });

  it('finds the spec in the watch page, escaped or not', () => {
    const page = `<script>var ytInitialPlayerResponse = {"storyboards":{"playerStoryboardSpecRenderer":{"spec":"${SPEC.replace('?', '\\u0026')}","x":1}}};</script>`;
    expect(readStoryboardSpec(page)).toBe(SPEC.replace('?', '&'));
    expect(readStoryboardSpec('<html>no player</html>')).toBeNull();
  });
});

async function sheet(cols: number, rows: number, w: number, h: number): Promise<Buffer> {
  return sharp({ create: { width: cols * w, height: rows * h, channels: 3, background: { r: 40, g: 90, b: 140 } } }).jpeg().toBuffer();
}

describe('fetchStoryboardCells', () => {
  it('overlaps only two preview sheets while retaining the original JPEGs, timestamps and order', async () => {
    const page = '{"playerStoryboardSpecRenderer":{"spec":"https://i.ytimg.com/sb/abc/L$L/$N.jpg?s=1|160#90#5#2#1#10000#M$M#sg"}}';
    const sprites = await Promise.all([0,1,2].map(i => sharp({
      create: { width: 320, height: 90, channels: 3, background: { r: 30*i, g: 60+i, b: 12 } },
    }).composite([{input: Buffer.from('<svg width="320" height="90"><circle cx="155" cy="31" r="21" fill="#f70"/></svg>')}]).jpeg().toBuffer()));
    const expected = await Promise.all([0,1,2,3,4].map(i =>
      sharp(sprites[Math.floor(i/2)]).extract({ left: i%2*160, top: 0, width: 160, height: 90 }).jpeg({quality:85}).toBuffer()));
    let active = 0, peak = 0;
    const fetchImpl = vi.fn(async (url: unknown) => {
      if (String(url).includes('/watch')) return new Response(page);
      const index = Number(/M(\d+)\.jpg/.exec(String(url))![1]);
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, index === 0 ? 15 : 0));
      active--;
      return new Response(new Uint8Array(sprites[index]));
    });
    const cells = await fetchStoryboardCells('abc12345678', 50, undefined, fetchImpl);
    expect(peak).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(cells?.map(c => c.second)).toEqual([0,10,20,30,40]);
    expect(cells?.every((cell,i) => cell.buffer.equals(expected[i]))).toBe(true);
  });

  it('does not begin another pair after owner cancellation', async () => {
    const owner = new AbortController();
    const fetchImpl = vi.fn(async (url: unknown) => {
      if (String(url).includes('/watch')) return new Response('{"playerStoryboardSpecRenderer":{"spec":"https://i.ytimg.com/sb/abc/L$L/$N.jpg?s=1|160#90#6#2#1#10000#M$M#sg"}}');
      if (String(url).includes('M1.jpg')) owner.abort();
      return new Response(new Uint8Array(await sheet(2,1,160,90)));
    });
    expect(await fetchStoryboardCells('abc12345678', 60, owner.signal, fetchImpl)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('cuts every cell of every sheet and gives each its second', async () => {
    const page = `{"playerStoryboardSpecRenderer":{"spec":"https://i.ytimg.com/sb/abc/L$L/$N.jpg?s=1|160#90#7#2#2#10000#M$M#sg"}}`;
    const four = await sheet(2, 2, 160, 90);
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(url);
      if (url.includes('/watch')) return new Response(page);
      return new Response(new Uint8Array(four));
    });
    const cells = await fetchStoryboardCells('abc12345678', 70, undefined, fetchImpl as unknown as typeof fetch);
    expect(urls.slice(1)).toEqual(['https://i.ytimg.com/sb/abc/L0/M0.jpg?s=1&sigh=sg', 'https://i.ytimg.com/sb/abc/L0/M1.jpg?s=1&sigh=sg']);
    expect(cells?.map((c) => c.second)).toEqual([0, 10, 20, 30, 40, 50, 60]);
    const meta = await sharp(cells![6].buffer).metadata();
    expect([meta.width, meta.height]).toEqual([160, 90]);
  });

  it('returns null when the page or a sheet cannot be read', async () => {
    const noSpec = vi.fn(async () => new Response('<html></html>'));
    expect(await fetchStoryboardCells('abc12345678', 70, undefined, noSpec as unknown as typeof fetch)).toBeNull();
    const page = `{"playerStoryboardSpecRenderer":{"spec":"https://i.ytimg.com/sb/abc/L$L/$N.jpg?s=1|160#90#4#2#2#10000#M$M#sg"}}`;
    const badSheet = vi.fn(async (url: string) => (url.includes('/watch') ? new Response(page) : new Response('x', { status: 404 })));
    expect(await fetchStoryboardCells('abc12345678', 70, undefined, badSheet as unknown as typeof fetch)).toBeNull();
  });
});


describe('storyboard response body deadline and cancellation', () => {
  it.each([['timeout', 'watch'], ['cancel', 'watch'], ['timeout', 'sheet'], ['cancel', 'sheet']] as const)(
    'keeps %s active while the %s response body is pending', async (mode, stage) => {
    vi.useFakeTimers();
    const owner = new AbortController();
    let requestSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn(async (url: unknown, init?: RequestInit) => {
      if (stage === 'sheet' && String(url).includes('/watch')) {
        return new Response('{"playerStoryboardSpecRenderer":{"spec":"https://i.ytimg.com/sb/abc/L$L/$N.jpg?s=1|160#90#4#2#2#10000#M$M#sg"}}');
      }
      requestSignal = init?.signal as AbortSignal;
      const pendingBody = () => new Promise<never>((_resolve, reject) => {
        requestSignal!.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      });
      return { ok: true, text: pendingBody, arrayBuffer: pendingBody } as Response;
    });
    try {
      const work = fetchStoryboardCells('abc12345678', 70, owner.signal, fetchImpl as typeof fetch);
      await vi.advanceTimersByTimeAsync(0);
      if (mode === 'cancel') owner.abort();
      else await vi.advanceTimersByTimeAsync(10_001);
      expect(requestSignal?.aborted).toBe(true);
      expect(await work).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not send requests when the run is already cancelled', async () => {
    const owner = new AbortController();
    owner.abort();
    const fetchImpl = vi.fn(async () => new Response('<html></html>'));
    expect(await fetchStoryboardCells('abc12345678', 70, owner.signal, fetchImpl as typeof fetch)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
