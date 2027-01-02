import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader, React } from './helpers/load-ts.mjs';

const Results = createLoader()('../src/components/trial/TrialResults.tsx', import.meta.url).default;
const begins = Date.parse('2026-11-01T15:30:00Z'); // Nov 2, KST
const now = Date.parse('2026-11-05T09:00:00Z');
const url = 'https://blog.naver.com/mysite/223456789012';
const blog = {
    id: 'mysite', updated: now, postsAvailable: true, visitorsAvailable: true,
    posts: [
        { date: '2026-11-02', title: '시작일 경계', url: url + '1' },
        { date: '2026-11-03', title: '실제 공개 글', url },
        { date: '2026-11-04', title: '주소 검증 실패', url: 'https://blog.naver.com.evil.example/mysite/123' },
        { date: '2026-11-06', title: '미래 글', url: url + '2' },
    ],
    visitors: [{ date: '2026-11-04', count: 135 }, { date: '2026-11-03', count: 0 }, { date: '2026-11-05', count: 14 }],
};
const render = (override = {}, busy = false) => renderToStaticMarkup(React.createElement(Results, {
    trial: { begins, now, ends: begins + 30 * 86400000, blog, tracked: [], ...override },
    busy, onRemove() {},
})).replace(/ style="[^"]*"/g, '');

test('recent posts honor KST boundary and visitor counts keep partial days distinct', () => {
    const html = render();
    assert.match(html, /실제 공개 글/);
    assert.ok(html.includes('href="' + url + '"'));
    assert.doesNotMatch(html, /시작일 경계|미래 글|evil\.example/);
    assert.match(html, /확인 시점의 누적 방문자/);
    assert.match(html, /당일 누적 인원.*하루 최종 집계와 다를 수 있어요/);
    assert.match(html, /0명/);
    assert.match(html, /135명/);
    assert.match(html, /집계 중/);
    assert.doesNotMatch(html, /-121/);
});

test('shows actual movement, hides failed or unchecked measurements and keeps a remove control per keyword', () => {
    const rank = { updated: now, checked: 30, available: true };
    const html = render({ tracked: [
        { ...rank, keyword: '순위 상승', rank: 8, previousRank: 13, url },
        { ...rank, keyword: '순위 하락', rank: 15, previousRank: 11, url: 'https://blog.naver.com/another/1234' },
        { ...rank, keyword: '범위 밖', rank: null },
        { ...rank, keyword: '읽기 실패', rank: 2, available: false },
        { ...rank, keyword: '대기' },
    ] }, true);
    assert.match(html, /5계단 상승/);
    assert.match(html, /4계단 하락/);
    assert.match(html, /확인 범위 밖/);
    assert.match(html, /확인 실패/);
    assert.match(html, /측정 전/);
    assert.doesNotMatch(html, /2위|another/);
    assert.equal(html.match(/disabled=""/g)?.length, 5);
    assert.equal(html.match(/추적 해제"/g)?.length, 5);
    assert.match(html, /10위 이내[^<]*<\/[^>]+><[^>]+>1개/);
});

test('unavailable data does not appear as zero or reuse old counts', () => {
    const html = render({ blog: { ...blog, visitorsAvailable: false, postsAvailable: false } });
    assert.doesNotMatch(html, /실제 공개 글|0명|135명|0편/);
    assert.match(html, /방문자 수를 확인할 수 없/);
    assert.match(html, /공개 글을 확인할 수 없/);
    assert.doesNotMatch(render({ blog: null }), /0명|0편|0위/);
});

test('nearby rankings receive concrete comparison, verified existing article and measured timeline', () => {
    const html=render({tracked:[{
        keyword:'소카 렌터카 요금',rank:13,previousRank:15,checked:20,updated:now,available:true,url,
        startedAt:now-10800000,comparison:{size:7,dated:4,recent:1,counts:{price:6,comparison:4},ownTitle:'소카 렌터카 요금'},
        history:[{at:now-10800000,rank:15,checked:20},{at:now,rank:13,checked:20}],
    }]});
    assert.match(html,/기존 글 보강/);
    assert.match(html,/상위 10건.*제목 7개/);
    assert.match(html,/4개 중 최근 7일 글 1개/);
    assert.match(html,/비교/);assert.match(html,/같은 조건/);
    assert.match(html,/3시간/);assert.match(html,/계획|목표/);
    assert.match(html,/보강 요청 복사/);
    assert.match(html,/추적 시작/);
    assert.ok(html.includes('href="'+url+'"'));
    assert.doesNotMatch(html,/21위|통합검색 13위|해당 글에서 .*명/);
});
test('outside range can link to a verified RSS post as a hint only, mismatched and failed data suppressed',()=>{
    const noRank={keyword:'실제 공개 글',rank:null,checked:20,available:true,updated:now};
    const html=render({tracked:[noRank]});
    assert.match(html,/제목이 겹치는 공개 글/);
    assert.match(html,/노출을 확인한 글은 아닙니다/);
    assert.doesNotMatch(render({tracked:[{...noRank,keyword:'주소 검증 실패'}]}),/제목이 겹치는 공개 글/);
    assert.doesNotMatch(render({tracked:[{...noRank,available:false,history:[{at:now,rank:2,checked:20}]}]}),/제목이 겹치는 공개 글|2위/);
    const changed=render({tracked:[{...noRank,rank:8,url,switched:true}]});
    assert.match(changed,/다른 글/);assert.doesNotMatch(changed,/계단 상승|첫 순위 기록/);
    const paid=render({state:'paid',begins:0,ends:0,tracked:[]});
    assert.match(paid,/최근 공개 글/);assert.match(paid,/실제 공개 글/);assert.doesNotMatch(paid,/체험 중 발행한/);
});

test('one late observation cannot fill three earlier milestone slots',()=>{
    const start=now-7*3600_000;
    const html=render({scheduled:true,tracked:[{
        keyword:'제주 여행',rank:11,updated:now,available:true,url,checked:20,startedAt:start,
        history:[{at:start,rank:14,checked:20},{at:now,rank:11,checked:20}],
    }]});
    assert.equal((html.match(/구간 기록 없음/g)||[]).length,2);
    assert.match(html,/6시간.*11위/);assert.match(html,/다음 목표/);
    assert.doesNotMatch(html,/30분 측정 완료|3시간 측정 완료/);
});
