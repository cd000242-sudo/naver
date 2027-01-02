/**
 * Apps Script 전용. 호출자가 체험 자격과 개인 한도를 먼저 검사한다.
 * 공용 일일 사용량은 KeywordApi.js와 공유한다. 스크립트 잠금 밖에서 호출한다.
 * 로그인 정보, 입력받은 URL, 피드에 달린 URL을 외부 요청에 사용하지 않는다.
 */
function trialBlogAddress_(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  var text = raw.trim();
  if (/[\s\\\u0000-\u001f\u007f]/.test(text)) return null;
  var match = /^(?:https?:\/\/)?(?:m\.)?blog\.naver\.com\/([^?#]*)(?:\?([^#]*))?(?:#.*)?$/i.exec(text);
  if (!match) return null;
  var path = /^([a-z0-9_-]{2,50})(?:\/([1-9]\d{0,19}))?\/?$/i.exec(match[1]);
  if (path) return { id: path[1].toLowerCase(), logNo: path[2] || '' };

  // Apps Script에는 URLSearchParams가 없다. 중복 값, 인코딩된 경로, 임의 호스트는 거부한다.
  if (!/^Post(?:List|View)\.(?:naver|nhn)$/i.test(match[1])) return null;
  var query = (match[2] || '').split('&');
  var ids = query.filter(function (item) { return /^blogId=/i.test(item); });
  var logs = query.filter(function (item) { return /^logNo=/i.test(item); });
  if (ids.length !== 1 || !/^blogId=[a-z0-9_-]{2,50}$/i.test(ids[0])) return null;
  var id = ids[0].slice(7).toLowerCase();
  if (/^PostList/i.test(match[1])) return { id: id, logNo: '' };
  if (logs.length !== 1 || !/^logNo=[1-9]\d{0,19}$/i.test(logs[0])) return null;
  return { id: id, logNo: logs[0].slice(6) };
}

function trialBlogId_(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return '';
  if (/^[a-z0-9_-]{2,50}$/i.test(raw.trim())) return raw.trim().toLowerCase();
  var address = trialBlogAddress_(raw);
  return address ? address.id : '';
}

function trialBlogPostUrl_(raw, id) {
  var address = trialBlogAddress_(raw);
  if (!address || address.id !== id || !address.logNo) return '';
  return 'https://blog.naver.com/' + id + '/' + address.logNo;
}

function trialBlogQuery_(value) {
  if (typeof value !== 'string' || value.length > 200) return '';
  var keyword = value.replace(/\s+/g, ' ').trim();
  // 검색광고 힌트는 쉼표로 여러 단어를 받을 수 있어 한 번에 한 검색어만 허용한다.
  if (keyword.length > 40 || !/[가-힣a-z0-9]/i.test(keyword) ||
      /[<>,\\\/\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(keyword)) return '';
  return keyword;
}

// 한쪽 데이터가 실패해도 다른 공개 측정치는 유지한다. 오류 본문과 인증 정보는 반환하지 않는다.
function trialBlogOptional_(read) {
  try {
    return read();
  } catch (error) {
    return null;
  }
}

function trialBlogMetered_(maxFetches, read, unavailable) {
  if (typeof keywordApiDailyCounter_ !== 'function' || typeof KEYWORD_API_LIMITS === 'undefined') return unavailable;
  var counter = { fetches: 0 };
  try {
    var daily = keywordApiDailyCounter_(0, 0);
    if (!daily || !(daily.calls >= 0 && daily.calls < KEYWORD_API_LIMITS.dailyCalls) ||
        !(daily.fetches >= 0 && Number(daily.fetches) + maxFetches <= KEYWORD_API_LIMITS.urlFetchDaily)) return unavailable;
    try {
      return read(counter);
    } finally {
      if (counter.fetches > 0) keywordApiDailyCounter_(1, counter.fetches);
    }
  } catch (error) {
    return unavailable;
  }
}

function trialBlogKstDate_(ms) {
  return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
}

function trialBlogFetch_(id, feed, counter) {
  var url = feed ? 'https://rss.blog.naver.com/' + id + '.xml' : 'https://m.blog.naver.com/' + id;
  counter.fetches += 1;
  var response = UrlFetchApp.fetch(url, { method: 'get', followRedirects: false, muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) return '';
  var body = response.getContentText('UTF-8');
  return body.length <= 2000000 ? body : '';
}

function trialBlogTitle_(raw) {
  if (!raw || raw.length > 1000) return '';
  var text = raw.replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (/<[\/a-z!]/i.test(text)) return '';
  return text.slice(0, 240);
}

function trialBlogPosts_(xml, id) {
  if (!xml || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) return null;
  var root = XmlService.parse(xml).getRootElement();
  var channel = root.getName() === 'rss' && root.getChild('channel');
  if (!channel) return null;
  var items = channel.getChildren('item');
  var rows = items.slice(0, 100).map(function (item) {
    var title = trialBlogTitle_(item.getChildText('title'));
    var url = trialBlogPostUrl_(item.getChildText('link'), id);
    var ms = Date.parse(item.getChildText('pubDate') || '');
    return title && url && Number.isFinite(ms) ? { title: title, url: url, ms: ms } : null;
  }).filter(Boolean).sort(function (a, b) { return b.ms - a.ms; });
  // 잘못된 피드나 타인의 글만 들어온 경우 '0편'으로 기록하지 않는다.
  if (items.length && !rows.length) return null;
  return rows.filter(function (row, index) {
    return rows.findIndex(function (entry) { return entry.url === row.url; }) === index;
  }).slice(0, 50).map(function (row) {
    return { title: row.title, url: row.url, date: trialBlogKstDate_(row.ms) };
  });
}

// 공개 모바일 홈의 오늘 누적치 한 건만 읽는다. 같은 KST 날짜의 값은 호출자가 교체한다.
function trialBlogVisitors_(html, id) {
  function currentBlog(data) {
    return data && data.blogId === id && Number.isSafeInteger(data.dayVisitorCount) && data.dayVisitorCount >= 0;
  }
  var react = /window\.__REACT_QUERY_STATE__\s*=\s*(\{[^\r\n]*?\})[ \t]*;?[ \t]*(?:\r?\n|<\/script>)/.exec(html);
  if (react) {
    var state = trialBlogOptional_(function () { return JSON.parse(react[1]); });
    var entry = state && Array.isArray(state.queries) && state.queries.find(function (query) {
      return query && query.state && currentBlog(query.state.data);
    });
    if (entry) return [{ date: trialBlogKstDate_(Date.now()), count: entry.state.data.dayVisitorCount }];
  }
  var legacy = /window\.__INITIAL_STATE__\s*=\s*(\{[^\r\n]*?\})[ \t]*;?[ \t]*(?:\r?\n|<\/script>)/.exec(html);
  if (!legacy) return null;
  var home = JSON.parse(legacy[1]).blogHome;
  var info = home && home.blogHomeInfo;
  var data = info && Object.prototype.hasOwnProperty.call(info, id) && info[id].data;
  return currentBlog(data) ? [{ date: trialBlogKstDate_(Date.now()), count: data.dayVisitorCount }] : null;
}

function trialReadBlog_(raw) {
  var id = trialBlogId_(raw);
  var unavailable = { id: id, posts: [], visitors: [], postsAvailable: false, visitorsAvailable: false };
  if (!id || typeof UrlFetchApp === 'undefined' || typeof UrlFetchApp.fetch !== 'function') return unavailable;
  return trialBlogMetered_(2, function (counter) {
    var posts = typeof XmlService === 'undefined' ? null : trialBlogOptional_(function () {
      return trialBlogPosts_(trialBlogFetch_(id, true, counter), id);
    });
    var visitors = trialBlogOptional_(function () {
      return trialBlogVisitors_(trialBlogFetch_(id, false, counter), id);
    });
    return { id: id, posts: posts || [], visitors: visitors || [],
      postsAvailable: posts !== null, visitorsAvailable: visitors !== null };
  }, unavailable);
}

function trialBlogCredentials_(action) {
  if (typeof keywordApiCredentials_ !== 'function' || typeof keywordApiMissingCredentials_ !== 'function' ||
      typeof keywordApiNaverOpen_ !== 'function') return null;
  return trialBlogOptional_(function () {
    var credentials = keywordApiCredentials_({});
    return credentials && keywordApiMissingCredentials_(action, credentials).length === 0 ? credentials : null;
  });
}

function trialRankTitle_(item) {
  return item && typeof item.title==='string'?trialBlogTitle_(item.title.replace(/<\/?b>/gi,'')):'';
}
// Use the same query as ranking. No other author's title, link, ID or content goes into storage.
function trialRankContext_(items,id,ownIndex) {
  var cues={
    price:/가격|요금|비용|할인|금액|수수료/, comparison:/비교|차이|대비|vs\b/i,
    schedule:/일정|영업시간|기간|마감|날짜|언제|접수일/, documents:/준비물|구비서류|제출서류|서류/,
    conditions:/자격|대상|조건|제외/, route:/주차|가는길|교통편|찾아가는|출구/,
    steps:/순서|사용법|설정|하는법|방법|절차/, exceptions:/주의|오류|해결|실패|취소|환불/
  };
  var seen=new Set(),counts={},size=0,dated=0,recent=0;
  var today=Date.parse(trialBlogKstDate_(Date.now()));
  items.slice(0,10).forEach(function(item){
    var address=trialBlogAddress_(item&&item.link),title=trialRankTitle_(item).replace(/\s+/g,'');
    if(!address || !address.logNo || address.id===id || !title)return;
    var token=address.id+'/'+address.logNo;
    if(seen.has(token))return;
    seen.add(token);size++;
    Object.keys(cues).forEach(function(key){
      if(cues[key].test(title))counts[key]=(counts[key]||0)+1;
    });
    var date=String(item.postdate||'').replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
    if(!/^\d{4}-\d\d-\d\d$/.test(date))return;
    var t=Date.parse(date);
    if(t<=today && trialBlogKstDate_(t)===date){
      dated++;if(today-t<7*86400000)recent++;
    }
  });
  var ownTitle=trialRankTitle_(items[ownIndex]).slice(0,140);
  return size>=3?{comparison:{size:size,dated:dated,recent:recent,counts:counts,ownTitle:ownTitle}}:{};
}

function trialReadRank_(raw, value) {
  var id = trialBlogId_(raw);
  var keyword = trialBlogQuery_(value);
  var unavailable = { rank: null, checked: 0, available: false };
  if (!id || !keyword) return unavailable;
  var credentials = trialBlogCredentials_('keyword-rank');
  if (!credentials) return unavailable;
  return trialBlogMetered_(1, function (counter) {
    var response = keywordApiNaverOpen_('/v1/search/blog.json',
      { query: keyword, display: 20, start: 1, sort: 'sim' }, credentials, counter);
    if (!response.ok || !response.data || !Array.isArray(response.data.items)) return unavailable;
    var items = response.data.items.slice(0, 20);
    for (var i = 0; i < items.length; i += 1) {
      var url = trialBlogPostUrl_(items[i] && items[i].link, id);
      if (url) return Object.assign({ rank: i + 1, checked: items.length, url: url, available: true },
        trialRankContext_(items,id,i));
    }
    return Object.assign({ rank: null, checked: items.length, available: true },trialRankContext_(items,id,-1));
  }, unavailable);
}

function trialBlogExactCount_(raw) {
  // '< 10'은 10회라는 뜻이 아니다.
  if (typeof raw === 'string' && /^\d{1,15}$/.test(raw)) return Number(raw);
  return Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
}

function trialBlogMonthly_(keyword, credentials, counter) {
  var result = keywordApiSearchAd_(keyword, credentials, counter);
  if (!result.ok || !Array.isArray(result.list)) return null;
  var normalized = keyword.replace(/\s+/g, '').toUpperCase();
  var row = result.list.find(function (entry) {
    return entry && String(entry.relKeyword || '').replace(/\s+/g, '').toUpperCase() === normalized;
  });
  if (!row) return null;
  var pc = trialBlogExactCount_(row.monthlyPcQcCnt);
  var mobile = trialBlogExactCount_(row.monthlyMobileQcCnt);
  return pc === null || mobile === null ? null : trialBlogExactCount_(pc + mobile);
}

function trialReadKeyword_(value) {
  var keyword = trialBlogQuery_(value);
  var unavailable = { keyword: keyword, searchVolume: null, documentCount: null, manyPosts: false,
    ratio: null, available: false };
  if (!keyword || typeof keywordApiSearchAd_ !== 'function') return unavailable;
  var credentials = trialBlogCredentials_('keyword-analyze');
  if (!credentials) return unavailable;
  return trialBlogMetered_(2, function (counter) {
    var volume = trialBlogOptional_(function () { return trialBlogMonthly_(keyword, credentials, counter); });
    var blog = trialBlogOptional_(function () {
      return keywordApiNaverOpen_('/v1/search/blog.json', { query: keyword, display: 1 }, credentials, counter);
    });
    var data = blog && blog.ok && blog.data;
    var many = Boolean(data && data.totalCapped);
    var count = data && !many ? trialBlogExactCount_(data.total) : null;
    return { keyword: keyword, searchVolume: volume, documentCount: count, manyPosts: many,
      ratio: volume !== null && count > 0 ? Math.round(10 * volume / count) / 10 : null,
      available: volume !== null || count !== null || many };
  }, unavailable);
}
