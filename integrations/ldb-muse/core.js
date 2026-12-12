'use strict';
// Shared by the isolated content script and extension worker; never exposed to the page.
globalThis.BlnMuseCore = (() => {
  const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
  const MAX_TEXT_LENGTH = 1024 * 1024;
  const ID = /^[A-Za-z0-9_-]{1,128}$/;
  const MARKER = /^[A-Za-z0-9_-]{8,160}$/;
  const messages = (doc) => [...doc.querySelectorAll('[role="log"] [data-message-id]')];
  const messageIds = (doc) => messages(doc).map((element) => element.getAttribute('data-message-id'));
  const newAnswers = (doc, baseline) => messages(doc).filter((element) =>
    element.getAttribute('data-message-role') === 'assistant' &&
    !baseline.has(element.getAttribute('data-message-id')));

  function validJob(job) {
    return Boolean(job && ID.test(job.id) && ['text', 'image'].includes(job.kind) &&
      typeof job.prompt === 'string' && job.prompt.trim() && job.prompt.length <= 100000 &&
      typeof job.beginMarker === 'string' && MARKER.test(job.beginMarker) &&
      typeof job.endMarker === 'string' && MARKER.test(job.endMarker) && job.beginMarker !== job.endMarker);
  }

  function isMuseSender(sender, extensionId) {
    if (!sender || sender.id !== extensionId || sender.frameId !== 0 || !Number.isInteger(sender.tab?.id)) return false;
    try { return new URL(sender.url).origin === 'https://muse.ai'; } catch { return false; }
  }

  function buildPrompt(job) {
    if (!validJob(job)) throw new Error('잘못된 Muse 작업입니다.');
    const instruction = job.kind === 'text'
      ? `최종 결과만 작성하고 앞뒤를 각각 ${job.beginMarker} 와 ${job.endMarker} 표시로 감싸 주세요. 표시 바깥의 설명은 쓰지 마세요.`
      : '실제 이미지 생성 기능으로 이미지 1장을 생성하고 PNG 또는 JPG 파일로 이 채팅에 첨부해 주세요. 코드, SVG, 설명으로 대신하지 마세요.';
    return `${job.prompt}\n\n${instruction}\n이 채팅에서 결과만 만드세요. 다른 서비스에 게시하거나 메시지를 보내지 마세요.`;
  }

  function extractText(doc, baseline, job) {
    for (const element of newAnswers(doc, baseline)) {
      const content = element.innerText || element.textContent || '';
      const start = content.indexOf(job.beginMarker);
      const end = content.indexOf(job.endMarker, start + job.beginMarker.length);
      if (start < 0 || end < 0) continue;
      const text = content.slice(start + job.beginMarker.length, end).trim();
      if (text.length > MAX_TEXT_LENGTH) throw new Error('Muse 응답이 너무 큽니다.');
      if (text) return text;
    }
    return null;
  }

  function findImageButton(doc, baseline) {
    for (const element of newAnswers(doc, baseline)) {
      const found = [...element.querySelectorAll('button')].find((button) =>
        /^생성된 .+ 이미지 열기$/.test(button.getAttribute('aria-label') || button.textContent || ''));
      if (found) return found;
    }
    return null;
  }

  function validBlobUrl(value) {
    if (typeof value !== 'string' || !value.startsWith('blob:')) return false;
    try { return new URL(value).origin === 'https://muse.ai'; } catch { return false; }
  }

  function validImageMeta(mimeType, size) {
    return ['image/png', 'image/jpeg', 'image/webp'].includes(mimeType) && Number.isInteger(size) && size > 0 && size <= MAX_IMAGE_BYTES;
  }

  return Object.freeze({ MAX_IMAGE_BYTES, MAX_TEXT_LENGTH, validJob, isMuseSender, buildPrompt,
    messageIds, newAnswers, extractText, findImageButton, validBlobUrl, validImageMeta });
})();
