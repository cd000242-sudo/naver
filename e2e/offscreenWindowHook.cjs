// Preloaded into the Electron main process by a spec (`electron -r <this file> dist/main.js`).
// Keeps every window of the app under test off the visible screen and out of focus, so a run does not take over
// the screen of the person working on this PC. Pictures of the window are still taken through the debugger.
const { app } = require('electron');

const OFFSCREEN = -30000;

// The app's loaded modules, for a spec that swaps one handler but keeps the app's own registries (evaluate has no require).
globalThis.__e2eModuleCache = require.cache;

app.on('browser-window-created', (_event, win) => {
  try {
    const setBounds = win.setBounds.bind(win);
    win.setPosition(OFFSCREEN, OFFSCREEN);
    win.setBounds = (bounds, animate) => setBounds({ ...bounds, x: OFFSCREEN, y: OFFSCREEN }, animate);
    win.setPosition = () => {};
    win.center = () => {};
    win.maximize = () => {};
    win.focus = () => {};
    win.show = () => win.showInactive();
  } catch {
    // A window that cannot be moved is left as it is.
  }
});
