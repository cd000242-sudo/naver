import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { businessCardOf, middleCardAfter } from '../image/businessCard';
import { businessCardHtml } from '../image/businessCardHtml';
import { createBusinessCardPictures } from '../main/services/businessCardPictures';
import { bizCardPictureKind } from '../renderer/modules/businessCardPicture';

const SHOP = { name: '한결타일', manager: '대표 김한결', phone: '01012345678', kakao: 'hangyeol_tile', address: '부산 해운대구 좌동순환로 100', region: '부산', serviceArea: 'regional', industry: '욕실 타일', email: 'help@tile.kr', fax: '0510001235' };
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
const html = (info: object, ...rest: unknown[]): string => businessCardHtml(businessCardOf(info)!, ...rest as []);
const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

describe('명함 모양', () => {
  it('직함은 작게, 이름은 크게 나누고 적지 않았으면 자리를 만들지 않는다', () => {
    expect(businessCardOf(SHOP)!.manager).toEqual({ title: '대표', name: '김한결' });
    expect(businessCardOf({ ...SHOP, manager: '김한결' })!.manager).toEqual({ title: '', name: '김한결' });
    expect(businessCardOf({ ...SHOP, manager: ' ' })!.manager).toBeNull();
    expect(html(SHOP)).toContain('<span>대표</span><b class="wide">김한결</b>');
    expect(html({ ...SHOP, manager: 'Kim Minsu' })).toContain('<b>Minsu</b>');
    expect(html({ ...SHOP, manager: '' })).not.toContain('class="who"');
  });

  it('사진이 있으면 업체명이 아래로 내려가고, 둘이면 사이에 줄을 긋는다', () => {
    const both = html(SHOP, 'end', { face: JPEG, logo: PNG });
    expect(both).toContain(`<img class="face photo" src="${JPEG}" alt=""><i></i><img class="logo" src="${PNG}" alt="">`);
    expect(both.indexOf('class="shop"')).toBeGreaterThan(both.indexOf('<div class="row low'));
    expect(html(SHOP, 'end', { logo: PNG })).not.toContain('<i></i>');
    expect(html(SHOP).indexOf('class="shop"')).toBeLessThan(html(SHOP).indexOf('<div class="row low'));
  });

  it('사진 자리에 다른 주소나 태그를 끼워 넣을 수 없다', () => {
    for (const logo of ['https://x.kr/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA" onerror="x']) expect(html(SHOP, 'end', { logo })).not.toContain('<img');
  });

  it('문의해 달라는 띠는 끝 명함에만 있다', () => {
    expect(html(SHOP, 'end')).toContain('<div class="ask">');
    expect(html(SHOP, 'middle')).not.toContain('<div class="ask">');
  });

  it('긴 메일이나 주소는 위아래로 쌓아 낱말이 잘리지 않게 한다', () => {
    expect(html(SHOP)).toContain('<div class="row low">');
    expect(html({ ...SHOP, email: 'hangyeol.interior.busan@naver.com' })).toContain('<div class="row low stack">');
    expect(html({ ...SHOP, address: '부산광역시 해운대구 센텀중앙로 97 센텀스카이비즈 A동 1203호' })).toContain('<div class="row low stack">');
  });

  it('카카오톡만 있으면 무엇인지 적고 크게 보여 준다', () => {
    expect(html({ name: '새봄청소', kakao: 'saebom' })).toContain('<div class="main"><small>카카오톡</small>saebom</div>');
  });
});

describe('넣는 자리', () => {
  it.each([[0, -1], [2, -1], [3, 1], [4, 1], [5, 2], [6, 2], [7, 3]])('소제목 %i개면 %i번째 뒤', (headings, after) => expect(middleCardAfter(headings, SHOP)).toBe(after));
  it('마지막 소제목 뒤에는 넣지 않고, 끝에만을 고르면 가운데는 없다', () => {
    for (let n = 3; n < 15; n += 1) expect(middleCardAfter(n, SHOP)).toBeLessThan(n - 1);
    expect(middleCardAfter(6, { ...SHOP, cardPlaces: 'end' })).toBe(-1);
  });
});

