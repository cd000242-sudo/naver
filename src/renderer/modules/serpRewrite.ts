/**
 * 「고쳐서 다시 쓰기」 (2026-12-30 owner: the app told that the article scores below the posts on the first page and left the mending to the
 * person). One press mends the article in the edit box; the card then says what changed, and one press puts the old text back.
 */
declare function fillSemiAutoFields(content: any, options?: { scroll?: boolean }): void;
declare const UnifiedDOMCache: { getGenerator(): string };
declare let automationRunning: boolean;

const SERP_REWRITE_CARD = 'serp-rewrite-card';
const SERP_REWRITE_STEPS = ['상위 글과 견주는 중', '빠진 이야기를 확인하는 중', '글을 고쳐 쓰는 중', '나은 줄만 고르는 중'];
let serpRewriteBusy = false;

const serpRewriteEsc = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const serpRewritePublishing = (): boolean => { try { return automationRunning === true; } catch { return false; } };
const serpRewriteArticle = (): any => (window as any).currentStructuredContent;

/** What the article says, without the pictures: tells whether the person changed it meanwhile. */
function serpRewriteSignature(content: any): string {
  return JSON.stringify([content?.selectedTitle, content?.introduction, (content?.headings || []).map((h: any) => [h?.title, h?.content || h?.summary]), content?.conclusion]);
}

export function serpRewriteButtonHtml(): string {
  return '<button type="button" class="serp-rewrite-start">✍️ 고쳐서 다시 쓰기</button>';
}

export function bindSerpRewriteButton(root: ParentNode, keyword: string, onStart: () => void): void {
  root.querySelector('.serp-rewrite-start')?.addEventListener('click', () => {
    onStart();
    void startSerpRewrite(keyword);
  });
}

function serpRewriteShow(html: string): HTMLElement {
  const card = document.getElementById(SERP_REWRITE_CARD) ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: SERP_REWRITE_CARD }));
  card.setAttribute('role', 'status');
  card.innerHTML = html;
  card.querySelector('.serp-rewrite-close')?.addEventListener('click', () => card.remove());
  return card;
}

const serpRewriteHead = (title: string): string =>
  `<div class="serp-rewrite-head"><strong>${title}</strong><button type="button" class="serp-rewrite-close" aria-label="닫기">×</button></div>`;

function serpRewriteProblem(message: string, keyword: string): void {
  const card = serpRewriteShow(`${serpRewriteHead('글을 고치지 못했어요')}<p>${serpRewriteEsc(message)}</p><p>글은 그대로 있어요.</p>
    <div class="serp-rewrite-row"><button type="button" class="serp-rewrite-start">다시 해 보기</button></div>`);
  bindSerpRewriteButton(card, keyword, () => undefined);
}

/** Only the words change. Pictures, prompts and flags of the article stay as they are. */
function serpRewriteMerge(current: any, next: any): any {
  const headings = (current.headings || []).map((h: any, i: number) => {
    const words = next.headings?.[i]?.content ?? '';
    return h?.content ? { ...h, content: words } : { ...h, summary: words };
  });
  return { ...current, introduction: next.introduction, conclusion: next.conclusion, bodyPlain: next.bodyPlain, content: next.bodyPlain, headings };
}

function serpRewritePut(content: any): void {
  fillSemiAutoFields(content, { scroll: false });
  const shown = serpRewriteArticle();
  const last = (window as any).__lastGeneratedContent;
  if (last && shown?.bodyPlain) (window as any).__lastGeneratedContent = { ...last, body: shown.bodyPlain, title: shown.selectedTitle || last.title, autoSerpResult: null };
}

function serpRewriteDone(result: any, old: any, keyword: string): void {
  const { before, after, edits, added } = result;
  const mine = after.ours > before.ours ? `<b>${before.ours}점</b> → <b>${after.ours}점</b>` : `<b>${after.ours}점</b>`;
  const list = added.length > 0 ? `<p>새로 답한 물음</p><ul>${added.slice(0, 5).map((line: string) => `<li>${serpRewriteEsc(line)}</li>`).join('')}</ul>` : '';
  const title = result.titleIdea ? `<div class="serp-rewrite-title"><p>제목은 이렇게 바꿀 수 있어요</p><strong>${serpRewriteEsc(result.titleIdea)}</strong>
    <button type="button" class="serp-rewrite-title-use">이 제목으로</button></div>` : '';
  const card = serpRewriteShow(`${serpRewriteHead(`✅ ${edits.length}곳을 고쳤어요`)}
    <p class="serp-rewrite-score">내 글 ${mine} · 상위 글 평균 ${after.average}점</p>${list}${title}
    <details><summary>고친 곳 보기</summary>${edits.map((edit: any) => `<div class="serp-rewrite-edit"><del>${serpRewriteEsc(edit.old)}</del><ins>${serpRewriteEsc(edit.next || '(뺐어요)')}</ins></div>`).join('')}</details>
    <div class="serp-rewrite-row"><button type="button" class="serp-rewrite-undo">되돌리기</button><button type="button" class="serp-rewrite-close-2">이대로 쓰기</button></div>`);
  card.querySelector('.serp-rewrite-close-2')?.addEventListener('click', () => card.remove());
  card.querySelector('.serp-rewrite-undo')?.addEventListener('click', () => {
    serpRewritePut(old);
    serpRewriteShow(`${serpRewriteHead('고치기 전 글로 되돌렸어요')}<div class="serp-rewrite-row">${serpRewriteButtonHtml()}</div>`);
    bindSerpRewriteButton(document.getElementById(SERP_REWRITE_CARD)!, keyword, () => undefined);
  });
  serpRewriteBindTitle(card, result.titleIdea);
}

