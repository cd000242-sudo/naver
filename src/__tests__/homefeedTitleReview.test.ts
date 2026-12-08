import { describe, expect, it, vi } from 'vitest';
import { generateWithHomefeedReview, titleReviewGrounding } from '../content/homefeedTitleReview.js';
import { judgeHomefeedTitleSwap } from '../content/homefeedTitleSwapGuard.js';

// 2026-10-21: 발행 화면 [글 생성] · 화면 다중계정 큐 · main 다중계정이 같은 홈판 제목 검수를 쓴다.
const article = (title: string) => ({ selectedTitle: title, bodyPlain: `${title} 본문입니다. 촬영하는 날이면 직접 집 앞으로 데리러 왔다고 말했습니다.` });
const source = { rawText: '촬영하는 날이면 직접 집 앞으로 데리러 왔다고 말했습니다. 두 배우는 30년 우정을 이어왔습니다.' };

describe('homefeed title review wrapper', () => {
  it('non-homefeed modes generate once without any review call', async () => {
    const generate = vi.fn(async () => article('검색형 제목'));
    const createCaller = vi.fn();
    const r = await generateWithHomefeedReview({ contentMode: 'seo', source, generate, createCaller });
    expect(r.titleReview).toBe('not-homefeed');
    expect(generate).toHaveBeenCalledTimes(1);
    expect(createCaller).not.toHaveBeenCalled();
  });

  it('homefeed runs the tournament review and the final promise check, and regenerates for a better title', async () => {
    const generate = vi.fn(async (s: { manualTitleOverride?: string }) => article(s.manualTitleOverride || '원래 제목'));
    const review = vi.fn(async () => ({ title: '토너먼트가 고른 제목' }));
    const validate = vi.fn(async () => ({}));
    const audit = vi.fn(async () => {});
    const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate, createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }), review, validate, audit });
    expect(r.titleReview).toBe('reviewed');
    expect(r.article.selectedTitle).toBe('토너먼트가 고른 제목');
    expect(review.mock.calls[0][1]).toMatchObject({ tournament: true });
    expect(validate).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledTimes(1);
  });

  // 2026-11-03 사장님 "DAILY_TITLE_QUALITY … 이러면서 글생성이안되네": [글 생성] 20분 결과(생성 → 토너먼트가 고른 제목으로
  //   재생성)를 마지막 제목 검수 한 번이 통째로 버렸다. 사람이 보는 [글 생성]은 판정을 그대로 기록 · 경고하고 글은 돌려준다.
  //   무인 매일 발행(main.ts dailyContext 경로)은 generateReviewedDailyHomefeedArticle 를 직접 써서 지금처럼 보류한다.
  const titleError = (code: string, extra: Record<string, unknown> = {}) => Object.assign(new Error(`${code}: 검수 실패`), { code, ...extra });

  it('a failed final quality check keeps the reviewed article and warns with the critic reason (not silent)', async () => {
    const generate = vi.fn(async (s: { manualTitleOverride?: string }) => article(s.manualTitleOverride || '원래 제목'));
    const audit = vi.fn(async () => {});
    const log = vi.fn();
    const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate, log, audit,
      createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }), review: async () => ({ title: '토너먼트가 고른 제목' }),
      validate: async () => { throw titleError('DAILY_TITLE_QUALITY', { reasons: ['본문이 확정액인지 답하지 않는다'] }); } });
    expect(r.titleReview).toBe('review-warning');
    expect(r.article.selectedTitle).toBe('토너먼트가 고른 제목');
    expect(generate).toHaveBeenCalledTimes(2);
    const warning = log.mock.calls.map(c => c[0]).find(m => m.startsWith('⚠️'));
    expect(warning).toMatch(/제목을 확인/);
    expect(warning).toContain('본문이 확정액인지 답하지 않는다');
    expect(log.mock.calls.map(c => c[0]).join(' ')).not.toMatch(/통과했습니다/);
    // The verdict is recorded as it came back: never rewritten into a pass.
    expect((audit.mock.calls[0] as any)[0].validation).toMatchObject({ failed: 'DAILY_TITLE_QUALITY' });
  });

  it('a failed candidate review keeps the first article, does not regenerate and skips the final check', async () => {
    const generate = vi.fn(async () => article('원래 제목'));
    const validate = vi.fn(async () => ({}));
    const log = vi.fn();
    const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate, validate, log,
      createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }),
      review: async () => { throw titleError('DAILY_TITLE_ENGINE_FAILED'); } });
    expect(r.titleReview).toBe('review-warning');
    expect(r.article.selectedTitle).toBe('원래 제목');
    expect(generate).toHaveBeenCalledTimes(1);
    expect(validate).not.toHaveBeenCalled();
    expect(log.mock.calls.map(c => c[0]).find(m => m.startsWith('⚠️'))).toMatch(/제목 검수를 끝내지 못했습니다/);
  });

  it('number or quote mismatches warn to check the title figures by hand', async () => {
    const log = vi.fn();
    const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate: async () => article('원래 제목'), log,
      createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }), review: async () => ({ title: '원래 제목' }),
      validate: async () => { throw titleError('DAILY_TITLE_NUMBER'); } });
    expect(r.titleReview).toBe('review-warning');
    expect(log.mock.calls.map(c => c[0]).find(m => m.startsWith('⚠️'))).toMatch(/숫자 · 인용/);
  });

  it('cancellation and non-title errors still stop the article', async () => {
    const base = { contentMode: 'homefeed', source, generate: async () => article('원래 제목'),
      createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }), review: async () => ({ title: '원래 제목' }) };
    await expect(generateWithHomefeedReview({ ...base, validate: async () => { throw titleError('DAILY_TITLE_CANCELLED'); } })).rejects.toThrow('DAILY_TITLE_CANCELLED');
    await expect(generateWithHomefeedReview({ ...base, validate: async () => { throw new Error('네트워크 끊김'); } })).rejects.toThrow('네트워크 끊김');
  });

  it('a long collected source fits the 48,000-char title input and keeps the answer from its tail', async () => {
    // 2026-10-21 실측: 키워드 수집 원문 61,209자가 그대로 넘어가 DAILY_TITLE_INPUT 으로 멈췄다.
    const tail = '결국 그 장면은 미리 약속한 깜짝 선물이었다고 밝혔습니다.';
    const long = { rawText: `${'방송 이야기와 출연자 근황을 길게 정리한 문장입니다. '.repeat(2400)}
${tail}` };
    expect(long.rawText.length).toBeGreaterThan(61_000);
    const grounding = titleReviewGrounding(long.rawText);
    expect(grounding.length).toBeLessThanOrEqual(48_000);
    expect(grounding).toContain(tail);
    const review = vi.fn(async () => ({ title: '원래 제목' }));
    const validate = vi.fn(async () => ({}));
    await generateWithHomefeedReview({ contentMode: 'homefeed', source: long, generate: async () => article('원래 제목'),
      createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }), review, validate });
    for (const fn of [review, validate]) expect((fn.mock.calls[0] as any)[0].sourceGrounding).toBe(grounding);
  });

  it('an engine without a review route or a source without original text is reported, not hidden', async () => {
    const log = vi.fn();
    const unsupported = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate: async () => article('제목'), createCaller: async () => null, log });
    expect(unsupported.titleReview).toBe('unsupported-engine');
    const noSource = await generateWithHomefeedReview({ contentMode: 'homefeed', source: { rawText: '' }, generate: async () => article('제목'), createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }), log });
    expect(noSource.titleReview).toBe('no-source');
    expect(log.mock.calls.map(c => c[0]).join(' ')).toMatch(/제목 검수를 하지 못했습니다/);
  });

  // 2026-12-08: the title-review chain swapped the model's own title for a weaker one and rewrote the whole body (+130 s).
  //   The guard keeps the first title unless the replacement is better; keeping must not cost a second body generation.
  describe('title swap guard', () => {
    const ORIGINAL = '2년 만에 김도영 MVP 2회, 이승엽 기록보다 19일 빨랐다';
    const WEAKER = 'MVP보다 만족한 건 수비상…김도영의 달라진 수비';
    const callerDeps = { createCaller: async () => ({ complete: vi.fn(), timeoutMs: 1000 }) };
    const regenerating = () => vi.fn(async (s: { manualTitleOverride?: string }) => article(s.manualTitleOverride || ORIGINAL));

    it('a weaker winning title keeps the first title: one body generation, no title lock, audit says why', async () => {
      const generate = regenerating();
      const audit = vi.fn(async () => {});
      const log = vi.fn();
      const validate = vi.fn(async () => ({}));
      const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate, audit, log, validate, ...callerDeps,
        review: async () => ({ title: WEAKER, originalTitle: ORIGINAL }), swapGuard: judgeHomefeedTitleSwap });
      expect(r.titleReview).toBe('reviewed');
      expect(r.article.selectedTitle).toBe(ORIGINAL);
      expect(generate).toHaveBeenCalledTimes(1);
      expect((generate.mock.calls[0] as any)[0].manualTitleOverride).toBeUndefined();
      expect((validate.mock.calls[0] as any)[0].title).toBe(ORIGINAL);
      const record = (audit.mock.calls[0] as any)[0];
      expect(record).toMatchObject({ originalTitle: ORIGINAL, finalTitle: ORIGINAL, regenerated: false });
      expect(record.review.swapGuard).toMatchObject({ kept: true, proposedTitle: WEAKER });
      expect(log.mock.calls.map(c => String(c[0])).find(m => m.includes('원래 제목 유지'))).toContain('미달 0건 → 2건 · 장치 2개 → 1개');
    });

    it('a really better title still replaces the first one (body regenerated once with that title)', async () => {
      const generate = vi.fn(async (s: { manualTitleOverride?: string }) => article(s.manualTitleOverride || '김도영이 MVP 2회를 차지했다'));
      const better = '2년 만에 김도영 MVP 2회, 이승엽 기록보다 19일 빨랐다';
      const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate, validate: async () => ({}), ...callerDeps,
        review: async () => ({ title: better }), swapGuard: judgeHomefeedTitleSwap });
      expect(r.article.selectedTitle).toBe(better);
      expect(generate).toHaveBeenCalledTimes(2);
    });

    it('a title the user typed is locked: neither the review nor the guard is consulted', async () => {
      const locked = '사용자가 직접 정한 제목입니다';
      const judge = vi.fn(() => ({ accept: false, reason: 'unused' }));
      const review = vi.fn(async () => ({ title: WEAKER }));
      const generate = vi.fn(async (s: { manualTitleOverride?: string }) => article(s.manualTitleOverride || '무시될 제목'));
      const audit = vi.fn(async () => {});
      const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source: { ...source, manualTitleOverride: locked }, generate, audit,
        validate: async () => ({}), ...callerDeps, review, swapGuard: judge });
      expect(r.article.selectedTitle).toBe(locked);
      expect(review).not.toHaveBeenCalled();
      expect(judge).not.toHaveBeenCalled();
      expect(generate).toHaveBeenCalledTimes(1);
      expect((audit.mock.calls[0] as any)[0]).toMatchObject({ originalTitle: locked, finalTitle: locked, regenerated: false });
    });

    it('the real review path is guarded by default: a weaker critic pick keeps the first title and the body is written once', async () => {
      const sentence = '촬영하는 날이면 직접 집 앞으로 데리러 왔다고 말했습니다.';
      const candidate = (id: string, title: string) => ({ id, title, readerQuestion: `${id} 독자 질문`, expectedBelief: '예상', surprisingFact: '사실', clickReason: '이유',
        sourceAnchors: [sentence], bodyAnchors: [sentence] });
      const packet = { candidates: [candidate('c1', '촬영 날마다 집 앞으로 왔던 사연'), candidate('c2', '집 앞에서 기다린 동료의 하루'), candidate('c3', '데리러 온 사람이 남긴 말')] };
      const verdict = (id: string) => ({ id, eligible: true, concreteSubject: true, specificCuriosity: true, realScene: true, faithful: true, payoff: true,
        notRoutineAnnouncement: true, distinctQuestion: true, reason: '본문이 답한다', sourceAnchors: [sentence], bodyAnchors: [sentence] });
      const critique = { selectedId: 'c1', reviews: ['c1', 'c2', 'c3'].map(verdict) };
      const complete = vi.fn(async (_prompt: string, o: { stage: string }) => o.stage === 'candidates' ? JSON.stringify(packet) : o.stage === 'review' ? JSON.stringify(critique) : 'not-json');
      const generate = regenerating();
      const audit = vi.fn(async () => {});
      const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate, audit, validate: async () => ({}),
        createCaller: async () => ({ complete, timeoutMs: 1000 }) });
      expect(r.article.selectedTitle).toBe(ORIGINAL);
      expect(generate).toHaveBeenCalledTimes(1);
      expect((audit.mock.calls[0] as any)[0].review.swapGuard).toMatchObject({ kept: true, proposedTitle: '촬영 날마다 집 앞으로 왔던 사연' });
    });
  });

  // 2026-11-04 Release B Phase 1: the ~3 min 40 s title review left no log line at all (call() only logs failures).
  //   The caller's log sink prefixes "[TitleReview] " (main.ts), so the wrapper logs "stage=<stage> <seconds>s".
  describe('per-stage timing log', () => {
    const stageLines = (log: ReturnType<typeof vi.fn>) => log.mock.calls.map(c => String(c[0])).filter(m => m.startsWith('stage='));
    const callStage = (deps: { callText: (p: string, o: { signal: AbortSignal; stage: any }) => Promise<string> }, stage: string) =>
      deps.callText('prompt', { signal: new AbortController().signal, stage });

    it('logs one stage=<stage> <seconds>s line per engine call, in call order, and passes the answer through unchanged', async () => {
      const log = vi.fn();
      const complete = vi.fn(async () => '응답');
      const answers: string[] = [];
      const review = async (_input: unknown, deps: any) => {
        for (const stage of ['mining', 'tournament', 'candidates', 'review']) answers.push(await callStage(deps, stage));
        return { title: '원래 제목' };
      };
      const validate = async (_input: unknown, deps: any) => { answers.push(await callStage(deps, 'locked-review')); return {}; };
      const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate: async () => article('원래 제목'), log,
        createCaller: async () => ({ complete, timeoutMs: 1000 }), review, validate });
      expect(r.titleReview).toBe('reviewed');
      expect(answers).toEqual(['응답', '응답', '응답', '응답', '응답']);
      expect(complete).toHaveBeenCalledTimes(5);
      const lines = stageLines(log);
      expect(lines.map(l => /^stage=([\w-]+) \d+(\.\d)?s$/.exec(l)?.[1])).toEqual(['mining', 'tournament', 'candidates', 'review', 'locked-review']);
    });

    it('measures the elapsed engine time in seconds with one decimal', async () => {
      vi.useFakeTimers();
      try {
        const log = vi.fn();
        const complete = () => new Promise<string>(resolve => setTimeout(() => resolve('늦은 응답'), 37_400));
        const review = async (_input: unknown, deps: any) => { await callStage(deps, 'candidates'); return { title: '원래 제목' }; };
        const pending = generateWithHomefeedReview({ contentMode: 'homefeed', source, generate: async () => article('원래 제목'), log,
          createCaller: async () => ({ complete, timeoutMs: 1000 }), review, validate: async () => ({}) });
        await vi.advanceTimersByTimeAsync(37_400);
        await pending;
        expect(stageLines(log)).toEqual(['stage=candidates 37.4s']);
      } finally { vi.useRealTimers(); }
    });

    it('logs a failed call too (marked), and the original error still becomes the v2.11.374 warning with the article kept', async () => {
      const log = vi.fn();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const complete = vi.fn(async () => { throw new Error('codex 세션 종료'); });
        // Real review: the engine error is wrapped into DAILY_TITLE_ENGINE_FAILED by call(), exactly as in production.
        const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate: async () => article('원래 제목'), log,
          createCaller: async () => ({ complete, timeoutMs: 1000 }) });
        expect(r.titleReview).toBe('review-warning');
        expect(r.article.selectedTitle).toBe('원래 제목');
        expect(log.mock.calls.map(c => String(c[0])).find(m => m.startsWith('⚠️'))).toMatch(/제목 검수를 끝내지 못했습니다\(DAILY_TITLE_ENGINE_FAILED\)/);
        expect(stageLines(log)).toHaveLength(1);
        expect(stageLines(log)[0]).toMatch(/^stage=mining \d+(\.\d)?s 실패$/);
      } finally { warn.mockRestore(); }
    });

    it('does not turn a stage-log problem into a review failure (a throwing log sink is ignored)', async () => {
      const log = vi.fn((m: string) => { if (m.startsWith('stage=')) throw new Error('log sink broke'); });
      const review = async (_input: unknown, deps: any) => { await callStage(deps, 'review'); return { title: '원래 제목' }; };
      const r = await generateWithHomefeedReview({ contentMode: 'homefeed', source, generate: async () => article('원래 제목'), log,
        createCaller: async () => ({ complete: async () => '응답', timeoutMs: 1000 }), review, validate: async () => ({}) });
      expect(r.titleReview).toBe('reviewed');
      expect(log.mock.calls.some(c => String(c[0]).startsWith('stage='))).toBe(true);
    });

    it('logs a call the review aborted (timeout / cancel) once, even if the engine never settles', async () => {
      vi.useFakeTimers();
      try {
        const log = vi.fn();
        const complete = () => new Promise<string>(() => {}); // an engine that ignores the abort signal
        const review = async (_input: unknown, deps: any) => {
          const controller = new AbortController();
          setTimeout(() => controller.abort(), 66_000);
          await Promise.race([deps.callText('prompt', { signal: controller.signal, stage: 'review' }), new Promise(resolve => setTimeout(resolve, 66_100))]);
          return { title: '원래 제목' };
        };
        const pending = generateWithHomefeedReview({ contentMode: 'homefeed', source, generate: async () => article('원래 제목'), log,
          createCaller: async () => ({ complete, timeoutMs: 1000 }), review, validate: async () => ({}) });
        await vi.advanceTimersByTimeAsync(66_100);
        await pending;
        expect(stageLines(log)).toEqual(['stage=review 66.0s 중단']);
      } finally { vi.useRealTimers(); }
    });
  });
});
