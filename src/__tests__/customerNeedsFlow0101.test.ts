// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bizCardFormFill, bizCardFormKeep, bizCardFormRead, initBizCardForm } from '../renderer/modules/businessCardForm.js';
import { initCustomerNeeds } from '../renderer/modules/customerNeedsSheet.js';
import { initTodayHomeRun, TODAY_HOME_PUBLISHED_EVENT } from '../renderer/modules/todayHomeRun.js';
import { el, todayHomeStage } from './todayHomeFixture';

const settle = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });
const card = (title: string, kind: 'help' | 'hire' = 'help') => ({
  kind, title, trouble: '변기 물이 안 내려간다', who: '혼자 해 보는 사람', typed: ['변기 막힘 원인'], quotes: [], fear: '값', tips: ['수건으로 막기'], shop: '', askShop: '밤에도 오시나요?', keyword: '변기 막힘 원인', photo: '', request: `[소재]\n${title}`,
});
const KEPT = { jobs: '하수구막힘', region: '부산', foundAt: '2027-01-01T00:00:00.000Z', words: 71, questions: 24, shown: [], cards: [card('먼저 볼 것'), card('부를 때 볼 것', 'hire')] };
const press = (selector: string): void => { document.querySelector<HTMLElement>(selector)!.click(); };

describe('손님이 찾는 글감: 눌러서 글쓰기 칸까지', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;
  beforeEach(() => {
    todayHomeStage();
    localStorage.clear();
    document.body.insertAdjacentHTML('beforeend', '<button id="open-customer-needs-btn"></button><button id="open-business-info-btn"></button><dialog id="customer-needs"></dialog><button class="content-mode-btn" data-mode="business"></button>');
    document.querySelector('.content-mode-btn[data-mode="business"]')!.addEventListener('click', () => { el('unified-content-mode').value = 'business'; });
    api = { savedCustomerNeeds: vi.fn(async () => KEPT), findCustomerNeeds: vi.fn(async () => ({ ok: true, kept: KEPT })), stopCustomerNeeds: vi.fn(), openExternalUrl: vi.fn() };
    Object.assign(window as any, { api: { ...(window as any).api, ...api }, _businessInfo: { name: '온돌설비', industry: '배관 설비', region: '부산' } });
    vi.stubGlobal('UnifiedDOMCache', { getGenerator: () => 'agent-claude' });
    initTodayHomeRun();
    initCustomerNeeds();
  });

  it('지난번에 찾은 글감이 바로 보이고, 고르면 업체 홍보 모드에 키워드와 요청이 채워진다', async () => {
    press('#open-customer-needs-btn');
    await settle(10);
    expect(document.querySelectorAll('#customer-needs article')).toHaveLength(2);
    expect(el('cust-needs-jobs').value).toBe('하수구막힘');
    el<HTMLTextAreaElement>('unified-extra-request').value = '존댓말로 써 주세요';
    press('#customer-needs [data-act="use"][data-index="0"]');
    await settle(200);
    expect(el('unified-content-mode').value).toBe('business');
    expect(el('unified-keywords').value).toBe('변기 막힘 원인');
    expect(el<HTMLTextAreaElement>('unified-extra-request').value).toBe('존댓말로 써 주세요\n\n[소재]\n먼저 볼 것');
    expect(document.querySelector<HTMLDialogElement>('#customer-needs')!.open).toBe(false);
    expect(localStorage.getItem('customer-needs-used-v1')).toBeNull();
    window.dispatchEvent(new CustomEvent(TODAY_HOME_PUBLISHED_EVENT, { detail: { keywords: '변기 막힘 원인' } }));
    expect(localStorage.getItem('customer-needs-used-v1')).toContain('먼저 볼 것');
  });

  it('찾기는 고른 엔진과 업체 정보를 함께 보내고, 실패하면 까닭이 보인다', async () => {
    api.findCustomerNeeds.mockResolvedValueOnce({ ok: false, error: '고른 글쓰기 엔진이 연결되어 있지 않습니다.' });
    (window as any).api.savedCustomerNeeds = async () => null;
    document.getElementById('open-customer-needs-btn')!.click();
    await settle(10);
    press('#customer-needs [data-act="find"]');
    await settle(10);
    expect(api.findCustomerNeeds).toHaveBeenCalledWith(expect.objectContaining({ generator: 'agent-claude', info: expect.objectContaining({ name: '온돌설비' }) }));
    expect(document.querySelector('#customer-needs .cust-needs-problem')!.textContent).toBe('고른 글쓰기 엔진이 연결되어 있지 않습니다.');
    expect(document.querySelector<HTMLButtonElement>('#customer-needs [data-act="find"]')!.disabled).toBe(false);
  });
});

