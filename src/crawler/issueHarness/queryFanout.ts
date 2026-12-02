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
- romanizedSubject: 그 로마자 표기
- programName: 사건의 무대가 된 방송 프로그램·행사 고유명사. 본문에 있으면 반드시 정확히
  (예: "미운 우리 새끼", "나 혼자 산다", "골든디스크"). 없으면 빈 문자열
- contextSummary: 무슨 일인지 1~2문장으로. 반드시 본문에 나온 구체 사실만
  (예: "배우 한다감이 시험관 시술로 임신에 성공했고, 미운 우리 새끼 방송에서 남편이
  눈물을 보인 장면이 화제가 됐다")

- subjectType: 주체가 누구인가. "celebrity"(연예인·아이돌·방송인·운동선수 등 얼굴이 알려진 공인),
  "public-figure"(정치인·기업인 등 공적 인물), "private"(사건 당사자·일반인 — 얼굴이 공개적으로
  알려지지 않음). 본문이 그 사람을 직업·소속으로 소개하지 않으면 private 로 본다.

# 2단계: 소제목별 검색어 (사건 맥락 기준)
⚠️ 소제목 문구를 그대로 검색어로 쓰지 마세요. 소제목은 후킹용 표현이라 시각적 주체가
없습니다 (예: "44세부터 46세 겨울까지" → 이대로 검색하면 엉뚱한 사진이 나옴).
반드시 mainSubject + (programName 또는 사건 핵심어)로 조합하세요.
⚠️ "🖼️ 썸네일", "📝 마무리" 같은 소제목은 글의 내용이 아니라 이미지 자리 이름입니다.
그 단어는 검색어에 절대 넣지 말고, 글 대표 사진(주체+사건)을 찾는 검색어를 만드세요.
⚠️ 검색어는 사람이 검색창에 치는 길이로: mainSubject 를 포함해 다섯 낱말 이내. 낱말이 늘수록 결과가 줄어듭니다.
mainSubject 뒤에는 그 소제목에서 가장 눈에 보이는 핵심어 한두 개만 붙이세요(주체의 낱말을 되풀이하지 않음).

- koreanQuery: mainSubject + 사건/프로그램 핵심어 (예: "한다감 미운 우리 새끼 임신")
- englishQuery: 로마자 인물명 + 영문 이슈어 (해외 소스용, 없으면 빈 문자열)
- fandomQuery: 그 인물의 실제 모습을 찾는 검색어 (예: "한다감 직찍", "한다감 방송 캡처").
  subjectType 이 private 면 빈 문자열 — 일반인 이름으로 직찍을 찾으면 동명이인 연예인이 나온다.
- eventQuery: 프로그램/행사 현장 검색어 (예: "미운 우리 새끼 한다감", 없으면 빈 문자열)
- imageCount: 이 소제목에 필요한 이미지 수 (기본 1). 본문이 여러 장면·단계·비교를
  다뤄 1장으로 부족할 때만 2~3. 확신 없으면 1.

# 응답 형식 (JSON만 출력, 설명 금지)
{
  "mainSubject": "...",
  "romanizedSubject": "...",
  "programName": "...",
  "contextSummary": "...",
  "subjectType": "celebrity|public-figure|private",
  "sets": [
    {"index": 1, "koreanQuery": "...", "englishQuery": "...", "fandomQuery": "...", "eventQuery": "...", "imageCount": 1}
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
      subjectType?: string;
      sets?: Array<{ index: number; koreanQuery?: string; englishQuery?: string; fandomQuery?: string; eventQuery?: string; imageCount?: number }>;
    };

    const subject = String(parsed.mainSubject || '').trim() || fallback.mainSubject;
    const programName = String(parsed.programName || '').trim();
    const subjectTypeRaw = String(parsed.subjectType || '').trim().toLowerCase();
    const subjectType: IssueSubjectType = (['celebrity', 'public-figure', 'private'] as const).includes(subjectTypeRaw as any)
      ? (subjectTypeRaw as IssueSubjectType)
      : 'unknown';
    // 일반인(private)은 직찍 검색을 끈다 — 이름만 같은 연예인·치어리더가 온다(양수진 실측).
    const allowFandom = subjectType !== 'private';
    const querySets: HeadingQuerySet[] = headings.map((h, i) => {
      const match = (parsed.sets || []).find((s) => s.index === i + 1);
      const fb = fallback.querySets[i];
      const countRaw = Number(match?.imageCount);
      // [2026-08-17] 주체 앵커 강제 — 라이브 실측: "44세부터 46세 겨울까지" 같은
      // 후킹형 소제목에서 주체(인물명) 없는 쿼리가 나가 고양이·패션화보가 수집됐다.
      // 한글/직찍/행사 쿼리는 반드시 주체를 포함시킨다 (영문은 로마자 주체가 따로 있음).
      // [2026-12-02] ...and cut to five words (queryLength.ts): the anchor used to put the whole subject in front of
      // seven model keywords, and a ten-word query finds almost nothing.
      const anchor = (q: string): string => {
        const query = stripMetaWords(q);
        if (!query) return '';
        return shortenIssueQuery(query, subject);
      };
      // 메타 소제목(썸네일/마무리)은 글 대표 이미지 자리 — 소제목 문구 대신
      // "주체 + 프로그램/사건"으로만 검색한다.
      const meta = isMetaHeading(h.title);
      const metaKorean = [subject, programName].filter(Boolean).join(' ').trim() || subject;
      return {
        heading: h.title,
        koreanQuery: meta ? metaKorean : anchor(String(match?.koreanQuery || '').trim() || fb.koreanQuery),
        englishQuery: String(match?.englishQuery || '').trim(),
        fandomQuery: anchor(allowFandom ? (String(match?.fandomQuery || '').trim() || fb.fandomQuery) : ''),
        eventQuery: meta ? (programName || '') : anchor(String(match?.eventQuery || '').trim()),
        broaderQuery: subject,
        // 기본 1장 — AI가 명시적으로 2~3을 권한 경우만 반영 (범위 밖은 1로 클램프)
        recommendedImages: Number.isInteger(countRaw) && countRaw >= 1 && countRaw <= 3 ? countRaw : 1,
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
    };
  } catch (error) {
    const reason = (error as Error)?.message || String(error);
    console.warn(`${LOG} ⚠️ AI 팬아웃 실패, 휴리스틱 폴백: ${reason}`);
    return { ...fallback, fallbackReason: reason };
  }
}
