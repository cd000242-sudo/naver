'use strict';
(() => {
  const root = document.getElementById('ldbMuseConnect');
  if (!root) return;
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const input = element('input', '', 'input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.placeholder = '앱에서 복사한 Muse 연결 코드';
  input.setAttribute('aria-label', 'Muse 연결 코드');
  const status = element('p', '연결 확인 중…', 'hint');
  status.setAttribute('role','status');
  const actions = element('div', '', 'row wrap gap8 mt8');
  const permissions = {origins: ['https://muse.ai/*','http://127.0.0.1/*']};
  let busy = false;
  async function run(type) {
    if (busy) return;
    busy = true;
    try {
      const connect = type === 'panel-connect';
      const token = connect ? input.value.trim() : '';
      if (connect && !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        status.textContent = '앱의 로그인 관리에서 Muse 연결 코드를 복사해 주세요.';
        return;
      }
      if ((connect || type === 'panel-open') && !await chrome.permissions.request(permissions)) {
        status.textContent = 'Muse 웹과 이 PC의 앱에 연결하려면 접근을 허용해 주세요.';
        return;
      }
      const result = await chrome.runtime.sendMessage({channel:'ldb-muse-v1', type, ...(connect ? {token} : {})});
      if (!result?.ok) { status.textContent = result?.error || '앱 연결을 확인하세요.'; return; }
      input.value = '';
      status.textContent = result.message || ({
        'panel-connect':'앱에 연결했습니다. Muse 작업 창을 열어 주세요.',
        'panel-open':'Muse 작업 창에서 로그인 상태를 확인하세요.',
        'panel-disconnect':'Muse 연결을 해제했습니다.',
      })[type];
    } catch { status.textContent = 'LDB 워커를 다시 열고 앱 연결을 확인하세요.'; }
    finally { busy = false; }
  }
  for (const [action, label] of [['connect','앱 연결'],['open','Muse 작업 창 열기'],['status','연결 확인'],['disconnect','연결 해제']]) {
    const button = element('button', label, action === 'open' ? 'btn primary' : 'btn');
    button.type = 'button';
    button.addEventListener('click', () => void run('panel-' + action));
    actions.append(button);
  }
  root.append(element('strong','Muse 연결','lbl'),
    element('p','네이버 앱의 로그인 관리에서 코드를 복사하세요. 글과 이미지 생성 중에는 Muse 작업 창을 열어 두세요.','hint'),
    input, actions, status);
  void run('panel-status');
})();
