// 검색량이 높아도 인물 사전/사이트 이동은 급상승 사건·제품의 글감이 아니다.
// 중간의 '프로필'까지 막지 않아 '아이폰 프로필 사진 변경' 같은 사용법은 보존한다.
const LOOKUP_INTENT = /(?:나무\s*위키|위키백과|프로필|인스타(?:그램)?|나이|학력|고향|본명|생년월일|국적|직업|와이프|아내|남편|가족관계|혈액형|몸무게|인벤|갤러리|팬카페|\s키|\smbti)(?:\s*(?:주소|링크|바로가기))?$/iu;
const NUMBER_ONLY = /^\d+(?:년|월|일|회|화|기|부|위|시|분|초)?$/u;
// 검색 목적은 확장할 수 있지만 새 인물·작품·사건을 붙이지 않는다.
const FOLLOWUP_INTENTS = new Set([
  '가격', '비교', '후기', '리뷰', '추천', '구매', '구입', '할인', '최저가', '사용법', '방법',
  '이유', '일정', '시간', '날짜', '기간', '신청', '신청방법', '신청기간', '출시일',
  '재방송', '편성표', '다시보기', '몇부작', '방송시간', '결말', '줄거리',
  '등장인물', '인물관계도', '출연진', '원작', '촬영지', '실화', '뜻', '레시피', '만들기', '맛집', '예고편', '공략',
  '옷', '패션', '가방', '코트', '패딩', '신발', '안경', '목걸이', '팔찌', '향수', '립스틱', '협찬',
]);
// 네이버가 검색 결과 맨 위에서 바로 답해 주는 말 — 글을 눌러 볼 까닭이 없다.
const ANSWERED_BY_NAVER = /(?:재방송|편성표|다시보기|몇\s*부작|방송\s*시간|시청률|무료\s*보기|회차\s*정보)/u;
// 사람이 다치거나 숨진 일, 범죄, 정치 — 급상승이라는 까닭만으로 권하지 않는다.
const NOT_OURS = /사망|별세|자살|극단적\s*선택|유서|성폭행|성추행|불법\s*촬영|마약|살인|음란|19금|노출\s*사고|국회|대통령|영부인|여사|민주당|국민의힘|개혁신당|조국혁신당|탄핵|특검|대법|헌재|윤리위|최고위|원내대표|의원(?!면)|국무총리|한동훈|윤석열|이재명|김건희|이준석|정청래|트럼프|푸틴|김정은/u;
const GAME = '20';
const HANGUL = /[가-힣]/u;
const wordsOf = (value) => typeof value === 'string'
  ? value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [] : [];

export function isUsefulYoutubeTopic(value) {
  if (typeof value !== 'string') return false;
  const text = value.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return text.length >= 2 && !LOOKUP_INTENT.test(text);
}

export function isUsefulYoutubeLead(value) {
  return isUsefulYoutubeTopic(value) && wordsOf(value).some((word) => !NUMBER_ONLY.test(word));
}

export function isRelevantYoutubeTopic(keyword, title) {
  if (!isUsefulYoutubeLead(keyword) || typeof title !== 'string' || !title.trim()) return false;
  let evidence = wordsOf(title).join('');
  const subjects = wordsOf(keyword).filter((word) => !NUMBER_ONLY.test(word) && !FOLLOWUP_INTENTS.has(word));
  // 긴 말부터 찾고, 찾은 자리는 지운다. 그대로 두면 '크리스마스' 한 낱말이 '크리스마스 리스' 의 근거가 된다.
  return subjects.length > 0 && [...subjects].sort((a, b) => b.length - a.length).every((word) => {
    if (!evidence.includes(word)) return false;
    evidence = evidence.replace(word, ' ');
    return true;
  });
}

const compact = (value) => wordsOf(value).join('');

/** 검색 목적과 숫자를 뺀 알맹이 — '굿파트너2 촬영지' 와 '굿파트너2 등장인물' 은 같은 소재다. */
export function subjectOf(keyword) {
  return wordsOf(keyword).filter((word) => !NUMBER_ONLY.test(word) && !FOLLOWUP_INTENTS.has(word)).join('');
}

/** 채널 이름을 찾는 말은 그 채널로 가려는 말이다. '감스트 232' 처럼 채널 이름에 숫자만 붙은 것도 같다. */
function looksForChannel(keyword, channel) {
  const place = compact(channel);
  const subject = subjectOf(keyword);
  return place.length >= 2 && subject.length >= 2 && (place.includes(subject) || subject === place);
}

const hasPurpose = (keyword) => wordsOf(keyword).some((word) => FOLLOWUP_INTENTS.has(word));

/** 이 영상에서 이 말로 글을 쓸 만한가. expansions = 이 말에서 이어지는 실제 검색어. */
export function isWritableYoutubeTopic(keyword, video, expansions = []) {
  const title = video?.title;
  if (!isRelevantYoutubeTopic(keyword, title) || !HANGUL.test(title)) return false;
  if (ANSWERED_BY_NAVER.test(keyword) || NOT_OURS.test(`${keyword} ${title}`)) return false;
  if (looksForChannel(keyword, video.channel) && !hasPurpose(keyword)) return false;
  // 가장 먼저 이어지는 검색어가 '뜻'이면 사전을 찾는 말이다('여러모로 뜻').
  if (wordsOf(expansions[0] ?? '').join(' ') === [...wordsOf(keyword), '뜻'].join(' ')) return false;
  // 게임 방송 제목에는 그 안에서만 통하는 말이 많다. 무엇을 알고 싶은지가 보일 때만 싣는다.
  if (String(video.categoryId || '') === GAME) return [keyword, ...expansions].some((word) => hasPurpose(word) && !ANSWERED_BY_NAVER.test(word));
  return true;
}

export function cleanYoutubeSnapshot(snapshot) {
  return {
    ...snapshot,
    rows: (Array.isArray(snapshot?.rows) ? snapshot.rows : [])
      .filter((row) => isRelevantYoutubeTopic(row?.keyword, row?.video?.title))
      .map((row) => ({ ...row, expansions: (Array.isArray(row.expansions) ? row.expansions : [])
        .filter((keyword) => isRelevantYoutubeTopic(keyword, row.video.title)) })),
  };
}
