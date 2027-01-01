import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { businessPlaceOf, settleBusinessTitle } from '../content/businessLocal/businessArticle';
import { titleWithoutPlace } from '../content/businessLocal/businessTitle';
import { jobPlaceBlock } from '../content/businessLocal/jobPlace';
import { needsRequest } from '../content/customerNeeds/needsRequest';
import { custNeedsCardHtml, custNeedsHtml, custNeedsTime, type CustNeedsState } from '../renderer/modules/customerNeedsView';

const SHOP = { name: '온돌설비', phone: '051-000-1234', region: '부산, 김해', serviceArea: 'regional' as const, industry: '배관 설비' };
const TOPIC = { kind: 'help' as const, trouble: '변기 물이 안 내려간다', who: '혼자 뚫어 보는 사람', fear: '값', tips: ['수건으로 막고 눌러 본다'], shop: '알려 준 뒤', title: '변기 물이 안 내려갈 때 먼저 볼 것' };
const CARD = { ...TOPIC, typed: ['변기 막힘 원인'], quotes: [{ said: '물이 <b>안</b> 내려가요', url: 'https://kin/1' }], askShop: '밤에도 오시나요?', keyword: '변기 막힘 원인', photo: '수건', request: needsRequest(TOPIC) };
const source = (customPrompt: string) => ({ contentMode: 'business', businessInfo: SHOP, customPrompt });
const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n');

describe('혼자 알아보는 사람에게 가는 글의 제목', () => {
  it('도움 글이면 지역을 빼고, 맡길 글이면 그대로 채운다', () => {
    const made = (kind: 'help' | 'hire') => settleBusinessTitle({ selectedTitle: '부산 변기 막힘 원인, 혼자 볼 것 세 가지' }, source(needsRequest({ ...TOPIC, kind })) as never, '변기 막힘 원인', false).selectedTitle;
    expect(made('help')).toBe('변기 막힘 원인, 혼자 볼 것 세 가지');
    expect(made('hire')).toContain('부산');
  });

  it('사장님이 키워드 칸에 지역을 적었으면 요청과 상관없이 남긴다', () => {
    expect(businessPlaceOf(source(needsRequest(TOPIC)) as never, '부산 변기막힘').noPlaceTitle).toBeUndefined();
    expect(businessPlaceOf(source(needsRequest(TOPIC)) as never, '변기막힘').noPlaceTitle).toBe(true);
  });

  it('직접 정한 제목은 건드리지 않고, 빼면 남는 것이 없는 제목도 그대로 둔다', () => {
    const content = { selectedTitle: '부산 변기 막힘 원인 정리' };
    expect(settleBusinessTitle(content, source(needsRequest(TOPIC)) as never, '변기 막힘', true)).toBe(content);
    const place = businessPlaceOf(source(needsRequest(TOPIC)) as never, '변기막힘');
    expect(titleWithoutPlace('부산 김해 설비', place)).toBe('부산 김해 설비');
    expect(titleWithoutPlace('부산시 변기가 막혔을 때 먼저 볼 것', place)).toBe('변기가 막혔을 때 먼저 볼 것');
    expect(titleWithoutPlace('부산물 처리와 변기 막힘 원인', place)).toBe('부산물 처리와 변기 막힘 원인');
  });

  it('글을 쓰는 지시에도 같은 말이 들어간다', () => {
    expect(jobPlaceBlock(businessPlaceOf(source(needsRequest(TOPIC)) as never, '변기막힘'))).toContain('지역은 연락 대목에서만 말한다');
    expect(jobPlaceBlock(businessPlaceOf(source('') as never, '변기막힘'))).not.toContain('지역은 연락 대목에서만');
  });
});

describe('글감 창', () => {
  const state = (extra: Partial<CustNeedsState> = {}): CustNeedsState => ({ jobs: '배관', kept: null, filter: 'all', shown: 5, used: new Set(), run: null, problem: '', ...extra });
  const kept = { jobs: '배관', region: '부산', foundAt: '2027-01-01T03:00:00.000Z', words: 71, questions: 24, shown: [], cards: [...Array.from({ length: 5 }, (_, i) => ({ ...CARD, title: `도움 ${i}` })), ...Array.from({ length: 3 }, (_, i) => ({ ...CARD, kind: 'hire' as const, title: `맡길 ${i}` }))] };

  it('다섯 개씩 보이고, 거르면 그 종류만 남되 번호는 원래 번호다', () => {
    const all = custNeedsHtml(state({ kept }));
    expect(all.match(/<article/gu)).toHaveLength(5);
    expect(all).toContain('3개 더 보기');
    const hire = custNeedsHtml(state({ kept, filter: 'hire' }));
    expect(hire.match(/<article/gu)).toHaveLength(3);
    expect(hire).toContain('data-index="5"');
    expect(hire).not.toContain('더 보기');
  });

  it('남의 글이 화면의 태그가 되지 않고, 긴 설명은 접혀 있다', () => {
    const html = custNeedsCardHtml(CARD, 0, false);
    expect(html).toContain('물이 &lt;b&gt;안&lt;/b&gt; 내려가요');
    expect(html).toContain('<details class="cust-needs-inside">');
    expect(html).not.toContain('<details class="cust-needs-inside" open');
    expect(custNeedsCardHtml(CARD, 0, true)).toContain('쓴 글감');
  });

  it('찾는 동안에는 칸이 잠기고 몇 초째인지 보인다', () => {
    const html = custNeedsHtml(state({ run: { step: 2, notes: ['', '', '검색창에 치는 말 71개를 모았습니다'], seconds: 75 } }));
    expect(html).toContain('1분 15초');
    expect(html).toContain('검색창에 치는 말 71개를 모았습니다');
    expect(html.match(/disabled/gu)).toHaveLength(2);
    expect(custNeedsTime(59)).toBe('59초');
  });

  it('단추 · 창 · 통로가 이어져 있다', () => {
    const [index, preload, handlers] = [read('public/index.html'), read('src/preload.ts'), read('src/main/ipc/customerNeedsHandlers.ts')];
    expect(index).toContain('id="open-customer-needs-btn"');
    expect(index).toContain('<dialog id="customer-needs"');
    for (const channel of ['business:needs', 'business:needsStop', 'business:needsSaved']) {
      expect(preload).toContain(`ipcRenderer.invoke('${channel}'`);
      expect(handlers).toContain(`ipcMain.handle('${channel}'`);
    }
    expect(preload).toContain("'business:needsStep'");
    expect(read('src/main.ts')).toContain('registerCustomerNeedsHandlers();');
    expect(read('src/renderer/renderer.ts')).toContain('initCustomerNeeds();');
  });
});
