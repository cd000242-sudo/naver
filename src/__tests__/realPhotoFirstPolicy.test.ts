import { describe, expect, it } from 'vitest';
import { resolveRealPhotoField } from '../image/realPhotoFirst/realPhotoField.js';
import {
  decideRealPhotoFirst, formatRealPhotoFirstLine, REAL_PHOTO_NO_CONSENT_NOTICE, resolveDailyImageModeForField,
} from '../image/realPhotoFirst/realPhotoDecision.js';

const ENTERTAINMENT_TEXT = '예능 방송 출연 뒤 시청률이 올랐다. 배우 소속사가 입장문을 냈고 논란에 대해 해명했다. '
  + '드라마 촬영 현장 제작진도 같은 날 편성 변경을 알렸다. 가수 아이돌 팬들도 반응했다. 연예인 열애설도 이어졌다.';
const POLICY_TEXT = '정부 부처가 새 지원금 정책을 시행령으로 확정했다. 금리와 세금, 연금 기준도 바뀐다. '
  + '국회 법안 통과 뒤 지자체 조례가 이어졌고 물가와 고용 지표도 함께 발표됐다. 신청 기간은 다음 달까지다.';

describe('resolveRealPhotoField — which posts are issue · entertainment · sports', () => {
  it('reads the category the user picked (article-type slug or Korean hint)', () => {
    expect(resolveRealPhotoField({ articleType: 'celebrity' })).toBe('entertainment');
    expect(resolveRealPhotoField({ articleType: 'drama' })).toBe('entertainment');
    expect(resolveRealPhotoField({ articleType: 'broadcast' })).toBe('entertainment');
    expect(resolveRealPhotoField({ articleType: 'sports' })).toBe('sports');
    expect(resolveRealPhotoField({ articleType: 'society_politics' })).toBe('issue');
    expect(resolveRealPhotoField({ categoryHint: '스포츠' })).toBe('sports');
    expect(resolveRealPhotoField({ categoryHint: '연예' })).toBe('entertainment');
    expect(resolveRealPhotoField({ categoryHint: '사회' })).toBe('issue');
  });

  it('keeps information, economy and every other picked category on AI', () => {
    for (const articleType of ['tips', 'health', 'it_computer', 'business_economy', 'realestate', 'car', 'food_recipe', 'travel_domestic']) {
      expect(resolveRealPhotoField({ articleType }), articleType).toBeNull();
    }
    expect(resolveRealPhotoField({ categoryHint: '경제' })).toBeNull();
  });

  it('never applies to shopping (affiliate) posts, even with an entertainment category', () => {
    expect(resolveRealPhotoField({ articleType: 'shopping_review' })).toBeNull();
    expect(resolveRealPhotoField({ articleType: 'shopping_expert_review' })).toBeNull();
    expect(resolveRealPhotoField({ categoryHint: '연예', contentMode: 'affiliate' })).toBeNull();
    expect(resolveRealPhotoField({ categoryHint: '스포츠', isShopping: true })).toBeNull();
  });

  // 2026-12-08: the detector now also answers '스포츠'; that must reach the sports field instead of silently dropping to AI images.
  it('with no category, a sports text goes to the sports field', () => {
    const text = '역대 최연소 2회 최우수선수(MVP)를 수상한 김도영이 KBO리그 정규시즌 대기록을 세운 날에도 새로운 도전을 이야기했다. 구단과 선수 모두 우승을 다짐했다.';
    expect(resolveRealPhotoField({ contentMode: 'homefeed', text })).toBe('sports');
  });

  it('a picked category wins over the text', () => {
    expect(resolveRealPhotoField({ articleType: 'health', contentMode: 'homefeed', text: ENTERTAINMENT_TEXT })).toBeNull();
  });

  it('with no category, reuses the existing homefeed issue detection — entertainment only', () => {
    expect(resolveRealPhotoField({ contentMode: 'homefeed', text: ENTERTAINMENT_TEXT })).toBe('entertainment');
    expect(resolveRealPhotoField({ articleType: 'general', contentMode: 'homefeed', text: ENTERTAINMENT_TEXT })).toBe('entertainment');
    // The detector's "사회" also fires on policy/finance information posts: those stay on AI.
    expect(resolveRealPhotoField({ contentMode: 'homefeed', text: POLICY_TEXT })).toBeNull();
  });

  it('with no category outside homefeed, or with nothing to read, it does not guess', () => {
    expect(resolveRealPhotoField({ contentMode: 'seo', text: ENTERTAINMENT_TEXT })).toBeNull();
    expect(resolveRealPhotoField({})).toBeNull();
    expect(resolveRealPhotoField({ contentMode: 'homefeed', text: '짧은 글' })).toBeNull();
  });

  it('daily LEWORD topics count only when every topic is one of the three fields', () => {
    expect(resolveRealPhotoField({ topics: ['스타·연예인', '방송'] })).toBe('entertainment');
    expect(resolveRealPhotoField({ topics: ['스포츠'] })).toBe('sports');
    expect(resolveRealPhotoField({ topics: ['사회·정치'] })).toBe('issue');
    expect(resolveRealPhotoField({ topics: ['스포츠', '맛집'] })).toBeNull();
    expect(resolveRealPhotoField({ topics: ['비즈니스·경제'] })).toBeNull();
    expect(resolveRealPhotoField({ topics: ['스포츠', '맛집'], contentMode: 'homefeed', text: ENTERTAINMENT_TEXT })).toBe('entertainment');
  });
});