describe('명함 꾸미기 칸', () => {
  const html = readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const block = /<details id="bgm-card"[\s\S]*?<\/details>/u.exec(html)![0];
  let save: ReturnType<typeof vi.fn>;
  let preview: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    document.body.innerHTML = block;
    save = vi.fn(async () => ({ success: true }));
    preview = vi.fn(async () => ({ ok: true, cards: [{ place: 'middle', url: 'data:image/png;base64,AA==' }, { place: 'end', url: 'data:image/png;base64,AA==' }] }));
    (window as any).api = { loadBusinessCardPictures: async () => ({ face: 'data:image/png;base64,AA==' }), saveBusinessCardPictures: save, previewBusinessCard: preview };
  });

  it('저장해 둔 값과 사진이 돌아오고, 사진을 빼고 저장하면 지워진다', async () => {
    initBizCardForm(() => ({ name: '한결타일' }));
    await bizCardFormFill({ name: '한결타일', manager: '대표 김한결', email: 'a@b.kr', cardPlaces: 'end' });
    expect(bizCardFormRead()).toEqual({ manager: '대표 김한결', email: 'a@b.kr', fax: '', cardPlaces: 'end' });
    expect(document.getElementById('bgm-card-face-shown')!.hidden).toBe(false);
    expect(document.getElementById('bgm-card-logo-drop')!.hidden).toBe(true);
    press('#bgm-card-face-drop');
    expect(document.getElementById('bgm-card-face-shown')!.hidden).toBe(true);
    await bizCardFormKeep('한결타일 부산점');
    expect(save).toHaveBeenCalledWith('한결타일 부산점', { face: '', logo: '' });
  });

  it('사진을 아직 못 읽었으면 저장해 둔 사진을 지우지 않는다', async () => {
    (window as any).api.loadBusinessCardPictures = async () => { throw new Error('막힘'); };
    await bizCardFormFill({ name: '한결타일' });
    await bizCardFormKeep('한결타일');
    expect(save).toHaveBeenCalledWith('한결타일', {});
  });

  it('미리보기는 지금 적힌 값으로 그리고, 못 그리면 까닭을 말한다', async () => {
    initBizCardForm(() => ({ name: '한결타일', phone: '010' }));
    await bizCardFormFill({ name: '한결타일' });
    el('bgm-manager').value = '팀장 이새봄';
    press('#bgm-card-preview-btn');
    await settle(5);
    expect(preview).toHaveBeenCalledWith(expect.objectContaining({ phone: '010', manager: '팀장 이새봄', cardPlaces: 'both' }), { face: 'data:image/png;base64,AA==' });
    expect([...document.querySelectorAll('#bgm-card-preview figcaption')].map((line) => line.textContent)).toEqual(['글 가운데', '글 끝']);
    preview.mockResolvedValueOnce({ ok: false, error: '전화번호나 카카오톡을 먼저 적어 주세요.' });
    press('#bgm-card-preview-btn');
    await settle(5);
    expect(document.getElementById('bgm-card-note')!.textContent).toBe('전화번호나 카카오톡을 먼저 적어 주세요.');
    expect(document.querySelectorAll('#bgm-card-preview img')).toHaveLength(0);
  });
});
