'use strict';
globalThis.createBlnMuseWorker = (chromeApi, fetchApi, pairing, session, attach = async () => {}) => {
  const core = globalThis.BlnMuseCore;
  const BASE = 'http://127.0.0.1:47635';
  const failure = (error) => ({ ok: false, error });
  const networkError = '앱 연결이 끊겼습니다. Better Life Naver 앱과 연결 코드를 확인해 주세요.';

  let queue = Promise.resolve();

  async function request(endpoint, credentials, body) {
    const response = await fetchApi(`${BASE}${endpoint}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credentials.token}` },
      body: body ? JSON.stringify({ ...body, clientId: credentials.clientId }) : undefined,
      signal: AbortSignal.timeout(12000),
      redirect: 'error', cache: 'no-store', credentials: 'omit',
    });
    const result = await response.json();
    if (!response.ok || result?.ok !== true) throw new Error(networkError);
    return result;
  }

  function validResult(message, activeJob) {
    if (message.id !== activeJob.id) return false;
    if (typeof message.error === 'string') return message.error.length > 0 && message.error.length <= 500;
    if (activeJob.kind === 'text') return typeof message.text === 'string' && Boolean(message.text.trim()) && message.text.length <= core.MAX_TEXT_LENGTH && !message.image;
    const image = message.image;
    return !message.text && image && typeof image.base64 === 'string' &&
      image.base64.length <= Math.ceil(core.MAX_IMAGE_BYTES / 3) * 4 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(image.base64) && core.validImageMeta(image.mimeType, Math.floor(image.base64.length * 3 / 4));
  }

  async function heartbeat(message, sender, saved, state) {
    if (!['ready', 'busy', 'login-required'].includes(message.state)) return failure('잘못된 탭 상태입니다.');
    if (state.activeJob && message.activeJobId !== state.activeJob.id) {
      // A reload lost the job. Never resend a prompt that may already have consumed credits.
      try {
        await request('/v1/result', saved, { id: state.activeJob.id, error: 'Muse 작업 탭이 새로고침되어 결과를 잃었습니다. 다시 요청해 주세요.' });
      } finally { await session.remove('activeJob'); }
      return { ok: true, job: null };
    }
    const response = await request('/v1/poll', saved, { state: message.state });
    if (response.cancelJobId && state.activeJob?.id === response.cancelJobId) {
      await session.remove('activeJob');
      return { ok: true, job: null, cancelJobId: response.cancelJobId };
    }
    if (!response.job) return { ok: true, job: null };
    if (state.activeJob || !core.validJob(response.job) || message.state !== 'ready') return failure('Muse 작업 상태가 맞지 않습니다.');
    await session.set({ activeJob: { id: response.job.id, kind: response.job.kind, tabId: sender.tab.id } });
    return { ok: true, job: response.job };
  }

  async function submit(message, saved, state) {
    if (!state.activeJob || !validResult(message, state.activeJob)) return failure('일치하는 Muse 작업 결과가 없습니다.');
    const result = message.error ? { error: 'Muse 웹에서 작업을 완료하지 못했습니다. 작업 창을 확인해 주세요.' }
      : state.activeJob.kind === 'text' ? { text: message.text } : { image: { base64: message.image.base64, mimeType: message.image.mimeType } };
    // Remove before transmission: a failed response must never lead to duplicate delivery.
    await session.remove('activeJob');
    await request('/v1/result', saved, { id: message.id, ...result });
    return { ok: true };
  }

  async function panel(message, saved, state) {
    if (message.type === 'panel-status') {
      if (!saved.token) return { ok: true, message: '앱에서 연결 코드를 복사해 붙여넣어 주세요.' };
      const status = await request('/v1/status', saved);
      if (state.activeJob && status.state && status.activeJobId !== state.activeJob.id) {
        await session.remove('activeJob');
      }
      if (status.state === 'login-required') return {ok:true, message:'Muse 작업 창의 로그인을 확인하세요.'};
      if (status.state === 'disconnected') return {ok:true, message:'앱 연결됨 · Muse 작업 창을 열어 주세요.'};
      if (status.state === 'ready') return {ok:true, message:'앱과 Muse에 연결되었습니다. 글·이미지를 생성할 수 있습니다.'};
      if (status.state === 'busy') return {ok:true, message:'Muse에서 생성 중입니다.'};
      return { ok: true, message: state.activeJob ? 'Muse에서 생성 중입니다.' : state.ownedTabId ? '앱에 연결되었습니다. Muse 작업 창을 열어 두세요.' : '앱에 연결되었습니다. Muse 작업 창을 열어 주세요.' };
    }
    if (message.type === 'panel-connect') {
      if (state.activeJob) return failure('생성이 끝난 뒤 연결을 변경해 주세요.');
      if (typeof message.token !== 'string' || !/^[A-Za-z0-9_-]{24,256}$/.test(message.token)) return failure('앱에서 복사한 연결 코드를 확인해 주세요.');
      const credentials = { token: message.token, clientId: saved.clientId || crypto.randomUUID() };
      await request('/v1/status', credentials);
      await pairing.set(credentials);
      return { ok: true };
    }
    if (message.type === 'panel-open') {
      if (!saved.token) return failure('먼저 앱을 연결해 주세요.');
      if (state.activeJob) return failure('이미 생성 중입니다. 기존 Muse 작업 창에서 기다려 주세요.');
      const tab = await chromeApi.tabs.create({ url: 'https://muse.ai/thread/new', active: true });
      await session.set({ ownedTabId: tab.id });
      await attach(tab.id);
      return { ok: true };
    }
    if (message.type === 'panel-disconnect') {
      if (state.activeJob) return failure('앱에서 생성을 중단한 다음 연결을 해제해 주세요.');
      // Keep the non-secret identity so an immediate reconnect retains its bridge lease.
      await pairing.remove('token');
      await session.remove(['ownedTabId', 'activeJob']);
      return { ok: true };
    }
    return failure('지원하지 않는 요청입니다.');
  }

  async function handleOne(message, sender) {

    if (!message || typeof message.type !== 'string') return failure('잘못된 요청입니다.');
    const isPanel = sender?.id === chromeApi.runtime.id && sender.url?.split('#')[0] === chromeApi.runtime.getURL('sidepanel.html') && (sender.frameId === undefined || sender.frameId === 0);
    if (!isPanel && !core.isMuseSender(sender, chromeApi.runtime.id)) return failure('허용되지 않은 연결입니다.');
    if (!isPanel && !['heartbeat', 'result'].includes(message.type)) return failure('허용되지 않은 요청입니다.');
    const saved = await pairing.get(['token', 'clientId']);
    const state = await session.get(['ownedTabId', 'activeJob']);
    if (isPanel) return panel(message, saved, state);
    if (!saved.token || sender.tab.id !== state.ownedTabId) return failure('Muse 전용 작업 창이 아닙니다.');
    if (message.type === 'heartbeat') return heartbeat(message, sender, saved, state);
    return submit(message, saved, state);
  }

  function handle(message, sender) {
    const task = queue.then(() => handleOne(message, sender)).catch(() => failure(networkError));
    queue = task.then(() => undefined);
    return task;
  }
    function closed(tabId) {
    const task = queue.then(async () => {
      const state = await session.get(['ownedTabId', 'activeJob']);
      if (state.ownedTabId !== tabId) return;
      await session.remove(['ownedTabId', 'activeJob']);
      if (state.activeJob) {
        const saved = await pairing.get(['token', 'clientId']);
        await request('/v1/result', saved, { id: state.activeJob.id, error: 'Muse 작업 창이 닫혔습니다.' });
      }
    }).catch(() => console.warn('Muse 작업 중단을 앱에서 확인하세요.'));
    queue = task.then(() => undefined);
    return task;
  }
  return Object.freeze({ handle, closed });
};
