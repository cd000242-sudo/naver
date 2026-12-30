import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildBusinessInfoBlock } from '../content/businessInfoPromptBlock';
import { visitArea, visitsCustomers } from '../content/businessVisit';
import { businessFacts } from '../content/compactPrompt/compactBusinessFacts';
import { snapshotContentQualityV3BusinessEvidence, validateContentQualityV3BusinessContent } from '../contentQualityV3/businessGuard';
import { businessCardOf } from '../image/businessCard';
import { normalizeInferAndWritePayload } from '../imageNarrative/inferAndWriteInput';

const WEIGHED = {
  price: '욕실 줄눈 15만 원, 부가세 포함\n현관은 8만 원',
  noCall: '실리콘만 떴으면 직접 바르셔도 돼요',
  checkFirst: '물을 쓸 때만 새는지',
  aftercare: '1년 안에 같은 곳이 또 새면 다시 봐 드려요',
};
const SHOP = { name: '한결타일', phone: '051-000-1234', industry: '욕실 타일 시공', region: '울산', serviceArea: 'regional', ...WEIGHED };
const read = (file: string): string => readFileSync(path.join(__dirname, '..', file), 'utf8');

describe('손님이 부르기 전에 재는 네 칸: 값 · 안 불러도 되는 경우 · 부르기 전에 볼 것 · 또 문제가 생기면', () => {
  it('키워드 글의 지시문과 대조할 자료에 적은 그대로 들어가고, 비운 칸은 말이 없다', () => {
    const block = buildBusinessInfoBlock(SHOP);
    for (const text of Object.values(WEIGHED)) expect(block).toContain(text.split('\n').at(-1));
    expect(block).toMatch(/💰 값[^\n]*:\n {3}욕실 줄눈 15만 원, 부가세 포함\n {3}현관은 8만 원\n/u);
    expect(businessFacts(SHOP)).toContain('또 문제가 생기면: 1년 안에 같은 곳이 또 새면 다시 봐 드려요');
    const { price, ...withoutPrice } = SHOP;
    expect(price).toBeTruthy();
    expect(buildBusinessInfoBlock(withoutPrice)).not.toContain('💰');
    expect(buildBusinessInfoBlock({ name: '한결타일' })).not.toMatch(/💰|🙅|👀|🔁/u);
  });

  it('손님 집으로 가는 업체와 전국구 업체는 주소가 비어도 주소를 묻게 하지 않는다', () => {
    const { region, ...rest } = SHOP;
    expect(region).toBe('울산');
    for (const block of [buildBusinessInfoBlock(SHOP), buildBusinessInfoBlock({ ...rest, industry: '온라인 강의', serviceArea: 'nationwide' })]) {
      expect(block).not.toMatch(/📭 입력 안 됨:[^\n]*주소/u);
      expect(block).toMatch(/🔇 비어 있는 칸: 주소/u);
    }
    expect(buildBusinessInfoBlock({ name: '동네카페', industry: '카페', region: '울산' })).toMatch(/📭 입력 안 됨: 주소/u);
  });

  it('병원 글에는 값과 "또 문제가 생기면"을 쓰라고 하지 않는다', () => {
    const block = buildBusinessInfoBlock({ ...SHOP, name: '바른치과', industry: '치과' });
    expect(block).not.toMatch(/💰|🔁/u);
    expect(block).toContain('👀 부르기 전에 볼 것');
  });

  it('사진 글로 넘어갈 때도, 숫자를 대조할 때도 빠지지 않는다', () => {
    const image = { imageId: 'a', imageBase64: 'AAAA', mimeType: 'image/png' };
    const { businessInfo } = normalizeInferAndWritePayload({ images: [image, { ...image, imageId: 'b' }, { ...image, imageId: 'c' }], businessInfo: SHOP });
    expect(businessInfo).toMatchObject(WEIGHED);
    expect(snapshotContentQualityV3BusinessEvidence({ businessInfo: SHOP }).businessInfo).toMatchObject(WEIGHED);
    const content = { selectedTitle: '울산 욕실 줄눈', bodyPlain: '한결타일은 욕실 줄눈이 15만 원이에요. 1년 안이면 다시 봐 드려요. 한결타일 051-000-1234 문의', headings: [] };
    const stats = (businessInfo: object): string => validateContentQualityV3BusinessContent(content as never, { businessInfo }).warnings.join('\n');
    expect(stats(SHOP)).not.toContain('Unsupported business statistics');
    expect(stats({ ...SHOP, price: '', aftercare: '' })).toContain('Unsupported business statistics');
  });

  it('입력 창의 칸 네 개가 불러오기와 저장에 모두 이어져 있다', () => {
    const [html, renderer] = [readFileSync(path.join(__dirname, '..', '..', 'public', 'index.html'), 'utf8'), read('renderer/renderer.ts')];
    for (const [id, key] of [['bgm-price', 'price'], ['bgm-no-call', 'noCall'], ['bgm-check-first', 'checkFirst'], ['bgm-aftercare', 'aftercare']]) {
      expect(html).toContain(`<textarea id="${id}"`);
      expect(renderer).toContain(`['${id}', '${key}']`);
      expect(renderer).toContain(`${key}: get('${id}')`);
    }
  });
});

describe('어디까지 가는지는 업체가 적은 지역대로', () => {
  it('부산 · 울산 · 서울은 적은 곳, 전국이면 전국', () => {
    const of = (info: object): [string, string | undefined] => { const own = { ...SHOP, ...info }; return [visitArea(own), businessCardOf(own)?.call]; };
    expect(of({ region: '부산' })).toEqual(['부산 어디든', '부산 어디든 달려갑니다']);
    expect(of({ region: '울산' })).toEqual(['울산 어디든', '울산 어디든 달려갑니다']);
    expect(of({ region: '서울, 경기' })).toEqual(['서울 · 경기 어디든', '서울 · 경기 어디든 달려갑니다']);
    expect(of({ serviceArea: 'nationwide' })).toEqual(['전국 어디든', '전국 어디든 달려갑니다']);
    expect(of({ region: '' })).toEqual(['', '계신 곳으로 달려갑니다']);
  });

  it('지시문의 보기글에 특정 지역이 박혀 있지 않다', () => {
    const rules = read('prompts/imageNarrative/business.prompt');
    expect(rules).toContain('막막하시면 저희가 달려갑니다');
    expect(rules).not.toMatch(/부산|울산|서울|대구|인천|광주|대전/u);
  });

  it('출장비를 적은 업체는 가는 업체다', () => {
    expect(visitsCustomers({ industry: '컴퓨터', price: '출장비 3만 원' })).toBe(true);
    expect(visitsCustomers({ industry: '컴퓨터', price: '점검 3만 원' })).toBe(false);
  });
});
