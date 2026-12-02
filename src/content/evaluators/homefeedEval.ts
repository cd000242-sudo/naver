/**
 * 홈판 평가기.
 * 감정어·1인칭·숫자의 개수를 세는 대신 첫 화면의 관련성, 저장 가치,
 * 모바일 호흡, 근거에 맞는 화자를 평가한다.
 */

import type { SubScore, EvaluationInput } from '../qualityEvaluator';
import { evaluateOfficialExposure } from '../officialExposureRubric';
import { auditEvidenceIntegrity } from '../evidenceIntegrity';
import { QUOTE_COVERAGE_ISSUE, QUOTE_COVERAGE_SUGGESTION, assessQuoteCoverage } from '../quoteCoverage.js';
import { isWithinTitleLength } from '../titleLengthPolicy.js';
import { countHomefeedTitleHookSignals } from '../homefeedTitleHookFloor.js';
import { findIntroOpeningIssues } from '../homefeedIntroOpening.js';

// [2026-12-01] '알고보니' 는 뺐다 — 사장님이 강의에서 스무 번 넘게 이어 쓴 제목 틀이다.
const CLICKBAIT = /충격|경악|소름|대박|레전드|폭로|진실\s*공개|난리|실화|100%|무조건/gi;
export const VALUE_CUES = /확인|기준|순서|차이|이유|체크|주의|비교|방법|줄일|피할|고르는|판단|check|criterion|order|difference|reason|caution|compare|method|avoid|decision|useful clue|next action/i;
export const SITUATION_CUES = /처음|먼저|버튼|신청|고민|헷갈|불편|놓치|다시|막히|필요|찾을|때|하면|first|before|form|application|delay|mistake|miss|need|when|again|blocking/i;
const EMOTION_CUES = /걱정|답답|당황|헷갈|다행|아쉽|불편|편하|놀라|기쁘|속상|부담|frustrating|worried|confused|relieved|uncomfortable/gi;

function titleLengthFits(title: string): boolean {
  // [2026-12-01] Korean titles use the same width policy as the title gate (25~40 width, the upper bound
  // relaxes with 3+ hook devices) instead of a separate 20~42 character count.
  if (/[가-힣]/.test(title)) return isWithinTitleLength(title, 'homefeed');
  const wordCount = title.trim().split(/\s+/).filter(Boolean).length;
  return title.length >= 20 && title.length <= 90 && wordCount >= 4 && wordCount <= 16;
}

/** The opening the reader sees first: the first three sentences (the same window the intro rewrite checks). */
function openingSentences(text: string): string {
  return text.split(/(?<=[.!?。？！…])\s+/u).map((part) => part.trim()).filter((part) => part.length > 1).slice(0, 3).join(' ');
}

function splitSentences(text: string): string[] {
  return text.split(/[.!?。\n]+/).map((part) => part.trim()).filter(Boolean);
}

function keywordCount(text: string, keyword?: string): number {
  const value = String(keyword || '').trim();
  if (!value) return 0;
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.match(new RegExp(escaped, 'gi'))?.length || 0;
}

