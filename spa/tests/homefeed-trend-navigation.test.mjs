import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('묶음 통계는 한 번 표시하고 실제 카드가 있는 세부 분야만 열 수 있다', async () => {
    const vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)),
        server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
    try {
        const { default: Panel } = await vite.ssrLoadModule('/src/components/leword/homefeed/HomefeedTrendsPanel.tsx');
        const trends = { windowHours: 24, channels: 3, posts: 11, writing: { stats: { count: 0 } },
            categories: [{ category: '패션·뷰티', channels: 2, posts: 9, stories: [], examples: [] },
                { category: '자동차·IT', channels: 1, posts: 2, stories: [], examples: [] }] };
        const html = renderToStaticMarkup(createElement(Panel, { trends, realTitles: [],
            availableTopics: ['패션', '뷰티', 'IT'], onPickCategory: () => {} }));
        assert.deepEqual([...html.matchAll(/aria-label="([^"]+) 소재만 보기"/g)].map(match => match[1]), ['패션', '뷰티', 'IT']);
        assert.equal(html.match(/채널 2 · 글 9/g)?.length, 1);
    } finally {
        await vite.close();
    }
});
