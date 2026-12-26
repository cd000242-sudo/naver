/** Compiles src/prerender.tsx once and hands out its drawing functions. The site also works without it. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const nothing = () => undefined;
const emptyStorage = () => ({ getItem: () => null, setItem: nothing, removeItem: nothing, key: () => null, length: 0 });

/** The few browser things the components touch while drawing (a visitor who has stored nothing). */
function fakeBrowser() {
    const holder = Object.assign(new EventTarget(), { location: { pathname: '/', search: '', href: 'https://leaderspro.kr/', origin: 'https://leaderspro.kr' }, matchMedia: () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing }), setTimeout, clearTimeout });
    for (const [name, value] of [['window', holder], ['localStorage', emptyStorage()], ['sessionStorage', emptyStorage()]]) {
        Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
}

/** `{ seedArchive, drawLists, drawPost }`. */
export async function loadScreens(spa) {
    const { build } = await import('vite');
    const { default: react } = await import('@vitejs/plugin-react');
    const outDir = path.join(spa, 'node_modules', '.prerender');
    await build({
        root: spa, configFile: false, logLevel: 'error', plugins: [react()],
        build: { ssr: path.join(spa, 'src', 'prerender.tsx'), outDir, emptyOutDir: true, copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'screens.mjs' } } },
    });
    const file = path.join(outDir, 'screens.mjs');
    if (!fs.existsSync(file)) throw new Error('nothing was compiled');
    fakeBrowser();
    return import(`${pathToFileURL(file).href}?t=${Date.now()}`);
}
