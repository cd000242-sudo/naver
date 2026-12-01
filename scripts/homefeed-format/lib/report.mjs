// Render summary.md (Korean, tables only; no blog ids, nicknames or titles).
const HEAD = { quote: '인용구', sectionTitle: '소제목 구성 요소', styled: '본문 줄 꾸밈(굵게/크게/색)', none: '소제목 없음', single: '소제목 1개뿐' };
const ALIGN = { left: '왼쪽', center: '가운데', right: '오른쪽', justify: '양쪽', mixed: '섞임', unknown: '구분 못 함' };
const SHAPE = { default: '따옴표형(default)', quotation_line: '세로줄(line)', quotation_bubble: '말풍선(bubble)', quotation_underline: '밑줄(underline)', quotation_postit: '포스트잇(postit)', quotation_corner: '모서리(corner)', quotation_vertical: '세로선(vertical)', titleEcho: '제목 반복' };
const EMP = { bold: '굵게', color: '색', highlight: '형광펜', none: '없음' };
const LAYOUT = { none: '사진 없음', single: '낱장', group: '묶음', mixed: '낱장+묶음' };

const mapLabel = (m, k) => (m[k] ? m[k] : k.includes('+') ? k.split('+').map((x) => mapLabel(m, x)).join('+') : k);
const FS = { default: '미지정(에디터 기본)' };
const FF = { default: '미지정(에디터 기본)', nanumgothic: '나눔고딕', nanumbarungothic: '나눔바른고딕', nanumsquare: '나눔스퀘어', nanummaruburi: '나눔마루부리', system: '시스템 글꼴' };
const fmt = (v) => (v === null || v === undefined ? '-' : v);
const cell = (e, w) => (e ? `${e.n ?? e.posts} (${w && e.weightedPct !== undefined ? `${e.pct}% / 가중 ${e.weightedPct}%` : `${e.pct ?? e.postPct}%`})` : '-');

function comboLabel(k) {
  const [h, a, e] = k.split(' | ');
  const [hm, shape] = h.split(':');
  const head = hm === 'quote' && shape ? `인용구-${mapLabel(SHAPE, shape)}` : mapLabel(HEAD, hm);
  return `${head} × ${mapLabel(ALIGN, a)} × ${e.split('+').map((x) => mapLabel(EMP, x)).join('+')}`;
}

