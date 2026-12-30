import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { insertPreviousPostTailBlock, PREVIOUS_POST_SEPARATOR } from '../automation/editorTailActions.js';
import { getExpectedLinkCardMin, resolvePreviousPostCardList } from '../automation/editorTailPlan.js';
import { safeKeyboardType } from '../automation/typingUtils.js';
import { ensureTailTypingReady } from '../automation/richTextPaste.js';
import { EDITOR_DOCUMENT_REWRITE_ENV } from '../automation/editorDocumentRewriteGate.js';

vi.mock('../automation/ctaHelpers.js', () => ({ PREV_POST_HOOKS: ['hook line'] }));
vi.mock('../automation/typingUtils.js', () => ({ safeKeyboardType: vi.fn() }));
vi.mock('../automation/richTextPaste.js', () => ({ ensureTailTypingReady: vi.fn() }));

const A = 'https://blog.naver.com/my_blog/1';
const B = 'https://blog.naver.com/my_blog/2';
const C = 'https://blog.naver.com/my_blog/3';
const typed: string[] = [];

function makeSelf(cardResults: boolean[] = [true, true, true]) {
  const results = [...cardResults];
  return {
    log: vi.fn(),
    delay: vi.fn(async () => undefined),
    getAttachedFrame: vi.fn(async () => ({ ok: true })),
    waitForLinkCard: vi.fn(async () => results.shift() ?? true),
    removeBareUrlTextAfterLinkCard: vi.fn(async () => undefined),
    alignPreviousPostCards: vi.fn(async () => undefined),
  } as Record<string, any>;
}

function makePage() {
  const pressed: string[] = [];
  return { pressed, page: { keyboard: { press: vi.fn(async (key: string) => { pressed.push(key); }) } } };
}

const cards = [{ url: A, title: 'a' }, { url: B, title: 'b' }, { url: C, title: 'c' }];

beforeEach(() => {
  vi.clearAllMocks();
  typed.length = 0;
  vi.mocked(safeKeyboardType).mockImplementation(async (_page, text) => { typed.push(String(text)); });
  vi.mocked(ensureTailTypingReady).mockResolvedValue(true);
});
afterEach(() => { delete process.env[EDITOR_DOCUMENT_REWRITE_ENV]; });

describe('previous-post card list', () => {
  it('starts with the legacy previous post and adds up to two more same-blog cards', () => {
    expect(resolvePreviousPostCardList({ previousPostUrl: A, previousPostTitle: 'a', previousPostCards: cards }).map(c => c.url)).toEqual([A, B, C]);
    expect(resolvePreviousPostCardList({ previousPostUrl: A }).map(c => c.url)).toEqual([A]);
    expect(resolvePreviousPostCardList({ previousPostUrl: A, previousPostCards: [...cards, { url: 'https://blog.naver.com/my_blog/4' }] })).toHaveLength(3);
  });
  it('identifies three posts by blog and post number across mobile and PostView aliases',()=>{
    const post=(n:number)=>'https://m.blog.naver.com/PostView.naver?blogId=my_blog&logNo='+n;
    const previousPostCards=[post(1),A,post(2),B,post(3)].map(url=>({url}));
    const list=resolvePreviousPostCardList({previousPostUrl:A,previousPostCards});
    expect(list.map(c=>c.url)).toEqual([A,post(2),post(3)]);
  });
  it('skips duplicates, affiliate or CTA links and other blogs', () => {
    const list = resolvePreviousPostCardList({
      previousPostUrl: A,
      previousPostCards: [{ url: `${A}?x=1` }, { url: B }, { url: 'https://blog.naver.com/other/5' }, { url: C }, { url: 'https://example.com' }],
      affiliateLink: B,
      ctas: [{ link: C }],
    });
    expect(list.map(c => c.url)).toEqual([A]);
  });
  it('returns nothing when the legacy previous post repeats the affiliate link', () => {
    expect(resolvePreviousPostCardList({ previousPostUrl: 'https://naver.me/abc/', affiliateLink: 'https://naver.me/abc?NaPm=1' })).toEqual([]);
  });
  it('counts the previous-post cards actually placed', () => {
    expect(getExpectedLinkCardMin(3, [{ link: 'https://x.example' }])).toBe(4);
    expect(getExpectedLinkCardMin(0, [])).toBe(0);
    expect(getExpectedLinkCardMin(true, [])).toBe(1);
  });
});