describe('decideRealPhotoFirst — the full-auto · continuous · multi-account · single post rule', () => {
  const base = { field: 'entertainment' as const, provider: 'codex-image', engineChosen: false, consent: true, eligible: true };

  it('applies to a field post whose engine is the default and whose owner agreed to collection', () => {
    expect(decideRealPhotoFirst(base)).toEqual({ apply: true, field: 'entertainment' });
  });

  it('respects an engine the user picked by hand', () => {
    expect(decideRealPhotoFirst({ ...base, engineChosen: true })).toMatchObject({ apply: false, reason: 'chosen' });
  });

  it('goes on with AI and says why when there is no collection consent', () => {
    expect(decideRealPhotoFirst({ ...base, consent: false })).toEqual({ apply: false, reason: 'no-consent', notice: REAL_PHOTO_NO_CONSENT_NOTICE });
  });

  it('leaves other fields, other callers and non-AI engines alone (no notice)', () => {
    expect(decideRealPhotoFirst({ ...base, field: null })).toEqual({ apply: false, reason: 'not-field' });
    expect(decideRealPhotoFirst({ ...base, eligible: false })).toEqual({ apply: false, reason: 'not-eligible' });
    for (const provider of ['collect-photos', 'local-folder', 'skip', 'none', '', 'saved']) {
      expect(decideRealPhotoFirst({ ...base, provider }), provider).toEqual({ apply: false, reason: 'not-eligible' });
    }
  });
});

describe('resolveDailyImageModeForField — daily plans', () => {
  const base = { field: 'sports' as const, chosen: false, consent: true };

  it('turns a default image mode into real photos first for the three fields', () => {
    expect(resolveDailyImageModeForField({ ...base, mode: 'ai-first' })).toEqual({ mode: 'collect-first', applied: true });
    expect(resolveDailyImageModeForField({ ...base, mode: 'ai-generated' })).toEqual({ mode: 'collect-first', applied: true });
    expect(resolveDailyImageModeForField({ ...base, mode: 'collect-first' })).toEqual({ mode: 'collect-first', applied: true });
  });

  it('keeps a mode the owner picked, official capture, and other fields', () => {
    expect(resolveDailyImageModeForField({ ...base, mode: 'ai-generated', chosen: true })).toEqual({ mode: 'ai-generated', applied: false });
    expect(resolveDailyImageModeForField({ ...base, mode: 'official-capture' })).toEqual({ mode: 'official-capture', applied: false });
    expect(resolveDailyImageModeForField({ ...base, mode: 'ai-first', field: null })).toEqual({ mode: 'ai-first', applied: false });
  });

  it('without consent stays on the plan mode and says why', () => {
    expect(resolveDailyImageModeForField({ ...base, mode: 'ai-generated', consent: false }))
      .toEqual({ mode: 'ai-generated', applied: false, notice: REAL_PHOTO_NO_CONSENT_NOTICE });
  });
});

describe('formatRealPhotoFirstLine', () => {
  it('names the slots filled with real photos and hands the rest to AI', () => {
    expect(formatRealPhotoFirstLine(5, 3)).toBe('📷 실사진 먼저(이슈 · 연예 · 스포츠): 5칸 중 3칸 채움, 나머지 AI');
    expect(formatRealPhotoFirstLine(4, 4)).toBe('📷 실사진 먼저(이슈 · 연예 · 스포츠): 4칸 중 4칸 채움');
  });
});

describe('engine picked by hand (renderer marker)', () => {
  const memory = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } }; };

  it('only the engine the user last picked counts as chosen; a saved default does not', async () => {
    const { imgSyncEnginePickedByUser, imgSyncMarkEnginePicked } = await import('../runtime/imageSettingsSync.js');
    const store = memory();
    expect(imgSyncEnginePickedByUser(store, 'codex-image')).toBe(false);
    imgSyncMarkEnginePicked(store, 'flow');
    expect(imgSyncEnginePickedByUser(store, 'flow')).toBe(true);
    expect(imgSyncEnginePickedByUser(store, 'codex-image')).toBe(false);
    imgSyncMarkEnginePicked(store, 'nano-banana-pro'); // aliases normalize like the engine key
    expect(imgSyncEnginePickedByUser(store, 'nano-banana-2')).toBe(true);
    expect(imgSyncEnginePickedByUser(null, 'flow')).toBe(false);
  });
});

describe('daily plan keeps the hand-picked image mode flag', () => {
  const plan = { accountId: 'acc1', categoryId: '12', enabled: false, mode: 'draft', slots: [{ time: '09:00', count: 1 }], generator: 'agent-claude', topic: '키워드', imageMode: 'ai-generated' };

  it('accepts and keeps imageModeChosen: true, rejects other values, and leaves it out when absent', async () => {
    const { validateDailyPlans } = await import('../scheduler/dailyPublishingModel.js');
    expect(validateDailyPlans([{ ...plan, imageModeChosen: true }])[0].imageModeChosen).toBe(true);
    expect('imageModeChosen' in validateDailyPlans([plan])[0]).toBe(false);
    expect(() => validateDailyPlans([{ ...plan, imageModeChosen: false }])).toThrow('DAILY_PLAN_INVALID');
  });
});