describe('명함 사진 보관', () => {
  const folder = (): string => mkdtempSync(path.join(os.tmpdir(), 'bln-card-pictures-'));

  it('업체 이름으로 따로 두어 다른 업체 글에 얼굴이 섞이지 않는다', async () => {
    const dir = folder();
    await createBusinessCardPictures(() => dir).save('한결타일', { face: JPEG, logo: PNG });
    expect(await createBusinessCardPictures(() => dir).load(' 한결타일 ')).toEqual({ face: JPEG, logo: PNG });
    expect(await createBusinessCardPictures(() => dir).load('온돌설비')).toEqual({});
    expect(await createBusinessCardPictures(() => dir).load('')).toEqual({});
  });

  it('빼면 지우고, 말하지 않은 것은 두고, 종류가 바뀌면 옛 파일이 남지 않는다', async () => {
    const dir = folder();
    const store = createBusinessCardPictures(() => dir);
    await store.save('한결타일', { face: JPEG, logo: PNG });
    await store.save('한결타일', { face: PNG });
    expect(await store.load('한결타일')).toEqual({ face: PNG, logo: PNG });
    expect(readdirSync(path.join(dir, 'business-card'))).toHaveLength(2);
    await store.save('한결타일', { face: '', logo: '' });
    expect(readdirSync(path.join(dir, 'business-card'))).toEqual([]);
  });

  it('사진이 아닌 것은 받지 않는다', async () => {
    const store = createBusinessCardPictures(folder);
    await expect(store.save('한결타일', { logo: 'data:text/html;base64,AAAA' })).rejects.toThrow('쓸 수 없는 사진');
    await expect(store.save('한결타일', { logo: `data:image/png;base64,${'A'.repeat(2_000_001)}` })).rejects.toThrow('쓸 수 없는 사진');
    await expect(store.save(' ', { logo: PNG })).rejects.toThrow('업체명');
  });

  it('투명한 그림과 사진을 가리고, 어두운 로고는 따로 안다', () => {
    const pixels = (count: number, rgba: readonly number[]): number[] => Array.from({ length: count }, () => rgba).flat();
    expect(bizCardPictureKind(pixels(100, [20, 20, 20, 255]))).toBe('photo');
    expect(bizCardPictureKind([...pixels(50, [0, 0, 0, 0]), ...pixels(50, [255, 255, 255, 255])])).toBe('cutout');
    expect(bizCardPictureKind([...pixels(50, [0, 0, 0, 0]), ...pixels(50, [20, 30, 60, 255])])).toBe('dark-cutout');
    expect(bizCardPictureKind([...pixels(500, [20, 20, 20, 255]), ...pixels(2, [0, 0, 0, 0])])).toBe('photo');
  });
});

describe('업체 정보 창의 명함 꾸미기', () => {
  it('칸 · 통로 · 저장이 이어져 있다', () => {
    const [index, preload, handlers, renderer] = [read('public/index.html'), read('src/preload.ts'), read('src/main/ipc/businessCardHandlers.ts'), read('src/renderer/renderer.ts')];
    for (const id of ['bgm-manager', 'bgm-email', 'bgm-fax', 'bgm-card-place-both', 'bgm-card-place-end', 'bgm-card-face', 'bgm-card-logo', 'bgm-card-preview-btn']) expect(index).toContain(`id="${id}"`);
    for (const channel of ['business-card:pictures', 'business-card:savePictures', 'business-card:preview']) {
      expect(preload).toContain(`ipcRenderer.invoke('${channel}'`);
      expect(handlers).toContain(`ipcMain.handle('${channel}'`);
    }
    expect(read('src/main.ts')).toContain('registerBusinessCardHandlers();');
    expect(renderer).toContain('...bizCardFormRead(),');
    expect(renderer).toContain('void bizCardFormKeep(name);');
  });
});
