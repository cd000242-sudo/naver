import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReactions, readReactions } from '../homefeed-reactions.mjs';

const now = Date.parse('2026-12-18T00:10:00+09:00');
const at = minutes => new Date(now - minutes * 60_000).toISOString();
const url = 'https://blog.naver.com/winter-shop/12345000';
const title = '주말 체험 예약 전에 볼 것';
const seen = { k:'seen', pf:'naver-blog', t:at(300), p:at(400), ti:title, u:url };
const m = (minutes, v, u=url) => ({ k:'m', u, t:at(minutes), v });
const rows = (ledger, options={}) => buildReactions({ now, ledger, ...options }).rows;
const observations = [
  { platform:'naver-blog', url, capturedAt:at(15), metrics:{ likes:9 } },
];

test('장부 원문의 두 관측만 대조하고 공개 필드만 남긴다', () => {
  const ledger = [
    m(15, { likes:9, comments:12, views:441, other:77 }),
    { ...seen, s:'not for release', authorEmail:'internal' },
    m(300, { likes:0, comments:12, views:null, other:5 }),
  ];
  const out = buildReactions({now, ledger});
  assert.deepEqual(out, {generatedAt:at(0), rows:[{
    url, title, publishedAt:seen.p, fromAt:at(300), toAt:at(15),
    metrics:{ likes:{from:0,to:9}, comments:{from:12,to:12} },
  }]});
  assert.deepEqual(buildReactions({now,ledger:[...ledger].reverse()}), out);
});

test('같은 포스트의 모바일·PC URL과 공개 상태 파일을 합치고, 다른 글·다른 플랫폼은 섞지 않는다', () => {
  const mobile = 'https://m.blog.naver.com/WINTER-shop/12345000?ref=secret';
  const query = 'https://blog.naver.com/PostView.naver?blogId=winter-shop&logNo=12345000';
  const ledger = [{ ...seen, u:mobile }, m(160, { likes:4 }, query)];
  assert.deepEqual(rows(ledger, {state:{observations}})[0]?.metrics.likes, {from:4,to:9});
  assert.equal(rows([...ledger, m(20, { likes:60 }, url+'1')]).length,0);
  assert.equal(rows(ledger, {state:{observations:[{...observations[0], platform:'youtube'}]}}).length,0);
  assert.equal(rows([...ledger, m(30,{likes:10})])[0].url, url);
});

test('두 시점에 공통으로 측정한 증가가 없으면 제외한다', () => {
  const first = m(300,{likes:4});
  for (const v of [{likes:4}, {likes:1}, {likes:'45'}, {likes:-1}, {likes:8.2}, {comments:20}, {likes:Infinity}, {likes:2**57}, null]) {
    assert.equal(rows([seen,first,m(20,v)]).length,0);
  }
  assert.equal(rows([seen,m(300,{likes:null}),m(20,{likes:11})]).length,0);
  assert.equal(rows([seen,first]).length,0);
  assert.equal(rows([first,m(15,{likes:60})]).length,0);
  assert.equal(rows([seen,first,m(300,{likes:50})]).length,0);
  assert.equal(rows([seen,first,m(240,{likes:20}),m(120,{likes:20})]).length,0);
  assert.equal(rows([seen,first,m(240,{likes:20}),m(120,{comments:70})]).length,0);
});

test('겹치는 파일은 같은 시점 한 번으로 합치고 충돌한 값은 증가로 보지 않는다', () => {
  const ledger = [seen,m(300,{likes:2}),m(15,{likes:9})];
  assert.equal(rows(ledger,{state:{observations}}).length,1);
  const conflicts = [...ledger,m(15,{likes:99})];
  assert.equal(rows(conflicts,{state:{observations}}).length,0);
  assert.equal(rows([...conflicts].reverse()).length,0);
});

test('최근의 유효한 간격을 선택하며 오래된 글·늦은 관측·발행 이전·미래·시차 없는 값은 배제한다', () => {
  const first=m(300,{likes:2}), last=m(5,{likes:50});
  assert.equal(rows([seen,first,m(50,{likes:42}),m(7,{likes:49}),last])[0].fromAt,at(50));
  for (const pair of [
    [seen,first,m(-2,{likes:20})], [seen,m(8,{likes:1}), last], [seen,m(480,{likes:1}),last],
    [{...seen,p:at(4400)}, first,last], [{...seen,p:at(3500)},m(1600,{likes:1}),last],
    [{...seen,p:at(3500)},m(1900,{likes:1}),m(1800,{likes:2})],
    [{...seen,p:'notTime'},first,last], [{...seen,p:'2026-12-17'},first,last],
    [{...seen,p:at(300).slice(0,-1)},first,last],
  ]) assert.deepEqual(rows(pair),[]);
  assert.throws(()=>buildReactions({now:NaN}),/시간|time/i);
});

