/**
 * Output contract of the one-page instruction (2026-12-25): the JSON fields the app really reads, and nothing else.
 *
 * Kept: selectedTitle, titleCandidates, finalVerdict (throughline check), introduction, headings (title, content, keywords,
 * imagePrompt, evidence), conclusion, hashtags, category, and harmonyPacket — the packet is what lets the app check the
 * title against the material and keeps the outer rewriting passes warn-only (agentHarmony/harmonyRuntime).
 * summaryTable is asked for shopping and searched-for posts, and only while the person's checkbox is on; the app draws the table (summaryTable.ts).
 * Dropped: preWritingAnalysis and per-heading summary. The candidate keys are the packet extractor's own list.
 */
import { titleCandidateKeys } from '../../main/services/dailyPublishingTitleReviewContract.js';
import { ANGLE_FIELD, ANGLE_FIELD_RULE } from './compactAngleRules.js';
import { BUSINESS_TAG_HINT } from '../businessLocal/businessTags.js';
import { CUSTOMER_FIELD, CUSTOMER_FIELD_RULE } from './compactBusinessRules.js';
import { GAP_FIELD, GAP_FIELD_RULE } from './compactInfoRules.js';

export type CompactMode = 'homefeed' | 'affiliate' | 'seo' | 'mate' | 'business' | 'custom';
/** Posts people find by searching. */
export const isInfoMode = (mode: CompactMode): boolean => mode !== 'homefeed' && mode !== 'affiliate';

const CANDIDATE_HINTS: Readonly<Record<string, string>> = Object.freeze({
  id: '"A"',
  title: '"후보 제목"',
  readerQuestion: '"이 제목을 본 사람이 떠올릴 질문"',
  expectedBelief: '"사람들이 보통 짐작하는 것"',
  surprisingFact: '"그 짐작과 다른 실제 사실"',
  clickReason: '"누르고 싶은 이유"',
  sourceAnchors: '["제목의 사실이 적힌 자료 문장을 그대로 복사"]',
  bodyAnchors: '["그 제목에 답하는, 내가 쓴 본문 문장을 그대로 복사"]',
});

function candidateExample(): string {
  return `{${titleCandidateKeys.map((key) => `"${key}": ${CANDIDATE_HINTS[key] ?? '""'}`).join(', ')}}`;
}

const TABLE_FIELD = `
  "summaryTable": [{"label": "값, 별점, 들어 있는 것처럼 짧은 이름", "value": "자료에 있는 값"}],`;
const INFO_TABLE_FIELD = `
  "summaryTable": [{"label": "갈리는 조건이나 할 일", "value": "자료에 있는 값"}],`;
const INFO_TABLE_RULE = `
- summaryTable 은 도입 바로 아래에 붙는 작은 표다. 조건마다 값이 달라 말로 하면 헷갈리는 것이 셋 넘게 있을 때만 세 줄에서 다섯 줄, 한 칸은 25자 안쪽으로 쓴다. 본문과 같은 값을 쓴다. 견줄 값이 없으면 빈 배열로 둔다. 본문 안에는 표를 그리지 않는다.`;
const TABLE_RULE = `
- summaryTable 은 도입 바로 아래에 붙는 작은 표다. 살지 말지 가르는 값만 세 줄에서 다섯 줄, 한 칸은 25자 안쪽으로 짧게 쓴다. 흠, 조심할 것, 안 맞는 경우는 본문에서 말하고 표에는 넣지 않는다. 조건이 붙는 값은 조건까지 적고, 본문과 같은 값을 쓴다. 칭찬과 느낌, 내가 골라 준 옵션 이름처럼 본문이 뒤에서 풀 이야기는 넣지 않는다. 쓸 값이 두 개도 안 되면 빈 배열로 둔다.`;

export function buildCompactOutputContract(mode: CompactMode, summaryTable = false): string {
  const info = isInfoMode(mode);
  const business = mode === 'business';
  const [planField, planRule] = mode === 'homefeed' ? [ANGLE_FIELD, ANGLE_FIELD_RULE] : business ? [CUSTOMER_FIELD, CUSTOMER_FIELD_RULE] : info ? [GAP_FIELD, GAP_FIELD_RULE] : ['', ''];
  const central = mode === 'affiliate' ? '이 상품을 고른 이유 한 줄' : '글의 중심이 된 사실 한 줄';
  const reader = mode === 'affiliate' ? '이 물건이 필요해지는 순간 하나' : info ? '이 말을 검색한 사람의 처지 하나' : '이 글을 누를 사람 하나';
  const verdict = mode === 'affiliate' ? '이 물건을 한마디로 권한다면' : info ? '찾아온 물음에 대한 내 답 한 줄' : '이 일에서 내가 든 편 한 줄';
  return `[내는 모양]
JSON 객체 하나만 낸다. 앞뒤에 설명, 인사, 코드 표시를 붙이지 않는다. 글 안의 줄바꿈은 \\n, 덩어리 사이는 \\n\\n 으로 적는다.
{${planField}
  "selectedTitle": "고른 제목",
  "titleCandidates": [{"text": "후보 제목", "whyClick": "누르고 싶은 이유"}],
  "finalVerdict": "${verdict}",
  "introduction": "도입",${summaryTable ? (info ? INFO_TABLE_FIELD : TABLE_FIELD) : ''}
  "headings": [{"title": "소제목", "content": "본문", "keywords": ["사진을 찾을 말"], "imagePrompt": "이 대목에 어울리는 장면 한 줄", "evidence": ["이 대목의 숫자·날짜·이름이 적힌 자료 문장 그대로"]}],
  "conclusion": "끝",
  "hashtags": ["${business ? BUSINESS_TAG_HINT : '해시태그 다섯 개에서 여덟 개, # 없이'}"],
  "category": "카테고리",
  "harmonyPacket": {"version": 1, "material": {"centralEvent": "${central}", "readerSituation": "${reader}", "notInSource": ["궁금하지만 자료에 없는 것"]}, "strategy": {"readerQuestion": "독자의 질문 하나", "angle": "이 글의 각도", "exposureNote": "관측 자료 없음"}, "titles": {"chosenId": "A", "candidates": [${candidateExample()}], "comparison": "고른 까닭과 다음 후보의 약점"}, "payoff": {"promise": "제목이 한 약속", "answerSentence": "그 약속에 답하는, 본문에 실제로 있는 문장 그대로"}}
}
- 제목 후보는 서로 다른 이야기로 세 개. harmonyPacket 의 candidates 와 titleCandidates 는 같은 제목들이고, selectedTitle 은 chosenId 후보의 title 과 글자까지 같다.
- sourceAnchors 는 자료에서, bodyAnchors 와 answerSentence 는 내가 쓴 글에서 한 글자도 바꾸지 않고 복사한다. 못 찾으면 그 후보를 버린다. 점수는 매기지 않는다.
- 숫자를 안 쓴 대목의 evidence 는 빈 배열이다. 이미지 설명은 imagePrompt 에만 쓴다.
- 도입에 쓴 말을 첫 소제목에서 되풀이하지 않고, 소제목에 쓴 말을 바로 아래 첫 줄에서 되풀이하지 않는다.${planRule}${summaryTable ? (info ? INFO_TABLE_RULE : TABLE_RULE) : ''}`;
}
