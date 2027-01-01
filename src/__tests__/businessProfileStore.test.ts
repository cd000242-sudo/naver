import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createBusinessProfileStore, readBusinessProfile } from '../main/services/businessProfileStore';

const SHOP = { name: '한결타일', phone: '051-000-1234', region: '부산', serviceArea: 'regional', faq: '예약 없이 되나요? 평일은 가능', industry: '타일 시공', blogOwner: 'agency', promoTarget: 'business', price: '줄눈 15만 원부터', noCall: '실리콘만 떴으면 직접', checkFirst: '물 쓸 때만 새는지', aftercare: '1년 안이면 다시', manager: '대표 김한결', email: 'help@tile.kr', fax: '051-000-1235', cardPlaces: 'end' };
const folder = (): string => mkdtempSync(path.join(os.tmpdir(), 'bln-shop-'));

describe('업체 정보 저장', () => {
  it('앱을 껐다 켠 뒤에도(새 저장소로) 그대로 불러온다', async () => {
    const dir = folder();
    await createBusinessProfileStore(() => dir).save(SHOP);
    expect(await createBusinessProfileStore(() => dir).load()).toEqual(SHOP);
    expect(readdirSync(dir)).toEqual(['business-profile-v1.json']);
  });

  it('고치면 지운 칸은 지워지고, 업체명 없는 빈 칸으로는 덮어쓰지 않는다', async () => {
    const dir = folder();
    const store = createBusinessProfileStore(() => dir);
    await store.save(SHOP);
    await store.save({ ...SHOP, faq: '', serviceArea: 'nationwide', region: undefined });
    expect(await store.load()).toMatchObject({ name: '한결타일', serviceArea: 'nationwide' });
    expect(await store.load()).not.toHaveProperty('faq');
    expect(await store.load()).not.toHaveProperty('region');
    await expect(store.save({ phone: '010' })).rejects.toThrow('업체명');
    expect((await store.load())?.name).toBe('한결타일');
  });

  it('저장한 적이 없거나 파일이 깨졌으면 없는 것으로 보고, 모르는 칸은 담지 않는다', async () => {
    const dir = folder();
    const store = createBusinessProfileStore(() => dir);
    expect(await store.load()).toBeNull();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    writeFileSync(path.join(dir, 'business-profile-v1.json'), '{"name": "한결');
    expect(await store.load()).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(readBusinessProfile({ ...SHOP, password: 'x', phone: 3 })).not.toHaveProperty('password');
    expect(readBusinessProfile({ ...SHOP, phone: 3 })).not.toHaveProperty('phone');
  });

  it('명함 넣는 곳을 고른 적이 없으면 가운데와 끝이다', () => {
    expect(readBusinessProfile({ name: '한결타일' })?.cardPlaces).toBe('both');
  });

  it('저장 버튼 · 앱 켜질 때 · 본체가 이어져 있다', () => {
    const read = (file: string): string => readFileSync(path.join(__dirname, '..', file), 'utf8');
    expect(read('main.ts')).toContain('registerBusinessProfileHandlers();');
    expect(read('preload.ts')).toContain("ipcRenderer.invoke('business-profile:save', info)");
    expect(read('renderer/renderer.ts')).toContain('void keepBusinessProfile((window as any)._businessInfo);');
    expect(read('renderer/renderer.ts')).toContain('void initBusinessProfile();');
    // A queued article may set another shop: it must never reach the file.
    expect(read('renderer/modules/continuousPublishing.ts')).not.toContain('saveBusinessProfile');
  });
});
