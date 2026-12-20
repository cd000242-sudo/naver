import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classroomPrerender } from '../scripts/classroom-prerender.mjs';

const source = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

test('강의실은 로그인 없이 열리는 SPA 경로와 정적 페이지, 사이트맵, 하단 메뉴가 일치한다', () => {
    const app = source('../src/App.tsx');
    assert.match(app, /lazy\(\(\) => import\('\.\/pages\/ClassroomPage'\)\)/);
    assert.ok(app.includes('<Route path="/classroom" element={<ClassroomPage />} />'));
    assert.ok(source('../src/components/Footer.tsx').includes('to="/classroom"'));
    const generator = source('../scripts/generate-static-route-pages.mjs');
    assert.ok(generator.includes("path: 'classroom'"));
    assert.ok(generator.includes('classroomPrerender(courses)'));
    assert.equal(source('../../payment-page/sitemap.xml').split('<loc>https://leaderspro.kr/classroom</loc>').length, 2);
});

test('공개 과정과 실제 회차만 노출하고 강의명과 링크 값을 이스케이프한다', () => {
    const html = classroomPrerender([{ id: 'basic', title: '기초 <시작>', planned: 5,
        lessons: [{ id: '_ypOrZk97Y8', title: '첫 영상 & 소개' }, {id: 'x"&y', title: '두 번째 영상'}] }]);
    assert.match(html, /<h1>강의실<\/h1>/);
    assert.match(html, /기초 &lt;시작&gt;/);
    assert.match(html, /첫 영상 &amp; 소개/);
    assert.ok(html.includes('href="/classroom?lesson=_ypOrZk97Y8"'));
    assert.ok(html.includes('href="/classroom?lesson=x%22%26y"'));
    assert.equal(html.split('href="/classroom?lesson=').length, 3);
    assert.ok(html.includes('/classroom?tab=paid') && html.includes('/classroom?tab=ebooks'));
});
