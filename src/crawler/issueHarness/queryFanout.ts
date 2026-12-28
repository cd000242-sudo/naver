// src/crawler/issueHarness/queryFanout.ts
// AI body analysis → per-heading query fanout (Korean/English/fandom/event).
// 호출은 글당 1회. 벤더는 사용자가 고른 글생성 엔진을 따라간다(textRoute.ts) —
// 에이전트면 구독 CLI(추가 과금 0). 호출자가 없으면 휴리스틱으로 내려가므로
// 키가 없어도 수집은 돈다 (영문/팬덤 검색어만 빠진다).

import type { HeadingQuerySet, IssueHeadingInput, IssueQueryPlan,
  IssueSubjectType,
} from './types.js';
import type { IssuePlanCaller } from './textRoute.js';
import { buildAnalysisBlocks } from './analysisInput.js';
import { shortenIssueQuery } from './queryLength.js';
import { STORY_QUERY_PLAN_RULE, storyQueryField } from './storyQuery.js';
import { namedWithCohort, requestedCohort } from './programCohort.js';
import { parseEditorialRoles, requiredEditorialRoles } from './editorialRoles.js';
import { SCENE_NEED_PLAN_RULE, sceneNeedField, writerSceneRule } from './sceneNeed.js';
import { OFFICIAL_PAGES_PLAN_RULE, officialPageFields } from './officialPages.js';
import { anchorSectionQuery, ENTITY_SUBJECT_PLAN_RULE, ENTITY_SUBJECT_TYPE, SECTION_SUBJECT_PLAN_RULE, sectionSubjectField } from './entitySubject.js';

const LOG = '[IssueQueryFanout]';

/**
 * [2026-08-18] 이미지 관리탭이 만드는 메타 소제목 — 글의 내용이 아니라 "자리"를 뜻한다.
 * 실측: "🖼️ 썸네일"이 검색어에 섞여 "블랙핑크 썸네일"로 나가면서 아이언맨 코스프레
 * 기념사진(블로그 썸네일 이미지)이 대표 자리에 배치됐다.
 */
const META_HEADING_WORDS = ['썸네일', '마무리', '서론', '도입부', '대표이미지', '대표 이미지'];

export function isMetaHeading(title: string): boolean {
  const t = String(title || '');
  return META_HEADING_WORDS.some((w) => t.includes(w));
}

/** 검색어에서 메타 단어를 제거한다 (AI가 소제목 문구를 그대로 넣은 경우 방어). */
export function stripMetaWords(query: string): string {
  let out = String(query || '');
  for (const w of META_HEADING_WORDS) out = out.split(w).join(' ');
  return out.replace(/[🖼️📝✍️🎬📌]/gu, '').replace(/\s+/g, ' ').trim();
}

const HOOK_STOPWORDS = new Set([
  '소식', '이유', '진짜', '정말', '놀란', '충격', '화제', '근황', '공개',
  '숨겨진', '그것', '이것', '모두', '드디어', '결국', '과연', '바로',
  '대박', '최초', '단독', '이', '가', '은', '는', '을', '를', '에', '도',
  '와', '과', '의', '로', '까지', '부터', '했다', '합니다',
]);

