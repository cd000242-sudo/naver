'use strict';
(() => {
    if (location.origin !== 'https://muse.ai' || globalThis.ldbMuseMounted) return;
  globalThis.ldbMuseMounted = true;
  const send = (message) => chrome.runtime.sendMessage({...message, channel: 'ldb-muse-v1'});
  const runner = createBlnMuseRunner({ send, doc: document, location, fetch,
    sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)) });
  let stopped = false;
  async function heartbeat() {
    try {
      const response = await send({ type: 'heartbeat', state: runner.state(), activeJobId: runner.activeJobId() });
      if (response?.cancelJobId) runner.cancel(response.cancelJobId);
      if (response?.ok && response.job) void runner.start(response.job);
    } catch {
      // Extension reload invalidates this script. A page refresh attaches its replacement.
      if (!chrome.runtime?.id) stopped = true;
    }
    if (!stopped) setTimeout(heartbeat, 3000);
  }
  void heartbeat();
})();
