import { describe, expect, it } from 'vitest';
import { issueCollectSaveSlotImages } from '../renderer/modules/issueCollectPlacement.js';

const selected = 'https://example.com/selected';
const reserved = 'https://example.com/other-heading';
const fallback = 'https://example.com/alternative';
const save = async (url: string) => url === selected ? {success: false} : {success: true, filePath: url + '.jpg'};

describe('issue photo download recovery', () => {
  it('counts only distinct available photos toward the retry cap and carries the credited source', async () => {
    const tried: string[] = [];
    const result = await issueCollectSaveSlotImages({
      selectedUrls: [selected], blockedFallbackUrls: [reserved], reserveCap: 1, requireScoredFallback: true,
      candidates: [
        {url:selected, relevanceScore:99}, {url:reserved, relevanceScore:96}, {url:reserved, relevanceScore:96},
        {url:'weak', relevanceScore:69}, {url:'missing'}, {url:'invalid', relevanceScore:'95'},
        {url:'uncredited', relevanceScore:90, creditedFallback:true},
        {url:fallback, relevanceScore:70, creditedFallback:true, pageUrl:'https://news.example/story',
          credit:'사진 제공 통신사', verifiedRoles:['primary-material'], evidenceLevel:'direct'},
      ],
      download: async url => { tried.push(url); return save(url); },
    });
    expect(tried).toEqual([selected, fallback]);
    expect(result).toMatchObject({replacements:1, missing:0, failedDownloads:1, savedToDisk:1});
    expect(result.images[0]).toMatchObject({url:fallback, sourceUrl:'https://news.example/story', caption:'사진 제공 통신사',
      verifiedRoles:['primary-material'], evidenceLevel:'direct'});
  });
  it('never fills two failed picks with the same reserve and never exceeds the unique retry cap', async () => {
    const result = await issueCollectSaveSlotImages({
      selectedUrls: [selected, 'b'], reserveCap:2, requireScoredFallback:true,
      candidates: [fallback, fallback, 'also-failed', 'too-far'].map(url => ({url,relevanceScore:80})),
      download: async url => url === fallback || url === 'too-far' ? save(url) : {success:false},
    });
    expect(result.images.map(image => image.url)).toEqual([fallback]);
    expect(result).toMatchObject({replacements:1,missing:1,failedDownloads:3});
  });
  it('does not promote a low, unscored or malformed candidate in an AI-checked slot', async () => {
    const result = await issueCollectSaveSlotImages({
      selectedUrls:[selected], reserveCap:15, requireScoredFallback:true, download:save,
      candidates:[69.99,undefined,NaN,101,'75',null].map((relevanceScore,i) => ({url:'bad'+i,relevanceScore})),
    });
    expect(result.images).toEqual([]);
    expect(result.missing).toBe(1);
  });
  it('keeps the unscored free caption path and leaves an empty selection empty', async () => {
    const options = {reserveCap:1, download:save, candidates:[{url:fallback}]};
    expect((await issueCollectSaveSlotImages({...options, selectedUrls:[selected]})).images[0].url).toBe(fallback);
    expect((await issueCollectSaveSlotImages({...options, selectedUrls:[]})).images).toEqual([]);
  });
});
