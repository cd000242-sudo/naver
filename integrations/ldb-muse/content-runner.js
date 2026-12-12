'use strict';
globalThis.createBlnMuseRunner = ({ send, sleep, doc, location, fetch: fetchApi }) => {
  const core = globalThis.BlnMuseCore;
  const composer = () => doc.querySelector('textarea[placeholder="메시지 보내기"]');
  let active = null;
  let completed = new Set();
  const button = (name) => [...doc.querySelectorAll('button')].find((item) => item.getAttribute('aria-label') === name);
  const dialogName = (element) => element.getAttribute('aria-label') ||
    (element.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => doc.getElementById(id)?.textContent || '').join(' ').trim();
  function visible(element) {
    if (element.closest('[hidden], [aria-hidden="true"]')) return false;
    const style = doc.defaultView.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
  }

  function state() {
    if (!composer()) return 'login-required';
    if (active || button('중지')) return 'busy';
    return 'ready';
  }

  function checkOwned(jobId) {
    if (!active || active.id !== jobId || active.cancelled) throw new Error('작업이 중단되었습니다.');
    if (Date.now() > active.deadline) throw new Error('Muse 응답 대기 시간이 초과되었습니다.');
  }

  async function until(jobId, getValue, attempts = 600) {
    for (let count = 0; count < attempts; count++) {
      checkOwned(jobId);
      const value = getValue();
      if (value) return value;
      await sleep(1000);
    }
    throw new Error('Muse 화면이 준비되지 않았습니다.');
  }

  async function freshConversation(job) {
    if (location.pathname !== '/thread/new' || core.messageIds(doc).length) {
      if (composer()?.value.trim() || button('중지')) throw new Error('Muse 작업 창을 사용 중입니다.');
      let newChat = button('새로운 사이드 채팅');
      if (!newChat) {
        const picker = [...doc.querySelectorAll('button[aria-haspopup="dialog"]')].find(item =>
          visible(item) && item.textContent?.includes('채팅 및 사이드 채팅 열기'));
        if (picker) {
          picker.click();
          newChat = await until(job.id, () => button('새로운 사이드 채팅'), 10);
        }
      }
      if (!newChat) throw new Error('새 대화 버튼을 찾지 못했습니다.');
      newChat.click();
    }
    await until(job.id, () => location.pathname === '/thread/new' && core.messageIds(doc).length === 0 && composer(), 30);
    if (button('중지') || composer().value.trim()) throw new Error('Muse 작업 창을 사용 중입니다.');
  }

  async function submitPrompt(job) {
    const input = composer();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (!setter || !input) throw new Error('Muse 입력창을 찾지 못했습니다.');
    input.focus();
    setter.call(input, core.buildPrompt(job));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const sendButton = await until(job.id, () => {
      const found = button('보내기');
      return found && !found.disabled ? found : null;
    }, 15);
    checkOwned(job.id);
    sendButton.click(); // One submission only; never retry an uncertain click.
  }

  async function readImage(job, baseline) {
    const imageButton = await until(job.id, () => core.findImageButton(doc, baseline));
    if ([...doc.querySelectorAll('[role="dialog"]')].some(visible)) throw new Error('열려 있는 Muse 창을 닫은 뒤 다시 요청해 주세요.');
    const title = (imageButton.getAttribute('aria-label') || imageButton.textContent || '').match(/^생성된 (.+) 이미지 열기$/)?.[1];
    imageButton.click();
    const dialog = await until(job.id, () => [...doc.querySelectorAll('[role="dialog"]')].find((item) => visible(item) && dialogName(item) === title), 20);
    try {
      const image = await until(job.id, () => {
        const element = [...dialog.querySelectorAll('img')].find((item) => item.getAttribute('alt') === title);
        return element && element.naturalWidth >= 64 && element.naturalHeight >= 64 ? element : null;
      }, 30);
      if (!core.validBlobUrl(image.src)) throw new Error('지원하지 않는 Muse 이미지 주소입니다.');
      checkOwned(job.id);
      const response = await fetchApi(image.src, { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('Muse 이미지를 읽지 못했습니다.');
      const blob = await response.blob();
      if (!core.validImageMeta(blob.type, blob.size)) throw new Error('지원하지 않는 Muse 이미지 형식 또는 크기입니다.');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      return { base64: btoa(binary), mimeType: blob.type };
    } finally {
      const close = [...dialog.querySelectorAll('button')].find((item) => item.getAttribute('aria-label') === '닫기');
      close?.click();
    }
  }

  async function start(job) {
    if (!core.validJob(job) || active || completed.has(job.id)) return;
    completed = new Set([...completed, job.id].slice(-100));
    active = { id: job.id, cancelled: false, deadline: Date.now() + 10 * 60 * 1000 };
    try {
      await freshConversation(job);
      const baseline = new Set(core.messageIds(doc));
      await submitPrompt(job);
      const result = job.kind === 'text'
        ? { text: await until(job.id, () => core.extractText(doc, baseline, job)) }
        : { image: await readImage(job, baseline) };
      checkOwned(job.id);
      const delivered = await send({ type: 'result', id: job.id, ...result });
      if (!delivered?.ok) console.warn('Muse 결과 전달을 확인하지 못했습니다. 앱에서 연결 상태를 확인해 주세요.');
    } catch {
      if (!active?.cancelled) await send({ type: 'result', id: job.id, error: 'Muse 작업을 완료하지 못했습니다. 작업 창을 확인해 주세요.' }).catch(() => undefined);
    } finally { active = null; }
  }

  function cancel(id) {
    if (active?.id === id) active = { ...active, cancelled: true };
  }
  return Object.freeze({ state, start, cancel, activeJobId: () => active?.id });
};
