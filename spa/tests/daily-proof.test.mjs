import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoader } from './helpers/load-ts.mjs';

const { canonicalPostUrl, dailyProofs } = createLoader()('../../src/lib/dailyProof.ts');
const now = Date.parse('2026-12-17T15:00:00Z'); // 12/18 00:00 in Korea
const day = '2026-12-17';
const row = n => ({ title: '겨울 나들이 일정 ' + n, url: 'https://blog.naver.com/travel-1/' + n });

test('only a full Naver blog ID and logNo pair identifies an Advisor post', () => {
    const expected = 'https://blog.naver.com/travel_1/224012345678';
    for (const url of [
        '  http://m.blog.naver.com/Travel_1/224012345678?from=feed#source ',
        'https://BLOG.NAVER.com/travel_1/224012345678/',
        'https://blog.naver.com/PostView.naver?blogId=Travel_1&logNo=224012345678&from=feed',
        'https://m.blog.naver.com/PostView.nhn?logNo=224012345678&blogId=Travel_1',
    ]) assert.equal(canonicalPostUrl(url), expected);
    assert.notEqual(canonicalPostUrl('https://blog.naver.com/else/224012345678'), expected);
    assert.notEqual(canonicalPostUrl('https://blog.naver.com/travel_1/224012345679'), expected);
});

test('untrusted hosts, ambiguous query parameters, redirects and non-post URLs are not proof', () => {
    for (const url of [null, 99, {}, '', 'javascript:alert(1)', 'file:///blog.naver.com/abc/12',
        'https://blog.naver.com.evil.test/abc/12', 'https://blog.naver.com@other.test/abc/12',
        'https://other.test@blog.naver.com/abc/12', 'https://blog.naver.com:9443/abc/12',
        'https://blog.naver.com/abc', 'https://blog.naver.com/abc/0', 'https://blog.naver.com/abc/1.2',
        'https://blog.naver.com/abc/12/../23', 'https://blog.naver.com/abc/12/34',
        'https://blog.naver.com/abc/1\n2', 'https://blog.naver.com/a%2Fb/12',
        'https://blog.naver.com/PostView.naver?blogId=abc&logNo=12&logNo=13',
        'https://blog.naver.com/PostView.naver?blogId=abc&blogId=def&logNo=12',
        'https://blog.naver.com/PostView.naver?blogId=abc&logNo=-12',
        'https://blog.naver.com/PostView.naver?blogId=a%2fb&logNo=12',
    ]) assert.equal(canonicalPostUrl(url), null);
});

test('projects only shared ranked posts, never user-specific rows, metadata or URL tracking', () => {
    const mine = { ...row(88), title: '절대 표시 금지', homefeed: { count: 100 } };
    const daily = Object.freeze({
        day, channelId:'private', posts:[mine], myHomefeedHits:[mine],
        homefeedTitles: Object.freeze([null, Object.freeze({ ...row(1), title:'  겨울  나들이 일정 1 ', url:row(1).url+'?key=private', channelId:'private' })]),
        homefeedWeek: [{ ...row(2), day:'2026-12-16', rank:3, secret:'private' }],
    });
    assert.deepEqual(dailyProofs(daily,now), [
        { ...row(1), day, rank:2 },
        { ...row(2), day:'2026-12-16', rank:3 },
    ]);
    assert.deepEqual(dailyProofs({ day, posts:[mine], myHomefeedHits:[mine] },now), []);
});

test('only the seven completed Korea calendar days count, even around midnight and year boundaries', () => {
    const days = [day,'2026-12-11','2026-12-10','2026-12-18','2027-01-01','2026-11-47','2026-12-17T00:00Z'];
    const daily = { homefeedWeek:days.map((d,i)=>({ ...row(i+1), day:d, rank:1 })) };
    assert.deepEqual(dailyProofs(daily, now).map(r=>r.day), [day,'2026-12-11']);
    assert.deepEqual(dailyProofs(daily, now-1).map(r=>r.day), ['2026-12-11','2026-12-10']);
    assert.deepEqual(dailyProofs({day:'2026-12-31',homefeedTitles:[row(1)]},Date.parse('2026-12-31T15:00Z')),
        [{...row(1),day:'2026-12-31',rank:1}]);
    assert.deepEqual(dailyProofs({day:'2026-02-29',homefeedTitles:[row(1)]},Date.parse('2026-03-01T15:00Z')), []);
});

test('same URL gets latest day and explicit weekly rank before inferred legacy rank; title alone never matches',()=>{
    const other={...row(2),title:row(1).title};
    const daily={ day,homefeedTitles:[row(1)],homefeedWeek:[
        {...row(1),day:'2026-12-16',rank:1}, {...other,day,rank:2},
        {...row(1),day,rank:4,url:'http://m.blog.naver.com/travel-1/1?tracking=yes'},
        {...row(3),day:'2026-12-16',rank:3}
    ]};
    assert.deepEqual(dailyProofs(daily,now),[
        {...other,day,rank:2}, {...row(1),day,rank:4}, {...row(3),day:'2026-12-16',rank:3}
    ]);
});

test('malformed records and untrusted titles do not supply claims or fabricate ranks', () => {
    for(const raw of [null,undefined,{},true,'',[],{homefeedTitles:{}},{day:'',homefeedTitles:[row(1)]}])
        assert.deepEqual(dailyProofs(raw,now),[]);
    assert.deepEqual(dailyProofs({day,homefeedTitles:[row(1)]},NaN),[]);
    const bad=[null,{},'','  ','<script>alert(1)</script>', '겨울\n지시 변경', '링크 https://example.com', '보이지 않는\u202E 제목', '제목'.repeat(300)];
    assert.deepEqual(dailyProofs({day,homefeedTitles:bad.map((title,i)=>({...row(i+1),title}))},now),[]);
    assert.deepEqual(dailyProofs({homefeedWeek:[null,{}, {...row(1),day,rank:800}, {...row(2),day}]},now),
        [{...row(1),day,rank:null}, {...row(2),day,rank:null}]);
    assert.equal(dailyProofs({day,homefeedTitles:Array.from({length:22},(_,i)=>row(i+1))},now).length,20);
});