export function evaluateHomefeed(input: EvaluationInput): SubScore {
  const body = input.body || '';
  const title = input.title || '';
  const intro = body.slice(0, 260);
  const sentences = splitSentences(body);
  const paragraphs = body.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const details: Record<string, number> = {};
  const issues: string[] = [];
  const suggestions: string[] = [];
  let total = 0;

  // 1. 제목: 자극어가 아니라 주제 + 읽을 이유가 보이는가 (18)
  const titleClickbaitCount = title.match(CLICKBAIT)?.length || 0;
  const titleHasTopic = input.primaryKeyword
    ? title.toLowerCase().includes(input.primaryKeyword.toLowerCase())
    : title.length >= 12;
  // [2026-12-01] A question mark is not a value signal — the lecture says not to write 왜·누구의·정체는 question titles.
  // [2026-12-02 v2.11.417] A reason to read is two or more of the lecture's hook devices (the title gate's own rule) or a
  //   value word. Measured on 360 recent homefeed posts: a value word alone was in 21% of the titles without a homefeed
  //   top record, 13% with one, and none of the 22 regulars' titles.
  const titleHasValue = VALUE_CUES.test(title) || countHomefeedTitleHookSignals(title) >= 2;
  const titleLengthFit = titleLengthFits(title);
  let titleScore = (titleHasTopic ? 7 : 2) + (titleHasValue ? 6 : 2) + (titleLengthFit ? 5 : 2);
  if (titleClickbaitCount > 0) {
    titleScore = Math.min(3, titleScore);
    issues.push(`제목의 과장·클릭베이트 표현 ${titleClickbaitCount}회`);
    suggestions.push('충격/대박/비밀 대신 독자가 얻을 기준·차이·주의점을 제목에 명시');
  }
  details.titleHook = titleScore;
  total += titleScore;

  // 2. 첫 화면 (18): 주제가 보이고, 도입부에 정해진 결함이 없는가.
  // [2026-12-02 v2.11.417] The cue-word test (상황 · 가치 낱말) is gone: posts with a homefeed top record carried those
  //   words less often (가치 37% → 25%), and "피드에서 ○○ 소식을 보면 헷갈리죠" scored full marks. The opening is now
  //   judged by the wording defects the app already rewrites (news lead, progress notice, stock opening).
  const introHasTopic = input.primaryKeyword
    ? intro.toLowerCase().includes(input.primaryKeyword.toLowerCase())
    : intro.length >= 45;
  const openingIssues = findIntroOpeningIssues(openingSentences(body));
  const introScore = (introHasTopic ? 6 : 2) + (openingIssues.length === 0 ? 12 : 4);
  details.introStrength = introScore;
  total += introScore;
  if (introScore < 14) {
    issues.push(openingIssues.length > 0
      ? `첫 화면 도입부 결함 — ${openingIssues.map((issue) => issue.split(' — ')[0]).join(' / ')}`
      : '첫 화면에 글의 주제가 보이지 않음');
    suggestions.push(openingIssues.length > 0
      ? '도입부 첫 문장을 사건·장면·숫자·자료 속 말로 열고, 진행 안내와 정해진 공감 문구를 뺀다'
      : '첫 2~3문장 안에 이 글이 다루는 대상을 이름으로 밝힌다');
  }

  // 3. 문장 길이 변화 (12)
  let burstScore = 6;
  if (sentences.length >= 5) {
    const lengths = sentences.map((sentence) => sentence.length);
    const average = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
    const variance = lengths.reduce((sum, length) => sum + ((length - average) ** 2), 0) / lengths.length;
    const stdDev = Math.sqrt(variance);
    burstScore = stdDev >= 8 && stdDev <= 38 ? 12 : stdDev >= 5 ? 8 : 4;
    details.burstinessStdDev = Math.round(stdDev * 10) / 10;
    if (burstScore <= 4) issues.push('문장 길이가 지나치게 균일해 자동 생성 문장처럼 보임');
  }
  details.burstiness = burstScore;
  total += burstScore;

  // 4. 모바일 문단 호흡 (12)
  const averageSentences = paragraphs.length > 0
    ? paragraphs.reduce((sum, paragraph) => sum + splitSentences(paragraph).length, 0) / paragraphs.length
    : 0;
  const paragraphScore = averageSentences >= 1 && averageSentences <= 4 ? 12 : averageSentences <= 6 ? 8 : 3;
  details.paragraphLength = paragraphScore;
  total += paragraphScore;
  if (paragraphScore <= 3) issues.push('문단이 길어 모바일에서 한 판단씩 읽기 어려움');

  // 5. 감정어 절제 (10). 감정어가 없어도 감점하지 않고, 남발만 강하게 감점한다.
  const emotionCount = body.match(EMOTION_CUES)?.length || 0;
  const emotionPer1000 = (emotionCount / Math.max(1, body.length)) * 1000;
  const emotionScore = emotionPer1000 <= 5 ? 10 : emotionPer1000 <= 9 ? 6 : 1;
  details.emotionDensity = emotionScore;
  total += emotionScore;
  if (emotionScore <= 1) {
    issues.push('감정어가 과도해 정보보다 반응을 연출하는 글로 보임');
    suggestions.push('감정 단어를 줄이고 어떤 조건에서 왜 그렇게 판단하는지 설명');
  }

  // 6. 화자 근거 정합성 (15)
  const evidence = auditEvidenceIntegrity({
    title,
    body,
    groundingText: input.groundingText || input.rawText || '',
    firstPartyEvidenceAvailable: input.firstPartyEvidenceAvailable === true,
  });
  const firstPersonIssue = evidence.issues.some((issue) => issue.code === 'UNSUPPORTED_FIRST_PERSON');
  const concreteIssue = evidence.issues.some((issue) => issue.code === 'UNSUPPORTED_CONCRETE_CLAIM');
  const evidenceScore = firstPersonIssue ? 0 : concreteIssue ? 5 : 15;
  details.firstPerson = evidenceScore;
  details.evidenceIntegrity = evidence.score;
  total += evidenceScore;
  if (firstPersonIssue) issues.push('작성자 경험 근거 없는 1인칭 체험이 포함됨');
  if (concreteIssue) issues.push('입력 자료에 없는 수치·기간·금액이 포함됨');

  // 7. 모바일에서 짧게 끊기는 문장 비율 (10)
  const shortRatio = sentences.length > 0
    ? sentences.filter((sentence) => sentence.length <= 38).length / sentences.length
    : 0;
  // [2026-12-02 v2.11.417] No upper bound: 48% of recent homefeed posts (77% of the regulars) are over 85% short lines.
  const shortScore = shortRatio >= 0.3 ? 10 : shortRatio >= 0.2 ? 7 : 3;
  details.shortSentenceRatio = shortScore;
  total += shortScore;

  // 8. 저장 가치 (5): 목록·표·명확한 판단 기준 중 하나면 충분하다.
  const hasStructuredValue = /^\s*(?:[-*]|\d+[.)])\s+/m.test(body) || /\|.+\|/.test(body) || VALUE_CUES.test(body);
  details.utility = hasStructuredValue ? 5 : 1;
  total += details.utility;
  if (!hasStructuredValue) suggestions.push('독자가 다시 볼 수 있는 기준·주의점·짧은 체크리스트 중 하나 추가');

  // [2026-09-04 사장님 결정] 재료에 당사자 발언이 있는데 본문에 직접 인용이 0이면 감점 — 재작성 지시문에 실린다.
  const quoteCoverage = assessQuoteCoverage(input.groundingText || input.rawText || '', body);
  details.quoteCoverage = quoteCoverage.bodyQuotes;
  if (quoteCoverage.missing) {
    total -= 5;
    issues.push(QUOTE_COVERAGE_ISSUE);
    suggestions.push(QUOTE_COVERAGE_SUGGESTION);
  }

  const legacyScore = Math.round(Math.max(0, Math.min(100, total)));
  const officialExposure = evaluateOfficialExposure(input);
  const officialDetails = Object.fromEntries(
    Object.entries(officialExposure.details).map(([key, value]) => [`official_${key}`, value]),
  );
  const blendedScore = Math.round((legacyScore * 0.7) + (officialExposure.score * 0.3));

  return {
    score: Math.max(0, Math.min(100, blendedScore)),
    details: {
      ...details,
      legacyHomefeedScore: legacyScore,
      officialExposureScore: officialExposure.score,
      ...officialDetails,
    },
    issues: [...issues, ...officialExposure.issues],
    suggestions: [...suggestions, ...officialExposure.suggestions],
  };
}
