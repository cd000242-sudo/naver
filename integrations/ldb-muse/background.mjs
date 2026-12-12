import './core.js';
import './worker-core.js';

// Extension-owned IndexedDB keeps the pairing away from storage.local, which
// LDB's other content scripts access. Never change their storage access level.
async function credentials(write) {
  const database = await new Promise((resolve, reject) => {
    const open = indexedDB.open('ldb-muse-pairing-v1', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('pairing');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction('pairing', write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('pairing');
      const read = store.get('local');
      read.onsuccess = () => {
        if (write) store.put(write(read.result || {}), 'local');
      };
      tx.oncomplete = () => resolve(read.result || {});
      tx.onabort = () => reject(tx.error);
    });
  } finally { database.close(); }
}
const pairing = {
  get: () => credentials(),
  set: values => credentials(() => values),
  remove: () => credentials(({clientId}) => ({clientId})),
};
const session = {
  async get() { return (await chrome.storage.session.get('ldbMuseV1')).ldbMuseV1 || {}; },
  async set(values) { await chrome.storage.session.set({ldbMuseV1: {...await this.get(), ...values}}); },
  async remove(keys) {
    const drop = new Set([keys].flat());
    const entries = Object.entries(await this.get()).filter(([k]) => !drop.has(k));
    await chrome.storage.session.set({ldbMuseV1: Object.fromEntries(entries)});
  },
};
const museWorker = globalThis.createBlnMuseWorker(chrome, fetch, pairing, session, attach);
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.channel !== 'ldb-muse-v1') return false;
  museWorker.handle(message, sender).then(respond);
  return true;
});
async function attach(tabId) {
  if ((await session.get()).ownedTabId !== tabId) return;
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || new URL(tab.url).origin !== 'https://muse.ai' || tab.status !== 'complete') return;
  await chrome.scripting.executeScript({
    target: {tabId}, world: 'ISOLATED',
    files: ['js/ldb-muse/core.js','js/ldb-muse/content-runner.js','js/ldb-muse/content.js'],
  });
}
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.status === 'complete') attach(id).catch(() => console.warn('Muse 작업 창 연결을 확인하세요.'));
});
chrome.tabs.onRemoved.addListener(id => { void museWorker.closed(id); });
