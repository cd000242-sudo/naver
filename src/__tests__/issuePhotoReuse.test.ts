import {it, expect, vi} from 'vitest';
import {createPhotoReuse} from '../crawler/issueHarness/photoReuse.js';
import type {IssueCandidateImage} from '../crawler/issueHarness/types.js';
const candidate = {url:'https://example.org/album.jpg',query:'cover',sourceName:'naver'} as IssueCandidateImage;
const fetchPhoto = async (c:IssueCandidateImage) => ({
  candidate:c, buffer:Buffer.from('jpeg'),width:700,height:700,dhash:1n
});
it('reuses only the inspected bytes inside one post, keeping the current section and metadata',async()=>{
  const load=vi.fn(fetchPhoto);
  const read=createPhotoReuse(load);
  await read(candidate);
  const other={...candidate,query:'tracks',caption:'곡 목록'};
  expect((await read(other))?.candidate).toEqual(other);
  expect(load).toHaveBeenCalledTimes(1);
  await createPhotoReuse(load)(candidate);
  expect(load).toHaveBeenCalledTimes(2);
});
it('does not cache fallback photos or failed transfers',async()=>{
  const load=vi.fn(fetchPhoto).mockResolvedValueOnce(null as never).mockResolvedValueOnce(await fetchPhoto({...candidate,url:'thumb'}));
  const read=createPhotoReuse(load);
  await read(candidate);await read(candidate);await read(candidate);
  expect(load).toHaveBeenCalledTimes(3);
});
it('evicts oldest bytes and skips oversized entries',async()=>{
  const load=vi.fn(fetchPhoto);
  const read=createPhotoReuse(load,4);
  await read(candidate);await read({...candidate,url:'other'});await read(candidate);
  expect(load).toHaveBeenCalledTimes(3);
  const tiny=createPhotoReuse(load,3);
  await tiny(candidate);await tiny(candidate);
  expect(load).toHaveBeenCalledTimes(5);
});