describe('insertPreviousPostTailBlock with three cards', () => {
  it('uses only the native preview dialog, centers the hook and restores an empty tail',async()=>{
    const self=makeSelf();
    const {page}=makePage();
    const choices:string[]=[];
    let visible=false;
    const placed:string[]=[];
    const popup={isVisible:async()=>visible,evaluate:async()=>true, click:vi.fn(),type:async(value:string)=>placed.push(value)};
    const frame={
      $$:async (s:string)=>{
        if(s.includes('input')) return visible?[popup]:[];
        return [{isVisible:async()=>true,evaluate:async()=>false,click:async()=>{
          if(s.includes('toolbar-option')) choices.push(s.includes('center')?'center':'left');
          if(s.includes('oglink-toolbar')) visible=true;
          if(s.includes('confirm')) visible=false;
        }}];
      },
      evaluate:async(fn:Function)=>fn.name==='blankTailAfterCard'?true:{
        rows:[{value:'hook line',index:0,centered:true}],cards:placed.map((value,index)=>({value,index,centered:true})),addresses:[],model:true,
      },
    };
    self.getAttachedFrame=async()=>frame;
    const result=await insertPreviousPostTailBlock(self,page as never,{previousPostUrl:A,previousPostCards:cards});
    expect(result.cardCount).toBe(3);
    expect(typed).toEqual([PREVIOUS_POST_SEPARATOR,'hook line']);
    expect(placed).toEqual([A,B,C]);
    expect(choices.at(0)).toBe('center');
    expect(choices.at(-1)).toBe('center');
    expect(self.removeBareUrlTextAfterLinkCard).not.toHaveBeenCalled();
    expect(self.waitForLinkCard).not.toHaveBeenCalled();
    expect(self.alignPreviousPostCards).not.toHaveBeenCalled();
  });

  it('does not fall back to deleting links by count when caret verification fails', async()=>{
    const self=makeSelf();
    self.getAttachedFrame=async()=>({evaluate:vi.fn(),$$:vi.fn()});
    vi.mocked(ensureTailTypingReady).mockResolvedValue(false);
    const {page}=makePage();
    await expect(insertPreviousPostTailBlock(self,page as never,{previousPostUrl:A})).rejects.toThrow('POST_TAIL_INCOMPLETE');
    expect(typed).toEqual([]);
    expect(self.removeBareUrlTextAfterLinkCard).not.toHaveBeenCalled();
  });

  it('types the separator and hook once, then each card URL in order', async () => {
    const self = makeSelf();
    const { page } = makePage();
    const result = await insertPreviousPostTailBlock(self, page as any, { previousPostUrl: A, previousPostTitle: 'a', previousPostCards: cards }, [], 'unit');
    expect(typed).toEqual([PREVIOUS_POST_SEPARATOR, 'hook line', A, B, C]);
    expect(self.waitForLinkCard).toHaveBeenCalledTimes(3);
    expect(self.waitForLinkCard).toHaveBeenCalledWith(15000, 500);
    expect(self.removeBareUrlTextAfterLinkCard.mock.calls.map((call: unknown[]) => call[0])).toEqual([A, B, C]);
    // The document rewrite blanked the editor in live runs (2026-11-25): off unless the developer switch is set.
    expect(self.alignPreviousPostCards).not.toHaveBeenCalled();
    expect(self.__previousPostCardsAttached).toEqual([A, B, C]);
    expect(result).toEqual({ inserted: true, cardReady: true, cardCount: 3, cardUrls: [A, B, C] });
  });

  it('keeps the only link for a card that never appeared', async () => {
    const self = makeSelf([true, false, true]);
    const { page } = makePage();
    const result = await insertPreviousPostTailBlock(self, page as any, { previousPostUrl: A, previousPostCards: cards }, [], 'unit');
    expect(typed).toEqual([PREVIOUS_POST_SEPARATOR, 'hook line', A, B, C]);
    expect(self.removeBareUrlTextAfterLinkCard.mock.calls.map((call: unknown[]) => call[0])).toEqual([A, C]);
    expect(result).toMatchObject({ inserted: true, cardReady: true, cardCount: 2, cardUrls: [A, C] });
    expect(self.alignPreviousPostCards).not.toHaveBeenCalled();
  });

  it('hands only the placed cards to the alignment hook when the developer switch is on', async () => {
    process.env[EDITOR_DOCUMENT_REWRITE_ENV] = '1';
    const all = makeSelf();
    await insertPreviousPostTailBlock(all, makePage().page as any, { previousPostUrl: A, previousPostCards: cards }, [], 'unit');
    expect(all.alignPreviousPostCards).toHaveBeenCalledWith([A, B, C]);
    const partial = makeSelf([true, false, true]);
    await insertPreviousPostTailBlock(partial, makePage().page as any, { previousPostUrl: A, previousPostCards: cards }, [], 'unit');
    expect(partial.alignPreviousPostCards).toHaveBeenCalledWith([A, C]);
  });

  it('reports no ready card when every card times out', async () => {
    const self = makeSelf([false, false, false]);
    const { page } = makePage();
    const result = await insertPreviousPostTailBlock(self, page as any, { previousPostUrl: A, previousPostCards: cards }, [], 'unit');
    expect(result).toMatchObject({ inserted: true, cardReady: false, cardCount: 0, cardUrls: [] });
    expect(self.removeBareUrlTextAfterLinkCard).not.toHaveBeenCalled();
    expect(self.alignPreviousPostCards).not.toHaveBeenCalled();
  });

  it('works without the alignment hook and survives a failing hook', async () => {
    process.env[EDITOR_DOCUMENT_REWRITE_ENV] = '1';
    const self = makeSelf();
    delete self.alignPreviousPostCards;
    const { page } = makePage();
    await expect(insertPreviousPostTailBlock(self, page as any, { previousPostUrl: A, previousPostCards: cards }, [], 'unit')).resolves.toMatchObject({ cardCount: 3 });
    const failing = makeSelf();
    failing.alignPreviousPostCards = vi.fn(async () => { throw new Error('nope'); });
    await expect(insertPreviousPostTailBlock(failing, page as any, { previousPostUrl: A, previousPostCards: cards }, [], 'unit')).resolves.toMatchObject({ cardCount: 3 });
  });

  it('keeps the single-card result shape and timeout behaviour unchanged', async () => {
    const self = makeSelf([false]);
    const { page, pressed } = makePage();
    const result = await insertPreviousPostTailBlock(self, page as any, { previousPostUrl: A }, [], 'unit');
    expect(result).toEqual({ inserted: true, cardReady: false });
    expect(pressed).toEqual(['Enter', 'Enter', 'Enter', 'Enter']);
    expect(self.removeBareUrlTextAfterLinkCard).not.toHaveBeenCalled();
    expect(self.__previousPostCardsAttached).toEqual([A]);
  });
});