test('기존 판의 원문 설명은 활용하되 판 생성 시각을 지표 측정 시각으로 쓰지 않는다', () => {
  const source={url,title,publishedAt:seen.p,platform:'naver-blog',metrics:{likes:9}};
  const board=(s)=>({generatedAt:at(15),candidates:[{title:'다른 제목',sources:[s]}]});
  const old=[m(60,{likes:1})];
  assert.equal(rows(old,{board:board(source)}).length,0);
  assert.equal(rows(old,{board:board({...source,capturedAt:at(15)})})[0].title,title);
  assert.equal(rows(old,{board:board(source),state:{observations}})[0].title,title);
  assert.equal(rows(old,{board:board({...source,status:'failed'}),state:{observations}}).length,0);
});

test('공개 블로그와 영상 주소만 받고 외부 주소·계정 정보·잘못된 필드를 제거한다', () => {
  for (const u of [null, 1, {}, 'not a link', 'https://blog.naver.com.evil.example/topic/123',
    'https://user:pass@blog.naver.com/foo/113', 'https://blog.naver.com:1234/foo/145',
    'https://blog.naver.com/foo', 'https://blog.naver.com/?blogId=ab&logNo=12', 'https://blog.naver.com/foo/../ab/123',
    'javascript:alert(1)', 'https://www.youtube.com/watch?v=bad']) {
    assert.deepEqual(rows([{...seen,u}, {...m(200,{likes:1}),u}, {...m(20,{likes:2}),u}]),[]);
  }
  for (const ti of [null, {}, '', '   ', 'a@company.example', '<script>bad()</script>', '010-0000-0000']) {
    assert.deepEqual(rows([{...seen,ti},m(200,{likes:1}),m(20,{likes:2})]),[]);
  }
  assert.deepEqual(rows([null, {}, 'bad', {k:'other'},m(100,{})],{board:{candidates:[null,{}]},state:{}}),[]);
  const u='https://www.youtube.com/watch?v=1234567890a';
  const yt=[{...seen,u,pf:'youtube'},m(300,{views:8},u),m(100,{views:20},u)];
  assert.deepEqual(rows(yt)[0].metrics,{views:{from:8,to:20}});
  assert.deepEqual(rows(yt)[0].url,u);
});

test('최근 날짜 장부를 읽고 손상된 행을 건너뛰되 안정적인 순서를 유지한다', t => {
  const root=mkdtempSync(join(tmpdir(),'homefeed-reactions-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const folder=join(root,'data','homefeed-ledger');
  const warnings=[];
  const read=()=>readReactions({root,now,warn:msg=>warnings.push(msg)});
  assert.deepEqual(read().rows,[]);
  mkdirSync(folder,{recursive:true});
  const other=url+'1';
  const entries=[seen,m(300,{likes:2}),{...seen,u:other},m(200,{likes:3},other),m(60,{likes:4},other)];
  writeFileSync(join(folder,'2026-12-17.jsonl'),[...entries.map(x=>JSON.stringify(x)), '{truncated'].join('\n'));
  writeFileSync(join(folder,'ignored.jsonl'),JSON.stringify(m(12,{likes:500})));
  writeFileSync(join(root,'data/homefeed-benchmark-state.json'),JSON.stringify({observations}));
  mkdirSync(join(root,'spa/public/data'),{recursive:true});
  writeFileSync(join(root,'spa/public/data/homefeed-benchmarks.json'),'{malformed');
  const out=read();
  assert.deepEqual(out.rows.map(x=>x.url),[url,other]);
  assert.ok(warnings.length>=2);
});

test('오프라인 CLI는 지정한 경로에 공개 JSON만 기록한다', t => {
  const root=mkdtempSync(join(tmpdir(),'homefeed-command-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL('../homefeed-reactions.mjs',import.meta.url));
  const outfile=join(root,'test','out.json');
  execFileSync(process.execPath,[cli,'--out='+outfile,'--now='+at(0)],{cwd:root});
  const result=JSON.parse(readFileSync(outfile,'utf8'));
  assert.equal(result.generatedAt,at(0));
  assert.ok(Array.isArray(result.rows));
});
