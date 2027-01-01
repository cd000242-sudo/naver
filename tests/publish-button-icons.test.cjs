// Run with node --test tests/publish-button-icons.test.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

// Load the real nested handler without starting the renderer or its timers.
const source = readFileSync(join(__dirname, '../src/renderer/modules/tailUIUtils.ts'), 'utf8');
function extractFunction(name) {
  const match = source.match(new RegExp(`^( *)(?:export )?(function ${name}\\([\\s\\S]*?^\\1})`, 'm'));
  assert.ok(match, `Cannot find ${name} in tailUIUtils.ts`);
  return match[2];
}
const ts = ['resolvePublishAutomationMode', 'readSemiAutoEditorDraft', 'syncPublishMode']
  .map(extractFunction).join('\n');
const js = stripTypeScriptTypes
  ? stripTypeScriptTypes(ts)
  : require('typescript').transpile(ts, { target: 'ES2022' });

function renderButton(title, content, running = false, mode = 'semi-auto') {
  const button = { style: {} };
  const icon = { textContent: '' };
  const label = { textContent: '' };
  const elements = {
    'unified-generated-title': { value: title },
    'unified-generated-content': { value: content },
    'unified-publish-btn': button,
    'publish-btn-icon': icon,
    'publish-btn-text': label,
    'unified-stop-btn': { style: { display: running ? 'flex' : 'none' } },
  };
  const document = { getElementById: id => elements[id] ?? null };
  runInNewContext(js + '\nsyncPublishMode(mode);', { document, mode });
  return { disabled: button.disabled, icon: icon.textContent, label: label.textContent };
}

test('an empty draft disables publishing and shows one hourglass', () => {
  assert.deepEqual(renderButton('', ''), {
    disabled: true, icon: '⏳', label: '제목과 본문을 입력하거나 가져오세요',
  });
});

test('a ready draft enables publishing and shows one publish icon', () => {
  assert.deepEqual(renderButton('제목', '본문'), {
    disabled: false, icon: '📤', label: '반자동 발행 시작',
  });
});

test('a blank title or body keeps publishing disabled', () => {
  assert.equal(renderButton(' ', '본문').disabled, true);
  assert.equal(renderButton('제목', '\n').disabled, true);
});

test('automatic publishing and the initial HTML each show a single icon', () => {
  const html = readFileSync(join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /id="publish-btn-icon" aria-hidden="true">⏳<\/span>/);
  assert.match(html, /id="publish-btn-text">제목과 본문을 입력하거나 가져오세요<\/span>/);
  const full = renderButton('제목', '본문', false, 'full-auto');
  assert.equal(full.icon, '🚀');
  assert.equal(full.label, '풀오토 발행 시작');
});

test('an active job keeps publishing disabled even with a ready draft', () => {
  assert.equal(renderButton('제목', '본문', true).disabled, true);
});