/** Strip hook words/particles and keep the leading core tokens. */
export function generalizeIssueQuery(text: string, maxTokens = 4): string {
  if (!text) return '';
  const tokens = text
    .replace(/[?!.…,"'()[\]{}·•~-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !HOOK_STOPWORDS.has(t));
  return tokens.slice(0, maxTokens).join(' ').trim();
}

/** Heuristic plan used when Gemini is unavailable or fails. */
export function buildFallbackQueryPlan(
  title: string,
  headings: IssueHeadingInput[],
): IssueQueryPlan {
  const subject = generalizeIssueQuery(title, 2) || title.split(' ')[0] || '';
  const querySets: HeadingQuerySet[] = headings.map((h) => {
    // 주체를 앞에 두고 소제목 핵심어를 뒤에 붙인다 (주체 앵커 유지).
    // 메타 소제목(썸네일/마무리)은 주체만으로 검색 — 소제목 문구는 내용이 아니다.
    const base = isMetaHeading(h.title)
      ? subject
      : (generalizeIssueQuery(`${subject} ${stripMetaWords(h.title)}`, 4) || subject);
    return {
      heading: h.title,
      koreanQuery: base,
      englishQuery: '',
      // "직찍" finds fan photos of a person. A subject with digits or Latin letters ("덴자 N8") is a product or model
      // name, where it only brought unrelated results (2026-11-13 live run) — ask for plain photos instead.
      fandomQuery: subject ? `${subject} ${/^[가-힣\s]+$/.test(subject) ? '직찍' : '사진'}` : '',
      eventQuery: '',
      broaderQuery: subject,
      recommendedImages: 1,
    };
  });
  return {
    mainSubject: subject,
    romanizedSubject: '',
    contextSummary: '',
    programName: '',
    querySets,
    aiGenerated: false,
  };
}

/** Title + intro + every heading with its paragraph (+ the whole body when headings carry none), budgeted. */
export function buildFanoutPrompt(title: string, headings: IssueHeadingInput[], intro?: string, articleBody?: string): string {
  const { introBlock, sectionsBlock: sections, articleBlock } = buildAnalysisBlocks({ headings, intro, articleBody });

  return `당신은 연예/스포츠/이슈 이미지 검색 전문가입니다. 글 전체를 읽고 "무슨 사건인지" 먼저 파악한 뒤, 그 사건에 맞는 이미지 검색어를 만드세요.

# 글 제목
${title}
${introBlock ? `\n# 서론(사건 맥락)\n${introBlock}\n` : ''}
# 소제목별 본문
${sections}
${articleBlock ? `\n# 본문 전체(발췌)\n${articleBlock}\n` : ''}
# 1단계: 사건 파악 (가장 중요)
- mainSubject: 핵심 인물/팀 한글명 (동명이인은 본문 문맥으로 구분)
  이름 하나만 씁니다. 인물이면 소속 그룹·팀·직함을 앞에 붙이지 않습니다
  (✗ "소녀시대 태연", "배우 한다감" → ○ "태연", "한다감"). 방송 영상 제목에는 이름만 나옵니다.
- romanizedSubject: 그 로마자 표기
- programName: 사건의 무대가 된 방송 프로그램·행사 고유명사. 본문에 있으면 반드시 정확히
  (예: "미운 우리 새끼", "나 혼자 산다", "골든디스크"). 없으면 빈 문자열
- contextSummary: 무슨 일인지 1~2문장으로. 반드시 본문에 나온 구체 사실만
  (예: "배우 한다감이 시험관 시술로 임신에 성공했고, 미운 우리 새끼 방송에서 남편이
  눈물을 보인 장면이 화제가 됐다")
${STORY_QUERY_PLAN_RULE}
- subjectType: 주체가 누구인가. "celebrity"(연예인·아이돌·방송인·운동선수 등 얼굴이 알려진 공인),
  "public-figure"(정치인·기업인 등 공적 인물), "private"(사건 당사자·일반인 — 얼굴이 공개적으로
  알려지지 않음). 직업 소개가 생략돼도 공항패션·출국룩 등 공개 일정과 소속·활동 맥락에서 연예인임이 분명하면 celebrity다. 일반인 사건, 동명이인, 신원이 불분명한 경우는 private다. 이름만 보고 연예인으로 추정하지 않는다.
${ENTITY_SUBJECT_PLAN_RULE}
${OFFICIAL_PAGES_PLAN_RULE}

# 2단계: 소제목별 검색어 (사건 맥락 기준)
검색어보다 먼저 각 문단에서 사진이 할 역할을 판단하세요.
- preferredRoles: 선호 역할 배열. portrait(인물), group(단체), primary-material(원문), daily-life(일상), recording(녹음), performance(무대)만 사용.
- requiredRoles: 본문이 직접 다루는 편지·공식 원문 또는 명시적인 완전체·단체 사진처럼 필수일 때만 primary-material/group을 지정.
  일반 감정·근황·음악 활동은 필수 역할 없음([]). 선호 역할을 필수로 복사하지 마세요.
- focusedQuery: 필수 자료가 없을 때 한 번 더 찾을 짧은 검색어. 주체를 포함해 다섯 낱말 이내, 필요한 원문/단체 역할에 집중.
  최근 자료는 원문·공식 발표·본인 SNS 등 본문에 맞는 출처 단서를 사용한다. 날짜 정렬 뉴스 API로 최근 보도를 추적하되,
  검색어에 현재 연도를 임의로 붙이거나 게시일 없는 사진을 최신으로 단정하지 않는다. 과거 회고에는 해당 활동 자료를 찾는다.
- 대표 인물: 주인공 얼굴과 표정이 잘 보이는 사진. 본인 셀카·인물 사진도 가능.
- 단체 프로모션: 완전체·팀 활동 문단에는 함께 나온 멤버와 관련 프로모션 사진.
- 원문 자료: 편지·발표를 다루면 해당 원문 또는 본인 사진과 원문이 함께 있는 자료.
- 일상·감정: 휴식·마음·근황 문단에는 직접 현장을 우선하고, 없으면 차분한 본인 일상 사진도 맥락 후보.
- 활동·녹음: 음악 활동 문단에는 녹음실·연습·활동 사진을 우선.
- 회고 사진: 일정 미확정·활동 회고에는 과거 무대 사진을 맥락 후보로 찾되 새 일정의 증거로 해석하지 않음.
같은 인물 직찍 검색어를 모든 문단에 복제하지 마세요. 문단마다 역할이 달라지도록 검색어를 나누세요.
직접 자료를 우선하고 관련 맥락 사진은 대안으로 찾되, 인물만 같고 문맥이 어긋나는 사진은 피하세요.
본문이나 확인된 출처에 없는 촬영 날짜·최신 여부·새 일정·공식 출처를 추정하지 마세요.
사진 검색은 사실 확인이 아닙니다. 셀카를 캠핑 현장 증거로, 과거 무대를 새 공연 확정 근거로 취급하지 마세요.
⚠️ 소제목 문구를 그대로 검색어로 쓰지 마세요. 소제목은 후킹용 표현이라 시각적 주체가
없습니다 (예: "44세부터 46세 겨울까지" → 이대로 검색하면 엉뚱한 사진이 나옴).
반드시 mainSubject + (사진 역할에 맞는 자료·활동 핵심어 또는 관련 programName)로 조합하세요.
⚠️ "🖼️ 썸네일", "📝 마무리" 같은 소제목은 글의 내용이 아니라 이미지 자리 이름입니다.
그 단어는 검색어에 절대 넣지 말고, 글 대표 사진(주체+사건)을 찾는 검색어를 만드세요.
⚠️ 검색어는 사람이 검색창에 치는 길이로: mainSubject 를 포함해 다섯 낱말 이내. 낱말이 늘수록 결과가 줄어듭니다.
mainSubject 뒤에는 그 소제목에서 가장 눈에 보이는 핵심어 한두 개만 붙이세요(주체의 낱말을 되풀이하지 않음).

- koreanQuery: mainSubject + 문단을 직접 설명하는 자료·활동 핵심어. 대표 용도는 인물 사진 검색어.
- englishQuery: 로마자 인물명 + 영문 이슈어 (해외 소스용, 없으면 빈 문자열)
- fandomQuery: koreanQuery의 직접 자료가 부족할 때 쓸 관련 맥락 사진 검색어. 같은 검색어를 되풀이하지 말고
  본문에 맞는 일상·그룹·과거 활동 등으로 변형하세요. 일반 직찍을 모든 문단에 복제하지 마세요.
  subjectType 이 private 면 빈 문자열 — 일반인 이름으로 직찍을 찾으면 동명이인 연예인이 나온다.
- eventQuery: 해당 문단에 관련된 실제 영상·행사 검색어. 본문에 근거가 없으면 빈 문자열.
- imageCount: 이 소제목에 필요한 이미지 수 (기본 1). 본문이 여러 장면·단계·비교를
  다뤄 1장으로 부족할 때만 2~3. 확신 없으면 1.
${SCENE_NEED_PLAN_RULE}${writerSceneRule([intro, ...headings.map((h) => h.body)])}
${SECTION_SUBJECT_PLAN_RULE}

# 응답 형식 (JSON만 출력, 설명 금지)
{
  "mainSubject": "...",
  "romanizedSubject": "...",
  "programName": "...",
  "contextSummary": "...",
  "storyQuery": "...",
  "subjectType": "celebrity|public-figure|private|${ENTITY_SUBJECT_TYPE}",
  "officialPages": [],
  "officialQueries": [],
  "sets": [
    {"index": 1, "koreanQuery": "...", "englishQuery": "...", "fandomQuery": "...", "eventQuery": "...", "imageCount": 1, "sceneNeed": "...", "sectionSubject": "", "preferredRoles": ["portrait"], "requiredRoles": [], "focusedQuery": "..."}
  ]
}`;
}

/**
 * Build the per-heading query plan.
 * 고른 엔진으로 1회 호출. 실패하면 언제나 휴리스틱으로 내려간다(수집은 멈추지 않는다).
 */
export async function buildIssueQueryPlan(
  title: string,
  headings: IssueHeadingInput[],
  planCaller?: IssuePlanCaller,
  intro?: string,
  articleBody?: string,
  topic: string = title,
): Promise<IssueQueryPlan> {
  const fallback = buildFallbackQueryPlan(title, headings);
  if (!planCaller) {
    console.log(`${LOG} 고른 엔진으로 플랜을 만들 수 없음 → 휴리스틱 플랜 사용(무료)`);
    return { ...fallback, fallbackReason: '고른 글생성 엔진을 쓸 수 없음' };
  }

  try {
    const text = String(await planCaller(buildFanoutPrompt(title, headings, intro, articleBody)) || '').trim();

    const cleaned = text.replace(/```(?:json)?/gi, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('JSON 응답 없음');
    const parsed = JSON.parse(jsonMatch[0]) as {
      mainSubject?: string;
      romanizedSubject?: string;
      programName?: string;
      contextSummary?: string;
      storyQuery?: unknown;
      subjectType?: string;
      sets?: Array<{ index: number; koreanQuery?: string; englishQuery?: string; fandomQuery?: string; eventQuery?: string; imageCount?: number; preferredRoles?: unknown; requiredRoles?: unknown; focusedQuery?: unknown }>;
    };

    const subject = String(parsed.mainSubject || '').trim() || fallback.mainSubject;
    const programName = String(parsed.programName || '').trim();
    const reported = String(parsed.subjectType || '').trim().toLowerCase();
    // A fashion headline often omits the occupation. Correct a contradictory
    // private label only with explicit, subject-specific evidence in the article.
    const context = [title,intro,articleBody,...headings.map(h=>h.body)].join(' ');
    const performer = /^[가-힣]{2,6}$/.test(subject) &&
      new RegExp('(?:^|\\s)(?:가수|배우|아이돌|모델|방송인|걸그룹 [가-힣A-Za-z0-9]+|그룹 [가-힣A-Za-z0-9]+)\\s+'+subject+'(?=[이가은는의와을를, .]|$)').test(context);
    const publicLook = /공항\s*(?:패션|룩)|출국룩|출근룩/.test(title) && title.includes(subject)
      && !/일반인|동명이인|사칭|피해자|사생활|사건 당사자/.test(context);
    const subjectTypeRaw = reported==='private' && publicLook && performer ? 'celebrity' : reported;
    const subjectType: IssueSubjectType = (['celebrity', 'public-figure', 'private', ENTITY_SUBJECT_TYPE] as const).includes(subjectTypeRaw as any)
      ? (subjectTypeRaw as IssueSubjectType)
      : 'unknown';
    // 일반인(private)은 직찍 검색을 끈다 — 이름만 같은 연예인·치어리더가 온다(양수진 실측).
    const allowFandom = subjectType !== 'private';
    // [2026-12-28] "영숙" alone found the 영숙 of other seasons: the season goes into every query of such a topic.
    const cohort = requestedCohort(topic);
    const searchName = cohort && namedWithCohort(subject, topic) !== subject ? `${cohort}기 ${subject}` : subject;
    const querySets: HeadingQuerySet[] = headings.map((h, i) => {
      const match = (parsed.sets || []).find((s) => s.index === i + 1);
      const fb = fallback.querySets[i];
      const countRaw = Number(match?.imageCount);
      // [2026-08-17] 주체 앵커 강제 — 라이브 실측: "44세부터 46세 겨울까지" 같은
      // 후킹형 소제목에서 주체(인물명) 없는 쿼리가 나가 고양이·패션화보가 수집됐다.
      // 한글/직찍/행사 쿼리는 반드시 주체를 포함시킨다 (영문은 로마자 주체가 따로 있음).
      // [2026-12-02] ...and cut to five words (queryLength.ts): the anchor used to put the whole subject in front of
      // seven model keywords, and a ten-word query finds almost nothing.
      // [2026-12-17] Entity subject only: a heading about another place / body is searched by that name; none given → the main subject, as before.
      const section = sectionSubjectField(match, subject, isMetaHeading(h.title) || subjectType !== ENTITY_SUBJECT_TYPE);
      const anchor = (q: string): string => {
        const query = stripMetaWords(q);
        if (!query) return '';
        return section.sectionSubject ? anchorSectionQuery(query, section.sectionSubject, subject) : shortenIssueQuery(query, searchName);
      };
      // Preserve a meaningful model cover query (for example "가인 셀카"); strip slot
      // labels and keep the same subject/length guards as every other query.
      const meta = isMetaHeading(h.title);
      const metaKorean = [searchName, programName].filter(Boolean).join(' ').trim() || subject;
      const rawKorean = stripMetaWords(String(match?.koreanQuery || '').trim());
      // Preserve the existing exact subject + program-name exception so a proper title is not cut in half.
      const modelKorean = meta && rawKorean === metaKorean ? metaKorean : anchor(rawKorean);
      return {
        heading: h.title,
        koreanQuery: modelKorean || (meta ? metaKorean : anchor(fb.koreanQuery)),
        englishQuery: String(match?.englishQuery || '').trim(),
        fandomQuery: anchor(allowFandom ? (String(match?.fandomQuery || '').trim() || fb.fandomQuery) : ''),
        eventQuery: anchor(String(match?.eventQuery || '').trim()),
        broaderQuery: namedWithCohort(subject, topic),
        // 기본 1장 — AI가 명시적으로 2~3을 권한 경우만 반영 (범위 밖은 1로 클램프)
        recommendedImages: Number.isInteger(countRaw) && countRaw >= 1 && countRaw <= 3 ? countRaw : 1,
        preferredRoles: parseEditorialRoles(match?.preferredRoles),
        requiredRoles: requiredEditorialRoles(match?.requiredRoles, h.body),
        focusedQuery: typeof match?.focusedQuery === 'string' ? anchor(match.focusedQuery) || undefined : undefined,
        ...sceneNeedField(match, meta), // [2026-12-16] the scene this paragraph needs; left out when the model gave none
        ...section,
      };
    });

    const contextSummary = String(parsed.contextSummary || '').trim();
    console.log(
      `${LOG} ✅ AI 쿼리 팬아웃 완료: ${querySets.length}개 소제목 (주체: ${subject}${programName ? `, 프로그램: ${programName}` : ''}, 유형: ${subjectType})`,
    );
    if (contextSummary) console.log(`${LOG} 📖 사건 맥락: ${contextSummary.slice(0, 120)}`);
    return {
      mainSubject: subject,
      romanizedSubject: String(parsed.romanizedSubject || '').trim(),
      contextSummary,
      programName,
      subjectType,
      querySets,
      aiGenerated: true,
      ...storyQueryField(parsed),
      ...officialPageFields(parsed, subjectType === ENTITY_SUBJECT_TYPE),
    };
  } catch (error) {
    const reason = (error as Error)?.message || String(error);
    console.warn(`${LOG} ⚠️ AI 팬아웃 실패, 휴리스틱 폴백: ${reason}`);
    return { ...fallback, fallbackReason: reason };
  }
}