function serpRewriteBindTitle(card: HTMLElement, idea: string): void {
  card.querySelector('.serp-rewrite-title-use')?.addEventListener('click', (event) => {
    const input = document.getElementById('unified-generated-title') as HTMLInputElement | null;
    if (!input) return;
    input.value = idea;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    (event.currentTarget as HTMLElement).replaceWith(document.createTextNode('바꿨어요'));
  });
}

function serpRewriteFinish(result: any, start: any, signature: string, keyword: string): void {
  if (result.status !== 'changed') {
    const title = result.titleIdea ? `<div class="serp-rewrite-title"><p>제목은 이렇게 바꿀 수 있어요</p><strong>${serpRewriteEsc(result.titleIdea)}</strong> <button type="button" class="serp-rewrite-title-use">이 제목으로</button></div>` : '';
    serpRewriteBindTitle(serpRewriteShow(`${serpRewriteHead('지금 글이 더 나아요')}<p>상위 글 ${result.rivals}편과 견줘 고쳐 봤지만 원래 줄이 나아서 그대로 뒀어요.</p>${title}`), result.titleIdea);
    return;
  }
  const use = (): void => {
    const current = serpRewriteArticle();
    const base = serpRewriteSignature(current) === signature ? current : start;
    serpRewritePut(serpRewriteMerge(base, result.content));
    serpRewriteDone(result, current, keyword);
  };
  // The person typed on, opened another article or began to publish: the finished mend waits for a yes.
  if (serpRewriteSignature(serpRewriteArticle()) !== signature || serpRewritePublishing()) {
    const card = serpRewriteShow(`${serpRewriteHead('고친 글이 준비됐어요')}<p>그사이 글이 바뀌었어요. 고친 글로 바꿀까요?</p>
      <div class="serp-rewrite-row"><button type="button" class="serp-rewrite-use">고친 글로 바꾸기</button></div>`);
    card.querySelector('.serp-rewrite-use')?.addEventListener('click', use);
    return;
  }
  use();
}

async function startSerpRewrite(keyword: string): Promise<void> {
  const tell = (message: string): void => { (window as any).toastManager?.warning?.(message, 4000); };
  if (serpRewriteBusy) { tell('이미 글을 고치고 있어요.'); return; }
  if (serpRewritePublishing()) { tell('발행이 끝난 뒤에 눌러 주세요.'); return; }
  const start = serpRewriteArticle();
  const api = (window as any).api;
  if (!start || !api?.rewriteAgainstSerp) { tell('먼저 글을 만들어 주세요.'); return; }
  serpRewriteBusy = true;
  const signature = serpRewriteSignature(start);
  const startedAt = Date.now();
  let step = 0;
  const card = serpRewriteShow(`<div class="serp-rewrite-head"><strong>✍️ 글을 고치고 있어요</strong></div><p class="serp-rewrite-step"></p>
    <p class="serp-rewrite-note">몇 분 걸려요. 다른 화면을 봐도 돼요.</p><div class="serp-rewrite-row"><button type="button" class="serp-rewrite-stop">멈추기</button></div>`);
  const draw = (): void => {
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    const line = card.querySelector('.serp-rewrite-step');
    if (line) line.textContent = `${step + 1}/${SERP_REWRITE_STEPS.length} ${SERP_REWRITE_STEPS[step]} · ${Math.floor(seconds / 60)}분 ${seconds % 60}초`;
  };
  draw();
  const clock = setInterval(draw, 1000);
  const off = api.onRewriteStep?.((next: number) => { step = Math.min(SERP_REWRITE_STEPS.length - 1, Math.max(0, Number(next) || 0)); draw(); });
  card.querySelector('.serp-rewrite-stop')?.addEventListener('click', () => { void api.stopRewriteAgainstSerp?.(); });
  try {
    const result = await api.rewriteAgainstSerp({
      keyword, mode: (window as any).__lastGeneratedContent?.mode || start.contentMode || 'seo', generator: UnifiedDOMCache.getGenerator(),
      content: {
        selectedTitle: start.selectedTitle, introduction: start.introduction, conclusion: start.conclusion, bodyPlain: start.bodyPlain,
        headings: (start.headings || []).map((h: any) => ({ title: h?.title, content: h?.content || h?.summary })),
      },
    });
    if (result?.stopped) serpRewriteShow(`${serpRewriteHead('멈췄어요')}<p>글은 그대로 있어요.</p>`);
    else if (!result?.ok) serpRewriteProblem(result?.error || '알 수 없는 오류', keyword);
    else serpRewriteFinish(result, start, signature, keyword);
  } catch (error) {
    serpRewriteProblem((error as Error).message, keyword);
  } finally {
    clearInterval(clock);
    if (typeof off === 'function') off();
    serpRewriteBusy = false;
  }
}