function table(head, rows) {
  return [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

function multi(cols, pick, labels, { top = 12, weighted = false } = {}) {
  const keys = new Set();
  cols.forEach((c) => Object.keys(pick(c.g) || {}).forEach((k) => keys.add(k)));
  const rank = [...keys].sort((a, b) => ((pick(cols[0].g) || {})[b]?.n ?? (pick(cols[0].g) || {})[b]?.posts ?? 0) - ((pick(cols[0].g) || {})[a]?.n ?? (pick(cols[0].g) || {})[a]?.posts ?? 0));
  const rows = rank.slice(0, top).map((k) => [labels ? mapLabel(labels, k) : k, ...cols.map((c) => cell((pick(c.g) || {})[k], weighted && c.w))]);
  return table(['항목', ...cols.map((c) => c.name)], rows);
}

const range = (r) => (r ? `${r.from.slice(0, 16).replace('T', ' ')} ~ ${r.to.slice(0, 16).replace('T', ' ')} (UTC)` : '-');
const med = (s) => (s && s.median !== null ? s.median : '-');

export function writeSummary(res) {
  const { meta, groups: g, byCategory } = res;
  const cols = [
    { name: `최근 ${meta.short}일 (n=${meta.n.short})`, g: g.short, w: true },
    { name: `최근 ${meta.days}일 (n=${meta.n.recent})`, g: g.recent, w: true },
    { name: `7일 중 홈판 블로그(n=${meta.n.homefeedBlogOnly})`, g: g.homefeedBlogOnly },
    { name: `참고: ${meta.days + 1}일 이전 (n=${meta.n.older})`, g: g.older },
  ];
  const L = [];
  L.push(`# 홈판 글 서식 측정 요약 (실행 ${meta.runAt.slice(0, 16).replace('T', ' ')} UTC)`, '');
  L.push('## 표본 범위', '');
  L.push(table(['묶음', '편수', '글 작성 시각 범위'], [
    [`최근 ${meta.short}일`, meta.n.short, range(meta.ranges.short)],
    [`최근 ${meta.days}일`, meta.n.recent, range(meta.ranges.recent)],
    [`7일 중 홈판 블로그(최근 홈판 상위 기록이 있는 블로그의 글)`, meta.n.homefeedBlogOnly, '최근 7일 묶음의 부분집합'],
    [`참고: ${meta.days + 1}일 이전(집계 본문과 분리)`, meta.n.older, range(meta.ranges.older)],
  ]), '');
  L.push(`- 후보 글 ${meta.pool.jsonPosts}편 중 최근 ${meta.days}일 ${meta.pool.recent}편(최근 ${meta.short}일 ${meta.pool.recentShort}편), 그 밖 ${meta.pool.older}편. 날짜는 관측 기록(ledger)의 작성 시각을 우선, 없으면 JSON 값.`);
  L.push(`- 받기 결과(최근 묶음): ${JSON.stringify(meta.status.recent)} / 참고 묶음: ${JSON.stringify(meta.status.older)}`);
  L.push('- 오래된 글 자료는 최근 집계에서 뺐다(참고 열만 따로).', '');
  const sec = (title, body) => L.push(`## ${title}`, '', body, '');
  sec('1. 소제목 방식 (글당 가장 많이 쓴 방식, 2개 이상일 때만 방식으로 인정)', multi(cols, (x) => x.headingMethod, HEAD, { weighted: true }));
  sec('1-b. 소제목 보조 지표', table(['항목', ...cols.map((c) => c.name)], [
    ['소제목(인용구+구성요소+꾸민 줄) 개수 중앙값', ...cols.map((c) => med(c.g.headingTotal))],
    ['두 가지 이상 방식을 각각 2개 넘게 섞은 글 %', ...cols.map((c) => fmt(c.g.headingMixedPct))],
    ['소제목 쪽 가운데 정렬 비율 중앙값', ...cols.map((c) => fmt(c.g.headingCenterRatioMedian))],
    ['꾸민 줄 종류별 글 수(굵게/크게/색/형광)', ...cols.map((c) => Object.entries(c.g.styledKinds || {}).map(([k, v]) => `${k}:${v.posts}`).join(' ') || '-')],
  ]));
  sec('2-a. 인용구를 소제목으로 쓴 글의 인용구 모양', multi(cols, (x) => x.headingQuoteShape, SHAPE));
  sec('2-b. 글 한 편에서 한 번이라도 쓴 인용구 모양(글 비율, 소제목 아닌 용도 포함)', multi(cols, (x) => x.quoteShapesAny, SHAPE));
  sec('3. 본문 정렬(문단 80% 이상이 같으면 그 정렬, 아니면 섞임)', multi(cols, (x) => x.align, ALIGN, { weighted: true }));
  sec('4-a. 강조 방식(굵게/색/형광펜 중 글당 3구절 이상 쓴 것)', multi(cols, (x) => x.emphasis, EMP, { weighted: true }));
  const mrows = (key, name) => [name, ...cols.map((c) => `${med(c.g.emphasisPhrases?.[key])} / ${fmt(c.g.emphasisAnyPct?.[key])}%`)];
  sec('4-b. 강조 구절 수 중앙값 / 1구절 이상 쓴 글 비율', table(['종류', ...cols.map((c) => c.name)], [mrows('bold', '굵게'), mrows('color', '색 글씨'), mrows('highlight', '형광펜(배경색)')]));
  const colorRows = (k) => cols.map((c) => (c.g[k] || []).map((x) => `${x.color}(${x.phrases})`).join(' '));
  sec('4-c. 색 글씨 · 배경색 상위 5 (구절 수)', table(['종류', ...cols.map((c) => c.name)], [['글씨색', ...colorRows('topColors')], ['배경색', ...colorRows('topHighlights')]]));
  sec('5. 글꼴과 기본 글자 크기(본문 글자 수 기준 최빈값)', multi(cols, (x) => x.baseFontSize, FS, { top: 6 }) + '\n\n' + multi(cols, (x) => x.baseFont, FF, { top: 6 }));
  const num = (f) => cols.map((c) => fmt(f(c.g)));
  sec('6. 사진 · 캡션 · 출처', [
    multi(cols, (x) => x.imageLayout, LAYOUT, { top: 5 }), '',
    table(['항목', ...cols.map((c) => c.name)], [
      ['사진 수 중앙값(p25~p75)', ...cols.map((c) => `${med(c.g.photos)} (${fmt(c.g.photos?.p25)}~${fmt(c.g.photos?.p75)})`)],
      ['캡션 있는 글 %', ...num((x) => x.captionPostPct)], ['사진 중 캡션 붙은 비율 %', ...num((x) => x.captionPhotoPct)],
      ['출처 문구: 캡션 안 %', ...num((x) => x.sourcePostPct?.inCaption)], ['출처 문구: 짧은 줄 %', ...num((x) => x.sourcePostPct?.shortLine)], ['출처 문구: 본문 어디든 %', ...num((x) => x.sourcePostPct?.anywhere)],
    ])].join('\n'));
  sec('7. 분량', table(['항목(중앙값)', ...cols.map((c) => c.name)], [
    ['본문 글자 수(공백 포함, 소제목 제외)', ...cols.map((c) => med(c.g.text?.chars))], ['문단 수', ...cols.map((c) => med(c.g.text?.paragraphs))],
    ['문단당 평균 글자', ...cols.map((c) => med(c.g.text?.avgParaChars))], ['30자 이하 짧은 문단 비율', ...cols.map((c) => med(c.g.text?.shortParaRatio))],
    ['빈 줄 비율(전체 문단 중)', ...cols.map((c) => med(c.g.text?.blankParaRatio))], ['본문 해시태그 수', ...cols.map((c) => med(c.g.hashtagsInBody))],
    ['글 끝이 질문인 글 %', ...num((x) => x.endsQuestionPct)],
  ]));
  const ex = (k, name) => [name, ...num((x) => x.extras?.[k])];
  sec('8. 그 밖의 구성 요소(1개 이상 쓴 글 %)', table(['요소', ...cols.map((c) => c.name)], [ex('dividerPostPct', '구분선'), ex('stickerPostPct', '스티커'), ex('tablePostPct', '표'), ex('placePostPct', '장소(지도)'), ex('videoPostPct', '동영상·외부 임베드'), ex('linkCardPostPct', '링크 카드')]) + '\n\n구분선 모양: ' + cols.map((c) => `${c.name} ${Object.entries(c.g.dividerShapes || {}).slice(0, 4).map(([k, v]) => `${k}(${v.posts})`).join(' ') || '-'}`).join(' / '));
  const comboCols = cols.slice(0, 2);
  sec('9-a. 가장 많이 쓰는 조합 상위 5 (소제목 방식 × 정렬 × 강조)', comboCols.map((c) => `**${c.name}**\n\n` + table(['조합', '편수', '비율', '분야 가중 비율'], Object.entries(c.g.combos || {}).slice(0, 5).map(([k, v]) => [comboLabel(k), v.n, `${v.pct}%`, `${fmt(v.weightedPct)}%`]))).join('\n\n'));
  sec('9-b. 같은 조합, 인용구 모양까지 나눈 상위 5', comboCols.map((c) => `**${c.name}**\n\n` + table(['조합', '편수', '비율'], Object.entries(c.g.combosFine || {}).slice(0, 5).map(([k, v]) => [comboLabel(k), v.n, `${v.pct}%`]))).join('\n\n'));
  const top1 = (d) => { const e = Object.entries(d || {})[0]; return e ? `${e[0]} ${e[1].pct}%` : '-'; };
  sec(`10. 분야별 (최근 ${meta.days}일 묶음, 분야당 편수가 적어 참고용)`, table(['분야', 'n', '소제목 1위', '정렬 1위', '강조 1위', '사진 중앙값', '글자 수 중앙값', '캡션 글 %', '질문 끝 %'],
    Object.entries(byCategory).map(([c, a]) => [c, a.n, `${mapLabel(HEAD, Object.keys(a.headingMethod)[0])} ${top1(a.headingMethod).split(' ').pop()}`, `${mapLabel(ALIGN, Object.keys(a.align)[0])} ${top1(a.align).split(' ').pop()}`, `${Object.keys(a.emphasis)[0].split('+').map((x) => mapLabel(EMP, x)).join('+')} ${top1(a.emphasis).split(' ').pop()}`, med(a.photos), med(a.text?.chars), fmt(a.captionPostPct), fmt(a.endsQuestionPct)])));
  const same = (k) => Object.keys(g.short[k] || {})[0] === Object.keys(g.recent[k] || {})[0];
  sec('11. 3일 묶음과 7일 묶음 비교', [
    `- 소제목 방식 1위: 3일 ${mapLabel(HEAD, Object.keys(g.short.headingMethod || {})[0])} / 7일 ${mapLabel(HEAD, Object.keys(g.recent.headingMethod || {})[0])} → ${same('headingMethod') ? '같음' : '다름'}`,
    `- 조합 1위: 3일 ${comboLabel(Object.keys(g.short.combos || {})[0] || 'x | x | x')} / 7일 ${comboLabel(Object.keys(g.recent.combos || {})[0] || 'x | x | x')} → ${Object.keys(g.short.combos || {})[0] === Object.keys(g.recent.combos || {})[0] ? '같음' : '다름'}`,
  ].join('\n'));
  sec('12. 판정 규칙', [
    '- **인용구 소제목**: 인용구 구성 요소의 글이 공백 포함 40자 이하이고, 바로 뒤에 본문(글·사진·표·동영상·지도)이 이어지면 소제목. 링크 카드나 다른 소제목이 뒤따르는 인용구(예: "함께 보면 좋은 글"), 글 맨 앞에서 제목을 되풀이한 인용구는 뺀다. 40자 넘는 인용구(목차 상자, 제목+상세 카드)는 소제목으로 안 친다.',
    '- **소제목 구성 요소**: 글 안의 se-sectionTitle 구성 요소(글이 있는 것).',
    '- **본문 줄 꾸밈**: 본문 문단 한 줄이 40자 이하·앞이 빈 줄이거나 구성 요소 첫 줄·마침표로 안 끝남·글 맨 끝 줄 아님, 글자의 80% 이상이 굵거나(크기가 본문보다 크거나, 본문색과 다른 유채색이거나, 배경색) 이고 바로 뒤 문단이 같은 꾸밈의 연속이 아닌 것.',
    '- **글당 소제목 방식**: 위 세 가지 개수를 세어 가장 많은 것. 합계 0=없음, 1=1개뿐. 동률이면 인용구 > 구성 요소 > 꾸민 줄.',
    '- **강조 방식**: 본문(소제목 줄 제외)에서 굵게(b·strong) / 색(채도 있는 글씨색, 본문 최빈색과 다름) / 형광펜(흰색 아닌 배경색)을 각각 3구절 이상 쓴 것을 합쳐 표기. 해당 없으면 없음.',
    '- **정렬**: 소제목 줄을 뺀 비어 있지 않은 본문 문단 중 80% 이상이 같은 정렬이면 그 정렬, 아니면 섞임. 정렬 값이 비어 있으면 왼쪽(에디터 기본).',
    '- **사진**: 이미지 계열 구성 요소 안의 img 수. 한 구성 요소에 2장 이상이거나 imageStrip/imageGroup/collage/slide 계열이면 묶음. 캡션은 se-caption 안의 글(자리표시 문구 제외). 출처는 캡션 안 / 50자 이하 본문 줄 / 본문 어디든 세 가지로 따로 센다.',
    '- **한 줄짜리 짧은 문단**: 30자 이하. 글자 수는 보이지 않는 글자를 뺀 공백 포함 글자 수, 소제목 줄 제외.',
    '- 기본 글자 크기가 "미지정"은 에디터 기본값을 쓴 것(수치로 환산하지 않고 따로 센다).',
  ].join('\n'));
  sec('13. 한계', [
    '- 후보 글이 글 하나하나 "홈판에 실제로 노출됐다"는 기록은 없다. 표본은 홈판 상위 블로그를 훑는 벤치마크 수집에 잡힌 글이고, "7일 중 홈판 블로그" 열은 그 블로그가 최근 홈판 상위 기록이 있는 글만 추린 부분집합이다.',
    '- 분야별 균등 배분 표본이라 "전체" 비율은 분야를 고르게 섞은 값이다. "가중" 값은 후보 글 분야 비중으로 다시 맞춘 값이다. 분야당 약 37편이라 분야별 표는 참고용.',
    '- 해시태그는 본문 안 #글자만 센다. 태그 목록은 정적 HTML 에 없어(스크립트로 불러옴) 측정하지 못했다.',
    '- 제목 줄, 이미지 속 글씨(이미지 소제목), 블로그 스킨·댓글·공감은 보지 않는다. 이미지로 만든 소제목은 구분 못 함 → 소제목 없음/1개뿐에 섞일 수 있다.',
    '- 이 표는 얼마나 쓰이는지만 보여 준다. 어떤 서식이 노출에 좋다는 뜻이 아니다.',
  ].join('\n'));
  sec('14. 다시 돌리는 법', [
    '```',
    'node scripts/homefeed-format/measure.mjs --days=7',
    '```',
    '- 옵션: `--short=3`(짧은 묶음 일수) `--max=300`(표본 편수) `--ref=60`(8일 이전 참고 편수, 0이면 생략) `--fetch-min=24`(받기 시간 상한, 분) `--no-fetch`(받아 둔 자료로 집계만) `--now=ISO`(기준 시각) `--seed=20261201`.',
    '- 받은 글은 `html\\` 에 gzip 으로 저장되어 다시 받지 않는다(하루 약 25~30MB 늘어남, 필요 없으면 오래된 파일 삭제). 처음 받을 때는 한 번에 한 편씩 1~2초 간격이라 360편에 약 12분.',
    '- 자료는 읽기만 한다: `spa/public/data/homefeed-benchmarks.json`, `data/homefeed-ledger/*.jsonl`(저장소 파일은 건드리지 않음).',
    '- 결과: `result.json`(글별 값+집계), `summary.md`, `sample.json`(표본 목록), `fetch-log.jsonl`.',
  ].join('\n'));
  return L.join('\n');
}
