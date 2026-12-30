/**
 * The filled-in business form as plain facts for the desk (2026-12-27).
 *
 * The desk checks every line against the material, and the form was not in it: on a Codex article it took out "two people come together",
 * "two hours for 32 pyeong" and all four contact lines as claims without a source. The writer's block (businessInfoPromptBlock.ts) is full
 * of instructions, so only the values are listed here.
 */
import type { BusinessInfoPromptInput } from '../businessInfoPromptBlock.js';

const FIELDS: ReadonlyArray<readonly [string, keyof BusinessInfoPromptInput]> = [
  ['업체명', 'name'], ['업종', 'industry'], ['전화', 'phone'], ['카카오톡', 'kakao'], ['주소', 'address'], ['영업시간', 'hours'],
  ['홈페이지', 'researchUrl'], ['서비스 지역', 'region'], ['특징과 경력', 'extra'], ['손님이 자주 묻는 것과 진행 방식', 'faq'],
  ['값', 'price'], ['안 불러도 되는 경우', 'noCall'], ['부르기 전에 볼 것', 'checkFirst'], ['또 문제가 생기면', 'aftercare'],
];

export function businessFacts(info: BusinessInfoPromptInput | null | undefined): string {
  const rows = FIELDS.flatMap(([label, key]) => { const value = String(info?.[key] ?? '').trim(); return value ? [`${label}: ${value}`] : []; });
  return rows.length ? `[업체 정보 — 업체가 직접 적어 준 사실이다. 글에 있으면 근거가 있는 말이고, 연락처 줄은 빼거나 바꾸지 않는다]\n${rows.join('\n')}\n[업체 정보 끝]` : '';
}
